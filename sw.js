const CACHE="binarium-telegram-miniapp-signaljournal6";
const CORE=[
  "./",
  "./index.html",
  "./styles.css?v=binarium-video-terminal5",
  "./signal-journal-core.js?v=20261227-signaljournal3",
  "./app.js?v=binarium2",
  "./market-feed.js?v=referencefeed2",
  "./telegram-miniapp.js?v=binarium2",
  "./trade-terminal-ui.js?v=binarium2",
  "./manifest.webmanifest",
  "./icon.svg"
];
self.addEventListener("install",event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE)).then(()=>self.skipWaiting())));
self.addEventListener("activate",event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener("fetch",event=>{
  const req=event.request;
  if(req.method!=="GET"||new URL(req.url).origin!==self.location.origin)return;
  event.respondWith(fetch(req).then(response=>{
    if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(req,copy));}
    return response;
  }).catch(()=>caches.match(req).then(hit=>hit||caches.match("./index.html"))));
});
