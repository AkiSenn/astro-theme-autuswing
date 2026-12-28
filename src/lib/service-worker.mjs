import { createHash } from 'node:crypto';
import { getDeployment, mountPath } from './deployment.mjs';
import { siteIdentity as site } from './site-identity.mjs';
import zh from '../config/zh-CN.json' with { type: 'json' };
import en from '../config/default.json' with { type: 'json' };

const sha256 = value => createHash('sha256').update(value).digest('hex');

export function pwaCachePrefix({ mode, origin, basePath }) {
  return 'autuswing-pwa-' + sha256(JSON.stringify([mode, origin, basePath])) + '-';
}

export const pwaReleaseId = inputs =>
  sha256(JSON.stringify(inputs.filter(({ file }) => !/^(?:tests\/|playwright\.)/.test(file))));

export function serviceWorker(html, enabled = true, {
  deployment = getDeployment(), release = '', routes = ['/', '/offline.html'],
  language = site.language, articles = {},
} = {}) {
  const labels = language.toLowerCase().startsWith('en') ? en : zh;
  const digest = sha256(html);
  const prefix = pwaCachePrefix(deployment);
  const version = sha256(JSON.stringify([release, digest]));
  const base = deployment.basePath;
  const offline = mountPath('/offline.html', deployment);
  const owned = new Set([base, offline]);
  for (const route of routes) {
    const pathname = new URL(mountPath(route, deployment), deployment.origin).pathname;
    owned.add(pathname);
    if (pathname !== base && pathname.endsWith('/')) owned.add(pathname.slice(0, -1));
  }
  return `const PREFIX=${JSON.stringify(prefix)},CACHE=PREFIX+'${version}',DIGEST='${digest}',ENABLED=${enabled};
const BASE=${JSON.stringify(base)},OFFLINE=${JSON.stringify(offline)},NAVIGATION=new Set(${JSON.stringify([...owned].sort())});
const owned=key=>(key.startsWith(PREFIX)&&/^[a-f0-9]{64}$/.test(key.slice(PREFIX.length)))||
  (BASE==='/'&&(/^(?:autuswing|sunna)-[a-f0-9]{12}$/.test(key)||/^autuswing-astro-shell-(?:v[12]|[a-f0-9]{16})$/.test(key)));

const ARTICLE_PREFIX=PREFIX+'reading-v1-',ARTICLES=${JSON.stringify(articles)};
const MARKER=BASE+'.autuswing-offline-copy', listKeys=Object.keys(ARTICLES), busy=new Set();
const articleCache=path=>ARTICLE_PREFIX+encodeURIComponent(path);
const readingNames=()=>caches.keys().then(keys=>keys.filter(key=>key.startsWith(ARTICLE_PREFIX)));
const articlePath=path=>listKeys.includes(path)?path:listKeys.includes(path+'/')?path+'/':undefined;
async function copies(){
  const names=await readingNames(), result=[];
  for(const path of listKeys){
    if(!names.includes(articleCache(path)))continue;
    const marker=await (await caches.open(articleCache(path))).match(MARKER);
    if(marker)result.push({path,external:(await marker.json()).external||0});
  }
  return result;
}
const localRequest=ref=>new Request(new URL(ref,self.location.origin).href,{cache:'reload',redirect:'error',credentials:'same-origin'});
async function download(path){
  if(!listKeys.includes(path)||busy.has(path))throw new Error('Invalid or busy article');
  busy.add(path);
  let existing=false;
  try{
    existing=(await copies()).some(copy=>copy.path===path);
    if(existing)return {external:(await copies()).find(copy=>copy.path===path).external};
    const name=articleCache(path);
    await caches.delete(name);
    const cache=await caches.open(name),article=ARTICLES[path];
    for(const ref of [path,...article.assets]){
      const url=new URL(ref,self.location.origin);
      if(url.origin!==self.location.origin||!url.pathname.startsWith(BASE))throw new Error('Outside reading scope');
      const response=await fetch(localRequest(ref));
      if(!response.ok)throw new Error('Offline resource unavailable');
      if(ref===path&&!/text\\/html/i.test(response.headers.get('Content-Type')||''))throw new Error('Not an article document');
      await cache.put(url.pathname+url.search,response);
    }
    await cache.put(MARKER,new Response(JSON.stringify({external:article.external}),{headers:{'Content-Type':'application/json'}}));
    return {external:article.external};
  }catch(error){
    if(!existing)await caches.delete(articleCache(path));
    throw error;
  }finally{busy.delete(path);}
}
self.addEventListener('message',event=>{
  if(!ENABLED||event.data?.type!=='autuswing-offline-reading'||!event.ports[0])return;
  const port=event.ports[0],{action,path}=event.data;
  event.waitUntil((async()=>{
    try{
      const source=new URL(event.source.url);
      if(source.origin!==self.location.origin||!source.pathname.startsWith(BASE))throw new Error('Invalid reader');
      if(action==='list')port.postMessage({ok:true,copies:await copies(),available:listKeys});
      else if(action==='save')port.postMessage({ok:true,...await download(path)});
      else if(action==='remove'&&listKeys.includes(path)&&!busy.has(path)){
        await caches.delete(articleCache(path));port.postMessage({ok:true});
      }else throw new Error('Unsupported offline action');
    }catch{port.postMessage({ok:false});}
    finally{port.close();}
  })());
});
async function storedArticle(path){
  const copy=(await copies()).find(copy=>copy.path===path);
  return copy?await (await caches.open(articleCache(path))).match(path):undefined;
}
async function storedAsset(ref){
  for(const copy of await copies()){
    const hit=await (await caches.open(articleCache(copy.path))).match(ref);
    if(hit)return hit;
  }
}
const escapeHtml=value=>String(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
async function offlineFallback(){
  const shell=await caches.match(OFFLINE,{cacheName:CACHE});
  if(!shell)return new Response(${JSON.stringify(labels.offline_title)},{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
  const saved=await copies();
  if(!saved.length)return shell;
  const list='<section id="offline-reading-list"><h2>'+escapeHtml(${JSON.stringify(labels.offline_reading_title)})+'</h2><ul>'+
    saved.map(({path})=>'<li><a href="'+escapeHtml(path)+'">'+escapeHtml(ARTICLES[path].title)+'</a></li>').join('')+'</ul></section>';
  return new Response((await shell.text()).replace('<section id="offline-reading-list"></section>',list),{
    headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'},
  });
}

self.addEventListener('install',event=>event.waitUntil((async()=>{
  const scope=new URL(self.registration.scope);
  if(scope.origin!==self.location.origin||scope.pathname!==BASE)throw new Error('Unexpected Autuswing worker scope');
  if(ENABLED){
    const response=await fetch(new Request(OFFLINE+'?v='+DIGEST,{cache:'reload',redirect:'error'}));
    if(!response.ok)throw new Error('Offline shell unavailable');
    const bytes=await response.clone().arrayBuffer();
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
    if(digest!==DIGEST)throw new Error('Offline shell and worker versions differ; retaining active worker');
    await (await caches.open(CACHE)).put(OFFLINE,response);
  }
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  await Promise.all((await caches.keys()).filter(key=>owned(key)&&(!ENABLED||key!==CACHE)).map(key=>caches.delete(key)));
  const allowed=new Set(listKeys.map(articleCache));
  await Promise.all((await readingNames()).filter(key=>!ENABLED||!allowed.has(key)).map(key=>caches.delete(key)));
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  if(!ENABLED||event.request.method!=='GET')return;
  const url=new URL(event.request.url);
  if(url.origin!==self.location.origin||!url.pathname.startsWith(BASE))return;
  if(event.request.mode==='navigate'){
    if(!NAVIGATION.has(url.pathname))return;
    event.respondWith(fetch(event.request).catch(async()=>
      await storedArticle(articlePath(url.pathname))||await offlineFallback()));
    return;
  }
  // Network stays authoritative. Only explicitly downloaded resources act as
  // offline fallbacks; ordinary browsing does not grow the reading cache.
  if(!listKeys.length||!['image','style','script','font'].includes(event.request.destination))return;
  event.respondWith(fetch(event.request).catch(async()=>await storedAsset(url.pathname+url.search)||Response.error()));
});
`;
}
