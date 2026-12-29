// Hält nur die App selbst bereit (Seite, Skript, Stil). Videos und fremde Adressen laufen unberührt daran vorbei.
const NAME='stream-shell',BASE=new URL('./',location).href,PARTS=['','app.js','style.css'].map(x=>BASE+x);
self.addEventListener('install',e=>e.waitUntil(caches.open(NAME).then(c=>c.addAll(PARTS.map(u=>new Request(u,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;const u=new URL(e.request.url),key=(u.origin+u.pathname).replace(/index\.html$/,'');if(!PARTS.includes(key))return;
  // Erst das Netz, damit Updates sofort ankommen; ohne Antwort nach 4 Sekunden die gespeicherte Fassung
  const net=fetch(u.href,{cache:'no-cache'}).then(async r=>{if(r.ok)await(await caches.open(NAME)).put(key,r.clone());return r});
  const old=()=>caches.open(NAME).then(c=>c.match(key));
  e.waitUntil(net.catch(()=>{}));
  e.respondWith(Promise.race([net,new Promise((_,no)=>setTimeout(no,4000))]).catch(async()=>await old()||net))});
