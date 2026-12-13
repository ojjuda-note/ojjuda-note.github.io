'use strict';
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  if(new URL(self.registration.scope).pathname!=='/doori/')return;
  try{for(const notice of await self.registration.getNotifications({tag:'doori-heart'}))notice.close();}catch{}
  try{await (await self.registration.pushManager.getSubscription())?.unsubscribe();}catch{}
  indexedDB.deleteDatabase('doori-notification-device-v1');
  await self.registration.unregister();
})()));
