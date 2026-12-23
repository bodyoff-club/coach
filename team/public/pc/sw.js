// 화면 파일을 폰에 저장해 두고 바로 열어요(열 때마다 뒤에서 최신으로 바꿔요). 고객 데이터는 여기서 저장하지 않아요.
// 화면 파일을 바꿨다면 VERSION 숫자를 올려 주세요. (예전 저장본은 자동으로 지워져요)
const VERSION = 'v141-tb1';
const CACHE = 'bog-coach-' + VERSION;
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'maskable-512.png', 'apple-touch-icon.png', 'favicon-32.png'];
self.addEventListener('install', e => {
  // 폰에 남은 옛 파일이 아니라 서버의 최신 파일을 받아 저장해요. 파일 하나가 없어도 설치는 계속돼요.
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(FILES.map(f => fetch(new Request(f, { cache: 'reload' })).then(r => { if (r && r.ok) return c.put(f, r); }).catch(() => { })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('bog-coach-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET' || u.origin !== location.origin) return;           // 서버 요청·글꼴은 그대로 통과
  if (u.pathname.indexOf('/preview/') >= 0) return;                        // 검수용 화면(preview/)은 저장하지 않고 늘 새로 받아요 (운영 화면 저장본과 섞이지 않게)
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(r, { ignoreSearch: true });
    const net = fetch(r).then(res => { if (res && res.ok) c.put(hit && r.mode === 'navigate' ? './' : r, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }                               // 저장된 화면을 먼저 보여 줘요
    return (await net) || (await c.match('./', { ignoreSearch: true })) || Response.error();
  }));
});
