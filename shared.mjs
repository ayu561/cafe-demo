import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
export const token = () => randomBytes(24).toString('hex');
export function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  return salt + ':' + scryptSync(password, salt, 64).toString('hex');
}
export function verifyPassword(password, hash) {
  const [salt, value] = hash.split(':');
  return timingSafeEqual(scryptSync(password, salt, 64), Buffer.from(value, 'hex'));
}

// Exported catalog photos use static assets. Owner uploads use a versioned URL
// and a separate blob so menu and dashboard queries never return image bytes.
const photoSchema=`CREATE TABLE IF NOT EXISTS menu_photos (
  item_id INTEGER PRIMARY KEY REFERENCES menu_items(id) ON DELETE CASCADE,
  photo TEXT NOT NULL, image BLOB
);`;
export const schema=`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('owner','staff')), password TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS auth_sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cafe_tables (id INTEGER PRIMARY KEY, number TEXT UNIQUE NOT NULL, enabled INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS menu_items (id INTEGER PRIMARY KEY, name TEXT NOT NULL, category TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL CHECK(price>=0), available INTEGER NOT NULL DEFAULT 1, featured INTEGER NOT NULL DEFAULT 0);
${photoSchema}
CREATE TABLE IF NOT EXISTS service_options (id INTEGER PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', price INTEGER NOT NULL CHECK(price>=0), available INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY, table_id INTEGER NOT NULL REFERENCES cafe_tables(id), state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','requested','generated','paid','canceled')), opened_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, closed_at TEXT);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_visit ON visits(table_id) WHERE closed_at IS NULL;
CREATE TABLE IF NOT EXISTS guests (token TEXT PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id), name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS orders (id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id), guest_token TEXT NOT NULL REFERENCES guests(token), request_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'New' CHECK(status IN ('New','Accepted','Preparing','Ready','Served','Canceled')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(guest_token,request_id));
CREATE TABLE IF NOT EXISTS order_items (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES orders(id), menu_id INTEGER NOT NULL REFERENCES menu_items(id), name TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>=0), quantity INTEGER NOT NULL CHECK(quantity>0));
CREATE TABLE IF NOT EXISTS service_requests (id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id), guest_token TEXT NOT NULL REFERENCES guests(token), option_id INTEGER NOT NULL REFERENCES service_options(id), request_id TEXT NOT NULL, name TEXT NOT NULL, price INTEGER NOT NULL CHECK(price>=0), quantity INTEGER NOT NULL CHECK(quantity>0), status TEXT NOT NULL DEFAULT 'Pending' CHECK(status IN ('Pending','Completed','Canceled')), created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(guest_token,request_id));
CREATE TABLE IF NOT EXISTS bills (id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id), revision INTEGER NOT NULL, state TEXT NOT NULL CHECK(state IN ('generated','superseded','paid')), total INTEGER NOT NULL CHECK(total>=0), generated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, generated_by INTEGER REFERENCES users(id), UNIQUE(visit_id,revision));
CREATE TABLE IF NOT EXISTS bill_items (id INTEGER PRIMARY KEY, bill_id INTEGER NOT NULL REFERENCES bills(id), name TEXT NOT NULL, price INTEGER NOT NULL, quantity INTEGER NOT NULL, total INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS payments (id INTEGER PRIMARY KEY, bill_id INTEGER UNIQUE NOT NULL REFERENCES bills(id), visit_id INTEGER UNIQUE NOT NULL REFERENCES visits(id), method TEXT NOT NULL CHECK(method IN ('Cash','UPI','Card')), amount INTEGER NOT NULL, paid_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, recorded_by INTEGER REFERENCES users(id));
CREATE INDEX IF NOT EXISTS orders_by_visit ON orders(visit_id,status);
CREATE INDEX IF NOT EXISTS requests_by_visit ON service_requests(visit_id,status);
`;

// The migration also runs once on existing Turso databases. Install its marker last.
export const readSchemaVersion='3';
const watches={
  visits:['activity'],orders:['activity'],service_requests:['activity'],
  bills:['activity','history'],payments:['history','reports'],
  cafe_tables:['activity','catalog','history'],menu_items:['catalog'],service_options:['catalog']
};
export const readSchema=`
${photoSchema}
CREATE INDEX IF NOT EXISTS items_by_order ON order_items(order_id);
CREATE INDEX IF NOT EXISTS items_by_bill ON bill_items(bill_id);
CREATE INDEX IF NOT EXISTS orders_by_time ON orders(created_at,id,status);
CREATE INDEX IF NOT EXISTS payments_by_time ON payments(paid_at,id,method,amount);
CREATE TABLE IF NOT EXISTS live_versions (
  id INTEGER PRIMARY KEY, activity INTEGER DEFAULT 0, catalog INTEGER DEFAULT 0,
  history INTEGER DEFAULT 0, reports INTEGER DEFAULT 0
);
INSERT OR IGNORE INTO live_versions(id) VALUES(1);
CREATE TABLE IF NOT EXISTS report_archive (
  zone TEXT PRIMARY KEY, cutoff TEXT NOT NULL, days TEXT NOT NULL
);
${['orders','payments'].flatMap(table=>{
  const stamp=table==='orders'?'created_at':'paid_at';
  return ['INSERT','UPDATE','DELETE'].map(event=>{
    const changed=event==='UPDATE'&&table==='orders'
      ?" WHEN OLD.created_at<>NEW.created_at OR (OLD.status='Canceled')<>(NEW.status='Canceled')":'';
    const refs=event==='UPDATE'?['OLD','NEW']:[event==='INSERT'?'NEW':'OLD'];
    return `CREATE TRIGGER IF NOT EXISTS archive_${table}_${event} AFTER ${event} ON ${table}${changed}
      BEGIN DELETE FROM report_archive WHERE ${refs.map(ref=>ref+'.'+stamp+'<cutoff').join(' OR ')}; END;`;
  });
}).join('\n')}
${Object.entries(watches).flatMap(([table,columns])=>
  ['INSERT','UPDATE','DELETE'].map(event=>{
    const updates=columns.map(key=>key+'='+key+'+1');
    if(table==='orders'){
      updates.push(event==='UPDATE'
        ?"reports=reports+((OLD.status='Canceled')<>(NEW.status='Canceled') OR OLD.created_at<>NEW.created_at)"
        :'reports=reports+1');
    }
    return `CREATE TRIGGER IF NOT EXISTS track_${table}_${event} AFTER ${event} ON ${table}
      BEGIN UPDATE live_versions SET ${updates.join(',')} WHERE id=1; END;`;
  })
).join('\n')}
INSERT OR REPLACE INTO settings(key,value) VALUES('read_schema','${readSchemaVersion}');
`;
