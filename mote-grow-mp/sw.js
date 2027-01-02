/* Network first so updates arrive; the saved copy lets the game open offline. */
const V='mgt-7';
self.addEventListener('install',e=>e.waitUntil(caches.open(V).then(c=>c.addAll(['./','index.html','milestones.js','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','mum.png?v=3','mum-rest.png?v=3','mum-fight.png?v=3','mum-hurt.png?v=3','art-cope.png?v=2','art-zoea.png?v=2','art-arrowm.png?v=2','art-anchovy2.png?v=2','art-jprawn.png?v=2','art-jhorse.png?v=2','art-jsquid.png?v=2','art-ironback.png?v=2','art-prawn.png?v=2','art-prawnbody.png?v=2','art-pleg.png?v=2'])).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('mgt-')&&x!==V).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
 e.respondWith(fetch(r).then(res=>{if(res.ok){const cp=res.clone();caches.open(V).then(c=>c.put(r,cp))}return res}).catch(()=>caches.match(r).then(h=>h||caches.match('index.html'))))});
