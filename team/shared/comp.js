/* COMP BEGIN — [12-22] 선수 시합 공통 계산 (PC·모바일 같은 코드. 원본 team/shared/comp.js, 시험 functions/test/comp-shared.test.js 가 세 곳이 같은지 확인해요)
   · 날짜 기준은 늘 한국 시간. 저장된 상태(예정·완료·취소)는 바꾸지 않고, '시합 진행 중'·'결과 미기록'·D-day 는 볼 때마다 계산해요
   · 다음 시합 = 예정이면서 종료일이 오늘 이후 (취소·완료·끝난 시합 제외). 진행 중 > 빠른 시작일 > 주요 시합 순 */
const COMP = (() => {
  const today = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const days = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
  const endOf = m => m.end || m.start, multi = m => endOf(m) > m.start, major = m => m.level === '주요 시합';
  const state = (m, on) => { const t = on || today(); return m.status === '완료' || m.status === '취소' ? m.status : endOf(m) < t ? '결과 미기록' : m.start <= t && multi(m) ? '진행 중' : '예정'; };
  // on 날짜에서 본 D-day: 'D-5' · '오늘 시합' · '시합 진행 중' (끝났으면 '')
  const dday = (m, on) => { const t = on || today(); return m.start > t ? 'D-' + days(t, m.start) : endOf(m) < t ? '' : multi(m) ? '시합 진행 중' : '오늘 시합'; };
  const byStart = (a, b) => a.start.localeCompare(b.start) || major(b) - major(a) || String(a.createdAt || '').localeCompare(String(b.createdAt || ''));
  const upcoming = (list, on) => { const t = on || today(); return list.filter(m => m.status === '예정' && endOf(m) >= t).sort(byStart); };
  const past = (list, on) => { const t = on || today(); return list.filter(m => m.status !== '예정' || endOf(m) < t).sort((a, b) => b.start.localeCompare(a.start) || String(b.createdAt || '').localeCompare(String(a.createdAt || ''))); };
  const next = (list, on) => upcoming(list, on)[0] || null;
  const within = (list, n, on) => { const t = on || today(); return upcoming(list, t).filter(m => m.start >= t && days(t, m.start) <= n); };   // n일 안에 시작 (오늘 포함)
  const missing = (list, on) => list.filter(m => state(m, on) === '결과 미기록');
  const soon = (list, on) => list.filter(m => m.status !== '취소' && m.start > on && days(on, m.start) <= 7).sort(byStart);   // 작성 중인 날짜(on) 기준 D-7 ~ D-1
  const on = (list, d) => list.filter(m => m.status !== '취소' && m.start <= d && endOf(m) >= d).sort(byStart);   // 스케줄: 그 날짜의 시합
  const norm = s => String(s == null ? '' : s).normalize('NFC').toLowerCase().replace(/\s+/g, '');
  const hit = (m, q) => { const k = norm(q); return !!k && (norm(m.name).includes(k) || norm(m.place).includes(k)); };
  const wd = d => '일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()], md = d => +d.slice(5, 7) + '월 ' + +d.slice(8, 10) + '일';
  const range = m => { const y = m.start.slice(0, 4) !== today().slice(0, 4) ? m.start.slice(0, 4) + '년 ' : ''; return y + md(m.start) + ' (' + wd(m.start) + ')' + (multi(m) ? ' ~ ' + (m.end.slice(0, 7) === m.start.slice(0, 7) ? +m.end.slice(8, 10) + '일' : md(m.end)) + ' (' + wd(m.end) + ')' : ''); };
  const newId = () => 'cp' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8).padEnd(6, '0');
  // 날짜 수정: 시작일을 옮기면 종료일도 같은 기간만큼 따라가요 (len = 종료일 − 시작일. 종료일을 비웠으면 그대로)
  const plus = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10), span = (a, b) => a && b && b >= a ? days(a, b) : null;
  const moveEnd = (start, end, len) => end && len !== null && /^20\d\d-\d\d-\d\d$/.test(start) ? plus(start, len) : end;
  const began = (m, on) => m.start <= (on || today()), savedMsg = r => r && r.reopened ? '날짜를 옮기고 예정으로 바꿨어요. 적어 둔 결과는 남아 있어요' : r && r.unlinked ? '시합을 수정했어요. 새 시작일보다 앞선 기록 연결은 풀었어요' : '시합을 수정했어요';
  const ERR = { NO_NAME: '대회명을 적어 주세요.', BAD_DATE: '날짜를 확인해 주세요. 종료일은 시작일부터 60일 안이에요.', TOO_LONG: '글자 수가 너무 많아요. 조금 줄여 주세요.', NOT_STARTED: '아직 시작하지 않은 시합은 완료할 수 없어요.', CANCELED: '취소한 시합이에요. 예정으로 되돌린 뒤 기록해 주세요.', BAD_LINK: '연결한 기록의 날짜를 확인해 주세요.', CHANGED: '다른 기기에서 먼저 바뀌었어요. 최신 내용을 확인하고 다시 저장해 주세요.', NOT_ATHLETE: '구분이 선수인 회원만 시합을 관리할 수 있어요.', NOT_FOUND: '시합이나 회원을 찾지 못했어요. 화면을 새로 불러와 주세요.', FORBIDDEN: '담당 선수의 시합만 볼 수 있어요.', BAD_OP: '서버가 아직 이 기능을 지원하지 않아요.' };
  return { today, days, endOf, multi, major, state, dday, upcoming, past, next, within, missing, soon, on, hit, range, newId, span, moveEnd, began, savedMsg, ERR };
})();
/* COMP END */
