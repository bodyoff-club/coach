// 회원앱(CLUB) 운영 서비스워커 — 새 Firebase 서버용 (v6)
// ① 화면 파일을 폰에 저장해 두고 바로 열어요(열 때마다 뒤에서 최신으로 바꿔요). 데이터는 저장하지 않아요.
// ② 앱 푸시: 푸시는 '깨우기 신호'만 와요 → 서버(pmsg)에서 이 기기의 새 알림(최근 15분·안 읽은 것 최대 3개)을 받아 보여 줘요.
// ③ 알림을 누르면 그 화면(수업일지·답장·예약…)으로 열어요.
// 화면 파일을 바꿔 배포할 때마다 VERSION 을 올려요 (예전 v5 = Apps Script 시절 운영본).
importScripts('config.js');   // 서버 주소(self.BOG_API)
const VERSION = 'v6';
const CACHE = 'bog-member-' + VERSION;
const FILES = ['./', 'index.html', 'config.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png'];

async function showPush() {
  let r = null;
  try {
    const sub = await self.registration.pushManager.getSubscription();
    if (sub && self.BOG_API) {
      const ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000);
      try { const res = await fetch(self.BOG_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ op: 'pmsg', ep: sub.endpoint }), signal: ac.signal }); r = await res.json(); } finally { clearTimeout(t); }
    }
  } catch (e) { r = null; }
  if (r && r.none) return;   // 정지된 회원·등록 안 된 기기: 보여 줄 알림이 없어요
  const items = r && Array.isArray(r.items) && r.items.length ? r.items
    : [{ id: '', title: (r && r.title) || '바디오프짐', body: (r && r.body) || '새 알림이 있어요. 눌러서 확인해 주세요.', go: null }];
  const icon = new URL('icons/icon-192.png', self.registration.scope).href;
  await Promise.all(items.map(it => self.registration.showNotification(String(it.title || '바디오프짐'), { body: String(it.body || ''), tag: it.id || 'bog-push', icon, badge: icon, data: { go: it.go || null, id: it.id || '' } })));
}
self.addEventListener('push', e => { e.waitUntil(showPush()); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const d = e.notification.data || {}, q = d.go ? '?go=' + encodeURIComponent(JSON.stringify(d.go)) + '&nid=' + encodeURIComponent(d.id || '') : '';
  const url = new URL('./' + q, self.registration.scope).href;
  e.waitUntil((async () => {
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) { if (c.url.indexOf(self.registration.scope) === 0) { c.postMessage({ type: 'bog-go', go: d.go || null, id: d.id || '' }); try { return await c.focus(); } catch (x) { return; } } }
    return self.clients.openWindow(url);
  })());
});
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('bog-member-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;           // 서버 요청·글꼴은 그대로 통과
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r).then(res => { if (res && res.ok) c.put(hit && r.mode === 'navigate' ? './' : r, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    return (await net) || (await c.match('./', { ignoreSearch: true })) || Response.error();
  }));
});
