// 새 서버(Firebase) 회원앱 전용 서비스워커: 앱 푸시를 받아 알림을 보여 주고, 누르면 그 화면으로 열어요.
// 화면은 저장하지 않아요(항상 새로 받아요). 서버 주소는 config.js 의 BOG_API.
// 푸시에는 내용이 없고 '깨우기 신호'만 와요 → 서버(pmsg)에서 이 기기의 새 알림(최근 15분·안 읽은 것 최대 3개)을 받아 보여 줘요.
try { importScripts('preview/config.js'); } catch (e) { try { importScripts('config.js'); } catch (e2) { /* 주소 없음 */ } }
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

async function showPush() {
  let r = null;
  try {
    const sub = await self.registration.pushManager.getSubscription();
    if (sub && self.BOG_API) {
      const res = await fetch(self.BOG_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ op: 'pmsg', ep: sub.endpoint }) });
      r = await res.json();
    }
  } catch (e) { r = null; }
  const items = r && Array.isArray(r.items) && r.items.length ? r.items
    : [{ id: '', title: (r && r.title) || '바디오프짐', body: (r && r.body) || '새 알림이 있어요. 눌러서 확인해 주세요.', go: null }];
  const icon = new URL('icons/icon-192.png', self.registration.scope).href;
  // tag = 알림 ID → 같은 알림이 두 번 와도 한 번만 보여요
  await Promise.all(items.map(it => self.registration.showNotification(String(it.title || '바디오프짐'), { body: String(it.body || ''), tag: it.id || 'bog-push', icon, badge: icon, data: { go: it.go || null, id: it.id || '' } })));
}
self.addEventListener('push', e => { e.waitUntil(showPush()); });

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const d = e.notification.data || {}, q = d.go ? '?go=' + encodeURIComponent(JSON.stringify(d.go)) + '&nid=' + encodeURIComponent(d.id || '') : '';
  const url = new URL('./' + q, self.registration.scope).href;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if (c.url.indexOf(self.registration.scope) === 0) { c.postMessage({ type: 'bog-go', go: d.go || null, id: d.id || '' }); return c.focus(); }
    }
    return self.clients.openWindow(url);
  })());
});
