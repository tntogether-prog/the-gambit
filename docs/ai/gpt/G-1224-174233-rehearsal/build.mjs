// Node 20+. No dependencies and no running server needed.
import { readFileSync,writeFileSync } from 'node:fs';
import { resolve,relative,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from '../../../../config.js';
const here=dirname(fileURLToPath(import.meta.url)),home=resolve(here,'../../../..');
const modules={};
const read=path=>readFileSync(path,'utf8');
function link(file){
 const key='gambit/'+relative(home,file).replaceAll('\\','/');
 if(modules[key])return key;
 if(!key.startsWith('gambit/')||key.includes('..'))throw Error(key);
 modules[key]='pending';
 // Keep only the offline rules. No live backend configuration, session access or connection.
 let body=key==='gambit/config.js'?'export const CONFIG='+JSON.stringify({games:CONFIG.games})+';'
   :key==='gambit/ui/sound.js'?'export function primeSound(){} export function beep(){}'
   :read(file);
 body=body.replace(/(\bfrom\s+['"])(\.[^'"]+\.js)(['"])/g,(_,a,p,b)=>a+link(resolve(dirname(file),p))+b);
 modules[key]='data:text/javascript;base64,'+Buffer.from(body).toString('base64');
 return key;
}
const main=link(resolve(here,'lab.js'));
function styles(file){
 return read(file).replace(/@import url\("(.+?)"\);/g,(_,p)=>styles(resolve(dirname(file),p)));
}
const audioPath=process.argv[3];
const page=read(resolve(here,'index.html'))
 .replace('/*STYLE*/',()=>styles(resolve(home,'ui/style.css'))+'\n'+styles(resolve(here,'lab.css'))+'\n'+styles(resolve(here,'stage.css')))
 .replace('<!--WHEEL-->',()=>audioPath?'<audio preload="auto" id="wheel" src="data:audio/mpeg;base64,'+readFileSync(audioPath).toString('base64')+'"></audio>':'')
 .replace('<!--CODE-->',()=>'<script type="importmap">'+JSON.stringify({imports:modules})+'</script><script type="module">import "'+main+'";</script>');
if(Object.keys(modules).some(x=>/transport|host-app|admin-app|client\.js|hub-memory/.test(x)))throw Error('offline only');
writeFileSync(process.argv[2]||'Gambit-Rehearsal.html',page);
console.log(Object.keys(modules).length+' modules · '+Buffer.byteLength(page)+' bytes');

