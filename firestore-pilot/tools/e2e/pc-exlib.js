// [12-21 진우님] 운동사전 개편: PC 왼쪽 목록 35% · 오른쪽 상세 65%, 검색(운동명·영문명·근육명)·전체/즐겨찾기/최근 사용·부위/유형/난이도(기초·초급·중급·고급),
// 강사별 즐겨찾기·최근 사용(pref 문서), 등록·수정·삭제(숨김, 지난 처방·과제 그대로), 영상 = 유튜브 주소만·썸네일 → 누를 때만 플레이어, 영상 없으면 '＋ 영상 연결'만,
// PC 과제 추가 운동사전 고르기 → 자동 입력 → 과제에서 고쳐도 원본 그대로 · 원본 고쳐도 보낸 과제 그대로 → 회원앱 과제 · 모바일 과제 고르기(즐겨찾기·최근·부위·난이도)
// 검색·필터·선택 = 서버 요청 0, 저장 = 요청 1번 · Firestore 추가 읽기 0
//  실행: PROJ=demo-exlib<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-exlib.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT;
let nOk = 0, nBad = 0; const T = (n, c, x) => { c ? nOk++ : nBad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
const api = async (req, pass = 'adminPW1') => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(Object.assign({ as: 'coach', pass }, req)) })).text());
const mapi = async req => JSON.parse(await (await fetch(B + '/api', { method: 'POST', body: JSON.stringify(req) })).text());
const log = async () => JSON.parse(await (await fetch(B + '/log')).text());
const YT = 'https://youtu.be/dQw4w9WgXcQ';
(async () => {
  let seed = null; for (let i = 0; i < 40 && !seed; i++) { seed = JSON.parse(await (await fetch(B + '/seed')).text()); if (!seed) await new Promise(r => setTimeout(r, 500)); }
  const mem = seed.logins[0], cid = mem.clientId;
  const br = await chromium.launch(), errs = [];
  const pg = await br.newPage({ viewport: { width: 1600, height: 1000 } });
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error' && !/ytimg|youtube|ERR_/.test(m.text())) errs.push(m.text()); });
  let apiN = 0; pg.on('request', r => { if (r.url().includes('/api')) apiN++; });
  let ext = []; pg.on('request', r => { if (/youtube|ytimg/.test(r.url())) ext.push(r.url()); });
  await pg.route(/youtube|ytimg/, r => r.fulfill({ status: 200, body: '' }));   // 시험 환경은 바깥 주소가 막혀 있어요: 요청이 언제 나가는지만 봐요
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('#listTbl table.grid tbody tr.click', { timeout: 20000 }); await pg.waitForTimeout(1500);
  await pg.click('#tabs [data-v=lib]'); await pg.waitForSelector('#libItems .exi');
  await log(); apiN = 0;
  // ── 화면 구성
  const L = await pg.$eval('.exl', e => e.getBoundingClientRect().width), R = await pg.$eval('.exd', e => e.getBoundingClientRect().width);
  T('왼쪽 목록 : 오른쪽 상세 ≈ 35 : 65', Math.abs(L / (L + R) - 0.35) < 0.02, Math.round(L / (L + R) * 100));
  T('제목 운동사전 60개 · 오른쪽 위 ＋ 운동 추가', (await pg.textContent('.dsh h2')) === '운동사전' && /60개/.test(await pg.textContent('.dsh .lcnt')) && /운동 추가/.test(await pg.textContent('.dsh .btn.primary')));
  T('예전 안내 문구 없음', !(await pg.evaluate(() => /권장 최소량은 어떤|예시는 제가 임의로|시연 영상 연결 \d/.test(document.getElementById('main').innerText))));
  T('탭 전체 60 / 즐겨찾기 / 최근 사용', (await pg.$$eval('.exl .extabs button', b => b.map(x => x.textContent.trim()))).join('|') === '전체 60|즐겨찾기|최근 사용');
  T('필터 부위·유형·난이도(기초·초급·중급·고급)', (await pg.$$eval('#libLv option', o => o.map(x => x.textContent))).join() === '난이도,기초,초급,중급,고급' && await pg.isVisible('#libPart') && await pg.isVisible('#libKind'));
  const sc = await pg.$eval('#libItems', e => [e.scrollHeight > e.clientHeight, document.documentElement.scrollHeight <= innerHeight + 2]);
  T('목록만 따로 스크롤 (페이지는 안 늘어남)', sc[0] && sc[1], sc);
  const sel0 = await pg.$eval('.exi.on', e => [e.querySelector('.nm').textContent, getComputedStyle(e).backgroundColor]);
  T('선택한 운동 연한 노란색', sel0[1] === 'rgb(255, 246, 213)', sel0);
  // ── 검색 (영문명·근육명·한글)
  await pg.fill('#libQ', 'dead'); await pg.waitForTimeout(100);
  const dd = await pg.$$eval('#libItems .nm', n => n.map(x => x.textContent));
  T('영문명 검색 dead → 데드버그·싱글레그 RDL(Deadlift)', dd.sort().join() === '데드버그,싱글레그 RDL', dd);
  T('검색 중 입력칸 포커스 유지', await pg.evaluate(() => document.activeElement.id === 'libQ'));
  await pg.fill('#libQ', '중둔근'); await pg.waitForTimeout(100);
  const mus = await pg.$$eval('#libItems .nm', n => n.length);
  T('근육명 검색 중둔근 ' + mus + '개', mus >= 4);
  await pg.fill('#libQ', '폼롤러'); await pg.waitForTimeout(100);
  T('한글 검색 폼롤러 5개', (await pg.$$eval('#libItems .nm', n => n.length)) === 5);
  await pg.fill('#libQ', '');
  await pg.selectOption('#libPart', '목·눈'); await pg.waitForTimeout(100);
  const pt = await pg.$$eval('#libItems .exn > span', n => n.map(x => x.textContent));
  T('부위 필터 목·눈 ' + pt.length + '개', pt.length > 3 && pt.every(t => t.startsWith('목 · 눈')));
  await pg.selectOption('#libKind', '스트레칭·가동성'); await pg.waitForTimeout(100);
  T('부위+유형 함께', (await pg.$$eval('#libItems .exn > span', n => n.map(x => x.textContent))).every(t => t === '목 · 눈 · 스트레칭 · 가동성'));
  await pg.selectOption('#libPart', '전체'); await pg.selectOption('#libKind', '전체');
  await pg.selectOption('#libLv', '기초'); await pg.waitForTimeout(100);
  const nB = await pg.$$eval('#libItems .exi', n => n.length);
  T('난이도 기초 = 예전 기초 표시 운동 ' + nB + '개 (다시 나누지 않음)', nB === await pg.evaluate(() => BASE_EX.filter(e => e.basic).length));
  await pg.selectOption('#libLv', '중급'); await pg.waitForTimeout(100);
  T('나머지는 미지정 (중급 0)', /맞는 운동이 없어요/.test(await pg.textContent('#libItems')));
  await pg.selectOption('#libLv', '전체'); await pg.waitForTimeout(100);
  // 상세 선택
  await pg.click('.exi[data-id="b:심부 코어|데드버그"]'); await pg.waitForTimeout(150);
  const det = await pg.evaluate(() => ({ h: document.querySelector('.exdt h3').innerText.trim(), en: document.querySelector('.exen').textContent, tags: [...document.querySelectorAll('.extags span')].map(x => x.textContent), mus: document.querySelector('.exmus').innerText, dose: [...document.querySelectorAll('.exdose > div')].map(x => x.innerText.replace(/\n/g, ':')), steps: document.querySelectorAll('.exsteps li').length, warn: !!document.querySelector('.exwarn'), why: /운동 목적 및 기대 효과/.test(document.querySelector('.exd').innerText), pg2: [...document.querySelectorAll('.expg dt')].map(x => x.textContent).join(), chk: (document.querySelector('.exchk') || {}).innerText, order: [...document.querySelectorAll('.exd .exsec h4, .exd .exmus b, .exd .exchk b, .exd .exwarn b')].map(x => x.textContent.replace('ⓘ', '').trim()), help: !!document.querySelector('.exhelp') }));
  T('상세 순서: 주요 부위 및 근육 → 권장 운동량 → 운동 목적 및 기대 효과 → 수행 방법 → 체크 포인트 → 주의사항', det.order.join('>') === '주요 부위 및 근육>권장 운동량>운동 목적 및 기대 효과>수행 방법>체크 포인트>주의사항', det.order);
  T('운동 목적·기대 효과 따로 표시 · 체크 포인트(연한 그린)', det.pg2 === '운동 목적,기대 효과' && /체크 포인트\s*배 깊은 곳이 단단해지는 느낌/.test(det.chk) && await pg.$eval('.exchk', e => getComputedStyle(e).backgroundColor) === 'rgb(233, 245, 236)', [det.pg2, det.chk]);
  T('권장 운동량 ⓘ: 기본 숨김 → 누르면 예전 기준 안내 그대로', !det.help && await (async () => { await pg.click('.exinfo'); const t = await pg.textContent('.exhelp'); await pg.click('.exinfo'); return /일반 운동처방 지침\(근력은 8~12회, 청소년은 6~15회, 정적 스트레칭은 30초 유지\)/.test(t) && /버티기/.test(t) && !(await pg.$('.exhelp')); })());
  T('상세: 한글·영문명·부위·유형·근육·세트/횟수·목적·수행 방법·주의사항', det.h === '데드버그' && det.en === 'Dead Bug' && det.tags.join() === '허리 · 코어,근력 · 안정화' && /심부 코어/.test(det.mus) && det.dose.join() === '세트:3세트,횟수:좌우 번갈아 10회씩' && det.steps === 3 && det.warn && det.why, det);
  T('영상 없음 → 영상 영역 없이 ＋ 영상 연결 버튼만', !(await pg.$('.exd .exvid')) && (await pg.textContent('.exd .exnov')).trim() === '＋ 영상 연결');
  const sel1 = await pg.$eval('.exi.on .nm', e => e.textContent);
  T('누른 운동이 선택(노란색)', sel1 === '데드버그');
  T('검색·필터·선택 동안 서버 요청 0', apiN === 0, apiN);
  // ── 즐겨찾기 (강사별, 서버 저장 1번)
  apiN = 0; await log();
  await pg.click('.exi[data-id="b:심부 코어|데드버그"] .exstar'); await pg.waitForTimeout(800);
  await pg.click('.exi[data-id="b:대둔근|글루트 브릿지"] .exstar'); await pg.waitForTimeout(800);
  let L1 = await log();
  T('즐겨찾기 2번 = 저장 요청 2번 · 읽기는 다른 저장과 같은 기본값(3)', apiN === 2 && L1.every(x => x.op === 'batch' && x.reads <= 3), L1.map(x => x.reads));
  await pg.click('.exl .extabs [data-v=fav]'); await pg.waitForTimeout(100);
  T('즐겨찾기 탭 = 2개', (await pg.$$eval('#libItems .nm', n => n.map(x => x.textContent))).sort().join() === '글루트 브릿지,데드버그');
  const st = await api({ op: 'tall', full: true }, 'step1PW1');
  T('강사별: 다른 강사 즐겨찾기는 비어 있음', !(st.all.data.exercises || []).some(e => e._id === 'pref_step1'));
  await pg.click('.exl .extabs [data-v=all]');
  // ── 영상 연결 (주소만) → 썸네일 → 재생 눌러야 플레이어
  await pg.click('.exd [data-act=vidEdit]'); await pg.fill('.exd input[data-d="vid.url"]', YT); ext = [];
  await pg.click('.exd [data-act=vidSave]'); await pg.waitForTimeout(800);
  T('영상 연결 → 썸네일만 (플레이어 없음)', await pg.$eval('.exd .exvid.thumb img', i => i.getAttribute('src')) === 'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg' && !(await pg.$('.exd iframe')) && !ext.some(u => /youtube/.test(u)));
  T('목록에 영상 아이콘', await pg.$eval('.exi[data-id="b:심부 코어|데드버그"] .exv', e => e.classList.contains('on')));
  await pg.click('.exd .exvid.thumb'); await pg.waitForTimeout(300);
  T('재생 누르면 유튜브 플레이어', /youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?autoplay=1/.test(await pg.$eval('.exd iframe', f => f.src)));
  if (SHOT) await pg.screenshot({ path: SHOT + '/1-운동사전-상세.png' });
  const vd = (await api({ op: 'tall', full: true })).all.data.exercises.find(e => e.vidFor === '심부 코어|데드버그');
  T('저장은 유튜브 주소만 (영상 파일 없음)', vd && vd.video === YT && Object.keys(vd).sort().join() === '_id,vidFor,video', vd);
  // ── 수정 (기본 운동 → baseOf 문서, 난이도 초급·휴식 30초)
  await pg.click('.exd [data-act=exEdit]'); await pg.waitForSelector('.exform');
  await pg.selectOption('.exform select[data-d="ex.lv"]', '초급'); await pg.fill('.exform input[data-d="ex.rest"]', '30초');
  await pg.fill('.exform input[data-d="ex.kw"]', '코어안정 허리통증');
  await pg.click('[data-act=exSave]'); await pg.waitForTimeout(800);
  const det2 = await pg.evaluate(() => ({ tags: [...document.querySelectorAll('.extags span')].map(x => x.textContent + '/' + x.className), dose: [...document.querySelectorAll('.exdose > div')].map(x => x.innerText.replace(/\n/g, ':')), vid: !!document.querySelector('.exd .exvid'), n: getEx().length, listLv: document.querySelector('.exi.on .lvb') && document.querySelector('.exi.on .lvb').textContent }));
  T('수정 → 난이도 초급 배지(연한 블루)·휴식 30초·영상 유지·목록 60개 그대로', det2.tags[2] === '초급/lvb lv2' && det2.dose.join() === '세트:3세트,횟수:좌우 번갈아 10회씩,휴식:30초' && det2.vid && det2.n === 60 && det2.listLv === '초급', det2);
  const lvc = await pg.evaluate(() => { const o = {}; ['lv1', 'lv2', 'lv3', 'lv4'].forEach(c => { const s = document.createElement('span'); s.className = 'lvb ' + c; document.body.appendChild(s); o[c] = getComputedStyle(s).backgroundColor; s.remove(); }); return o; });
  T('배지 색 기초 그린·초급 블루·중급 오렌지·고급 퍼플 (파스텔)', lvc.lv1 === 'rgb(227, 243, 232)' && lvc.lv2 === 'rgb(227, 238, 251)' && lvc.lv3 === 'rgb(253, 235, 217)' && lvc.lv4 === 'rgb(238, 230, 248)', lvc);
  await pg.fill('#libQ', '허리통증'); await pg.waitForTimeout(100);
  T('검색 키워드로도 찾음', (await pg.$$eval('#libItems .nm', n => n.map(x => x.textContent))).join() === '데드버그'); await pg.fill('#libQ', '');
  const ov = (await api({ op: 'tall', full: true })).all.data.exercises.find(e => e.baseOf === '심부 코어|데드버그');
  T('기본 운동 데이터는 그대로, 고친 내용은 따로 (baseOf)', ov && ov.lv === '초급' && ov.rest === '30초' && ov.video === YT && await pg.evaluate(() => BASE_EX.find(e => e.name === '데드버그').how) === ov.how);
  T('즐겨찾기 유지 (고쳐도 같은 운동)', await pg.$eval('.exd .exstar.big', b => b.classList.contains('on')));
  // ── PC 과제: 운동사전 고르기 → 자동 입력 → 고쳐서 저장
  await pg.evaluate(id => openClient(id, 'task'), cid); await pg.waitForSelector('#tlItems'); apiN = 0;
  await pg.click('.tltabs [data-v=fav]'); await pg.waitForTimeout(100);
  T('과제: 즐겨찾기 탭 2개', (await pg.$$eval('#tlItems .nm', n => n.map(x => x.textContent))).sort().join() === '글루트 브릿지,데드버그');
  await pg.click('.tltabs [data-v=all]'); await pg.selectOption('#tlPart', '허리·코어'); await pg.selectOption('#tlLv', '초급'); await pg.waitForTimeout(100);
  T('과제: 부위·난이도 필터', (await pg.$$eval('#tlItems .nm', n => n.map(x => x.textContent))).join() === '데드버그');
  await pg.selectOption('#tlLv', '전체'); await pg.fill('#tlQ', '데드'); await pg.waitForTimeout(100);
  T('과제: 검색 · 서버 요청 0', (await pg.$$eval('#tlItems .nm', n => n.map(x => x.textContent))).join() === '데드버그' && apiN === 0, apiN);
  await pg.click('#tlItems [data-act=tlPick]'); await pg.waitForTimeout(200);
  const tf = await pg.evaluate(() => Object.assign({}, drafts.task));
  T('선택 → 이름·수행 방법·영상·권장 운동량·느낌·주의사항 자동 입력', tf.name === '데드버그' && tf.how.split(' / ').length === 3 && tf.video === YT && tf.dose === '좌우 번갈아 10회씩' && +tf.sets === 3 && tf.feel && tf.stop, tf);
  if (SHOT) await pg.screenshot({ path: SHOT + '/2-과제-운동사전-고르기.png', fullPage: true });
  await pg.fill('textarea[data-d="task.how"]', tf.how + ' / 회원 맞춤: 무릎 굽혀서'); await pg.fill('input[data-d="task.stop"]', '허리 아프면 바로 멈춰요');
  await log(); apiN = 0;
  await pg.click('[data-act=taskSave]'); await pg.waitForTimeout(1200);
  const L2 = await log();
  T('과제 저장 = 요청 1번(과제 + 최근 사용 함께) · 읽기 = 과제만 저장할 때와 같음(5)', apiN === 1 && L2.length === 1 && L2[0].reads <= 5, L2.map(x => x.reads));
  let A = (await api({ op: 'tall', full: true })).all.data;
  const task = A.tasks.filter(x => x.clientId === cid && x.name === '데드버그').pop();
  T('과제 = 회원 맞춤 수정본', task && /회원 맞춤: 무릎 굽혀서$/.test(task.how) && task.stop === '허리 아프면 바로 멈춰요' && task.video === YT && task.dose === '좌우 번갈아 10회씩');
  const ov2 = A.exercises.find(e => e.baseOf === '심부 코어|데드버그');
  T('운동사전 원본은 그대로', ov2.how === ov.how && ov2.stop === ov.stop);
  T('최근 사용에 기록 (내 pref)', (A.exercises.find(e => e._id === 'pref_admin') || {}).recent[0] === 'b:심부 코어|데드버그');
  // 원본 수정 → 보낸 과제 그대로
  await pg.click('#tabs [data-v=lib]'); await pg.waitForSelector('.exd'); await pg.click('.exd [data-act=exEdit]'); await pg.waitForSelector('.exform');
  await pg.fill('.exform input[data-d="ex.stop"]', '원본 주의사항 바꿈'); await pg.click('[data-act=exSave]'); await pg.waitForTimeout(800);
  A = (await api({ op: 'tall', full: true })).all.data;
  T('운동사전 원본을 고쳐도 보낸 과제 그대로', A.tasks.find(x => x._id === task._id).stop === '허리 아프면 바로 멈춰요');
  await pg.click('.exl .extabs [data-v=recent]'); await pg.waitForTimeout(100);
  T('최근 사용 탭 = 데드버그', (await pg.$$eval('#libItems .nm', n => n.map(x => x.textContent))).join() === '데드버그');
  await pg.click('.exl .extabs [data-v=all]');
  // 회원앱
  const lg = await mapi({ op: 'login', memberNo: mem.memberNo, pw: mem.pw }), V = await mapi({ op: 'view', token: lg.session });
  const mt = (V.tasks || []).find(x => x.name === '데드버그');
  T('회원앱 과제 = 회원 맞춤 수정본 (영상·수행 방법·주의사항)', mt && mt.how === task.how && mt.video === YT && mt.stop === '허리 아프면 바로 멈춰요', mt && { how: mt.how, stop: mt.stop });
  // ── 추가 → 처방 연결 → 삭제(숨김): 지난 처방 그대로
  await pg.click('[data-act=exNew]'); await pg.waitForSelector('.exform');
  await pg.fill('.exform input[data-d="ex.name"]', '시험 스쿼트'); await pg.fill('.exform input[data-d="ex.en"]', 'Test Squat'); await pg.fill('.exform input[data-d="ex.muscle"]', '대퇴사두근');
  await pg.selectOption('.exform select[data-d="ex.lv"]', '고급'); await pg.fill('.exform textarea[data-d="ex.how"]', '서요\n앉아요\n일어나요');
  await pg.click('[data-act=exSave]'); await pg.waitForTimeout(800);
  T('운동 추가 → 61개 · 상세 표시 · 고급(퍼플)', /61개/.test(await pg.textContent('.dsh .lcnt')) && (await pg.textContent('.exdt h3')).trim() === '시험 스쿼트' && await pg.$eval('.extags .lvb', b => b.className) === 'lvb lv4' && (await pg.$$('.exsteps li')).length === 3);
  await api({ op: 'batch', ops: [{ op: 'put', col: 'rx', id: 'rxT1', data: { clientId: cid, order: 1, muscle: '대퇴사두근', exercise: '시험 스쿼트', sets: 3, reps: '10회' } }] });
  await pg.evaluate(async () => { applyAll(await rpc({ op: 'all' })); renderAll(); });
  await pg.click('.exd [data-act=exEdit]'); await pg.click('[data-act=exDelAsk]');
  T('삭제 확인 안내 (지난 기록 그대로)', /지난 과제·처방 기록은 그대로/.test(await pg.textContent('.exfbar')));
  await pg.click('[data-act=exDelYes]'); await pg.waitForTimeout(800);
  A = (await api({ op: 'tall', full: true })).all.data;
  const gone = A.exercises.find(e => e.name === '시험 스쿼트');
  T('삭제 = 숨김 (문서 남음) · 목록 60개', gone && gone.hidden === true && gone.delBy === 'admin' && /60개/.test(await pg.textContent('.dsh .lcnt')));
  const rxOk = await pg.evaluate(c => { const r = D.rx.find(x => x._id === 'rxT1'); const it = rxItems({ _id: c, name: 'x' }).items.find(x => x.name === '시험 스쿼트'); return [rxErr(r), it && it.steps.length]; }, cid);
  T('삭제한 운동의 지난 처방: 오류 없음·수행 방법 그대로', rxOk[0] === '' && rxOk[1] === 3, rxOk);
  // 기본 운동 삭제 → 숨김 문서, 기본 데이터 그대로
  await pg.click('.exi[data-id="b:눈 피로|눈 8자 그리기"]'); await pg.click('.exd [data-act=exEdit]'); await pg.click('[data-act=exDelAsk]'); await pg.click('[data-act=exDelYes]'); await pg.waitForTimeout(800);
  T('기본 운동 삭제 → 59개 (baseOf 숨김 문서)', /59개/.test(await pg.textContent('.dsh .lcnt')) && (await api({ op: 'tall', full: true })).all.data.exercises.some(e => e.baseOf === '눈 피로|눈 8자 그리기' && e.hidden));
  // 강사 화면: 같은 운동사전, 내 즐겨찾기는 따로
  const p2 = await br.newPage({ viewport: { width: 1280, height: 860 } }); p2.on('pageerror', e => errs.push('step1 ' + e.message));
  await p2.goto(B + '/pc/index.html'); await p2.fill('#pw', 'step1PW1'); await p2.click('[data-act=login]'); await p2.waitForSelector('#tabs [data-v=lib]', { timeout: 20000 }); await p2.waitForTimeout(1200);
  await p2.click('#tabs [data-v=lib]'); await p2.waitForSelector('#libItems .exi');
  T('강사 화면: 59개 · 즐겨찾기 따로(0)', /59개/.test(await p2.textContent('.dsh .lcnt')) && (await p2.textContent('.exl .extabs [data-v=fav]')).trim() === '즐겨찾기');
  await p2.click('.exi[data-id="b:대둔근|글루트 브릿지"] .exstar'); await p2.waitForTimeout(800);
  A = (await api({ op: 'tall', full: true })).all.data;
  T('강사 즐겨찾기 = 강사 문서 (대표 것 그대로)', (A.exercises.find(e => e._id === 'pref_step1') || {}).fav.join() === 'b:대둔근|글루트 브릿지' && A.exercises.find(e => e._id === 'pref_admin').fav.length === 2);
  // 1024 미만: 위아래
  await pg.setViewportSize({ width: 820, height: 1100 }); await pg.waitForTimeout(200);
  const nar = await pg.evaluate(() => { const a = document.querySelector('.exl').getBoundingClientRect(), b = document.querySelector('.exd').getBoundingClientRect(); return [a.bottom <= b.top + 1, document.documentElement.scrollWidth <= innerWidth]; });
  T('820: 목록 위 · 상세 아래 · 가로 넘침 없음', nar[0] && nar[1], nar);
  // ── 모바일 과제 고르기
  const m = await br.newPage({ viewport: { width: 393, height: 852 } }); m.on('pageerror', e => errs.push('m ' + e.message)); m.on('dialog', d => d.accept());
  await m.goto(B + '/m/index.html'); await m.fill('#teamPw', 'adminPW1'); await m.click('#loginForm button');
  await m.waitForFunction(() => window.TEAM && TEAM.lastAll, null, { timeout: 20000 }); await m.waitForTimeout(500);
  T('모바일: 운동사전 메뉴 없음', !(await m.evaluate(() => /운동사전/.test(document.querySelector('nav') ? document.querySelector('nav').innerText : ''))));
  await m.evaluate(id => { const i = people.findIndex(p => p && p._id === id); init(i); t = 4; day = D; idx = -1; edit = 'a'; push('write', i); }, cid);
  await m.waitForSelector('form input[name=name]'); await m.click('form input[name=name]'); await m.waitForTimeout(300);
  const mn = await m.evaluate(() => ({ n: document.querySelectorAll('#exLib button[data-ex]').length, tabs: [...document.querySelectorAll('#exLib [data-extab]')].map(b => b.textContent).join(), del: [...document.querySelectorAll('#exLib button[data-ex]')].some(b => /시험 스쿼트|눈 8자/.test(b.textContent)), lv: !!document.querySelector('#exLib .lvb.lv2') }));
  T('모바일 목록 59개 (삭제한 운동 빠짐) · 전체/즐겨찾기/최근 사용 · 난이도 배지', mn.n === 59 && mn.tabs === '전체,즐겨찾기,최근 사용' && !mn.del && mn.lv, mn);
  await m.click('#exLib [data-extab=fav]'); await m.waitForTimeout(150);
  T('모바일 즐겨찾기 = PC 와 같음', (await m.$$eval('#exLib button[data-ex]', b => b.map(x => x.textContent.replace(/★|기초|초급/g, '').split(/[가-힣]+ ·/)[0]))).length === 2);
  await m.click('#exLib [data-extab=recent]'); await m.waitForTimeout(150);
  T('모바일 최근 사용 = 데드버그', /데드버그/.test(await m.$eval('#exLib button[data-ex]', b => b.textContent)) && (await m.$$('#exLib button[data-ex]')).length === 1);
  await m.click('#exLib [data-extab=all]'); await m.selectOption('#exLib select[data-exf=part]', '엉덩이·고관절'); await m.selectOption('#exLib select[data-exf=lv]', '기초'); await m.waitForTimeout(150);
  const mf = await m.$$eval('#exLib button[data-ex] small', s => s.map(x => x.textContent));
  T('모바일 부위·난이도 필터 ' + mf.length + '개', mf.length >= 2 && mf.every(t => t.startsWith('엉덩이·고관절')));
  await m.selectOption('#exLib select[data-exf=part]', ''); await m.selectOption('#exLib select[data-exf=lv]', '');
  await m.fill('form input[name=name]', '클램'); await m.waitForTimeout(150);
  if (SHOT) await m.screenshot({ path: SHOT + '/3-모바일-과제-고르기.png' });
  await m.locator('#exLib button[data-ex]', { hasText: '클램쉘' }).first().click(); await m.waitForTimeout(200);
  const mg = await m.evaluate(() => { const f = document.querySelector('form'); return { name: f.elements.name.value, note: f.elements.note.value.split('\n').length, reps: f.elements.reps.value, sets: f.elements.sets.value }; });
  T('모바일 선택 → 자동 입력', mg.name === '클램쉘' && mg.note === 3 && mg.reps === '좌우 각 10회 (2초 멈춤)' && mg.sets === '3', mg);
  await m.evaluate(() => document.querySelector('form button.btn, form button:not([type=button])').click()); await m.waitForTimeout(1500);
  A = (await api({ op: 'tall', full: true })).all.data;
  T('모바일 과제 저장 → 최근 사용 맨 앞 클램쉘 (PC 같은 문서)', A.tasks.some(x => x.clientId === cid && x.name === '클램쉘') && A.exercises.find(e => e._id === 'pref_admin').recent.slice(0, 2).join() === 'b:중둔근|클램쉘,b:심부 코어|데드버그');
  T('화면 오류 없음', !errs.length, errs);
  console.log(`\n${nOk} OK / ${nBad} FAIL`); if (nBad) process.exitCode = 1;
  await br.close();
})().catch(e => { console.error('FAIL', e); process.exit(1); });
