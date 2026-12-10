'use strict';
self.addEventListener('install',event => event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event => event.waitUntil(self.clients.claim()));
function activeDevice() {
  return new Promise(resolve => {
    const req = self.indexedDB.open('doori-notification-device-v1',1);
    req.onupgradeneeded = () => req.result.createObjectStore('device');
    req.onerror = () => resolve(false);
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction('device','readonly'), query = tx.objectStore('device').get('active');
      tx.oncomplete = () => {db.close(); resolve(query.result || null);};
      tx.onabort = tx.onerror = () => {db.close(); resolve(false);};
    };
  });
}
self.addEventListener('push',event => {
  event.waitUntil((async () => {
    const [device,subscription] = await Promise.all([activeDevice(),self.registration.pushManager.getSubscription()]);
    if (!device || device.endpoint !== subscription?.endpoint) return;
    await self.registration.showNotification('오쭈다 같이', {
      body:'새 마음이 도착했어요.', tag:'doori-heart',lang:'ko', icon:new URL('icon.svg',self.registration.scope).href,
      data:{screen:'spaces'}
    });
  })());
});
self.addEventListener('notificationclick',event => {
  event.notification.close();
  event.waitUntil((async () => {
    const scope = new URL(self.registration.scope);
    const windows = await self.clients.matchAll({type:'window',includeUncontrolled:true});
    for (const client of windows) {
      const url = new URL(client.url);
      if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) continue;
      await client.focus();
      client.postMessage('doori-open-spaces');
      return;
    }
    await self.clients.openWindow(new URL('#spaces',scope).href);
  })());
});
