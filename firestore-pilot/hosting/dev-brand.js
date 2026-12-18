'use strict';
// 개발용(DEV) 화면 표시: build.sh 로 만든 out-dev 폴더에서 앱 이름만 바꿔요 (원본 화면 코드는 그대로)
//   홈 화면 설치 이름 = TEAM DEV / CLUB DEV  (manifest name·short_name, 아이폰 apple-mobile-web-app-title, 탭 제목)
//   화면 구석에 작은 'DEV · 검수 데이터' 표시 (눌러도 아무 일 없음) → 운영 앱과 헷갈리지 않게
//   사용: node hosting/dev-brand.js hosting/out-dev
const fs = require('fs');
const path = require('path');

const dir = process.argv[2];
if (!dir || !/out-dev\/?$/.test(dir)) { console.error('out-dev 폴더만 바꿀 수 있어요'); process.exit(1); }

const BADGE = `<script>document.addEventListener('DOMContentLoaded',function(){var b=document.createElement('div');b.textContent='DEV · 검수 데이터';b.setAttribute('aria-hidden','true');b.style.cssText='position:fixed;right:8px;bottom:calc(8px + env(safe-area-inset-bottom));z-index:99999;background:#e8590c;color:#fff;font:700 10px/1 system-ui,sans-serif;padding:4px 7px;border-radius:9px;opacity:.85;pointer-events:none';document.body.appendChild(b)})</script>`;

function must(cond, msg) { if (!cond) { console.error('DEV 표시 실패: ' + msg); process.exit(1); } }

function html(file, name) {
  let s = fs.readFileSync(file, 'utf8');
  // 첫 번째 <title> 만 (PC 화면 안의 리포트 문서용 <title> 은 그대로)
  must(/<title>[^<]*<\/title>/.test(s), file + ' 에 제목이 없어요');
  s = s.replace(/<title>[^<]*<\/title>/, '<title>' + name + '</title>' + BADGE);
  s = s.replace(/(<meta name="?apple-mobile-web-app-title"? content=")[^"]*"/g, '$1' + name + '"');
  s = s.replace(/(<meta name="?application-name"? content=")[^"]*"/g, '$1' + name + '"');
  if (!/apple-mobile-web-app-title/.test(s)) s = s.replace('</title>', '</title><meta name="apple-mobile-web-app-title" content="' + name + '">');
  fs.writeFileSync(file, s);
}

function manifest(file, name) {
  const m = JSON.parse(fs.readFileSync(file, 'utf8'));
  m.name = name; m.short_name = name;
  fs.writeFileSync(file, JSON.stringify(m, null, 1));
}

const T = path.join(dir, 'team'), C = path.join(dir, 'club');
['index.html', 'm/index.html', 'pc/index.html'].forEach(f => html(path.join(T, f), 'TEAM DEV'));
['m/manifest.webmanifest', 'pc/manifest.webmanifest'].forEach(f => manifest(path.join(T, f), 'TEAM DEV'));
html(path.join(C, 'index.html'), 'CLUB DEV');
manifest(path.join(C, 'manifest.webmanifest'), 'CLUB DEV');

// 확인: 운영 이름이 설치 이름으로 남아 있으면 멈춰요
const left = [];
[[T, ['index.html', 'm/index.html', 'pc/index.html']], [C, ['index.html']]].forEach(([d, fs_]) => fs_.forEach(f => {
  const s = fs.readFileSync(path.join(d, f), 'utf8');
  const t = (/apple-mobile-web-app-title"? content="([^"]*)"/.exec(s) || [])[1];
  if (t !== 'TEAM DEV' && t !== 'CLUB DEV') left.push(f + ' → ' + t);
}));
must(!left.length, left.join(', '));
console.log('DEV 표시 완료: TEAM DEV · CLUB DEV');
