import catalog from './catalog.json' with {type:'json'};
import {mkdirSync,copyFileSync,readFileSync,writeFileSync} from 'node:fs';
import config from './cafe.json' with {type:'json'};

mkdirSync('dist/assets',{recursive:true});
for(const name of ['app.js','design.js','styles.css','receipt.js']){
  copyFileSync('public/'+name,'dist/'+name);
}
for(const asset of [config.hero,config.logo,...catalog.menu.map(i=>i.photo)].filter(Boolean)){
  if(!/^\/assets\/[\w.-]+\.(png|webp|jpe?g)$/i.test(asset))throw Error('Invalid design asset');
  copyFileSync('public'+asset,'dist'+asset);
}
const title=config.name.replaceAll('&','&amp;').replaceAll('<','&lt;');
writeFileSync('dist/index.html',readFileSync('public/index.html','utf8').replace(/<title>.*?<\/title>/,()=>'<title>'+title+'</title>'));
console.log('Built public café pages in dist');
