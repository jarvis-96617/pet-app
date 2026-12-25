const C='pet-v1';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(clients.claim()));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||!e.request.url.startsWith(location.origin))return;
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{
    const x=r.clone();caches.open(C).then(c=>c.put(e.request,x));return r;
  }).catch(()=>caches.match(e.request)));
});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil(clients.matchAll({type:'window'}).then(c=>c[0]?c[0].focus():clients.openWindow('./')))});
self.addEventListener('push',e=>{const d=e.data?.json().data||{};e.waitUntil(self.registration.showNotification(d.title||'寵物日常',{body:d.body,icon:'icon.png'}))});
