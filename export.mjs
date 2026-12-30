import {readFileSync} from 'node:fs';
import {crc32,deflateRawSync} from 'node:zlib';
import {all} from './database.mjs';

// Explicit project manifest. Never walk the data directory or include local secrets.
const files=[
  '.gitignore','package.json','package-lock.json','README.md','vercel.json','build.mjs',
  'api/handler.mjs','cloud.mjs','shared.mjs','routes.mjs','range.mjs','qr.mjs',
  'database.mjs','reports.mjs','server.mjs','launch.mjs','Start Cafe.cmd',
  'studio.mjs','deployment.mjs','studio.html','export.mjs','public/studio.css','public/studio.js',
  'public/app.js','public/design.js','public/styles.css','public/receipt.js','public/index.html'
];
export function projectZip(config){
  const entries=new Map();
  for(const path of [...files,...[config.logo,config.hero].filter(Boolean).map(asset=>{
    if(!/^\/assets\/[\w.-]+\.(webp|png|jpe?g)$/i.test(asset))throw Error('Invalid asset path');
    return 'public'+asset;
  })])entries.set(path,readFileSync(new URL('./'+path,import.meta.url)));
  const catalog=deploymentCatalog(entries);
  const pkg=JSON.parse(entries.get('package.json'));
  delete pkg.scripts.test;
  for(const [name,value] of Object.entries({
    'package.json':pkg,'catalog.json':catalog,'cafe.json':{...config,exported:true,tables:catalog.tables.length}
  }))entries.set(name,Buffer.from(JSON.stringify(value,null,2)+'\n'));
  return archive(entries);
}
export function deploymentCatalog(entries){
  const catalog={
    menu:all('SELECT id,name,category,description,price,available,featured FROM menu_items ORDER BY id'),
    tables:all('SELECT number,enabled FROM cafe_tables ORDER BY id'),
    services:all('SELECT name,description,price,available FROM service_options ORDER BY id')
  };
  const photos=new Map(all('SELECT item_id,photo,image FROM menu_photos').map(p=>[p.item_id,p]));
  for(const item of catalog.menu){
    const saved=photos.get(item.id);
    if(!saved)continue;
    const digest=saved.photo.match(/([0-9a-f]{64})(?:\.jpg)?$/)?.[1];
    if(!digest)throw Error('Invalid menu photo.');
    item.photo='/assets/menu-'+digest+'.jpg';
    const name='public'+item.photo;
    entries?.set(name,saved.image?Buffer.from(saved.image):readFileSync(new URL('./'+name,import.meta.url)));
  }
  return catalog;
}

// Classic ZIP with UTF-8 names, fixed timestamps and DEFLATE entries.
function archive(entries){
  const data=[],directory=[];
  let offset=0;
  for(const [path,input] of entries){
    const name=Buffer.from(path),compressed=deflateRawSync(input,{level:3});
    const local=Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20,4);
    local.writeUInt16LE(0x800,6);
    local.writeUInt16LE(8,8);
    local.writeUInt16LE(33,12);
    local.writeUInt32LE(crc32(input),14);
    local.writeUInt32LE(compressed.length,18);
    local.writeUInt32LE(input.length,22);
    local.writeUInt16LE(name.length,26);
    const central=Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50);
    central.writeUInt16LE(20,4);
    local.copy(central,6,4);
    central.writeUInt32LE(offset,42);
    data.push(local,name,compressed);
    directory.push(central,name);
    offset+=local.length+name.length+compressed.length;
  }
  const end=Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.size,8);
  end.writeUInt16LE(entries.size,10);
  end.writeUInt32LE(directory.reduce((sum,b)=>sum+b.length,0),12);
  end.writeUInt32LE(offset,16);
  return Buffer.concat([...data,...directory,end]);
}
