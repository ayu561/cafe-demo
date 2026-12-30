import { DatabaseSync } from 'node:sqlite';
import {schema,readSchema,hashPassword,verifyPassword,token} from './shared.mjs';
export {hashPassword,verifyPassword,token};
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

export const config = JSON.parse(readFileSync(new URL('./cafe.json', import.meta.url), 'utf8'));
const dbPath = process.env.CAFE_DB || resolve('data/cafe.sqlite');
mkdirSync(dirname(dbPath), { recursive: true });
export const db = new DatabaseSync(dbPath);
db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
db.exec(schema);
db.exec(readSchema);

export async function apiTransaction(action){
  db.exec("BEGIN IMMEDIATE");
  try{const result=await action();db.exec("COMMIT");return result}
  catch(e){db.exec("ROLLBACK");throw e}
}
export function transaction(action) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = action();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
export const all = (sql, ...args) => db.prepare(sql).all(...args);
export const get = (sql, ...args) => db.prepare(sql).get(...args);
export const run = (sql, ...args) => db.prepare(sql).run(...args);

export const setting = key => get('SELECT value FROM settings WHERE key=?', key)?.value;

if (!setting('initialized')) {
  transaction(() => {
    const isProduction = process.env.NODE_ENV === 'production';
    const ownerPassword = process.env.CAFE_OWNER_PASSWORD || 'MorrowOwner24!';
    const staffPassword = process.env.CAFE_STAFF_PASSWORD || 'MorrowStaff24!';
    if (isProduction && (!process.env.CAFE_OWNER_PASSWORD || !process.env.CAFE_STAFF_PASSWORD)) {
      throw new Error('Set CAFE_OWNER_PASSWORD and CAFE_STAFF_PASSWORD for your production deployment.');
    }
    run('INSERT INTO settings VALUES (?,?)', 'qr_key', token().slice(0, 24));
    run('INSERT INTO users(email,name,role,password) VALUES (?,?,?,?)', process.env.CAFE_OWNER_EMAIL || 'owner@morrow.test', 'Café Owner', 'owner', hashPassword(ownerPassword));
    run('INSERT INTO users(email,name,role,password) VALUES (?,?,?,?)', process.env.CAFE_STAFF_EMAIL || 'staff@morrow.test', 'Café Staff', 'staff', hashPassword(staffPassword));
    const catalog=JSON.parse(readFileSync(new URL('./catalog.json',import.meta.url),'utf8'));
    const tables=config.exported?catalog.tables:Array.from({length:config.tables},(_,i)=>({number:String(i+1),enabled:1}));
    for(const t of tables)run('INSERT INTO cafe_tables(number,enabled) VALUES (?,?)',t.number,t.enabled);
    for(const i of catalog.menu){
      const item=run('INSERT INTO menu_items(name,category,description,price,featured,available) VALUES (?,?,?,?,?,?)',i.name,i.category,i.description,i.price,i.featured,i.available);
      if(i.photo)run('INSERT INTO menu_photos(item_id,photo) VALUES (?,?)',Number(item.lastInsertRowid),i.photo);
    }
    for(const i of catalog.services)run('INSERT INTO service_options(name,description,price,available) VALUES (?,?,?,?)',i.name,i.description,i.price,i.available);
    run('INSERT INTO settings VALUES (?,?)', 'initialized', '1');
  });
}
