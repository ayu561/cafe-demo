import {cloudApi} from './cloud.mjs';
import {verifyPassword} from './shared.mjs';

export class DeploymentError extends Error {}
function check(ok,message,status=400){
  if(!ok)throw Object.assign(new DeploymentError(message),{status});
}
export async function connectTurso(url,authToken){
  check(typeof url==='string'&&/^(libsql|https):\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.turso\.io\/?$/i.test(url),'Enter your Turso database URL ending in .turso.io.');
  check(typeof authToken==='string'&&authToken.trim()&&!/\s/.test(authToken),'Enter the database token without spaces.');
  const {createClient}=await import('@libsql/client/web').catch(()=>check(false,'Install the Studio dependencies with npm ci in the project folder.',503));
  return createClient({url,authToken,fetch:(req,init)=>fetch(req,{...init,redirect:'error',signal:AbortSignal.timeout(15000)})});
}

export async function inspectDatabase(client){
  const tables=(await client.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")).rows.map(r=>r.name);
  if(!tables.length)return {initialized:false,accounts:[]};
  check(['settings','users','auth_sessions','orders','menu_items','cafe_tables'].every(t=>tables.includes(t)),
    'This database contains other data. Choose an empty Turso database or an existing café database.',409);
  const initialized=(await client.execute("SELECT value FROM settings WHERE key='initialized'")).rows[0]?.value==='1';
  const accounts=(await client.execute("SELECT id,email,role FROM users WHERE active=1 ORDER BY role,id")).rows.map(({id,email,role})=>({id,email,role}));
  check(initialized||!accounts.length,'Incomplete setup. Existing accounts were left unchanged.',409);
  return {initialized,accounts};
}

export async function applyDeployment(client,input,{local,config,catalog}){
  const before=await inspectDatabase(client);
  function select(id,role){
    const row=local(id);
    check(row&&row.role===role&&['owner','staff'].includes(role),'Choose an existing local account.');
    check(!['MorrowOwner24!','MorrowStaff24!'].some(pass=>verifyPassword(pass,row.password)),
      'Change the default '+role+' password in Accounts before going live.');
    return {role,email:row.email,hash:row.password};
  }
  if(input.action==='initialize'){
    check(!before.initialized,'This café is already set up. Reconnect to review its accounts.',409);
    const accounts=['owner','staff'].map(role=>select(input[role],role));
    await cloudApi(client,config,catalog(),{},accounts);
  }else{
    check(before.initialized&&['add','update'].includes(input.action),'Test the database again before making changes.');
    const {email,role,hash}=select(input.source,input.role);
    const tx=await client.transaction('write');
    try{
      const query=(sql,...args)=>tx.execute({sql,args});
      const duplicate=(await query('SELECT id FROM users WHERE lower(email)=lower(?)',email)).rows[0];
      check(!duplicate||(input.action==='update'&&duplicate.id===input.target),'This email is already assigned. Choose the matching live account or change the local email.',409);
      if(input.action==='add'){
        await query('INSERT INTO users(email,name,role,password) VALUES (?,?,?,?)',email,role==='owner'?'Café Owner':'Café Staff',role,hash);
      }else{
        const result=await query('UPDATE users SET email=?,password=? WHERE id=? AND email=? AND role=? AND active=1',email,hash,input.target,input.previous,role);
        check(result.rowsAffected===1,'Live account changed. Reconnect to refresh.',409);
        await query('DELETE FROM auth_sessions WHERE user_id=?',input.target);
      }
      await tx.commit();
    }finally{tx.close()}
  }
  return inspectDatabase(client);
}
