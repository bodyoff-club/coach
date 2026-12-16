// 검수 주소(preview/) 전용: 화면을 저장하지 않고 항상 새로 받아요. 운영 앱 저장본에 섞여 들어간 검수 화면이 있으면 지워요.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) {
      if (!k.startsWith('bog-member-')) continue;
      const c = await caches.open(k);
      for (const r of await c.keys()) if (r.url.indexOf('/preview/') >= 0) await c.delete(r);
    }
    await self.clients.claim();
  })());
});
