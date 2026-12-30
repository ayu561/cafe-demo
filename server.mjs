import http from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {all,get,run,apiTransaction,setting} from './database.mjs';
import {createApi,json,body,cookies,limit} from './routes.mjs';
import {reports} from './reports.mjs';
import {studio,siteConfig} from './studio.mjs';
const api=createApi({all,get,run,transaction:apiTransaction,setting,siteConfig,reports});
const root=fileURLToPath(new URL('./public/',import.meta.url));
const port=Number(process.env.PORT||3000);
const host=process.env.HOST||'127.0.0.1';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    if(['/studio','/studio/','/api/studio'].includes(url.pathname)||url.pathname.startsWith('/api/studio/')){
      return await studio(req,res,url,{body,json,cookies,limit});
    }
    if(url.pathname.startsWith('/api/'))return await api(req,res,url);
    const file=resolve(root,'.'+decodeURIComponent(url.pathname));
    if(file.startsWith(root.endsWith(sep)?root:root+sep)&&extname(file)) {
      try {
        if(statSync(file).isFile()){
          res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'});
          return res.end(readFileSync(file));
        }
      } catch {}
      return json(res,{error:'File not found.'},404);
    }
    const index=resolve(root,'index.html');
    res.writeHead(200,{'Content-Type':types['.html'],'Cache-Control':'no-store'});
    res.end(readFileSync(index));
  } catch(error) {
    if(res.headersSent){res.end();return;}
    const duplicate=String(error.message).includes('UNIQUE constraint');
    if(!error.status&&!duplicate)console.error(error);
    json(res,{error:error.status?error.message:duplicate?'An item with this value already exists.':'Something went wrong. Please try again.'},error.status|| (duplicate?409:500));
  }
});
server.listen(port,host,()=>console.log(`Café template ready at http://${host}:${port}`));

