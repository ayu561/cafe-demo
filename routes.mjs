import {verifyPassword,token} from './shared.mjs';
import {qrSvg} from './qr.mjs';
import {createHash} from 'node:crypto';
const subscribers=new Set();
export function notify() {
  for(const res of subscribers)res.write('event: update\ndata: {}\n\n');
}
const attempts=new Map();
const apiError=(status,message)=>Object.assign(new Error(message),{status});
const fail=(status,message)=>{throw apiError(status,message);};
const check=(condition,message,status=400)=>{if(!condition)fail(status,message);};
const hash=value=>createHash('sha256').update(value).digest('hex');
export const cookies=req=>Object.fromEntries((req.headers.cookie||'').split(';').map(v=>v.trim().split('=')).filter(v=>v.length===2));
const cookie=(name,value,age)=>`${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${process.env.NODE_ENV==='production'||process.env.VERCEL?'; Secure':''}`;
export function json(res,value,status=200) {
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
  res.end(JSON.stringify(value));
}
export async function body(req,maxSize=100000) {
  if(req.body!==undefined){
    const raw=typeof req.body==='string'?req.body:JSON.stringify(req.body);
    check(raw.length<=maxSize,'Request is too large.',413);
    try{return JSON.parse(raw)}catch{fail(400,'Invalid request.')}
  }
  req.setEncoding('utf8');
  let raw='';
  for await(const chunk of req) {
    raw+=chunk;
    if(raw.length>maxSize) fail(413,'Request is too large.');
  }
  try {return JSON.parse(raw||'{}');} catch {fail(400,'Invalid request.');}
}
// A tab selects its own HttpOnly cookie. The selector alone cannot authenticate.
function adminCookie(req) {
  const slot=new URL(req.url,'http://localhost').searchParams.get('slot');
  if(slot===null) return 'staff';
  check(/^[a-f0-9]{32}$/.test(slot),'Invalid session selector.');
  return 'staff_'+slot;
}
export function limit(req,key,count=30,windowMs=60000) {
  const id=key+':'+(process.env.VERCEL?req.headers['x-vercel-forwarded-for']||req.headers['x-forwarded-for']:req.socket.remoteAddress);
  const now=Date.now();
  const entry=attempts.get(id)||{count:0,until:now+windowMs};
  if(now>entry.until){entry.count=0;entry.until=now+windowMs;}
  entry.count++;
  attempts.set(id,entry);
  check(entry.count<=count,'Too many requests. Please try again shortly.',429);
}

function decodePhoto(value){
  const invalid='Choose a valid menu photo.';
  check(typeof value==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(value),invalid);
  const bytes=Buffer.from(value.slice(value.indexOf(',')+1),'base64');
  check(bytes.length>=32&&bytes.length<=250000&&bytes.readUInt16BE(0)===0xffd8&&
    bytes.readUInt16BE(bytes.length-2)===0xffd9,invalid);
  // Accept the bounded baseline or progressive JPEG produced by the editor.
  for(let pos=2;pos+9<bytes.length&&bytes[pos]===255;){
    const marker=bytes[pos+1],size=bytes.readUInt16BE(pos+2);
    check(size>=2&&pos+2+size<=bytes.length,invalid);
    if(marker===0xc0||marker===0xc2){
      const height=bytes.readUInt16BE(pos+5),width=bytes.readUInt16BE(pos+7);
      check(size>=11&&height>0&&width>0&&height<=960&&width<=960,invalid);
      return bytes;
    }
    pos+=size+2;
  }
  fail(400,invalid);
}

export function createApi({all,get,run,setting,transaction,siteConfig,reports,cloud=false}){
const cafeDate=new Intl.DateTimeFormat('sv-SE',{timeZone:siteConfig().timeZone});
async function userFor(req) {
  const secret=cookies(req)[adminCookie(req)];
  if(!secret)return null;
  return await get('SELECT u.id,u.email,u.name,u.role FROM auth_sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.active=1',hash(secret),Date.now())||null;
}
async function requireUser(req,owner=false) {
  const user=await userFor(req);
  check(user,'Please sign in.',401);
  check(!owner||user.role==='owner','Owner access required.',403);
  return user;
}
async function guestFor(req,write=false,allowReceipt=false,billingOnly=false) {
  const secret=cookies(req).guest;
  const guest=secret&&await get(billingOnly
    ?'SELECT g.visit_id,v.state,v.closed_at FROM guests g JOIN visits v ON v.id=g.visit_id WHERE g.token=?'
    :'SELECT g.token,g.name,g.visit_id,v.state,v.closed_at,t.number FROM guests g JOIN visits v ON v.id=g.visit_id JOIN cafe_tables t ON t.id=v.table_id WHERE g.token=?',hash(secret));
  check(guest && (!guest.closed_at || (allowReceipt && guest.state==='paid')),
    'Your dining session has ended. Scan the QR code again.',401);
  if(write)check(['open','requested'].includes(guest.state),'Your bill has been generated. Ask staff to reopen it for more orders.',409);
  return guest;
}
async function allOrdersServed(visitId) {
  const counts=await get(`SELECT COUNT(*) AS active, COUNT(*) FILTER (WHERE status='Served') AS served
    FROM orders WHERE visit_id=? AND status<>'Canceled'`,visitId);
  return counts.active>0 && counts.active===counts.served;
}
async function guestBilling(guest,knownBill=null) {
  const billing={state:guest.state, canRequestBill:guest.state==='open' && await allOrdersServed(guest.visit_id)};
  if(guest.state==='generated' || guest.state==='paid'){
    const bill=await get(`SELECT b.id,b.total,p.method,p.paid_at
      FROM bills b LEFT JOIN payments p ON p.bill_id=b.id
      WHERE b.visit_id=? AND b.state=?`,guest.visit_id,guest.state);
    check(bill,'The bill is being updated. Please try again.',409);
    if(guest.state==='generated'&&String(bill.id)===knownBill)return {unchanged:true};
    bill.items=await all('SELECT name,quantity,price,total FROM bill_items WHERE bill_id=? ORDER BY id',bill.id);
    billing.bill=bill;
  }
  return billing;
}
async function qrLink(req) {
  const base=process.env.CAFE_BASE_URL||(cloud?'https://':'http://')+req.headers.host;
  return base.replace(/\/$/,'')+'/order?key='+await setting('qr_key');
}
const goodText=(value,max=100)=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=max;
const integer=(value,min=0,max=10000000)=>Number.isInteger(value)&&value>=min&&value<=max;
const qty=value=>integer(value,1,30);
const openVisit=async id=>{
  const visit=await get('SELECT * FROM visits WHERE id=?',id);
  check(visit&&!visit.closed_at,'Table visit has ended.',409);
  return visit;
};
const writableVisit=async id=>{
  const visit=await openVisit(id);
  check(visit.state!=='generated','Reopen the bill first.',409);
  return visit;
};
async function billDetail(id) {
  const bill=await get('SELECT b.*,t.number AS table_number,p.method,p.paid_at FROM bills b JOIN visits v ON v.id=b.visit_id JOIN cafe_tables t ON t.id=v.table_id LEFT JOIN payments p ON p.bill_id=b.id WHERE b.id=?',id);
  if(!bill)fail(404,'Bill not found.');
  return {...bill,items:await all('SELECT * FROM bill_items WHERE bill_id=? ORDER BY id',id)};
}
async function adminData(view,owner,withHistory) {
  // Drive the joins from the partial index of open visits. CROSS JOIN prevents
  // SQLite from scanning years of closed orders just to satisfy ORDER BY.
  const full=view==='full';
  const [visits,orders,items,requests,tables,menu,services,bills]=await Promise.all([
    all("SELECT v.*,t.number AS table_number,b.id AS bill_id FROM visits v INDEXED BY one_open_visit CROSS JOIN cafe_tables t ON t.id=v.table_id LEFT JOIN bills b ON b.visit_id=v.id AND b.state='generated' WHERE v.closed_at IS NULL ORDER BY t.id"),
    all('SELECT o.id,o.visit_id,o.status,o.created_at,g.name AS guest,t.number AS table_number FROM visits v INDEXED BY one_open_visit CROSS JOIN orders o INDEXED BY orders_by_visit ON o.visit_id=v.id CROSS JOIN guests g ON g.token=o.guest_token CROSS JOIN cafe_tables t ON t.id=v.table_id WHERE v.closed_at IS NULL ORDER BY o.id DESC'),
    all('SELECT i.id,i.order_id,i.name,i.price,i.quantity FROM visits v INDEXED BY one_open_visit CROSS JOIN orders o INDEXED BY orders_by_visit ON o.visit_id=v.id CROSS JOIN order_items i INDEXED BY items_by_order ON i.order_id=o.id WHERE v.closed_at IS NULL ORDER BY i.id'),
    all('SELECT r.id,r.visit_id,r.name,r.price,r.quantity,r.status,r.created_at,g.name AS guest,t.number AS table_number FROM visits v INDEXED BY one_open_visit CROSS JOIN service_requests r INDEXED BY requests_by_visit ON r.visit_id=v.id CROSS JOIN guests g ON g.token=r.guest_token CROSS JOIN cafe_tables t ON t.id=v.table_id WHERE v.closed_at IS NULL ORDER BY r.id DESC'),
    owner&&(full||view==='settings')?all('SELECT * FROM cafe_tables ORDER BY id'):undefined,
    owner&&(full||view==='menu')?all('SELECT m.*,p.photo FROM menu_items m LEFT JOIN menu_photos p ON p.item_id=m.id ORDER BY m.id'):undefined,
    owner&&(full||view==='settings')?all('SELECT * FROM service_options ORDER BY id'):undefined,
    withHistory?all("SELECT b.*,t.number AS table_number,p.method,p.paid_at FROM bills b JOIN visits v ON v.id=b.visit_id JOIN cafe_tables t ON t.id=v.table_id LEFT JOIN payments p ON p.bill_id=b.id WHERE b.state<>'superseded' ORDER BY b.id DESC LIMIT 100"):undefined
  ]);
  const grouped=Map.groupBy(items,item=>item.order_id);
  for(const order of orders)order.items=grouped.get(order.id)||[];
  for(const visit of visits){
    const active=row=>row.visit_id===visit.id&&row.status!=='Canceled';
    const lines=orders.filter(active).flatMap(o=>o.items).concat(requests.filter(active));
    visit.total=lines.reduce((sum,i)=>sum+i.price*i.quantity,0);
  }
  return {visits,orders,requests,tables,menu,services,bills};
}

async function api(req,res,url) {
  const path=url.pathname,method=req.method;
  if(method==='POST'||method==='PATCH') {
    const origin=req.headers.origin;
    if(origin){
      const expected=new URL(process.env.CAFE_BASE_URL||`http://${req.headers.host}`);
      check(new URL(origin).host===expected.host,'Invalid request origin.',403);
    }
  }
  const photoMatch=path.match(/^\/api\/menu-photo\/(\d+)\/[0-9a-f]{64}$/);
  if(method==='GET'&&photoMatch){
    const row=await get('SELECT image FROM menu_photos WHERE item_id=? AND photo=?',Number(photoMatch[1]),path);
    check(row?.image,'Photo unavailable.',404);
    res.writeHead(200,{'Content-Type':'image/jpeg','X-Content-Type-Options':'nosniff',
      'Cache-Control':'public, max-age=86400, immutable'});
    return res.end(Buffer.from(row.image));
  }
  if(method==='GET'&&path==='/api/cafe') {
    return json(res,{config:siteConfig(),poll:cloud,menu:await all('SELECT m.id,m.name,m.category,m.description,m.price,m.featured,p.photo FROM menu_items m LEFT JOIN menu_photos p ON p.item_id=m.id WHERE m.available=1 ORDER BY m.id')});
  }
  if(path==='/api/guest/entry'&&method==='GET') {
    check(url.searchParams.get('key')===await setting('qr_key'),'Please scan the café QR code to order.',403);
    return json(res,{tables:await all('SELECT number FROM cafe_tables WHERE enabled=1 ORDER BY id')});
  }
  if(path==='/api/guest/session'&&method==='POST') {
    limit(req,'guest',30);
    const data=await body(req);
    check(data.key===await setting('qr_key'),'Please scan the café QR code to order.',403);
    check(goodText(data.name,50),'Enter your name.');
    const table=await get('SELECT id,number FROM cafe_tables WHERE number=? AND enabled=1',String(data.table));
    check(table,'Choose a valid table.');
    const secret=token();
    const visit=await transaction(async()=>{
      let active=await get('SELECT * FROM visits WHERE table_id=? AND closed_at IS NULL',table.id);
      if(active?.state==='generated'){
        const existing=cookies(req).guest;
        check(existing && await get('SELECT 1 FROM guests WHERE token=? AND visit_id=?',hash(existing),active.id),
          'This table is settling its bill. Please ask staff for assistance.',409);
      }
      if(!active) {
        const result=await run('INSERT INTO visits(table_id) VALUES (?)',table.id);
        active=await get('SELECT * FROM visits WHERE id=?',Number(result.lastInsertRowid));
      }
      await run('INSERT INTO guests(token,visit_id,name) VALUES (?,?,?)',hash(secret),active.id,data.name.trim());
      return active;
    });
    res.setHeader('Set-Cookie',cookie('guest',secret,86400));
    notify();
    return json(res,{name:data.name.trim(),table:table.number,state:visit.state});
  }
  if(path==='/api/guest'&&method==='GET') {
    const g=await guestFor(req,false,true);
    return json(res,{name:g.name,table:g.number,...await guestBilling(g),services:await all('SELECT id,name,description,price FROM service_options WHERE available=1 ORDER BY id')});
  }
  if(path==='/api/guest/billing' && method==='GET'){
    return json(res,await guestBilling(await guestFor(req,false,true,true),url.searchParams.get('bill')));
  }
  if(path==='/api/orders'&&method==='POST') {
    limit(req,'order',30);
    const data=await body(req),g=await guestFor(req);
    check(goodText(data.requestId,80)&&Array.isArray(data.items)&&data.items.length>0&&data.items.length<=30,'Your cart is empty or invalid.');
    const result=await transaction(async()=>{
      const existing=await get('SELECT id FROM orders WHERE guest_token=? AND request_id=?',g.token,data.requestId);
      if(existing)return {id:existing.id,duplicate:true};
      await writableVisit(g.visit_id);
      const items=[];
      for(const i of data.items){
        check(integer(i.id,1)&&qty(i.quantity),'Invalid item quantity.');
        const item=await get('SELECT * FROM menu_items WHERE id=? AND available=1',i.id);
        check(item,'One of your items is unavailable. Please refresh the menu.',409);
        items.push({...item,quantity:i.quantity});
      }
      check(new Set(items.map(i=>i.id)).size===items.length,'Duplicate cart item.');
      const inserted=await run('INSERT INTO orders(visit_id,guest_token,request_id) VALUES (?,?,?)',g.visit_id,g.token,data.requestId);
      await run("UPDATE visits SET state='open' WHERE id=? AND state='requested'",g.visit_id);
      const id=Number(inserted.lastInsertRowid);
      for(const item of items)await run('INSERT INTO order_items(order_id,menu_id,name,price,quantity) VALUES (?,?,?,?,?)',id,item.id,item.name,item.price,item.quantity);
      return {id};
    });
    notify();
    return json(res,result,201);
  }
  if(path==='/api/service-requests'&&method==='POST') {
    limit(req,'service',40);
    const data=await body(req),g=await guestFor(req);
    check(goodText(data.requestId,80)&&integer(data.id,1)&&qty(data.quantity),'Invalid service request.');
    const result=await transaction(async()=>{
      const existing=await get('SELECT id FROM service_requests WHERE guest_token=? AND request_id=?',g.token,data.requestId);
      if(existing)return {id:existing.id,duplicate:true};
      await writableVisit(g.visit_id);
      const option=await get('SELECT * FROM service_options WHERE id=? AND available=1',data.id);
      check(option,'That service is unavailable.',409);
      const row=await run('INSERT INTO service_requests(visit_id,guest_token,option_id,request_id,name,price,quantity) VALUES (?,?,?,?,?,?,?)',g.visit_id,g.token,option.id,data.requestId,option.name,option.price,data.quantity);
      return {id:Number(row.lastInsertRowid)};
    });
    notify();
    return json(res,result,201);
  }
  if(path==='/api/bill-requests'&&method==='POST') {
    await transaction(async()=>{
      const g=await guestFor(req,true);
      check(await allOrdersServed(g.visit_id),'You can request the bill once all orders are served.',409);
      await run("UPDATE visits SET state='requested' WHERE id=? AND state='open'",g.visit_id);
    });
    notify();
    return json(res,{ok:true});
  }
  if(path==='/api/admin/login'&&method==='POST') {
    const cookieName=adminCookie(req);
    limit(req,'login',15,300000);
    const data=await body(req);
    const candidate=typeof data.email==='string'&&await get('SELECT * FROM users WHERE email=? AND active=1',data.email.toLowerCase().trim());
    check(candidate&&typeof data.password==='string'&&data.password.length<=200&&verifyPassword(data.password,candidate.password),'Incorrect email or password.',401);
    const secret=token();
    await run('INSERT INTO auth_sessions(token,user_id,expires) VALUES (?,?,?)',hash(secret),candidate.id,Date.now()+86400000);
    res.setHeader('Set-Cookie',cookie(cookieName,secret,86400));
    return json(res,{name:candidate.name,role:candidate.role});
  }
  if(path==='/api/admin/logout'&&method==='POST') {
    const cookieName=adminCookie(req);
    const secret=cookies(req)[cookieName];
    if(secret)await run('DELETE FROM auth_sessions WHERE token=?',hash(secret));
    res.setHeader('Set-Cookie',cookie(cookieName,'',0));
    return json(res,{ok:true});
  }
  if(path.startsWith('/api/admin/')) {
    const user=await requireUser(req);
    if(path==='/api/admin/me'&&method==='GET')return json(res,user);
    if(path==='/api/admin/reports' && method==='GET'){
      check(user.role==='owner','Owner access required.',403);
      return json(res,await reports(url.searchParams));
    }
    if(path==='/api/admin/data'&&method==='GET') {
      const owner=user.role==='owner';
      const view=url.searchParams.get('view')||'full';
      if(['settings','menu','reports'].includes(view))check(owner,'Owner access required.',403);
      const counters=await get('SELECT activity,catalog,history,reports FROM live_versions WHERE id=1');
      const catalog=['full','menu','settings'].includes(view)?counters.catalog:'';
      const history=['full','bills'].includes(view)?String(counters.history):'';
      const reportKey=owner&&view==='reports'?counters.reports+'-'+cafeDate.format(new Date()):'';
      const revision=[user.id,user.role,view,counters.activity,catalog,history,reportKey].join(':');
      if(url.searchParams.get('since')===revision)return json(res,{unchanged:true});
      const withHistory=view==='full'||(view==='bills'&&url.searchParams.get('history')!==history);
      const data=await adminData(view,owner,withHistory);
      return json(res,{...data,user,revision,reportKey,history});
    }
    if(path==='/api/admin/events'&&method==='GET') {
      if(cloud)return json(res,{poll:true});
      res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});
      res.write(': connected\n\n');
      subscribers.add(res);
      const heartbeat=setInterval(async()=>{
        if(!await userFor(req)){res.end();return;}
        res.write(': heartbeat\n\n');
      },20000);
      res.on('close',()=>{clearInterval(heartbeat);subscribers.delete(res);});
      return;
    }
    if(path==='/api/admin/qr'&&method==='GET') {
      check(user.role==='owner','Owner access required.',403);
      return json(res,{link:await qrLink(req)});
    }
    if(path==='/api/admin/qr.svg'&&method==='GET') {
      check(user.role==='owner','Owner access required.',403);
      res.writeHead(200,{'Content-Type':'image/svg+xml','Cache-Control':'no-store'});
      return res.end(qrSvg(await qrLink(req)));
    }
    if(path==='/api/admin/qr/rotate'&&method==='POST') {
      check(user.role==='owner','Owner access required.',403);
      await run("UPDATE settings SET value=? WHERE key='qr_key'",token().slice(0,24));
      return json(res,{link:await qrLink(req)});
    }
    let match=path.match(/^\/api\/admin\/orders\/(\d+)$/);
    if(match&&method==='PATCH') {
      const data=await body(req);
      await transaction(async()=>{
        const order=await get('SELECT * FROM orders WHERE id=?',Number(match[1]));
        check(order,'Order not found.',404);
        await writableVisit(order.visit_id);
        const next={New:'Accepted',Accepted:'Preparing',Preparing:'Ready',Ready:'Served'};
        check(data.status===next[order.status]||(data.status==='Canceled'&&!['Canceled'].includes(order.status)),'Invalid order status.',409);
        await run('UPDATE orders SET status=? WHERE id=?',data.status,order.id);
        if(data.status==='Canceled' && !await allOrdersServed(order.visit_id)){
          await run("UPDATE visits SET state='open' WHERE id=? AND state='requested'",order.visit_id);
        }
      });notify();return json(res,{ok:true});
    }
    match=path.match(/^\/api\/admin\/requests\/(\d+)$/);
    if(match&&method==='PATCH') {
      const data=await body(req);
      await transaction(async()=>{
        const request=await get('SELECT * FROM service_requests WHERE id=?',Number(match[1]));
        check(request,'Request not found.',404);
        await writableVisit(request.visit_id);
        check((request.status==='Pending'&&['Completed','Canceled'].includes(data.status))||(request.status==='Completed'&&data.status==='Canceled'),'Invalid request status.',409);
        await run('UPDATE service_requests SET status=? WHERE id=?',data.status,request.id);
      });notify();return json(res,{ok:true});
    }
    match=path.match(/^\/api\/admin\/visits\/(\d+)\/(generate|reopen|pay|close)$/);
    if(match&&method==='POST') {
      const id=Number(match[1]),action=match[2],data=await body(req);
      const result=await transaction(async()=>{
        const visit=await openVisit(id);
        if(action==='generate') {
          if(visit.state==='generated')return await billDetail((await get("SELECT id FROM bills WHERE visit_id=? AND state='generated'",id)).id);
          check(!await get("SELECT id FROM orders WHERE visit_id=? AND status NOT IN ('Served','Canceled')",id),"Complete or cancel outstanding orders before generating the bill.",409);
          check(!await get("SELECT id FROM service_requests WHERE visit_id=? AND status='Pending'",id),"Complete or cancel outstanding service requests before billing.",409);
          const items=await all("SELECT i.name,i.price,i.quantity FROM order_items i JOIN orders o ON o.id=i.order_id WHERE o.visit_id=? AND o.status='Served'",id);
          items.push(...await all("SELECT name,price,quantity FROM service_requests WHERE visit_id=? AND status='Completed' AND price>0",id));
          const total=items.reduce((sum,i)=>sum+i.price*i.quantity,0);
          const revision=(await get('SELECT COALESCE(MAX(revision),0)+1 AS next FROM bills WHERE visit_id=?',id)).next;
          const row=await run("INSERT INTO bills(visit_id,revision,state,total,generated_by) VALUES (?,?, 'generated',?,?)",id,revision,total,user.id);
          const billId=Number(row.lastInsertRowid);
          for(const i of items)await run('INSERT INTO bill_items(bill_id,name,price,quantity,total) VALUES (?,?,?,?,?)',billId,i.name,i.price,i.quantity,i.price*i.quantity);
          await run("UPDATE visits SET state='generated' WHERE id=?",id);
          return await billDetail(billId);
        }
        if(action==='reopen') {
          check(visit.state==='generated','Only generated unpaid bills can be reopened.',409);
          await run("UPDATE bills SET state='superseded' WHERE visit_id=? AND state='generated'",id);
          await run("UPDATE visits SET state='open' WHERE id=?",id);
          return {ok:true};
        }
        if(action==='pay') {
          check(visit.state==='generated','Generate the bill first.',409);
          check(['Cash','UPI','Card'].includes(data.method),'Select payment method.');
          const bill=await get("SELECT * FROM bills WHERE visit_id=? AND state='generated'",id);
          check(bill,'No generated bill.',409);
          await run('INSERT INTO payments(bill_id,visit_id,method,amount,recorded_by) VALUES (?,?,?,?,?)',bill.id,id,data.method,bill.total,user.id);
          await run("UPDATE bills SET state='paid' WHERE id=?",bill.id);
          await run("UPDATE visits SET state='paid',closed_at=CURRENT_TIMESTAMP WHERE id=?",id);
          return await billDetail(bill.id);
        }
        check(visit.state!=='generated','Reopen the bill first.',409);
        check(!await get("SELECT id FROM orders WHERE visit_id=? AND status<>'Canceled'",id)&&!await get("SELECT id FROM service_requests WHERE visit_id=? AND status<>'Canceled'",id),'Only an empty or canceled visit can be closed here.',409);
        await run("UPDATE visits SET state='canceled',closed_at=CURRENT_TIMESTAMP WHERE id=?",id);
        return {ok:true};
      });notify();return json(res,result);
    }
    match=path.match(/^\/api\/admin\/bills\/(\d+)$/);
    if(match&&method==='GET')return json(res,await billDetail(Number(match[1])));
    match=path.match(/^\/api\/admin\/(menu|services|tables)(?:\/(\d+))?$/);
    if(match&&['POST','PATCH'].includes(method)) {
      check(user.role==='owner','Owner access required.',403);
      const data=await body(req,match[1]==='menu'?360000:100000),kind=match[1],id=match[2]&&Number(match[2]);
      if(kind==='tables') {
        check(goodText(data.number,12),'Enter a table number.');
        if(id) {
          check(data.enabled||!await get('SELECT id FROM visits WHERE table_id=? AND closed_at IS NULL',id),'Close the active visit before disabling this table.',409);
          await run('UPDATE cafe_tables SET number=?,enabled=? WHERE id=?',data.number.trim(),data.enabled?1:0,id);
        } else await run('INSERT INTO cafe_tables(number) VALUES (?)',data.number.trim());
      } else {
        check(goodText(data.name,80)&&typeof data.description==='string'&&data.description.length<=300&&integer(data.price),'Enter a valid name, description and price.');
        if(kind==='menu') {
          check(goodText(data.category,40),'Enter a category.');
          const values=[data.name.trim(),data.category.trim(),data.description.trim(),data.price,data.available?1:0];
          const image=data.photo==null?null:decodePhoto(data.photo);
          await transaction(async()=>{
            let itemId=id;
            if(id){
              check(await get('SELECT id FROM menu_items WHERE id=?',id),'Menu item not found.',404);
              await run('UPDATE menu_items SET name=?,category=?,description=?,price=?,available=? WHERE id=?',...values,id);
            }else{
              const result=await run('INSERT INTO menu_items(name,category,description,price,available) VALUES (?,?,?,?,?)',...values);
              itemId=Number(result.lastInsertRowid);
            }
            if(image){
              const path='/api/menu-photo/'+itemId+'/'+hash(image);
              await run('INSERT OR REPLACE INTO menu_photos(item_id,photo,image) VALUES (?,?,?)',itemId,path,image);
            }else if(data.photo===null){
              await run('DELETE FROM menu_photos WHERE item_id=?',itemId);
            }
          });
        } else {
          const values=[data.name.trim(),data.description.trim(),data.price,data.available?1:0];
          if(id)await run('UPDATE service_options SET name=?,description=?,price=?,available=? WHERE id=?',...values,id);
          else await run('INSERT INTO service_options(name,description,price,available) VALUES (?,?,?,?)',...values);
        }
      }
      notify();return json(res,{ok:true});
    }
  }
  fail(404,'Endpoint not found.');
}
  return api;
}

