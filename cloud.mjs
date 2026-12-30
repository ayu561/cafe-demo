import {AsyncLocalStorage} from 'node:async_hooks';
import {schema,readSchema,readSchemaVersion,hashPassword,token} from './shared.mjs';
import {createApi,json} from './routes.mjs';
import {reportRange} from './range.mjs';

export async function cloudApi(client,config,catalog,env,studioAccounts){
  const scope=new AsyncLocalStorage();
  const run=(sql,...args)=>(scope.getStore()||client).execute({sql,args});
  const all=async(...args)=>(await run(...args)).rows.map(row=>({...row}));
  const get=async(...args)=>(await all(...args))[0];
  const setting=async key=>(await get('SELECT value FROM settings WHERE key=?',key))?.value;
  async function transaction(fn){
    const tx=await client.transaction('write');
    try{
      const result=await scope.run(tx,fn);
      await tx.commit();
      return result;
    }finally{tx.close()}
  }
  // A fresh database is initialized once, even when two functions start together.
  if(!await get("SELECT 1 FROM sqlite_master WHERE type='table' AND name='settings'")||!await setting('initialized')){
    const roles=['owner','staff'];
    if(!studioAccounts&&!roles.every(role=>env['CAFE_'+role.toUpperCase()+'_EMAIL']?.trim()&&env['CAFE_'+role.toUpperCase()+'_PASSWORD'])){
      throw Object.assign(new Error('Initialize this database in Café Studio first.'),{status:503});
    }
    const accounts=studioAccounts||roles.map(role=>({
      role,email:env['CAFE_'+role.toUpperCase()+'_EMAIL'].trim().toLowerCase(),
      hash:hashPassword(env['CAFE_'+role.toUpperCase()+'_PASSWORD'])
    }));
    await client.executeMultiple(schema);
    await transaction(async()=>{
      if(await setting('initialized'))return;
      const statements=[];
      const add=(sql,...args)=>statements.push({sql,args});
      for(const {role,email,hash} of accounts){
        add('INSERT INTO users(email,name,role,password) VALUES (?,?,?,?)',email,role==='owner'?'Café Owner':'Café Staff',role,hash);
      }
      for(const table of catalog.tables)add('INSERT INTO cafe_tables(number,enabled) VALUES (?,?)',table.number,table.enabled);
      for(const i of catalog.menu){
        add('INSERT INTO menu_items(name,category,description,price,featured,available) VALUES (?,?,?,?,?,?)',i.name,i.category,i.description,i.price,i.featured,i.available);
        if(i.photo)add('INSERT INTO menu_photos(item_id,photo) VALUES (last_insert_rowid(),?)',i.photo);
      }
      for(const i of catalog.services)add('INSERT INTO service_options(name,description,price,available) VALUES (?,?,?,?)',i.name,i.description,i.price,i.available);
      add('INSERT INTO settings VALUES (?,?)','qr_key',token().slice(0,24));
      add('INSERT INTO settings VALUES (?,?)','initialized','1');
      await scope.getStore().batch(statements);
    });
  }
  if(await setting('read_schema')!==readSchemaVersion)await client.executeMultiple(readSchema);
  async function reports(params){
    const {from,to,period,localDay,today}=reportRange(params,config.timeZone);
    const totals={orders:0,canceled:0,bills:0,revenue:0,cash:0,upi:0,card:0};
    const grouped=new Map();
    // Cache only completed UTC days. Buckets use the café's own calendar,
    // so the current UTC day can contribute to an existing local day.
    async function accumulate(start,end){
      for(const [table,stamp,columns] of [
        ['orders','created_at','status'],['payments','paid_at','method,amount']
      ]){
        let cursor=start,id=0;
        while(true){
          const rows=await all(`SELECT id,${stamp} AS stamp,${columns} FROM ${table}
            WHERE (${stamp},id)>(?,?) AND ${stamp}<?
            ORDER BY ${stamp},id LIMIT 2000`,cursor,id,end);
          for(const row of rows){
            const day=localDay(new Date(row.stamp.replace(' ','T')+'Z'));
            if(!grouped.has(day))grouped.set(day,{day,...totals});
            const item=grouped.get(day);
            if(row.method){
              item.bills++;
              item.revenue+=row.amount;
              item[row.method.toLowerCase()]+=row.amount;
            }else{
              item.orders++;
              if(row.status==='Canceled')item.canceled++;
            }
          }
          if(rows.length<2000)break;
          ({stamp:cursor,id}=rows.at(-1));
        }
      }
    }
    const bounds=await get(`SELECT date(?,'-1 day') AS start,date(?,'+2 days') AS end,
      date('now') AS cutoff,reports FROM live_versions WHERE id=1`,from,to);
    if(period==='all'){
      const cached=await get('SELECT cutoff,days FROM report_archive WHERE zone=?',config.timeZone);
      if(cached)for(const item of JSON.parse(cached.days))grouped.set(item.day,item);
      if(cached?.cutoff!==bounds.cutoff){
        await accumulate(cached?.cutoff||bounds.start,bounds.cutoff);
        // Never publish a summary if an order or payment changed during the scan.
        await run(`INSERT OR REPLACE INTO report_archive(zone,cutoff,days)
          SELECT ?,?,? FROM live_versions WHERE id=1 AND reports=?`,
          config.timeZone,bounds.cutoff,JSON.stringify([...grouped.values()]),bounds.reports);
      }
      await accumulate(bounds.cutoff,bounds.end);
    }else{
      await accumulate(bounds.start,bounds.end);
    }
    const days=[...grouped.values()].filter(item=>item.day>=from&&item.day<=to).sort((a,b)=>b.day.localeCompare(a.day));
    for(const item of days)for(const k in totals)totals[k]+=item[k];
    return {days,totals,from:period==='all'?days.at(-1)?.day??today:from,to,period};
  }
  return createApi({run,all,get,setting,transaction,siteConfig:()=>config,reports,cloud:true});
}

export function handlerFor(config,catalog,connect,env=process.env){
  let ready;
  return async(req,res)=>{
    try{
      const url=new URL(req.url,'https://localhost');
      if(url.pathname==='/api/handler'&&url.searchParams.has('route')){
        url.pathname='/api/'+url.searchParams.get('route');
        url.searchParams.delete('route');
      }
      if(url.pathname.startsWith('/api/studio'))return json(res,{error:'Local editor only.'},404);
      const keys=['TURSO_DATABASE_URL','TURSO_AUTH_TOKEN'];
      if(keys.some(key=>!env[key])){
        if(url.pathname==='/api/cafe'&&req.method==='GET'){
          return json(res,{config,menu:catalog.menu.filter(i=>i.available),portfolio:true});
        }
        return json(res,{error:'Online ordering is not configured for this website.'},503);
      }
      ready??=Promise.resolve().then(()=>connect(env)).then(async client=>{
        try{return await cloudApi(client,config,catalog,env)}
        catch(error){client.close?.();throw error}
      }).catch(e=>{ready=null;throw e});
      let api;
      try{api=await ready}
      catch(error){
        if(url.pathname==='/api/cafe'&&req.method==='GET'){
          console.error('Café database unavailable',error.code||error.name);
          return json(res,{config,menu:catalog.menu.filter(i=>i.available),portfolio:true});
        }
        throw error;
      }
      await api(req,res,url);
    }catch(error){
      if(!error.status)console.error('Café API failed',error.code||error.name);
      if(!res.headersSent)json(res,{error:error.status?error.message:'Unable to complete this request.'},error.status||500);
    }
  };
}
