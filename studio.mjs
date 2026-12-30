import {projectZip,deploymentCatalog} from './export.mjs';
import {connectTurso,inspectDatabase,applyDeployment,DeploymentError} from './deployment.mjs';
import { createHash } from 'node:crypto';
import { writeFileSync,readFileSync } from 'node:fs';
import {notify} from './routes.mjs';
import { config,setting,run,transaction,all,get,hashPassword,verifyPassword,token } from './database.mjs';
import { fields,colors,designDefaults,fonts,sections,layouts } from './public/design.js';

const defaults=designDefaults(config);
const sessions=new Map();
const digest=value=>createHash('sha256').update(value).digest('hex');
const store=(key,value)=>run('INSERT OR REPLACE INTO settings(key,value) VALUES (?,?)',key,value);
const readDesign=()=>JSON.parse(setting('site_design')||'{"revision":0,"values":{}}');
export const siteConfig=()=>({...defaults,...readDesign().values});

function requireValid(ok,message,status=400){
  if(!ok)throw Object.assign(new Error(message),{status});
}
function dashboardAccounts(){
  return all("SELECT id,role,email FROM users WHERE active=1 AND role IN ('owner','staff') ORDER BY role,id")
    .map(row=>({...row,version:setting('account_version_'+row.id)||'0'}));
}

function changeLogin(input){
  const {id,version,email,password,studioPassword}=input||{};
  requireValid(typeof studioPassword==='string'&&studioPassword.length<=200&&
    verifyPassword(studioPassword,setting('studio_password')),'Incorrect Café Studio password.',403);
  const address=typeof email==='string'?email.trim().toLowerCase():'';
  requireValid(address.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address),'Enter a valid email address.');
  requireValid(typeof password==='string'&&(password===''||
    (password.length>=10&&password.length<=200&&password.trim().length>0)),
    'Use 10 to 200 characters for a new password.');
  return transaction(()=>{
    if(input.action==='create'){
      const {role}=input;
      requireValid(role==='owner'||role==='staff','Choose Owner or Staff.');
      requireValid(password.length>=10,'A password is required for a new account.');
      requireValid(!get('SELECT id FROM users WHERE lower(email)=?',address),'This email is already in use.',409);
      run('INSERT INTO users(email,name,role,password) VALUES (?,?,?,?)',address,
        role==='owner'?'Café Owner':'Café Staff',role,hashPassword(password));
      return dashboardAccounts();
    }
    const account=dashboardAccounts().find(row=>row.id===id);
    requireValid(account,'Account not found.',404);
    requireValid(account.version===version,'This account changed in another tab. Reopen Accounts to reload it.',409);
    requireValid(!get('SELECT id FROM users WHERE lower(email)=? AND id<>?',address,id),
      'This email is already in use.',409);
    requireValid(password||address!==account.email,'Change the email or enter a new password.');
    if(password)run('UPDATE users SET email=?,password=? WHERE id=?',address,hashPassword(password),id);
    else run('UPDATE users SET email=? WHERE id=?',address,id);
    run('DELETE FROM auth_sessions WHERE user_id=?',id);
    store('account_version_'+id,token());
    return dashboardAccounts();
  });
}

function photo(value,original){
  if(value===original || /^\/assets\/[0-9a-f]{64}\.webp$/.test(value)) return value;
  requireValid(/^data:image\/webp;base64,[a-zA-Z0-9+/]+=*$/.test(value),'Choose a valid photo.');
  const bytes=Buffer.from(value.split(',')[1],'base64');
  requireValid(bytes.length<=2000000 && bytes.toString('ascii',0,4)==='RIFF' &&
    bytes.toString('ascii',8,12)==='WEBP','Image must be under 2 MB after resizing.');
  const path='/assets/'+digest(bytes)+'.webp';
  writeFileSync(new URL('./public'+path,import.meta.url),bytes);
  return path;
}
function validate(input){
  const values={theme:{},layouts:{}};
  for(const key of ['headingFont','bodyFont']){
    requireValid(typeof input?.[key]==='string' && Object.hasOwn(fonts,input[key]),'Select a valid font.');
    values[key]=input[key];
  }
  for(const path of Object.keys(layouts)){
    const ids=input.layouts?.[path];
    requireValid(Array.isArray(ids)&&ids.length>0&&ids.length<=Object.keys(sections).length&&
      new Set(ids).size===ids.length&&ids.every(id=>typeof id==='string'&&Object.hasOwn(sections,id)),
      'Keep at least one section on each page.');
    values.layouts[path]=ids;
  }
  for(const key of Object.keys(colors)){
    const color=input.theme?.[key];
    requireValid(/^#[0-9a-f]{6}$/i.test(color),'Choose valid hex colors.');
    values.theme[key]=color;
  }
  for(const group of Object.values(fields)){
    for(const [key,label] of Object.entries(group)){
      const value=input[key];
      requireValid(typeof value==='string' && value.length<=2000,'Check '+label+'.');
      values[key]=value.trim();
    }
  }
  requireValid(values.name && values.headline,'Enter a café name and headline.');
  for(const key of ['hero','logo']){
    requireValid(typeof input[key]==='string','Choose a valid image.');
    values[key]=photo(input[key],defaults[key]);
  }
  return values;
}

export async function studio(req,res,url,{body,json,cookies,limit}){
  const local=['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
  const host=/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host);
  requireValid(local && host && !req.headers.forwarded && !req.headers['x-forwarded-for'],'Local access only.',403);
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Frame-Options','DENY');
  if(url.pathname==='/studio' || url.pathname==='/studio/'){
    res.setHeader('Content-Type','text/html; charset=utf-8');
    return res.end(readFileSync(new URL('./studio.html',import.meta.url)));
  }
  const key=digest(cookies(req).studio||'');
  const signedIn=sessions.get(key)>Date.now();
  const current=()=>({signedIn:true,defaults,config:siteConfig(),revision:readDesign().revision});
  if(req.method==='GET' && url.pathname==='/api/studio'){
    return json(res,signedIn?current():{signedIn:false,setup:!setting('studio_password')});
  }
  if(req.method==='GET'&&url.pathname==='/api/studio/accounts'){
    requireValid(signedIn,'Sign in to Café Studio to manage accounts.',401);
    return json(res,dashboardAccounts());
  }
  if(req.method==='GET'&&url.pathname==='/api/studio/export'){
    requireValid(signedIn,'Sign in to download the project.',401);
    requireValid(url.searchParams.get('revision')===String(readDesign().revision),'Reload to download the latest saved version.',409);
    const archive=projectZip(siteConfig());
    res.writeHead(200,{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="cafe-website.zip"','Content-Length':archive.length});
    return res.end(archive);
  }
  requireValid(req.method==='POST' && req.headers.origin==='http://'+req.headers.host,'Open the local editor to make changes.',403);
  if(url.pathname==='/api/studio/login'){
    limit(req,'studio-login',15,300000);
    const {password,setup}=await body(req);
    const saved=setting('studio_password');
    requireValid(typeof password==='string' && password.length>=10 && password.length<=200,'Use 10 to 200 characters.');
    if(!saved){
      requireValid(setup===true,'Create your editor password first.');
      store('studio_password',hashPassword(password));
    }else{
      requireValid(verifyPassword(password,saved),'Incorrect editor password.',401);
    }
    const secret=token();
    sessions.set(digest(secret),Date.now()+8*3600000);
    res.setHeader('Set-Cookie','studio='+secret+'; Path=/api/studio; HttpOnly; SameSite=Strict; Max-Age=28800');
    return json(res,current());
  }
  requireValid(signedIn,'Sign in again to save your changes.',401);
  if(url.pathname==='/api/studio/deployment'){
    limit(req,'studio-deploy',20,300000);
    const input=await body(req,16000);
    requireValid(sessions.get(key)>Date.now(),'Sign in again to manage deployments.',401);
    const test=input.action==='test';
    if(!test)requireValid(typeof input.studioPassword==='string'&&input.studioPassword.length<=200&&
      verifyPassword(input.studioPassword,setting('studio_password')),'Incorrect Café Studio password.',403);
    let client;
    try{
      client=await connectTurso(input.url,input.authToken);
      const result=test?await inspectDatabase(client):await applyDeployment(client,input,{
        local:id=>Number.isSafeInteger(id)&&get('SELECT email,role,password FROM users WHERE active=1 AND id=?',id),
        config:siteConfig(),catalog:deploymentCatalog
      });
      return json(res,{...result,local:dashboardAccounts()});
    }catch(error){
      if(error instanceof DeploymentError)throw error;
      return json(res,{error:test?'Could not read Turso. Check the database URL, token and connection.':'Could not confirm the change. Test again to check the database and verify write access.'},502);
    }finally{client?.close()}
  }
  if(url.pathname==='/api/studio/accounts'){
    limit(req,'studio-accounts',15,300000);
    const input=await body(req,5000);
    requireValid(sessions.get(key)>Date.now(),'Sign in to Café Studio again.',401);
    const updated=changeLogin(input);
    notify();
    return json(res,updated);
  }
  if(url.pathname==='/api/studio/logout'){
    sessions.delete(key);
    res.setHeader('Set-Cookie','studio=; Path=/api/studio; Max-Age=0; HttpOnly; SameSite=Strict');
    return json(res,{});
  }
  requireValid(url.pathname==='/api/studio/save','Unknown action.',404);
  const {revision,config:input}=await body(req,6000000);
  requireValid(revision===readDesign().revision,'Another tab saved changes. Reload before editing again.',409);
  const values=validate(input);
  store('site_design',JSON.stringify({revision:revision+1,values}));
  return json(res,current());
}
