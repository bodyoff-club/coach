/* [TEAM 테스트용 Code.gs] 운영 Code.gs(2026-12-14 기능검사·리포트 발행 분리)와 같은 코드에 비밀번호·주소만 테스트 값으로 바꾸고 [TEAM] 2줄을 더한 사본이에요. 운영에 붙여넣지 마세요. */
/**
 * 바디오프짐 코치 관리 대시보드 — 구글 Apps Script 웹앱
 * 데이터는 이 파일이 들어 있는 구글 시트에 저장돼요 (탭 하나가 데이터 종류 하나).
 *
 * ★ 처음 한 번만 하세요
 *  1) 아래 SLOTS 의 admin 비밀번호를 나만의 비밀번호로 바꾸기 (4자 이상). 직원이 있으면 staff1·step1~5 도 정하기
 *  2) 위쪽 함수 선택 칸에서 setup 선택 → ▶ 실행 → 권한 승인
 *  3) 배포 → 새 배포 → 유형: 웹 앱 → 실행: 나 / 액세스: 모든 사용자 → 배포 → 웹 앱 URL 복사
 * 코드를 고친 뒤에는 배포 → 배포 관리 → 연필 → 버전: 새 버전 → 배포 (URL은 그대로예요)
 *
 * 고객용 과제 페이지: 웹앱 주소 뒤에 ?k=고객코드 가 붙은 링크예요. 코치 화면 → 고객 → "과제" 탭에서 만들어요.
 */

/* ───────── 로그인 슬롯 (직원이 바뀌어도 이름 대신 고정 코드로 관리해요) ─ 비밀번호·사용 여부·이름은 여기 한 곳만 고치세요 ─────────
   admin  : 최종 관리자. 모든 회원을 보고, 회원을 다른 슬롯으로 옮기거나 설정을 바꿀 수 있어요.
   staff1(체험PT)·step1·staff2·step3~5(스탭 1~5) : 직원. 본인 슬롯에 배정된 회원의 데이터만 서버가 내려줘요. 다른 직원의 회원·설정은 볼 수도 바꿀 수도 없어요.
   pass : 비밀번호. 4자 이상(숫자·영문 모두 가능, 6자 이상 권장). 비워 두면 그 슬롯으로 로그인할 수는 없지만, on 이 true 면 관리자 화면에 탭은 보여서 회원을 미리 옮겨 둘 수 있어요.
   on   : true = 사용(탭 보임), false = 사용 안 함(비밀번호가 적혀 있어도 로그인할 수 없고 탭도 숨겨져요).
   name : 화면에 보이는 이름.
   ★ 퇴사·교체: 그 슬롯의 pass 를 바꾸거나 on 을 false 로 → 저장 → 배포 → 배포 관리 → 연필 → 새 버전 → 배포.
     배포가 끝나면 그 직원 폰은 화면이 남아 있어도 다음 요청부터 데이터를 받지 못하고 로그인 화면으로 돌아가요.
   ★ 슬롯끼리 비밀번호가 같으면 앞쪽 슬롯(SLOT_ORDER 순서)만 쓸 수 있어요. 서로 다르게 정해 주세요. */
const SLOTS = {   // [TEAM 테스트] 운영 비밀번호와 다른 테스트 전용 비밀번호예요
  admin: { name: '테스트 대표', pass: '여기에-비밀번호-입력', on: true },
  staff1: { name: '체험PT', pass: '여기에-비밀번호-입력', on: true },
  step1: { name: '스탭 1', pass: '여기에-비밀번호-입력', on: true },
  staff2: { name: '스탭 2', pass: '여기에-비밀번호-입력', on: true },
  step3: { name: '스탭 3', pass: '여기에-비밀번호-입력', on: true }
};
const SLOT_ORDER = ['admin', 'staff1', 'step1', 'staff2', 'step3'];   // 관리자 화면의 탭 순서이기도 해요
// 고객 링크 앞부분(웹 앱 주소). 여기에 적어 두면 모든 고객 링크가 이 주소로 만들어져요. 비워 두면 자동으로 알아내요.
const FIXED_APP_URL = '';   // [TEAM 테스트] 비워 두면 이 테스트 배포 주소를 써요

// 회원 앱 주소 (GitHub Pages 등 정적 호스팅). 적어 두면 코치 화면의 회원 안내 글이 이 주소로 만들어져요.
// 예: 'https://내아이디.github.io/bodyoff-today/'   (끝에 / 포함)
// 코치 대시보드 주소 (GitHub Pages). exec 주소를 열면 이 주소로 안내해요.
const COACH_SITE = 'https://bodyoff-team--test-ut999soc.web.app/';   // [TEAM 테스트] bodyoff-team test 채널 주소 (예: https://bodyoff-team--test-xxxx.web.app/)
const COACH_SITE_BACKUP = '';   // [TEAM] Firebase 장애 시 예비 주소 (Firebase 의 다른 사이트·채널). 비워 두면 버튼이 안 보여요
const CUSTOMER_SITE = 'https://bodyoff-club--test-8abr7cqd.web.app/';   // [TEAM 테스트] bodyoff-club test 채널 주소 (예: https://bodyoff-club--test-xxxx.web.app/) — 회원 안내문에 들어가요
const SESSION_DAYS = 90;       // 한 번 로그인하면 이 기간 동안 자동 로그인(마지막 접속 후 30일마다 갱신돼요)
const LOGIN_MAX_FAILS = 5;     // 같은 회원번호로 이만큼 틀리면
const LOGIN_LOCK_SEC = 600;    // 이 시간(초) 동안 로그인을 막아요 (코치가 바로 풀 수도 있어요)

/* ───────── 앱 푸시(웹 푸시) 설정 — 알림 문구와 발송 설정은 모두 여기 한 곳에서 바꿔요 ─────────
   문구에 쓸 수 있는 자리표시: {name} 회원 이름 · {count} 오늘 과제 수 · {list} 오늘 과제 목록 · {n} (more 에서) 남은 과제 수
   알림을 누르면 회원 앱이 열려요 (링크는 넣지 않아요).
   ★ 처음 한 번: ① subject 를 내 이메일로 바꾸기 ② 함수 pushSetup 실행(VAPID 키 생성) ③ 저장 → 새 버전 배포. 자세한 순서는 README_푸시.txt */
const PUSH = {
  on: false,                                   // [TEAM 테스트] 꺼 둠. false 로 두면 푸시 기능 전체가 꺼져요 (회원 앱에도 알림 버튼이 안 보여요)
  subject: 'mailto:test@example.com',        // ★ 내 이메일로 바꾸세요 (푸시 서비스에 알리는 발신자 연락처. 'mailto:내이메일' 또는 'https://내사이트' 형식)
  title: '{name}님, 오늘의 과제예요',           // 알림 제목
  body: '{list}',                             // 알림 본문. {list} = 오늘 과제 이름들
  listSep: ' · ',                             // 과제 이름 사이 구분
  maxItems: 3,                                // 본문에 이름을 보여줄 최대 개수
  more: ' 외 {n}개',                           // maxItems 를 넘을 때 뒤에 붙는 말
  showAmount: false,                          // true 면 과제 이름 뒤에 분량(예: 2세트 × 10회)도 붙여요
  sendRest: false,                            // true 면 오늘 과제가 없는 회원에게도 아래 쉬는 날 문구를 보내요
  restTitle: '{name}님, 오늘은 쉬는 날이에요',
  restBody: '푹 쉬세요.',
  ttl: 6 * 3600,                              // 폰이 꺼져 있을 때 푸시 서비스가 기다려 주는 시간(초)
  perMember: 5                                // 회원 한 명이 알림을 켤 수 있는 기기 수
};

const APP_TITLE = '코치 관리 대시보드';
const COLS = ['clients', 'checkins', 'pains', 'rx', 'exercises', 'snapshots', 'assessments', 'notes', 'tasks', 'tlogs', 'msgs', 'selfpain', 'training', 'results', 'reports', 'apub', 'creds', 'pushsubs', 'settings', 'comps'];   // comps = [12-22] 선수 시합 (전용 요청 tcomp 로만 저장) · apub = 회원 앱에 발행한 기능검사 (검사별 발행본)
const COACH_COLS = COLS.filter(function (x) { return x !== 'creds' && x !== 'pushsubs' && x !== 'comps'; });   // creds(로그인 정보)·pushsubs(알림 등록)는 코치 화면이 직접 쓰지 못해요. 전용 호출(cred·push)로만 바뀌어요
const TZ = 'Asia/Seoul';        // 날짜 기준(오늘)을 한국 시간으로
const CUSTOMER_BACKFILL = 2;   // 고객이 오늘 포함 며칠 전까지 체크할 수 있는지 (오늘·어제·그제)
const MAX_FAILS = 20;          // 10분 안에 비밀번호를 이만큼 틀리면 잠시 막아요
const MAX_FAILS_6H = 100;      // 6시간 안에 이만큼 틀리면 더 오래 막아요(짧은 비밀번호를 계속 대입하는 시도를 늦춰요)
const MAX_JSON = 45000;        // 시트 한 칸 한도(5만 자) 안쪽으로

/* 화면 코드는 파일 안의 보관함(<script type="text/plain" id="appsrc">)에 들어 있어요.
   구글이 페이지를 전달하면서 코드를 건드리는 일을 피하려고, 페이지에서는 빼고 서버 호출로 따로 보내요. */
const BUILD_ = '[TEAM 테스트] 2026-12-16 2차 (속도·복수 수강권)';   // 점검용: ?ping=1 에서 보이면 이 코드가 배포된 거예요
const APP_BLOCK_ = /<script type="text\/plain" id="appsrc">([\s\S]*?)<\/script>/;
function appSource(which) {
  const raw = HtmlService.createHtmlOutputFromFile(which === 'Customer' ? 'Customer' : 'Index').getContent();
  const m = raw.match(APP_BLOCK_);
  if (!m) throw new Error('화면 코드를 찾지 못했어요. Index.html / Customer.html 내용이 끝까지 붙여졌는지 확인해 주세요.');
  return m[1];
}
function doGet(e) {
  try {
    const p = (e && e.parameter) || {};
    if (p.ping && p.ping !== 'c') {   // 점검용: 주소 뒤에 ?ping=1 을 붙이면 글자만 보여요 (비밀번호는 보이지 않아요)
      const sz = function (n) { try { const h = HtmlService.createHtmlOutputFromFile(n).getContent(); const m = h.match(APP_BLOCK_); return n + ' ' + h.length + '자(화면 코드 ' + (m ? m[1].length : '없음') + ')'; } catch (x) { return n + ' 없음'; } };
      return ContentService.createTextOutput('코드 버전 ' + BUILD_ + ' · 서버 정상 · 관리자 비밀번호: ' + (passOk_() ? '설정됨' : '아직(Code.gs 맨 위 SLOTS 의 admin 비밀번호를 바꿔 주세요)') + ' · 사용 중인 로그인 슬롯: ' + SLOT_ORDER.filter(slotActive_).length + '개 · 앱 푸시: ' + (pushReady_() ? '준비됨' + (pushWhy_() === 'SUBJECT' ? '(단, PUSH.subject 가 예시 이메일)' : '') : '꺼짐(' + pushWhy_() + ')') + ' · 화면 파일: ' + sz('Index') + ', ' + sz('Customer'));
    }
    if (p.ping === 'c') {   // 점검용: 고객 화면을 만드는 단계를 하나씩 확인해서 글자로 보여줘요
      const steps = [];
      try {
        const tt = HtmlService.createTemplateFromFile('Customer'); steps.push('템플릿 읽기 OK');
        tt.token = 'test'; const ev = tt.evaluate(); steps.push('템플릿 계산 OK');
        const ct = ev.getContent(); steps.push('내용 가져오기 OK(' + ct.length + '자)');
        const stripped = ct.replace(APP_BLOCK_, ''); steps.push('화면 코드 분리 OK(' + stripped.length + '자, 코드 ' + (ct.length - stripped.length) + '자 분리)');
        HtmlService.createHtmlOutput(stripped).setTitle('x').addMetaTag('viewport', 'width=device-width, initial-scale=1'); steps.push('화면 만들기 OK');
      } catch (x) { steps.push('실패: ' + (x && x.message ? x.message : x)); }
      return ContentService.createTextOutput('코드 버전 ' + BUILD_ + ' · 고객 화면 점검 · ' + steps.join(' → '));
    }
    const kv = p.k || p.c;   // 'c' 라는 이름은 구글이 막는 경우가 있어서 k 를 써요
    const c = kv ? String(kv).replace(/[^A-Za-z0-9]/g, '').slice(0, 80) : '';
    if (c) {                                   // 고객 전용 링크 → 오늘의 과제 화면
      const t = HtmlService.createTemplateFromFile('Customer');
      t.token = c;
      return HtmlService.createHtmlOutput(t.evaluate().getContent().replace(APP_BLOCK_, ''))
        .setTitle('오늘의 과제').addMetaTag('viewport', 'width=device-width, initial-scale=1');
    }
    // [TEAM] exec 주소로 직접 들어와도 BODY OFF TEAM(PC·모바일 자동 전환) 화면을 써요. 기능은 TEAM 한 곳에서만 만들어요.
    // 복구용: Firebase 에 문제가 있으면 COACH_SITE_BACKUP(예비 주소) 또는 ?old=1 (예전 관리 화면 Index.html, 보존만 하고 고치지 않음).
    // 회원 링크(?k=)·회원앱 API(doPost)는 그대로예요.
    if (!p.old) {
      const esc_ = function (x) { return String(x || '').replace(/[<>"&]/g, ''); }, u = esc_(COACH_SITE), bu = esc_(typeof COACH_SITE_BACKUP !== 'undefined' ? COACH_SITE_BACKUP : '');
      const btn = function (href, label, main) { return '<a href="' + href + '" target="_top" style="display:block;margin:10px 0;background:' + (main ? '#1d1d1f;color:#ffe37a' : '#f2f0ea;color:#1d1d1f') + ';text-decoration:none;font-weight:700;padding:14px 22px;border-radius:14px">' + label + '</a>'; };
      return HtmlService.createHtmlOutput('<div style="font:16px/1.6 \'Noto Sans KR\',system-ui,sans-serif;max-width:420px;margin:48px auto;padding:0 20px;text-align:center;color:#1d1d1f">'
        + '<h2 style="margin:0 0 8px">BODY OFF TEAM</h2><p style="color:#686661;margin:0 0 20px">강사용 화면은 아래 주소에서 열려요. 휴대폰은 모바일 화면, PC·태블릿은 관리 화면으로 자동 전환돼요.</p>'
        + (u ? btn(u, 'BODY OFF TEAM 열기', true) : '<p>TEAM 주소(COACH_SITE)가 아직 설정되지 않았어요.</p>')
        + (bu ? btn(bu, '예비 주소로 열기 (Firebase 장애 시)', false) : '')
        + '<p style="font-size:13px;margin-top:18px"><a href="?old=1" target="_top" style="color:#686661">예전 관리 화면 (복구용, 신규 기능 없음)</a></p></div>')
        .setTitle(APP_TITLE).addMetaTag('viewport', 'width=device-width, initial-scale=1');
    }
    return HtmlService.createHtmlOutput(HtmlService.createHtmlOutputFromFile('Index').getContent().replace(APP_BLOCK_, ''))
      .setTitle(APP_TITLE)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  } catch (err) {   // 빈 화면 대신 원인을 보여줘요
    return HtmlService.createHtmlOutput('<pre style="white-space:pre-wrap;font:14px/1.6 sans-serif;padding:16px">화면을 만들지 못했어요.\n' + String(err && err.message ? err.message : err).replace(/[<>&]/g, '') + '\n\nIndex.html / Customer.html 파일 이름과 내용을 확인해 주세요.</pre>');
  }
}

// GitHub Pages 의 웹앱(회원 앱 · 코치 앱)에서 오는 요청.
//  - 회원 앱: 회원용 창구(capi)만 열려요. 로그인 정보(회원번호·비밀번호·로그인 토큰)로 확인해요.
//  - 코치 앱: { as: 'coach', pass: '…', op: … } 로 보내면 코치용 창구(api)로 가요. 맨 위 SLOTS 의 비밀번호로 누구인지 확인하고, 틀리면 잠시 막혀요.
function doPost(e) {
  var out;
  try {
    var raw = (e && e.postData && e.postData.contents) || '';
    if (raw.length > 400000) throw new Error('TOO_BIG');
    var req = JSON.parse(raw);
    if (req && req.as === 'coach') {
      out = api(req);                                   // 코치 요청은 api() 안에서 비밀번호(슬롯)를 확인해요
    } else {
      if (raw.length > 20000) throw new Error('TOO_BIG');
      out = capi(req);
    }
  } catch (err) { out = { ok: false, error: String(err && err.message) === 'TOO_BIG' ? 'TOO_BIG' : 'BAD_REQ' }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** 처음 한 번 실행: 데이터 탭을 만들고 권한을 승인받아요. 실행 기록에 시트 주소가 나와요. */
function setup() {
  if (!passOk_()) throw new Error('먼저 맨 위 SLOTS 의 admin 비밀번호를 나만의 비밀번호(4자 이상)로 바꿔 주세요.');
  const ss = ss_();
  COLS.forEach(function (c) { sheet_(c); });
  const s1 = ss.getSheetByName('시트1') || ss.getSheetByName('Sheet1');
  if (s1 && ss.getSheets().length > 1 && s1.getLastRow() === 0 && s1.getLastColumn() === 0) ss.deleteSheet(s1);
  bump_();
  Logger.log('준비 완료! 데이터 시트: ' + ss.getUrl());
  return ss.getUrl();
}

/* ───────── 화면 → 서버 호출 (단일 창구) ───────── */
function api(req) {
  const t0 = Date.now();
  const out = api0_(req);
  if (out && typeof out === 'object') {
    if (out.ok && req && req.vers && req.op !== 'tall' && req.op !== 'all' && req.op !== 'ver' && typeof teamSync_ === 'function') { try { out.sync = teamSync_(req); } catch (e) { /* 동기화는 실패해도 저장 결과는 그대로 */ } }   // [TEAM] 저장 응답에 바뀐 탭만 함께 (화면이 전체를 다시 받지 않아요)
    out.t = Object.assign({}, out.t || {}, { total: Date.now() - t0 });   // 서버 처리 시간(ms): 모든 요청에 붙여요
  }
  return out;
}
function api0_(req) {
  try {
    if (!req || typeof req !== 'object') throw new Error('BAD_REQ');
    const who = auth_(req.pass); API_WHO_ = who;
    switch (req.op) {
      case 'ver': return { ok: true, ver: getVer_() };
      case 'all': {
        if (typeof apubMigrateOnce_ === 'function') apubMigrateOnce_();   // 기능검사 발행 분리: 예전에 리포트로 공개된 검사를 한 번만 옮겨요 (MemberApp.gs)
        const t0 = Date.now(), r = loadAll_(who), t1 = Date.now(); r.appUrl = appUrl_(); r.appFixed = !!FIXED_APP_URL; r.siteUrl = String(CUSTOMER_SITE || '');
        r.me = { slot: who.slot, role: who.role, name: who.name };
        r.slots = who.role === 'admin' ? activeSlots_() : [slotInfo_(who.slot)];
        var pids = null; if (who.role !== 'admin') { pids = {}; r.data.clients.forEach(function (c) { pids[c._id] = true; }); }   // 직원: 이미 걸러진 본인 회원 목록을 그대로 써요
        r.push = pushSummary_(pids);
        r.t = { load: t1 - t0, total: Date.now() - t0 };   // 점검용(ms): 브라우저 콘솔에서 [bog] 로 확인
        return r;
      }
      case 'cred': return cred_(req, who);
      case 'push': return push_(req, who);
      case 'batch': return batch_(req.ops, who);
      default:
        if (typeof TEAM_OPS_ !== 'undefined' && TEAM_OPS_[req.op]) return teamOp_(req, who);   // [TEAM] 강사용 앱 요청 (TeamApp.gs)
        throw new Error('BAD_OP');
    }
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
}

var API_WHO_ = null;
/* ───────── 고객 전용 창구 (링크의 고객 코드로만 열려요) ───────── */
// 과제 하루 세트 수(1~6). 값이 없는 예전 과제는 1
function setsOf_(t) { return Math.max(1, Math.min(6, Math.round(Number(t && t.sets)) || 1)); }
function capi(req) {
  try {
    if (!req || typeof req !== 'object') throw new Error('BAD_REQ');
    if (req.op === 'login') return login_(req);       // 회원번호 + 비밀번호 → 로그인 정보(session)
    if (req.op === 'logout') return { ok: true };     // 로그인 정보는 회원 폰에서 지워요
    if (req.op === 'pmsg') return pushMsgFor_(req);   // 푸시를 받은 회원 앱(sw.js)이 알림 문구를 가져가요 (등록된 기기 주소로만)
    const c = clientByToken_(req.token);
    const today = today_();
    if (req.op === 'psub') return pushSub_(c, req);
    if (req.op === 'punsub') return pushUnsub_(c, req);
    if (req.op === 'view') {
      const tasks = crow_('tasks').filter(function (t) { return t.clientId === c._id; });
      const ids = {}; tasks.forEach(function (t) { ids[t._id] = true; });
      const from = addDays_(today, -70);
      const smap = {}; tasks.forEach(function (t) { smap[t._id] = setsOf_(t); });
      const lrows = crow_('tlogs').filter(function (l) { return ids[l.taskId] && l.date >= from; });
      // logs: 세트를 전부 끝낸 날, part: 일부만 한 날(끝낸 세트 수). setsDone이 없는 예전 기록은 전부 한 것으로 봐요
      const logs = lrows.filter(function (l) { return l.setsDone == null || Number(l.setsDone) >= smap[l.taskId]; }).map(function (l) { return l._id; });
      const part = {}; lrows.forEach(function (l) { if (l.setsDone != null && Number(l.setsDone) < smap[l.taskId] && Number(l.setsDone) > 0) part[l._id] = Number(l.setsDone); });
      return Object.assign({
        ok: true, name: c.name || '', today: today, back: CUSTOMER_BACKFILL,
        tasks: tasks.map(function (t) { return { id: t._id, name: t.name, how: t.how || '', feel: String(t.feel || '').slice(0, 200), stop: String(t.stop || '').slice(0, 200), video: safeUrl_(t.video), days: t.days || [0, 1, 2, 3, 4, 5, 6], start: t.start || '', end: t.end || '', order: t.order || 0, sets: setsOf_(t), dose: String(t.dose || '').slice(0, 60) }; }),
        logs: logs, part: part,
        daily: dailyOf_(c._id, today),
        pain: painOf_(c._id, today),
        training: trainOf_(c._id),
        result: resultOf_(c._id),
        appUrl: appUrl_(),
        push: { on: pushReady_(), key: pushReady_() ? vapidKeys_().pub : '' },
        member: memberOf_(c._id),
        reports: reportsOf_(c._id),
        session: refreshSession_(req.token, c._id),
        replies: repliesOf_(c._id, addDays_(today, -REPLY_DAYS)),
        notes: notesOf_(c._id, addDays_(today, -NOTE_DAYS))
      }, memberExtra_(c, today));
    }
    if (req.op === 'report') {         // 코치가 발행한 리포트 한 건 (본인 것만)
      const id = String(req.id || '');
      const rp = crow_('reports').filter(function (x) { return x._id === id && x.clientId === c._id; })[0];
      if (!rp) throw new Error('NO_REPORT');
      return { ok: true, id: id, date: String(rp.date || ''), title: String(rp.title || '').slice(0, 80), html: String(rp.html || '').slice(0, MAX_JSON) };
    }
    if (req.op === 'check') {
      const date = String(req.date || ''), taskId = String(req.taskId || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('BAD_DATE');
      if (date > today || date < addDays_(today, -CUSTOMER_BACKFILL)) throw new Error('DATE_RANGE');
      const task = crow_('tasks').filter(function (t) { return t._id === taskId && t.clientId === c._id; })[0];
      if (!task) throw new Error('NO_TASK');
      const wd = new Date(date + 'T00:00:00Z').getUTCDay();
      if ((task.days || [0, 1, 2, 3, 4, 5, 6]).indexOf(wd) < 0 || (task.start && date < task.start) || (task.end && date > task.end)) throw new Error('NOT_SCHEDULED');
      const id = taskId + '_' + date, S = setsOf_(task);
      let n;   // 끝낸 세트 수 (예전 화면은 done만 보내요: true면 전부, false면 0)
      if (req.n != null) { n = Number(req.n); if (!(n >= 0 && n <= S) || Math.floor(n) !== n) throw new Error('BAD_VALUE'); }
      else n = req.done ? S : 0;
      const op = n > 0 ? { op: 'put', col: 'tlogs', id: id, data: { clientId: c._id, taskId: taskId, date: date, setsDone: n, done: n >= S, by: 'client', at: new Date().toISOString() } }
                       : { op: 'del', col: 'tlogs', id: id };
      return batch_([op]);
    }
    if (req.op === 'daily') {          // 오늘 컨디션(수면·피로·스트레스 1~10)과 코치에게 전하는 메모
      const date = String(req.date || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('BAD_DATE');
      if (date > today || date < addDays_(today, -CUSTOMER_BACKFILL)) throw new Error('DATE_RANGE');
      const id = c._id + '_' + date, ops = [];
      if (req.sleep != null || req.fatigue != null || req.stress != null) {
        const v = ['sleep', 'fatigue', 'stress'].map(function (k) { const x = Number(req[k]); if (req[k] == null || !(x >= 1 && x <= 10) || Math.floor(x) !== x) throw new Error('BAD_VALUE'); return x; });
        ops.push({ op: 'put', col: 'checkins', id: id, data: { clientId: c._id, date: date, sleep: v[0], fatigue: v[1], stress: v[2], by: 'client', updatedAt: new Date().toISOString() } });
      }
      if (req.memo != null) {
        const text = String(req.memo).replace(/\r/g, '').trim();
        if (text.length > 500) throw new Error('TOO_LONG');
        const prev = rowById_('msgs', id), hasReply = !!(prev && prev.reply);   // 코치 답변은 메모를 고쳐도 남겨요
        if (text || hasReply) {
          const d = { clientId: c._id, date: date, text: text, at: new Date().toISOString(), read: !text };
          if (hasReply) { d.reply = prev.reply; d.replyAt = prev.replyAt || ''; }
          ops.push({ op: 'put', col: 'msgs', id: id, data: memoEdit_(prev, d) });
        } else if (prev) ops.push(memoErase_(prev, c._id, date, id));
      }
      if (!ops.length) throw new Error('EMPTY');
      return batch_(ops);
    }
    if (req.op === 'pain') {           // 오늘 통증: 없음 또는 부위별 강도(1~10). 코치가 확인한 뒤에만 통증 기록에 반영돼요
      const date = String(req.date || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('BAD_DATE');
      if (date > today || date < addDays_(today, -CUSTOMER_BACKFILL)) throw new Error('DATE_RANGE');
      const id = c._id + '_' + date;
      let items = [];
      if (req.none !== true) {
        if (!Array.isArray(req.items) || req.items.length < 1 || req.items.length > 5) throw new Error('BAD_VALUE');
        const seen = {};
        items = req.items.map(function (x) {
          const r = String(x && x.r), v = Number(x && x.v);
          if (PAIN_IDS.indexOf(r) < 0 || seen[r] || !(v >= 1 && v <= 10) || Math.floor(v) !== v) throw new Error('BAD_VALUE');
          seen[r] = true; return { r: r, v: v };
        });
      }
      return batch_([{ op: 'put', col: 'selfpain', id: id, data: { clientId: c._id, date: date, none: req.none === true, items: items, seen: false, by: 'client', at: new Date().toISOString() } }]);
    }
    if (typeof MA_OPS_ !== 'undefined' && MA_OPS_[req.op]) return memberOp_(c, req, today);
    if (typeof TEAM_MOPS_ !== 'undefined' && TEAM_MOPS_[req.op]) return teamMemberOp_(c, req, today);   // [TEAM] 수업 확인 (TeamApp.gs)
    throw new Error('BAD_OP');
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
}
// 아이디로 한 줄만 읽어요 (시트 전체를 해석하지 않아 빨라요)
function rowById_(col, id) {
  const sh = sheet_(col), last = sh.getLastRow();
  if (last < 2) return null;
  const rows = sh.getRange(2, 1, last - 1, 2).getValues();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]) === id) { try { return JSON.parse(rows[i][1]) || null; } catch (e) { return null; } }
  }
  return null;
}
// [12-22] 회원이 메모를 고치거나 지워도 강사가 확인·답장한 이력은 남겨요 (TeamApp.gs 가 없으면 예전 그대로)
function memoEdit_(prev, d) { return typeof memoMemberEdit_ === 'function' ? memoMemberEdit_(prev, d) : d; }
function memoErase_(prev, cid, date, id) {
  const d = memoEdit_(prev, { clientId: cid, date: date, text: '', at: new Date().toISOString(), read: true });
  return d.log ? { op: 'put', col: 'msgs', id: id, data: d } : { op: 'del', col: 'msgs', id: id };
}
const REPLY_DAYS = 14;
// 고객이 직접 알리는 통증 부위 (코치 화면의 부위 아이디와 같아요)
const PAIN_IDS = ['head', 'neck', 'shoulder_r', 'shoulder_l', 'elbow_r', 'elbow_l', 'wrist_r', 'wrist_l', 'chest', 'abdomen', 'upper_back', 'low_back', 'hip_r', 'hip_l', 'glute_r', 'glute_l', 'thigh_r', 'thigh_l', 'hamstring_r', 'hamstring_l', 'knee_r', 'knee_l', 'shin_r', 'shin_l', 'calf_r', 'calf_l', 'ankle_r', 'ankle_l', 'foot_r', 'foot_l'];
function painOf_(cid, date) {
  const p = rowById_('selfpain', cid + '_' + date);
  if (!p) return null;
  return { none: !!p.none, items: (p.items || []).map(function (x) { return { r: String(x.r), v: Number(x.v) }; }) };
}
const NOTE_DAYS = 60;      // 고객 화면에 보이는 코치 메모 기간(일)
const NOTE_MAX = 10;       // 고객 화면에 보내는 코치 메모 최대 개수
function safeUrl_(v) { v = String(v || '').trim(); return (v.length <= 300 && /^https?:\/\/[^\s<>"']+$/i.test(v)) ? v : ''; }   // 영상 링크는 http(s)만 고객 화면에 내보내요
// 최근 코치 답변 (고객 본인 것만, 최신순)
function repliesOf_(cid, from) {
  return crow_('msgs').filter(function (m) { return m.clientId === cid && m.reply && m.date >= from; })
    .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); })
    .map(function (m) { return { date: m.date, text: String(m.text || ''), reply: String(m.reply), at: m.replyAt || '' }; });
}
// 코치가 '고객에게 보여줄 메모'에 쓴 것만, 고객 본인 것만 (코치만 보는 일지·특이사항은 보내지 않아요)
function notesOf_(cid, from) {
  return crow_('notes').filter(function (n) { return n.clientId === cid && n.shareText && String(n.date || '') >= from; })
    .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).slice(0, NOTE_MAX)
    .map(function (n) { return { date: n.date, cat: String(n.cat || ''), text: String(n.shareText).slice(0, 1000) }; });
}
function dailyOf_(cid, date) {
  const ck = rowById_('checkins', cid + '_' + date), mg = rowById_('msgs', cid + '_' + date);
  return { sleep: ck && ck.sleep != null ? ck.sleep : null, fatigue: ck && ck.fatigue != null ? ck.fatigue : null, stress: ck && ck.stress != null ? ck.stress : null, memo: mg ? String(mg.text || '') : '' };
}
function clientByToken_(token) {
  token = String(token || '');
  if (token.indexOf('s1.') === 0) return clientBySession_(token);   // 회원번호 로그인으로 받은 로그인 정보
  if (token.length < 20 || !/^[A-Za-z0-9]+$/.test(token)) throw new Error('BAD_TOKEN');
  const c = crow_('clients').filter(function (r) { return r.token === token; })[0];   // 예전 방식(전용 링크)도 그대로 열려요
  if (!c) throw new Error('BAD_TOKEN');
  return c;
}

/* ───────── 회원 로그인 (회원번호 + 비밀번호) ─────────
   · 비밀번호는 암호화(해시)해서만 저장해요. 그래서 나중에 "조회"할 수 없고, 잊으면 코치가 "새 비밀번호 발급"을 해요.
   · 로그인하면 서명된 로그인 정보(session)를 회원 폰에 저장해 자동 로그인해요. 서버에는 따로 저장하지 않아요.
   · 비밀번호를 새로 발급하거나 로그인 권한을 끄면(v 가 바뀌면) 예전 로그인 정보는 모두 못 쓰게 돼요. */
function secret_() {
  const p = PropertiesService.getScriptProperties();
  var s = p.getProperty('SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); p.setProperty('SECRET', s); }
  return s;
}
function b64u_(bytes) { return Utilities.base64EncodeWebSafe(bytes).replace(/=+$/, ''); }
function b64uStr_(str) { return b64u_(Utilities.newBlob(str).getBytes()); }
function fromB64uStr_(s) { return Utilities.newBlob(Utilities.base64DecodeWebSafe(s + '===='.slice(s.length % 4 || 4))).getDataAsString(); }
function sign_(msg) { return b64u_(Utilities.computeHmacSha256Signature(msg, secret_())); }
function makeSession_(cid, v) {
  const body = b64uStr_(cid + '|' + (Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400) + '|' + v);
  return 's1.' + body + '.' + sign_(body);
}
function parseSession_(token) {
  const p = String(token).split('.');
  if (p.length !== 3 || p[0] !== 's1' || !/^[A-Za-z0-9_-]+$/.test(p[1]) || !/^[A-Za-z0-9_-]+$/.test(p[2])) throw new Error('BAD_TOKEN');
  if (sign_(p[1]) !== p[2]) throw new Error('BAD_TOKEN');
  const f = fromB64uStr_(p[1]).split('|');
  if (f.length !== 3 || Number(f[1]) < Date.now() / 1000) throw new Error('BAD_TOKEN');
  return { cid: f[0], exp: Number(f[1]), v: Number(f[2]) };
}
function clientBySession_(token) {
  const s = parseSession_(token);
  const cr = crow_('creds').filter(function (r) { return r._id === s.cid; })[0];
  if (!cr || Number(cr.v) !== s.v) throw new Error('BAD_TOKEN');        // 비밀번호가 새로 발급됐거나 로그인 권한이 꺼졌어요
  const c = crow_('clients').filter(function (r) { return r._id === s.cid; })[0];
  if (!c) throw new Error('BAD_TOKEN');
  return c;
}
// 만료가 30일 안쪽이면 새 로그인 정보를 내려줘요 (자주 쓰는 회원은 계속 로그인 상태)
function refreshSession_(token, cid) {
  token = String(token || '');
  if (token.indexOf('s1.') !== 0) return null;
  try { const s = parseSession_(token); return s.exp - Date.now() / 1000 < 30 * 86400 ? makeSession_(cid, s.v) : null; } catch (e) { return null; }
}
function hexOf_(bytes) { return bytes.map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join(''); }
function hashPw_(salt, no, pw) {
  return hexOf_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + ':' + String(no).toLowerCase() + ':' + pw, Utilities.Charset.UTF_8));
}
function genPin_() {
  const h = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  var n = '';
  for (var i = 0; i < 6; i++) n += String(parseInt(h.substr(i * 2, 2), 16) % 10);
  return n;
}
function login_(req) {
  const no = String(req.memberNo == null ? '' : req.memberNo).replace(/\s/g, '').slice(0, 20), pw = String(req.pw == null ? '' : req.pw).slice(0, 40);
  if (!/^[A-Za-z0-9]{3,20}$/.test(no) || !pw) throw new Error('BAD_LOGIN');
  const cache = CacheService.getScriptCache(), fk = 'lf_' + no.toLowerCase(), fails = Number(cache.get(fk) || 0);
  if (fails >= LOGIN_MAX_FAILS) throw new Error('LOCKED');
  const cred = rows_('creds').filter(function (r) { return String(r.memberNo || '').toLowerCase() === no.toLowerCase(); })[0];
  const good = cred ? hashPw_(cred.s, no, pw) === cred.h : (hashPw_('x', no, pw), false);   // 없는 번호도 같은 시간을 써요
  const c = good ? rows_('clients').filter(function (r) { return r._id === cred._id; })[0] : null;
  if (!good || !c) { cache.put(fk, String(fails + 1), LOGIN_LOCK_SEC); throw new Error('BAD_LOGIN'); }
  cache.remove(fk);
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try { applyOps_('creds', [{ op: 'patch', id: cred._id, data: { last: new Date().toISOString() } }]); } finally { lock.releaseLock(); }   // 접속 기록만 남기고 화면 갱신 신호는 보내지 않아요
  return { ok: true, session: makeSession_(c._id, cred.v), name: c.name || '', memberNo: cred.memberNo };
}
function memberOf_(cid) {
  const cr = crow_('creds').filter(function (r) { return r._id === cid; })[0];
  return cr ? { no: String(cr.memberNo || '') } : null;
}
// 코치 전용: 회원번호·비밀번호 발급 / 새 비밀번호 / 잠금 풀기 / 로그인 끄기
function nextMemberNo_() {
  var max = 1000;
  rows_('creds').forEach(function (r) { const n = Number(r.memberNo); if (n > max && n < 1e9) max = n; });
  return String(max + 1);
}
function cred_(req, who) {
  const cid = String(req.clientId || ''), act = String(req.act || '');
  const cl = rows_('clients').filter(function (r) { return r._id === cid; })[0];
  if (!cl) throw new Error('NO_CLIENT');
  if (who && who.role !== 'admin' && ownerOf_(cl) !== who.slot) throw new Error('FORBIDDEN');
  const lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    const all = rows_('creds'), cur = all.filter(function (r) { return r._id === cid; })[0], cache = CacheService.getScriptCache();
    if (act === 'issue' || act === 'reset') {
      var no;
      if (act === 'issue') {
        if (cur) throw new Error('EXISTS');
        no = String(req.memberNo || '').replace(/\s/g, '') || nextMemberNo_();
        if (!/^[A-Za-z0-9]{3,20}$/.test(no)) throw new Error('BAD_NO');
        if (all.some(function (r) { return String(r.memberNo).toLowerCase() === no.toLowerCase(); })) throw new Error('DUP_NO');
      } else { if (!cur) throw new Error('NO_CRED'); no = cur.memberNo; }
      const pin = genPin_(), salt = Utilities.getUuid().replace(/-/g, '').slice(0, 16), v = cur ? Number(cur.v || 0) + 1 : 1;
      applyOps_('creds', [{ op: 'put', id: cid, data: { memberNo: no, s: salt, h: hashPw_(salt, no, pin), v: v, at: new Date().toISOString(), last: cur && cur.last ? cur.last : '' } }]);
      cache.remove('lf_' + no.toLowerCase());
      if (cur) dropSubs_(cid);
      bumpCols_(['creds']);
      return { ok: true, memberNo: no, pin: pin, ver: getVer_() };
    }
    if (act === 'unlock') { if (!cur) throw new Error('NO_CRED'); cache.remove('lf_' + String(cur.memberNo).toLowerCase()); return { ok: true, ver: getVer_() }; }
    if (act === 'revoke') { if (!cur) throw new Error('NO_CRED'); applyOps_('creds', [{ op: 'del', id: cid }]); dropSubs_(cid); bumpCols_(['creds']); return { ok: true, ver: getVer_() }; }
    throw new Error('BAD_OP');
  } finally { lock.releaseLock(); }
}
// 코치 화면에 보낼 로그인 현황 (암호화된 값은 보내지 않아요)
function credsForCoach_(ids) {
  const rows = rows_('creds').filter(function (r) { return !ids || ids[r._id]; }), cache = CacheService.getScriptCache();
  const keys = rows.map(function (r) { return 'lf_' + String(r.memberNo).toLowerCase(); });
  const lk = keys.length ? cache.getAll(keys) : {};
  return rows.map(function (r, i) { return { _id: r._id, memberNo: String(r.memberNo || ''), at: r.at || '', last: r.last || '', locked: Number(lk[keys[i]] || 0) >= LOGIN_MAX_FAILS }; });
}
// 코치가 발행한 결과 리포트 목록 (발행한 것만 reports 탭에 있어요). 최신 발행순, 발행일(at) 포함
function reportsOf_(cid) {
  return crow_('reports').filter(function (r) { return r.clientId === cid; })
    .sort(function (a, b) { return String(b.at || b.date || '').localeCompare(String(a.at || a.date || '')) || String(b.date).localeCompare(String(a.date)); }).slice(0, 100)
    .map(function (r) { return { id: r._id, date: String(r.date || ''), title: String(r.title || '').slice(0, 80), at: String(r.at || '').slice(0, 30) }; });
}


/* ───────── 앱 푸시(웹 푸시) ─────────
   구조: 코치 앱 "앱 푸시" 버튼 → 이 서버가 푸시 서비스(구글·애플·모질라)에 "깨우기" 신호만 보내요(VAPID 서명).
        신호를 받은 회원 폰의 앱(sw.js)이 이 서버에서 오늘의 알림 문구를 받아와 알림을 띄워요.
        알림 내용을 푸시 서비스에 싣지 않으므로 암호화 없이도 과제 내용이 외부로 지나가지 않아요.
   키: VAPID 비공개키·공개키는 스크립트 속성(VAPID_PRIVATE / VAPID_PUBLIC)에 저장돼요. pushSetup 으로 만들어요. */
const P256_ = (function () {
  const B = BigInt, ZERO = B(0), ONE = B(1), TWO = B(2), THREE = B(3), FOUR = B(4), EIGHT = B(8);
  const p = B('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff');
  const n = B('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
  const G = [B('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), B('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5'), ONE];
  const INF = [ZERO, ONE, ZERO];
  function mod(x, m) { const r = x % m; return r >= ZERO ? r : r + m; }
  function inv(a, m) {
    var r0 = mod(a, m), r1 = m, s0 = ONE, s1 = ZERO;
    while (r1 !== ZERO) { const q = r0 / r1; var t = r0 - q * r1; r0 = r1; r1 = t; t = s0 - q * s1; s0 = s1; s1 = t; }
    return mod(s0, m);
  }
  function dbl(P) {
    const X = P[0], Y = P[1], Z = P[2];
    if (Z === ZERO || Y === ZERO) return INF;
    const delta = Z * Z % p, gamma = Y * Y % p, beta = X * gamma % p, alpha = THREE * (X - delta) * (X + delta) % p;   // a = -3
    const X3 = mod(alpha * alpha - EIGHT * beta, p);
    return [X3, mod(alpha * (FOUR * beta - X3) - EIGHT * gamma * gamma, p), mod((Y + Z) * (Y + Z) - gamma - delta, p)];
  }
  function add(P, Q) {
    if (P[2] === ZERO) return Q; if (Q[2] === ZERO) return P;
    const Z1Z1 = P[2] * P[2] % p, Z2Z2 = Q[2] * Q[2] % p, U1 = P[0] * Z2Z2 % p, U2 = Q[0] * Z1Z1 % p;
    const S1 = P[1] * Q[2] % p * Z2Z2 % p, S2 = Q[1] * P[2] % p * Z1Z1 % p, H = mod(U2 - U1, p), r = mod(S2 - S1, p);
    if (H === ZERO) return r === ZERO ? dbl(P) : INF;
    const HH = H * H % p, HHH = H * HH % p, V = U1 * HH % p, X3 = mod(r * r - HHH - TWO * V, p);
    return [X3, mod(r * (V - X3) - S1 * HHH, p), P[2] * Q[2] % p * H % p];
  }
  function mul(k, P) {
    var R = INF; const bits = k.toString(2);
    for (var i = 0; i < bits.length; i++) { R = dbl(R); if (bits.charAt(i) === '1') R = add(R, P); }
    return R;
  }
  function affine(P) { const zi = inv(P[2], p), z2 = zi * zi % p; return [P[0] * z2 % p, P[1] * z2 % p * zi % p]; }
  return { p: p, n: n, G: G, mod: mod, inv: inv, mul: mul, affine: affine };
})();
function bytesToBig_(b) { var h = ''; for (var i = 0; i < b.length; i++) h += ('0' + (b[i] & 255).toString(16)).slice(-2); return BigInt('0x' + (h || '0')); }
function bigToBytes_(x, len) { var h = x.toString(16); while (h.length < len * 2) h = '0' + h; const o = []; for (var i = 0; i < len; i++) o.push(parseInt(h.substr(i * 2, 2), 16)); return o; }
function sgn_(a) { return a.map(function (b) { return b > 127 ? b - 256 : b; }); }   // 구글 바이트 배열은 -128~127 이에요
function hmac_(key, data) { return Utilities.computeHmacSha256Signature(sgn_(data), sgn_(key)).map(function (b) { return b & 255; }); }
function vapidPub_(d) { const a = P256_.affine(P256_.mul(d, P256_.G)); return [4].concat(bigToBytes_(a[0], 32), bigToBytes_(a[1], 32)); }
// ES256 서명 (RFC 6979 결정적 k) — 구글 Apps Script 에는 ECDSA 가 없어서 직접 계산해요
function ecdsaSign_(d, msg) {
  const n = P256_.n, h1 = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, msg, Utilities.Charset.UTF_8).map(function (b) { return b & 255; });
  const z = bytesToBig_(h1), x = bigToBytes_(d, 32), hh = bigToBytes_(z % n, 32);
  var V = [], K = []; for (var i = 0; i < 32; i++) { V.push(1); K.push(0); }
  K = hmac_(K, V.concat([0], x, hh)); V = hmac_(K, V); K = hmac_(K, V.concat([1], x, hh)); V = hmac_(K, V);
  for (var tries = 0; tries < 50; tries++) {
    V = hmac_(K, V); const k = bytesToBig_(V);
    if (k > BigInt(0) && k < n) {
      const r = P256_.affine(P256_.mul(k, P256_.G))[0] % n;
      const s = P256_.mod(P256_.inv(k, n) * (z + r * d), n);
      if (r !== BigInt(0) && s !== BigInt(0)) return bigToBytes_(r, 32).concat(bigToBytes_(s, 32));
    }
    K = hmac_(K, V.concat([0])); V = hmac_(K, V);
  }
  throw new Error('SIGN_FAIL');
}
function vapidKeys_() {
  const p = PropertiesService.getScriptProperties(), pr = p.getProperty('VAPID_PRIVATE'), pu = p.getProperty('VAPID_PUBLIC');
  if (!pr || !pu) return null;
  try { const raw = Utilities.base64DecodeWebSafe(pr + '===='.slice(pr.length % 4 || 4)); if (raw.length !== 32) return null; return { d: bytesToBig_(raw), pub: pu }; } catch (e) { return null; }
}
var PR_ = null;   // 한 번 실행 동안만 기억해요 (속성 읽기·키 해석을 되풀이하지 않게)
function pushReady_() { if (PR_ === null) PR_ = !!(PUSH.on && vapidKeys_()); return PR_; }
function pushWhy_() { return !PUSH.on ? 'OFF' : !vapidKeys_() ? 'NOKEY' : /example\.com/.test(PUSH.subject) ? 'SUBJECT' : ''; }   // 코치 화면에 보여 줄 "왜 안 되는지"
// 처음 한 번 실행: VAPID 키를 만들어 스크립트 속성에 저장하고 공개키를 알려 줘요 (이미 있으면 그대로 써요. 직접 만든 키를 속성에 넣어도 돼요)
function pushSetup() {
  const p = PropertiesService.getScriptProperties();
  if (!vapidKeys_()) {
    const seed = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid() + Date.now() + Math.random(), Utilities.Charset.UTF_8).map(function (b) { return b & 255; });
    var d = bytesToBig_(seed) % (P256_.n - BigInt(1)) + BigInt(1);
    p.setProperties({ VAPID_PRIVATE: b64u_(sgn_(bigToBytes_(d, 32))), VAPID_PUBLIC: b64u_(sgn_(vapidPub_(d))) });
  }
  PR_ = null;
  const k = vapidKeys_();
  if (b64u_(sgn_(vapidPub_(k.d))) !== k.pub) throw new Error('VAPID_PUBLIC 이 VAPID_PRIVATE 와 짝이 맞지 않아요. 둘 다 지우고 다시 실행하세요.');
  const warn = /example\.com/.test(PUSH.subject) ? '\n※ 아직 PUSH.subject 가 예시 주소예요. 내 이메일로 바꿔 주세요.' : '';
  Logger.log('푸시 준비 완료. 공개키(VAPID_PUBLIC): ' + k.pub + warn + '\n이제 저장 → 배포 → 배포 관리 → 연필 → 새 버전 → 배포 하세요.');
  return k.pub;
}
function vapidAuth_(endpoint, k) {
  const m = /^(https:\/\/[^\/]+)\//.exec(endpoint); if (!m) throw new Error('BAD_ENDPOINT');
  const head = b64uStr_('{"typ":"JWT","alg":"ES256"}'), body = b64uStr_(JSON.stringify({ aud: m[1], exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: PUSH.subject }));
  return 'vapid t=' + head + '.' + body + '.' + b64u_(sgn_(ecdsaSign_(k.d, head + '.' + body))) + ', k=' + k.pub;
}
const PUSH_HOSTS_ = /^https:\/\/(fcm\.googleapis\.com|[a-z0-9.-]+\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)\/[A-Za-z0-9._~:\/?#@!$&'()*+,;=%-]+$/;
function cleanEndpoint_(ep) { ep = String(ep || ''); if (ep.length > 700 || !PUSH_HOSTS_.test(ep)) throw new Error('BAD_ENDPOINT'); return ep; }   // 알려진 푸시 서비스 주소만 받아요
function subId_(ep) { return hexOf_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, ep, Utilities.Charset.UTF_8)).slice(0, 40); }
function fillMsg_(tpl, v, keep) { const t = String(tpl).replace(/\{(\w+)\}/g, function (m, k) { return v[k] != null ? String(v[k]) : ''; }); return keep ? t : t.replace(/\s+/g, ' ').trim(); }   // keep=true 면 앞뒤 공백을 그대로 둬요
// 그 회원의 오늘 과제로 알림 제목·본문을 만들어요 (문구는 위 PUSH 설정)
function pushMsg_(cid) {
  const c = crow_('clients').filter(function (r) { return r._id === cid; })[0]; if (!c) return null;
  const today = today_(), wd = new Date(today + 'T00:00:00Z').getUTCDay();
  const ts = crow_('tasks').filter(function (t) { return t.clientId === cid && (t.days || [0, 1, 2, 3, 4, 5, 6]).indexOf(wd) >= 0 && (!t.start || today >= t.start) && (!t.end || today <= t.end); })
    .sort(function (a, b) { return (a.order || 0) - (b.order || 0) || String(a.start || '').localeCompare(String(b.start || '')); });
  const nm = String(c.name || '').slice(0, 20), v = { name: nm, count: ts.length };
  if (!ts.length) return { count: 0, title: fillMsg_(PUSH.restTitle, v).slice(0, 80), body: fillMsg_(PUSH.restBody, v).slice(0, 160) };
  const names = ts.map(function (t) { return String(t.name || '').slice(0, 30) + (PUSH.showAmount ? amtOf_(t) : ''); });
  var list = names.slice(0, PUSH.maxItems).join(PUSH.listSep);
  if (names.length > PUSH.maxItems) list += fillMsg_(PUSH.more, { n: names.length - PUSH.maxItems }, true);
  v.list = list;
  return { count: ts.length, title: fillMsg_(PUSH.title, v).slice(0, 80), body: fillMsg_(PUSH.body, v).slice(0, 160) };
}
function amtOf_(t) { const a = [setsOf_(t) > 1 ? setsOf_(t) + '세트' : '', String(t.dose || '').trim()].filter(Boolean).join(' × '); return a ? ' (' + a + ')' : ''; }
function credV_(cid) { const cr = crow_('creds').filter(function (r) { return r._id === cid; })[0]; return cr ? Number(cr.v) : null; }

// 회원 앱 → 알림 켜기 (기기 등록). 이미 같은 등록이면 아무것도 쓰지 않아요
function pushSub_(c, req) {
  if (!pushReady_()) throw new Error('PUSH_OFF');
  if (String(req.token || '').indexOf('s1.') !== 0) throw new Error('BAD_TOKEN');
  const ep = cleanEndpoint_(req.endpoint), id = subId_(ep), v = parseSession_(req.token).v;
  const known = crow_('pushsubs').filter(function (r) { return r._id === id; })[0];
  if (known && known.clientId === c._id && Number(known.v) === v) return { ok: true, same: true };   // 앱을 열 때마다 오는 확인은 잠금·쓰기 없이 끝내요
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    const all = rows_('pushsubs'), cur = all.filter(function (r) { return r._id === id; })[0];
    if (cur && cur.clientId === c._id && Number(cur.v) === v) return { ok: true, same: true };
    const mine = all.filter(function (r) { return r.clientId === c._id && r._id !== id; }).sort(function (a, b) { return String(a.at).localeCompare(String(b.at)); });
    const ops = mine.slice(0, Math.max(0, mine.length - (PUSH.perMember - 1))).map(function (r) { return { op: 'del', id: r._id }; });
    ops.push({ op: 'put', id: id, data: { clientId: c._id, ep: ep, v: v, at: new Date().toISOString(), last: '' } });
    applyOps_('pushsubs', ops); bumpCols_(['pushsubs']);
    return { ok: true };
  } finally { lock.releaseLock(); }
}
function pushUnsub_(c, req) {
  const id = subId_(cleanEndpoint_(req.endpoint));
  const lock = LockService.getScriptLock(); lock.waitLock(15000);
  try {
    const cur = rows_('pushsubs').filter(function (r) { return r._id === id && r.clientId === c._id; })[0];
    if (cur) { applyOps_('pushsubs', [{ op: 'del', id: id }]); bumpCols_(['pushsubs']); }
    return { ok: true };
  } finally { lock.releaseLock(); }
}
// 회원 폰의 앱(sw.js)이 푸시를 받았을 때 알림 문구를 가져가요. 알림을 등록한 기기의 주소(비밀값)로만 열려요
function pushMsgFor_(req) {
  const ep = cleanEndpoint_(req.ep), row = rows_('pushsubs').filter(function (r) { return r._id === subId_(ep); })[0];
  if (!row || credV_(row.clientId) !== Number(row.v)) return { ok: true, none: true };
  const m = pushMsg_(row.clientId); if (!m) return { ok: true, none: true };
  return { ok: true, title: m.title, body: m.body };
}
// 로그인 권한이 꺼졌거나 비밀번호가 새로 발급되면 그 회원의 알림 등록을 지워요
function dropSubs_(cid) {
  const ids = rows_('pushsubs').filter(function (r) { return r.clientId === cid; }).map(function (r) { return { op: 'del', id: r._id }; });
  if (ids.length) { applyOps_('pushsubs', ids); bumpCols_(['pushsubs']); }
}
// 코치 화면용 요약: 회원별 알림 켠 기기 수와 마지막 발송 시각
function pushSummary_(ids) {
  const subs = {}, ready = pushReady_(); var total = 0;
  if (ready) crow_('pushsubs').forEach(function (r) { if (ids && !ids[r.clientId]) return; total++; const o = subs[r.clientId] || (subs[r.clientId] = { n: 0, last: '' }); o.n++; if (String(r.last || '') > o.last) o.last = String(r.last); });
  return { ready: ready, why: ready ? '' : pushWhy_(), warn: ready ? pushWhy_() : '', total: total, subs: subs };   // warn: 켜졌지만 이메일이 예시 그대로일 때
}
// 발송: 대상 회원들의 모든 등록 기기에 깨우기 신호를 보내요. 결과는 회원별로 돌려줘요
function pushSend_(cids) {
  if (!pushReady_()) throw new Error('PUSH_OFF');
  if (/example\.com/.test(PUSH.subject)) throw new Error('PUSH_SUBJECT');   // 예시 이메일 그대로면 푸시 서비스가 거절할 수 있어요
  const k = vapidKeys_(), lock = LockService.getScriptLock(); lock.waitLock(25000);
  try {
    const subs = rows_('pushsubs'), res = {}, jobs = [], auth = {}, now = new Date().toISOString();
    cids.forEach(function (cid) {
      const m = pushMsg_(cid);
      if (!m) { res[cid] = { st: 'NO_CLIENT' }; return; }
      if (!m.count && !PUSH.sendRest) { res[cid] = { st: 'NO_TASK' }; return; }
      const mine = subs.filter(function (r) { return r.clientId === cid; }).filter(function (r) { return credV_(cid) === Number(r.v); });
      if (!mine.length) { res[cid] = { st: 'NO_SUB' }; return; }
      res[cid] = { st: 'SENT', sent: 0, failed: 0, title: m.title, body: m.body };
      mine.forEach(function (r) { jobs.push({ cid: cid, row: r }); });
    });
    const reqs = jobs.map(function (j) {
      const aud = /^(https:\/\/[^\/]+)\//.exec(j.row.ep)[1];
      if (!auth[aud]) auth[aud] = vapidAuth_(j.row.ep, k);
      return { url: j.row.ep, method: 'post', headers: { Authorization: auth[aud], TTL: String(PUSH.ttl), Urgency: 'normal' }, muteHttpExceptions: true };
    });
    var resp = [];
    try { resp = reqs.length ? UrlFetchApp.fetchAll(reqs) : []; } catch (e) { resp = reqs.map(function (r) { try { return UrlFetchApp.fetch(r.url, r); } catch (e2) { return null; } }); }
    const ops = [];
    jobs.forEach(function (j, i) {
      const code = resp[i] ? resp[i].getResponseCode() : 0, r = res[j.cid];
      if (code >= 200 && code < 300) { r.sent++; ops.push({ op: 'put', id: j.row._id, data: { clientId: j.row.clientId, ep: j.row.ep, v: j.row.v, at: j.row.at, last: now } }); }
      else if (code === 404 || code === 410) { r.failed++; ops.push({ op: 'del', id: j.row._id }); }          // 앱을 지웠거나 알림을 끈 기기
      else { r.failed++; r.code = code; }
    });
    if (ops.length) { applyOps_('pushsubs', ops); bumpCols_(['pushsubs']); }
    cids.forEach(function (cid) { if (res[cid] && res[cid].st === 'SENT' && !res[cid].sent) res[cid].st = 'FAILED'; });
    return res;
  } finally { lock.releaseLock(); }
}
// 코치 화면 "앱 푸시" 호출: 직원은 본인 담당 회원에게만 보낼 수 있어요
function push_(req, who) {
  var ids = Array.isArray(req.ids) ? req.ids.map(String).slice(0, 200) : [];
  if (!ids.length) throw new Error('BAD_REQ');
  const okIds = allowedIds_(who);
  if (okIds) ids = ids.filter(function (id) { return okIds[id]; });
  if (!ids.length) throw new Error('FORBIDDEN');
  return { ok: true, results: pushSend_(ids), ver: getVer_() };
}
// (선택) 매일 정해진 시간에 알림 켠 모든 회원에게 오늘의 과제를 보내려면 이 함수에 "시간 기반 트리거"를 걸어요. README_푸시.txt 참고
function pushDaily() {
  if (!pushReady_()) return;
  const seen = {}; rows_('pushsubs').forEach(function (r) { seen[r.clientId] = true; });
  const ids = Object.keys(seen); if (ids.length) pushSend_(ids);
}

/* ───────── 읽기 속도: 자주 읽는 탭은 캐시에 보관 (그 탭이 바뀔 때만 새로 읽어요) ───────── */
var MEMO_ = {}, PROPS_ = null, MEMV_ = {}, MEMJ_ = {}, PEND_ = {}, WROTE_ = {};   // WROTE_ = 이번 실행에서 바꾼 탭의 바꾸기 전 버전   // MEMV_ = 읽을 때의 탭 버전, MEMJ_ = 읽은 원본(JSON), PEND_ = 이번 실행에서 저장한 뒤의 탭 내용
function props_() { if (!PROPS_) PROPS_ = PropertiesService.getScriptProperties().getProperties() || {}; return PROPS_; }
// 여러 탭을 캐시에서 한 번에 (탭마다 캐시를 두 번씩 부르지 않게: 요청 수 ~40번 → 2번)
function crowMany_(cols) {
  const need = cols.filter(function (c) { return !MEMO_[c]; });
  if (need.length < 2) return;
  try {
    const cache = CacheService.getScriptCache(), p = props_(), key = {};
    need.forEach(function (c) { key[c] = 'rc_' + c + '_' + (p['V_' + c] || '0'); });
    const ns = cache.getAll(need.map(function (c) { return key[c] + '_n'; })), names = [];
    need.forEach(function (c) { const n = Number(ns[key[c] + '_n'] || 0); for (var i = 0; i < n; i++) names.push(key[c] + '_' + i); });
    if (!names.length) return;
    const got = cache.getAll(names);
    need.forEach(function (c) {
      const n = Number(ns[key[c] + '_n'] || 0); if (!n) return;
      var str = ''; for (var i = 0; i < n; i++) { const v = got[key[c] + '_' + i]; if (v == null) return; str += v; }
      try { MEMO_[c] = JSON.parse(str); MEMV_[c] = p['V_' + c] || '0'; MEMJ_[c] = str; } catch (e) { /* 그 탭은 crow_ 가 시트에서 읽어요 */ }
    });
  } catch (e) { /* 캐시를 못 쓰면 crow_ 가 하나씩 읽어요 */ }
}
function crow_(col) {
  if (MEMO_[col]) return MEMO_[col];
  const cache = CacheService.getScriptCache(), key = 'rc_' + col + '_' + (props_()['V_' + col] || '0'), n = Number(cache.get(key + '_n') || 0);
  if (n > 0) {
    const names = []; for (var i = 0; i < n; i++) names.push(key + '_' + i);
    const got = cache.getAll(names); var s = '', ok = true;
    names.forEach(function (k) { if (got[k] == null) ok = false; else s += got[k]; });
    if (ok) { try { MEMO_[col] = JSON.parse(s); MEMV_[col] = props_()['V_' + col] || '0'; MEMJ_[col] = s; return MEMO_[col]; } catch (e) { /* 아래에서 새로 읽어요 */ } }
  }
  const rows = rows_(col);
  MEMV_[col] = props_()['V_' + col] || '0';
  try {
    const json = JSON.stringify(rows), parts = Math.ceil(json.length / 30000);
    MEMJ_[col] = json;
    if (parts >= 1 && parts <= 20) {
      const put = {}; put[key + '_n'] = String(parts);
      for (var j = 0; j < parts; j++) put[key + '_' + j] = json.slice(j * 30000, (j + 1) * 30000);
      cache.putAll(put, 21600);
    }
  } catch (e) { /* 캐시를 못 써도 동작해요 */ }
  MEMO_[col] = rows;
  return rows;
}
// 탭이 바뀌었다는 표시 (그 탭의 캐시만 버려져요) + 코치 화면 갱신 신호
// 저장한 탭을 이번 실행에서 이미 읽어 두었고 그 사이 다른 저장이 없었다면, 저장 후 내용을 새 버전으로 바로 캐시에 넣어요 (다음 조회 때 시트를 다시 읽지 않게)
function bumpCols_(cols) {
  const p = PropertiesService.getScriptProperties(), o = {}, stamp = Date.now() + '-' + Math.floor(Math.random() * 1e6);
  var fresh = {}; try { fresh = p.getProperties() || {}; } catch (e) { fresh = {}; }
  cols.forEach(function (c) { o['V_' + c] = stamp; if (!(c in WROTE_)) WROTE_[c] = fresh['V_' + c] || '0'; });
  o.VER = stamp; p.setProperties(o); PROPS_ = null;
  const put = {};
  cols.forEach(function (c) {
    const rows = PEND_[c]; delete PEND_[c];
    if (!rows || MEMV_[c] == null || (fresh['V_' + c] || '0') !== MEMV_[c]) { delete MEMO_[c]; delete MEMV_[c]; delete MEMJ_[c]; return; }   // 다른 요청이 먼저 바꿨으면 버려요(다음에 시트에서 새로 읽어요)
    const json = JSON.stringify(rows), parts = Math.ceil(json.length / 30000), key = 'rc_' + c + '_' + stamp;
    MEMO_[c] = JSON.parse(json); MEMV_[c] = stamp; MEMJ_[c] = json;
    if (parts >= 1 && parts <= 20) { put[key + '_n'] = String(parts); for (var j = 0; j < parts; j++) put[key + '_' + j] = json.slice(j * 30000, (j + 1) * 30000); }
  });
  if (Object.keys(put).length) { try { CacheService.getScriptCache().putAll(put, 21600); } catch (e) { /* 캐시를 못 써도 동작해요 */ } }
  return stamp;
}
// applyOps_ 와 같은 규칙으로, 이번 실행에서 읽어 둔 탭 내용에도 저장 내용을 반영해요 (시트를 다시 읽지 않고 캐시를 새로 만들기 위해)
function memApply_(col, ops) {
  if (MEMJ_[col] == null) return;
  var rows = PEND_[col]; if (!rows) { try { rows = JSON.parse(MEMJ_[col]); } catch (e) { delete MEMJ_[col]; delete MEMV_[col]; return; } }
  const idx = {}; rows.forEach(function (r, i) { idx[r._id] = i; });
  ops.forEach(function (o) {
    const i = idx[o.id];
    if (o.op === 'patch') { if (i == null || !rows[i]) return; const cur = JSON.parse(JSON.stringify(rows[i])); Object.keys(o.data || {}).forEach(function (k) { if (o.data[k] === null) delete cur[k]; else cur[k] = o.data[k]; }); cur._id = o.id; rows[i] = JSON.parse(JSON.stringify(cur)); return; }
    if (o.op === 'put') { const d = JSON.parse(JSON.stringify(o.data || {})); d._id = o.id; if (i != null && rows[i]) rows[i] = d; else { idx[o.id] = rows.length; rows.push(d); } return; }
    if (i != null) rows[i] = null;
  });
  PEND_[col] = rows.filter(function (r) { return r; });
}
function today_() { return Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd'); }
function addDays_(iso, n) { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function appUrl_() { if (FIXED_APP_URL) return String(FIXED_APP_URL).split('?')[0].replace(/\/dev$/, '/exec'); try { return String(ScriptApp.getService().getUrl() || '').replace(/\/dev$/, '/exec'); } catch (e) { return ''; } }

/* ───────── 비밀번호 ───────── */
var PLACEHOLDER_ = '여기에-비밀번호-입력';
// 슬롯이 지금 쓸 수 있는 상태인지: 사용(on) + 비밀번호 4자 이상 + 안내 문구 아님 + 앞 슬롯과 비밀번호가 다름
function slotActive_(code) {
  const sl = SLOTS[code];
  if (!sl || sl.on !== true || typeof sl.pass !== 'string' || sl.pass.length < 4 || sl.pass === PLACEHOLDER_) return false;
  for (var k = 0; k < SLOT_ORDER.indexOf(code); k++) { const o = SLOTS[SLOT_ORDER[k]]; if (o && o.on === true && o.pass === sl.pass) return false; }
  return true;
}
function passOk_() { return slotActive_('admin'); }
// 자리 기본 이름 (대표 · 강사 1 · 강사 2 …). 화면에 보이는 이름은 slotName_ (강사가 등록한 이름 우선)
function slotDefName_(code) { return String((SLOTS[code] && SLOTS[code].name) || code).slice(0, 20); }
// [12-18 진우님] 강사가 정한 이름(TEAM 설정 staff.alias)을 모든 화면에 똑같이: 로그인 이름·담당 탭·검사자·정산 등. 없으면 기본 이름
function slotName_(code) {
  try { if (typeof staffRow_ === 'function') { const s = staffRow_(code); if (s && s.alias) return String(s.alias).slice(0, 20); } } catch (e) { /* staff 탭이 없으면 기본 이름 */ }
  return slotDefName_(code);
}
// 탭으로 보여줄 슬롯: on 이 true 면 비밀번호가 아직 없어도 보여요 (관리자가 회원을 미리 옮겨 둘 수 있게). 로그인은 slotActive_ 로만 확인해요
function slotListed_(code) { return code === 'admin' ? slotActive_('admin') : !!(SLOTS[code] && SLOTS[code].on === true); }
function slotInfo_(c) { return { code: c, name: slotName_(c), def: slotDefName_(c), old: String((SLOTS[c] && SLOTS[c].old) || '') }; }
function slotView_() { return typeof SLOT_VIEW_ !== 'undefined' && SLOT_VIEW_ ? SLOT_VIEW_ : SLOT_ORDER; }   // [12-22] 화면 순서(강사 설정 순서). 없으면(Apps Script) 예전 순서
function activeSlots_() { return slotView_().filter(slotListed_).map(slotInfo_); }   // def·old = 예전 기록(검사자 '스탭2' 등)을 지금 이름으로 보여 줄 때
// 요청에 담긴 비밀번호로 누구인지 정해요. 슬롯은 클라이언트가 말하는 게 아니라 비밀번호가 정해요. 모든 요청마다 호출돼요
function auth_(pass) {
  if (!passOk_()) throw new Error('SETUP');
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get('fails') || 0), fails6 = Number(cache.get('fails6') || 0);
  if (fails >= MAX_FAILS || fails6 >= MAX_FAILS_6H) throw new Error('LOCKED');
  const p = String(pass == null ? '' : pass);
  var found = null;
  SLOT_ORDER.forEach(function (c) { if (slotActive_(c) && p === SLOTS[c].pass && !found) found = c; });   // 끝까지 비교해서 시간 차이를 줄여요
  if (!found) { cache.put('fails', String(fails + 1), 600); cache.put('fails6', String(fails6 + 1), 21600); throw new Error('BAD_PASS'); }
  if (typeof teamStopped_ === 'function' && teamStopped_(found)) throw new Error('BAD_PASS');   // [TEAM] 권한 중지된 강사는 다음 요청부터 바로 로그인 화면으로 (TeamApp.gs)
  return { slot: found, role: found === 'admin' ? 'admin' : 'staff', name: slotName_(found) };
}
// 회원의 담당 슬롯 (값이 없는 예전 회원은 admin)
function ownerOf_(c) { return (c && typeof c.owner === 'string' && c.owner) ? c.owner : 'admin'; }
// 직원이 볼 수 있는 회원 ID 모음 (관리자는 null = 전부)
function allowedIds_(who) {
  if (who.role === 'admin') return null;
  const ids = {};
  rows_('clients').forEach(function (c) { if (ownerOf_(c) === who.slot) ids[c._id] = true; });
  return ids;
}
// 한 문서씩 찾아 읽어요(시트 전체를 JSON 으로 읽지 않아요)
function docsById_(col, ids) {
  const out = {}, sh = sheet_(col), last = sh.getLastRow();
  if (last < 2 || !ids.length) return out;
  const want = {}; ids.forEach(function (i) { want[i] = 1; });
  sh.getRange(2, 1, last - 1, 1).getValues().forEach(function (r, i) {
    const id = String(r[0]);
    if (want[id]) { try { out[id] = JSON.parse(String(sh.getRange(i + 2, 2).getValue())) || {}; } catch (e) { out[id] = {}; } }
  });
  return out;
}

/* ───────── 시트 저장소 ───────── */
var SS_ = null;
function ss_() {
  if (SS_) return SS_;
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('SSID');
  if (id) { SS_ = SpreadsheetApp.openById(id); return SS_; }   // 열 수 없으면 새로 만들지 않고 오류로 멈춰요(데이터 분산 방지)
  var ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) { ss = null; }
  if (!ss) ss = SpreadsheetApp.create('[테스트] BODY OFF TEAM 데이터');
  props.setProperty('SSID', ss.getId());
  SS_ = ss;
  return ss;
}
// 시트 탭 이름 (표에 없는 것은 영문 이름 그대로)
const SHEET_TITLES = { training: '트레이닝기록', apub: '기능검사발행' };
// 트레이닝기록 시트는 A~C(id·json·updatedAt)가 원본이고, D~Q는 구글 시트에서 보기 편하도록 자동으로 펼쳐 적는 열이에요 (시트에서 직접 고쳐도 앱에는 반영되지 않아요)
const TRAIN_HEAD = ['고객ID', '고객명', '날짜', '수면시간', '수면의질', '평소 식단관리', '식단메모', '운동종목', '세트·횟수', 'RPE(1~10)', '운동시간(분)', '통증부위', 'VAS(0~10)', '코치 한마디'];
const DIET_LABEL = { o: '관리하고 있어요', p: '신경 쓰며 노력 중', x: '관리 안 하고 있어요' };
const SLEEPQ_LABEL = { g: '좋음', m: '보통', b: '나쁨' };
var SHEETS_ = {};
function sheet_(name) {
  const ss = ss_();
  const title = SHEET_TITLES[name] || name;
  if (SHEETS_[title] && SS_ === ss) return SHEETS_[title];
  var sh = ss.getSheetByName(title);
  if (!sh) {
    sh = ss.insertSheet(title);
    sh.getRange('A:C').setNumberFormat('@');     // 글자로 저장(아이디·날짜가 숫자/날짜로 바뀌지 않게)
    const head = ['id', 'json', 'updatedAt'];
    if (name === 'training') { sh.getRange('D:F').setNumberFormat('@'); TRAIN_HEAD.forEach(function (h) { head.push(h); }); }
    sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  SHEETS_[title] = sh;
  return sh;
}
function mirrorRow_(o) {
  const n = function (v) { return v == null ? '' : v; };
  return [o.clientId || '', o.name || '', o.date || '', n(o.sleepH), SLEEPQ_LABEL[o.sleepQ] || '', DIET_LABEL[o.diet] || '', o.dietMemo || '', o.ex || '', o.sets || '', n(o.rpe), n(o.mins), o.painNote || '', n(o.vas), o.coachMemo || ''];
}
// ops 를 주면 바뀐 줄만 고쳐 써요 (기록이 많아져도 저장 시간이 늘지 않게). 여러 줄을 지운 경우·ops 가 없으면 전체를 다시 써요
function mirrorTraining_(ops) {
  const sh = sheet_('training'), last = sh.getLastRow();
  if (last < 2) return;
  if (Array.isArray(ops) && ops.length && ops.filter(function (o) { return o.op === 'del'; }).length <= 5) {
    const want = {}; ops.forEach(function (o) { if (o.op !== 'del') want[o.id] = true; });
    const ids = sh.getRange(2, 1, last - 1, 1).getValues();
    const rows = []; ids.forEach(function (r, i) { if (want[String(r[0])]) rows.push(i + 2); });
    if (rows.length <= 20) {
      rows.forEach(function (rn) { var o = {}; try { o = JSON.parse(String(sh.getRange(rn, 2, 1, 1).getValues()[0][0])) || {}; } catch (e) { o = {}; } sh.getRange(rn, 4, 1, TRAIN_HEAD.length).setValues([mirrorRow_(o)]); });
      return;
    }
  }
  const out = sh.getRange(2, 1, last - 1, 2).getValues().map(function (r) {
    var o = {}; try { o = JSON.parse(r[1]) || {}; } catch (e) { o = {}; }
    return mirrorRow_(o);
  });
  sh.getRange(2, 4, out.length, TRAIN_HEAD.length).setValues(out);
}
// 고객 화면에 보여 줄 트레이닝 기록 (최근 30건, 읽기 전용)
function trainOf_(cid) {
  return crow_('training').filter(function (r) { return r.clientId === cid && /^\d{4}-\d{2}-\d{2}$/.test(String(r.date || '')); })
    .sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).slice(0, 30)
    .map(function (r) { return { date: r.date, sleepH: r.sleepH == null ? null : Number(r.sleepH), sleepQ: SLEEPQ_LABEL[r.sleepQ] ? String(r.sleepQ) : '', diet: String(r.diet || ''), dietMemo: String(r.dietMemo || ''), ex: String(r.ex || ''), sets: String(r.sets || ''), rpe: r.rpe == null ? null : Number(r.rpe), mins: r.mins == null ? null : Number(r.mins), painNote: String(r.painNote || ''), vas: r.vas == null ? null : Number(r.vas), coachMemo: String(r.coachMemo || '') }; });
}
// 고객 화면에 보여 줄 심폐지구력 결과 (코치가 공개한 것만, 정해 둔 항목만 복사해요)
function resultOf_(cid) {
  const r = crow_('results').filter(function (x) { return x._id === cid; })[0];
  if (!r || !r.snap || typeof r.snap !== 'object') return null;
  const s = r.snap;
  const str = function (v, n) { return String(v == null ? '' : v).slice(0, n || 60); };
  const num = function (v) { return (v == null || v === '' || isNaN(Number(v))) ? null : Number(v); };
  const kind = (s.kind === 'adult' || s.kind === 'youth') ? s.kind : 'none';
  const cmp = !!s.cmp && kind !== 'none';
  const ch = s.change && typeof s.change === 'object' ? { txt: str(s.change.txt), dTxt: str(s.change.dTxt, 20), cls: ['ok', 'warn', 'danger', 'none'].indexOf(s.change.cls) >= 0 ? s.change.cls : 'none', prevDate: str(s.change.prevDate, 10) } : null;
  const zones = (Array.isArray(s.zones) ? s.zones : []).slice(0, 4).map(function (z) { return { name: str(z.name, 12), pace: str(z.pace, 40), hr: str(z.hr, 16), rpe: str(z.rpe, 10) }; });
  return {
    date: str(s.date, 10), test: str(s.test, 30), short: str(s.short, 10), recTxt: str(s.recTxt, 20), paceTxt: str(s.paceTxt, 20), kmh: num(s.kmh), vo2: num(s.vo2), mets: num(s.mets),
    kind: kind, cmp: cmp, lvIdx: cmp ? num(s.lvIdx) : -1, lvTxt: cmp ? str(s.lvTxt, 12) : '', pos: cmp ? num(s.pos) : 0, pctTxt: cmp ? str(s.pctTxt, 20) : '', group: cmp ? str(s.group, 50) : '',
    med: cmp ? num(s.med) : null, diff: cmp ? num(s.diff) : null, fitAge: cmp ? str(s.fitAge, 12) : '', fitAgeSub: cmp ? str(s.fitAgeSub, 40) : '', hfzTxt: cmp ? str(s.hfzTxt, 40) : '',
    change: ch, goalTxt: str(s.goalTxt, 20), goalNote: str(s.goalNote, 40), retest: str(s.retest, 30), zones: zones
  };
}
function getVer_() { return PropertiesService.getScriptProperties().getProperty('VER') || '0'; }
function bump_() { const v = Date.now() + '-' + Math.floor(Math.random() * 1e6); PropertiesService.getScriptProperties().setProperty('VER', v); return v; }

function rows_(col) {
  const sh = sheet_(col), last = sh.getLastRow();
  const rows = last > 1 ? sh.getRange(2, 1, last - 1, 2).getValues() : [];
  return rows.filter(function (r) { return String(r[0]) !== ''; }).map(function (r) {
    var o = {};
    try { o = JSON.parse(r[1]) || {}; } catch (e) { o = {}; }
    o._id = String(r[0]);
    return o;
  });
}
function loadAll_(who) {
  const ver = getVer_();                          // 데이터보다 먼저 읽어 두면, 읽는 사이 생긴 변경도 다음 확인 때 반영돼요
  const data = {};
  crowMany_(COLS.filter(function (c) { return c !== 'pushsubs' && c !== 'creds'; }).concat(typeof TEAM_COLS_ !== 'undefined' ? TEAM_COLS_ : []));
  COLS.forEach(function (col) { if (col !== 'pushsubs' && col !== 'creds') data[col] = crow_(col); });   // 바뀌지 않은 탭은 캐시에서 읽어요 (탭이 바뀔 때마다 bumpCols_ 가 캐시를 버려요)
  var ids = null;
  if (who && who.role !== 'admin') {              // 직원: 본인 슬롯 회원과 그 회원의 기록만 내려줘요 (나머지는 서버에서 걸러요)
    ids = {};
    data.clients = data.clients.filter(function (c) { if (ownerOf_(c) === who.slot) { ids[c._id] = true; return true; } return false; });
    COLS.forEach(function (col) { if (col !== 'clients' && col !== 'exercises' && col !== 'settings' && col !== 'creds' && col !== 'pushsubs') data[col] = data[col].filter(function (r) { return !!ids[r.clientId]; }); });
  }
  data.creds = credsForCoach_(ids);                                // 암호화된 값은 코치 화면에도 보내지 않아요
  data.reports = data.reports.map(function (r) { return { _id: r._id, clientId: r.clientId, date: r.date, title: r.title, at: r.at || '' }; });   // 리포트 본문(html)은 필요할 때만
  return { ok: true, ver: ver, data: data };
}

// 직원이 보낸 저장 요청이 본인 담당 회원의 것인지 서버에서 확인해요 (관리자는 담당 슬롯 값만 확인해요)
function guardOps_(ops, who) {
  const isAdmin = who.role === 'admin', codes = SLOT_ORDER.filter(slotListed_);
  const byCol = {}; ops.forEach(function (o) { (byCol[o.col] = byCol[o.col] || []).push(o.id); });
  const exist = {}; Object.keys(byCol).forEach(function (col) { exist[col] = docsById_(col, byCol[col]); });
  const owned = {}, fresh = {};
  if (!isAdmin) crow_('clients').forEach(function (c) { if (ownerOf_(c) === who.slot) owned[c._id] = true; });   // 잠금 안에서 최신 버전으로 읽어요 (캐시)
  ops.forEach(function (o) {
    if (o.col === 'clients' && o.op === 'put' && !exist.clients[o.id]) fresh[o.id] = true;      // 이번 요청에서 새로 만드는 회원
  });
  const mine = function (cid) { return !!(owned[cid] || fresh[cid]); };
  ops.forEach(function (o) {
    const ex = exist[o.col][o.id], isW = o.op === 'put' || o.op === 'patch';
    if (o.col === 'clients') {
      if (isW && o.data && typeof o.data === 'object') {
        if (isAdmin) {                                                                   // 관리자: 담당 슬롯은 사용 중인 슬롯만, 없으면 기존 값 유지(새 회원은 admin)
          if (o.data.owner != null && codes.indexOf(o.data.owner) < 0 && !(ex && ownerOf_(ex) === o.data.owner)) throw new Error('BAD_OWNER');
          if (o.op === 'put' && o.data.owner == null) o.data.owner = ex ? ownerOf_(ex) : 'admin';
        } else {                                                                          // 직원: 담당은 항상 본인 슬롯
          if (ex && ownerOf_(ex) !== who.slot) throw new Error('FORBIDDEN');
          if (o.op === 'put') o.data.owner = who.slot; else delete o.data.owner;
        }
      } else if (!isAdmin && ex && ownerOf_(ex) !== who.slot) throw new Error('FORBIDDEN');
      return;
    }
    if (isAdmin) return;
    if (o.col === 'settings') throw new Error('FORBIDDEN');                              // 설정은 관리자만 바꿔요
    if (o.col === 'exercises') return;                                                    // 운동 라이브러리는 모두가 함께 써요
    if (ex && !mine(ex.clientId)) throw new Error('FORBIDDEN');                           // 이미 있는 문서는 내 회원 것이어야 해요
    if (o.op === 'put') { if (!o.data || !mine(o.data.clientId)) throw new Error('FORBIDDEN'); }
    else if (o.op === 'patch' && o.data && o.data.clientId != null && !mine(o.data.clientId)) throw new Error('FORBIDDEN');
  });
}

function batch_(ops, who) {
  if (!Array.isArray(ops) || ops.length === 0) throw new Error('BAD_OPS');
  if (ops.length > 600) throw new Error('TOO_MANY');
  const byCol = {};
  ops.forEach(function (o) {
    if (!o || COACH_COLS.indexOf(o.col) < 0 || typeof o.id !== 'string' || !o.id || o.id.length > 120) throw new Error('BAD_OP');
    if (o.op !== 'put' && o.op !== 'del' && o.op !== 'patch') throw new Error('BAD_OP');
    if ((o.op === 'put' || o.op === 'patch') && JSON.stringify(o.data || {}).length > MAX_JSON) throw new Error('TOO_BIG');
    (byCol[o.col] = byCol[o.col] || []).push(o);
  });
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    PROPS_ = null; MEMO_ = {}; MEMV_ = {}; MEMJ_ = {};   // 잠금 뒤에는 최신 버전으로 다시 확인해요
    if (who && typeof memoStamp_ === 'function') memoStamp_(ops, who);   // [12-22] 메모 확인·답장의 처리자·시각 (TeamApp.gs)
    if (who) guardOps_(ops, who);     // 코치 화면 요청이면 담당 범위를 확인해요 (고객 화면 요청은 who 가 없어요)
    if (who) { const gone = {}; ops.forEach(function (o) { if (o.col === 'clients' && o.op === 'del') gone[o.id] = 1; });   // [12-22] 회원 삭제('모든 기록 삭제')면 그 회원 시합도 함께
      if (Object.keys(gone).length) crow_('comps').forEach(function (x) { if (gone[x.clientId]) (byCol.comps = byCol.comps || []).push({ op: 'del', col: 'comps', id: x._id }); }); }
    Object.keys(byCol).forEach(function (col) { try { crow_(col); } catch (e) { /* 미리 읽기 실패해도 저장은 해요 */ } applyOps_(col, byCol[col]); if (col === 'training') mirrorTraining_(byCol[col]); });
    return { ok: true, ver: bumpCols_(Object.keys(byCol)) };
  } finally {
    lock.releaseLock();
  }
}

function applyOps_(col, ops) {
  memApply_(col, ops);
  const sh = sheet_(col), now = new Date().toISOString(), last = sh.getLastRow();
  const ids = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]); }) : [];
  const idx = {};
  ids.forEach(function (id, i) { idx[id] = i + 2; });          // id → 시트 행 번호
  const appends = [], pend = {}, dels = [];
  ops.forEach(function (o) {
    if (o.op === 'patch') {                   // 있는 문서의 일부 칸만 바꿔요 (값이 null이면 그 칸을 지워요). 그 사이 고객이 쓴 내용이 덮어써지지 않게 서버에서 합쳐요
      if (!idx[o.id]) return;
      var cur = {}; try { cur = JSON.parse(String(sh.getRange(idx[o.id], 2, 1, 1).getValues()[0][0])) || {}; } catch (e) { cur = {}; }
      Object.keys(o.data || {}).forEach(function (k) { if (o.data[k] === null) delete cur[k]; else cur[k] = o.data[k]; });
      sh.getRange(idx[o.id], 2, 1, 2).setValues([[JSON.stringify(cur), now]]);
      return;
    }
    if (o.op === 'put') {
      const json = JSON.stringify(o.data || {});
      if (idx[o.id]) {
        const k = dels.indexOf(idx[o.id]); if (k >= 0) dels.splice(k, 1);
        sh.getRange(idx[o.id], 2, 1, 2).setValues([[json, now]]);
      } else if (pend[o.id] !== undefined) appends[pend[o.id]] = [o.id, json, now];
      else { pend[o.id] = appends.length; appends.push([o.id, json, now]); }
    } else {
      if (idx[o.id]) { if (dels.indexOf(idx[o.id]) < 0) dels.push(idx[o.id]); }
      else if (pend[o.id] !== undefined) appends[pend[o.id]] = null;
    }
  });
  if (dels.length) {
    dels.sort(function (a, b) { return b - a; });
    if (dels.length <= 5) dels.forEach(function (r) { sh.deleteRow(r); });
    else {                                                        // 많이 지울 땐 한 번에 다시 써요
      const set = {}; dels.forEach(function (r) { set[r] = true; });
      const all = sh.getRange(2, 1, last - 1, 3).getValues();
      const keep = all.filter(function (row, i) { return !set[i + 2]; });
      sh.getRange(2, 1, last - 1, 3).clearContent();
      if (keep.length) sh.getRange(2, 1, keep.length, 3).setValues(keep);
    }
  }
  const add = appends.filter(function (x) { return x; });
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, 3).setValues(add);
}