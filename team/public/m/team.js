/* BODY OFF TEAM 모바일 — v37 화면을 실제 서버(Apps Script) 데이터에 연결하는 부분.
   v37 원본 스크립트는 로그인 후 실행하고, 시안용 샘플 데이터를 지운 뒤 서버 데이터로 채워요.
   저장은 기존 탭·형식(checkins, msgs, training, tasks, tlogs, pains, selfpain, clients, creds) 그대로,
   강사 설정·이관·상담은 TeamApp.gs 요청(t…)으로 보내요. */
(function () {
  'use strict';
  /* KOSEARCH BEGIN — [12-21] 회원 검색 공통 (PC·모바일 같은 코드. 원본 team/shared/kosearch.js, 시험 tools/e2e/ko-search.js 가 세 곳이 같은지 확인해요)
     · 초성만 입력(ㄱㅅㅎ·ㄲㄷ 등, 쌍자음 포함) → 이름 초성과 비교
     · 그 밖의 입력 → 이름 부분 문자열 (띄어쓰기·대소문자 무시). 한글 섞인 초성('강ㅅ') 같은 입력도 이 방식으로
     · 겹자음(ㄳ·ㄺ…): 부분 문자열로 찾고, 풀어 쓴 초성(ㄳ → ㄱㅅ)으로도 찾아요 (윈도우 한글 입력기는 ㄱ·ㅅ 을 이어 치면 ㄳ 으로 합쳐요)
     · 숫자(-·공백 무시) → 연락처·회원번호 숫자에서도 찾기 (3자리 이상은 부분 일치, 1~2자리는 회원번호 정확 일치만)
     · 순위: 정확 일치 0 > 앞부분 일치 1 > 가운데 포함 2, 없으면 -1. KO.order 는 순위로만 다시 세우고 같은 순위끼리는 기존 정렬 그대로(안정 정렬) */
  const KO = (() => {
    const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ', CHO_SET = new Set(CHO);
    const JONG = 'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ';   // 받침 자모(U+11A8~) → 호환 자모
    const jamo = s => s.replace(/[\u1100-\u1112]/g, ch => CHO[ch.charCodeAt(0) - 0x1100]).replace(/[\u11A8-\u11C2]/g, ch => JONG[ch.charCodeAt(0) - 0x11A8]);   // 맥·아이폰 입력기가 조합 중 글자를 첫소리 자모(ᄀ)로 줄 때도 ㄱ 으로
    const norm = s => jamo(String(s == null ? '' : s).normalize('NFC')).toLowerCase().replace(/\s+/g, '');
    const cho = s => Array.from(norm(s), ch => { const c = ch.charCodeAt(0) - 0xAC00; return c >= 0 && c < 11172 ? CHO[(c / 588) | 0] : ch; }).join('');
    const isCho = q => q.length > 0 && Array.from(q).every(ch => CHO_SET.has(ch));
    const PAIR = { 'ㄳ': 'ㄱㅅ', 'ㄵ': 'ㄴㅈ', 'ㄶ': 'ㄴㅎ', 'ㄺ': 'ㄹㄱ', 'ㄻ': 'ㄹㅁ', 'ㄼ': 'ㄹㅂ', 'ㄽ': 'ㄹㅅ', 'ㄾ': 'ㄹㅌ', 'ㄿ': 'ㄹㅍ', 'ㅀ': 'ㄹㅎ', 'ㅄ': 'ㅂㅅ' };
    const at = (hay, q) => !hay ? -1 : hay === q ? 0 : hay.startsWith(q) ? 1 : hay.includes(q) ? 2 : -1;
    const best = (a, b) => a < 0 ? b : b < 0 ? a : Math.min(a, b);
    const rank = (query, name, extra) => {
      const q = norm(query);
      if (!q) return 0;
      let r = isCho(q) ? at(cho(name), q) : at(norm(name), q);
      if (r < 0 && /[ㄳㄵㄶㄺ-ㅀㅄ]/.test(q)) { const x = Array.from(q, ch => PAIR[ch] || ch).join(''); if (isCho(x)) r = at(cho(name), x); }
      const dq = q.replace(/[-.()+]/g, '');
      if (/^\d+$/.test(dq)) (Array.isArray(extra) ? extra : [extra]).forEach(x => { const d = String(x == null ? '' : x).replace(/\D/g, ''); r = best(r, dq.length >= 3 ? at(d, dq) : d === dq ? 0 : -1); });   // 1~2자리는 회원번호 정확 일치만
      return r;
    };
    const hit = (query, name, extra) => rank(query, name, extra) >= 0;
    const order = (list, query, nameOf, extraOf) => {
      if (!norm(query)) return list;
      return list.map((x, k) => [x, rank(query, nameOf(x), extraOf ? extraOf(x) : null), k]).map(a => (a[1] < 0 && (a[1] = 9), a)).sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(a => a[0]);   // 거르지는 않아요(안 맞는 건 맨 끝): 거르기는 KO.hit
    };
    return { norm, cho, isCho, rank, hit, order };
  })();
  /* KOSEARCH END */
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
  /* MONTHLOG BEGIN — [12-22 진우님] 월 넘겨 보기·추이 그래프 기간 (PC·모바일 같은 코드. 원본 team/shared/monthlog.js, 시험 tools/e2e/cond-month.js 가 세 곳이 같은지 확인해요)
     · 화면에서만 묶어요. 기록을 바꾸거나 지우지 않고 서버 요청도 없어요
     · pager: 위의 ‹ YYYY년 MM월 › 로 고른 한 달만 그려요. 기록이 있는 달끼리 넘기고, 가운데를 누르면 달을 바로 골라요. 처음엔 가장 최근 달
     · chart: 컨디션·부위별 통증 추이 그래프 (B안 소프트 차콜, 12-22 진우님). 색·선·말풍선·항목 켜고 끄기까지 PC·모바일이 이 코드 하나를 써요
     · pick·axis: 최근 14회(횟수 기준, 같은 간격) / 이번 달 / 3개월 / 전체(날짜 간격대로) */
  const MLOG = (() => {
    const RANGES = [['14', '최근 14회'], ['m', '이번 달'], ['3m', '3개월'], ['all', '전체']], range = {}, open = {}, body = {}, draw = {}, cur = {}, page = {};
    const at = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const num = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
    const label = ym => ym.slice(0, 4) + '년 ' + ym.slice(5, 7) + '월';
    // 3개월 전 같은 날 (그 달에 없는 날이면 말일)
    const back3 = d => { const t = new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 4, 1)), y = t.getUTCFullYear(), m = t.getUTCMonth(), e = new Date(Date.UTC(y, m + 1, 0)).getUTCDate(); return new Date(Date.UTC(y, m, Math.min(+d.slice(8, 10), e))).toISOString().slice(0, 10); };
    // 기록 → 고른 기간만, 오래된 순
    function pick(rows, day, k, today) {
      const l = rows.slice().sort((a, b) => day(a).localeCompare(day(b)));
      if (k === 'all') return l;
      if (k === 'm') return l.filter(r => day(r).slice(0, 7) === today.slice(0, 7));
      if (k === '3m') { const from = back3(today); return l.filter(r => day(r) >= from); }
      return l.slice(-14);
    }
    // 가로축: pos[i] = i번째 점 위치(0~1), ticks = [{p, t, line}] (line = 달이 바뀌는 자리)
    function axis(days, k, max = 7) {   // max = 날짜 글자를 몇 개까지 (폭에 맞춰 생략)
      const n = days.length, md = d => d.slice(5).replace('-', '/');
      if (!n) return { pos: [], ticks: [] };
      const t0 = num(days[0]), span = num(days[n - 1]) - t0;
      if (k === '14' || !span) { const pos = days.map((_, i) => n === 1 ? .5 : i / (n - 1)), st = Math.ceil(n / max); return { pos, ticks: days.map((d, i) => ({ p: pos[i], t: md(d), i })).filter(x => (n - 1 - x.i) % st === 0) }; }
      const pos = days.map(d => (num(d) - t0) / span);
      if (span <= 45) { const out = []; for (let i = n - 1; i >= 0; i--) if (!out.length || out[0].p - pos[i] >= 1.05 / max) out.unshift({ p: pos[i], t: md(days[i]) }); return { pos, ticks: out }; }
      const ms = []; let y = +days[0].slice(0, 4), m = +days[0].slice(5, 7);
      for (;;) { if (++m > 12) { m = 1; y++; } const p = (num(`${y}-${String(m).padStart(2, '0')}-01`) - t0) / span; if (p > 1) break; ms.push({ p, m, y }); }
      const st = Math.ceil(ms.length / max), all = ms.filter((_, i) => i % st === 0);
      return { pos, ticks: all.map((x, i) => ({ p: x.p, line: 1, t: !i || x.y !== all[i - 1].y ? `${String(x.y).slice(2)}.${x.m}월` : x.m + '월' })) };
    }
    const isOpen = (key, def) => open[key] === undefined ? def : open[key];
    function fold(key, title, count, badge, def, html) {   // 접힘 한 칸. html = 펼칠 때 부르는 함수
      const on = isOpen(key, def); body[key] = html;
      return `<div class="mlgM"><button type="button" class="mlgH" data-mlg="${at(key)}" aria-expanded="${on}"><b>${title}</b><span class="mlgN">${count}</span>${badge || ''}</button><div class="mlgB"${on ? '' : ' hidden'}>${on ? html() : ''}</div></div>`;
    }
    // ms = 기록이 있는 달(순서·중복 상관없음), wait(ym) = 그 달 미확인 수, html(ym) = 그 달 내용
    function pager(id, ms, wait, html) {
      const l = [...new Set(ms)].sort().reverse(); if (!l.length) return '';
      const inner = () => {
        const ym = l.includes(cur[id]) ? cur[id] : (cur[id] && l.find(x => x < cur[id])) || l[0], i = l.indexOf(ym);
        const b = (to, t, a) => `<button type="button" data-mlgto="${to || ''}" aria-label="${a}"${to ? '' : ' disabled'}>${t}</button>`;
        return `<div class="mlgP">${b(l[i + 1], '‹', '이전 달')}<label><b>${label(ym)}</b><select data-mlgs aria-label="볼 달 고르기">${l.map(x => { const n = wait(x); return `<option value="${x}"${x === ym ? ' selected' : ''}>${label(x)}${n ? ' · 미확인 ' + n : ''}</option>`; }).join('')}</select></label>${b(l[i - 1], '›', '다음 달')}</div>${html(ym)}`;
      };
      page[id] = inner; return `<div class="mlgG" data-mlgp="${at(id)}">${inner()}</div>`;
    }
    function turn(el, ym, dir) { const g = el.closest('[data-mlgp]'), id = g.dataset.mlgp; if (!ym) return; cur[id] = ym; g.innerHTML = page[id](); if (dir) { const b = g.querySelectorAll('.mlgP button'), f = b[dir > 0 ? 1 : 0]; (f.disabled ? b[dir > 0 ? 0 : 1] : f).focus({ preventScroll: true }); } }
    const rangeOf = kind => range[kind] || '14';
    /* 추이 그래프 카드. kind = 'cond' | 'pain', rows = 기록 전체, o = {
         cls 카드 class, title 제목 HTML, day(r), metrics [[키, 이름, 색, r => 값]], H 그래프 높이,
         latest  true 면 제목 아래에 항목별 최근 값(누르면 켜고 끔) · legend true 면 그래프 아래 범례(누르면 켜고 끔)
         regions [[값, 이름]], region 고른 값, pickRegion(값)  통증 부위: 1곳이면 이름만, 여러 곳이면 드롭다운 + 최근 점수·직전 대비 }
       점은 실제 기록 그대로 직선으로 이어요. 입력하지 않은 값은 0 으로 치지 않고 건너뛰어요 */
    const COND = [['sleep', '수면의 질', '#FFE278'], ['fatigue', '근육 피로', '#B9C9D9'], ['stress', '스트레스', '#F49A86']], VAS = ['vas', '통증 VAS', '#F49A86'], off = {}, plot = {};
    const r1 = v => +v.toFixed(1), WD = '일월화수목금토', dayText = d => `${d.slice(2).replace(/-/g, '.')} (${WD[new Date(num(d) * 864e5).getUTCDay()]})`;
    const val = (m, r) => { const v = r && m[3](r); return v == null || v === '' || isNaN(v) ? null : +v; };
    function chart(kind, rows, today, o) {
      const all = pick(rows, o.day, 'all', today), last = all[all.length - 1];
      const inner = () => {
        const k = rangeOf(kind), l = pick(rows, o.day, k, today); plot[kind] = { o, k, l };
        const tog = (m, h) => `<button type="button" data-mlgm="${m[0]}" aria-pressed="${!off[m[0]]}"><span><i style="background:${m[2]}"></i>${m[1]}</span>${h}</button>`;
        const num10 = v => `<strong>${v === null ? '–' : v}<small> /10</small></strong>`;
        let head = '';
        if (o.latest) head = `<div class="mlgNow" role="group" aria-label="그래프에 볼 항목">${o.metrics.map(m => tog(m, num10(val(m, last)))).join('')}</div>`;
        if (o.regions && o.regions.length) {
          const h = all.map(r => val(o.metrics[0], r)).filter(v => v !== null), a = h[h.length - 1], d = h.length > 1 ? a - h[h.length - 2] : null, name = (o.regions.find(x => x[0] === o.region) || o.regions[0])[1];
          head = `<div class="mlgPart">${o.regions.length > 1 ? `<select data-mlgsel aria-label="통증 부위">${o.regions.map(x => `<option value="${at(x[0])}"${x[0] === o.region ? ' selected' : ''}>${at(x[1])}</option>`).join('')}</select>` : `<b>${at(name)}</b>`}${h.length ? `<p>${num10(a)}${d === null ? '' : `<span>· ${d ? `직전보다 ${Math.abs(d)}점 ${d < 0 ? '감소' : '증가'}` : '직전과 같음'}</span>`}</p>` : ''}</div>`;
        }
        return `<div class="mlgT">${o.title}<div class="mlgR" role="group" aria-label="그래프 기간">${RANGES.map(r => `<button type="button" data-mlgr="${r[0]}" aria-pressed="${r[0] === k}">${r[1]}</button>`).join('')}</div></div>${head}` +
          (l.length ? `<div class="mlgV" data-mlgv="${kind}" tabindex="0" aria-label="날짜별 값 보기. 좌우 화살표로 날짜를 옮겨요">${picture(kind, plot['w' + kind] || 320)}<div class="mlgTip" role="status" hidden></div></div>` : `<p class="mlgE">${all.length ? '이 기간에는 기록이 없어요.' : '아직 기록이 없어요.'}</p>`) +
          (o.legend && all.length ? `<div class="mlgKey" role="group" aria-label="그래프에 볼 항목">${o.metrics.map(m => tog(m, '')).join('')}</div>` : '');
      };
      draw[kind] = inner; if (typeof requestAnimationFrame !== 'undefined') requestAnimationFrame(fit);
      return `<div class="${o.cls} mlgDark" data-mlgc="${kind}">${inner()}</div>`;
    }
    // 그림. 1칸 = 화면 1px 이라 선 2px·점(빈 원 2.5px, 고르면 채운 5px)이 PC·모바일에서 똑같아요 (폭은 fit 이 맞춤)
    function picture(kind, W) {
      const p = plot[kind], { o, k, l } = p, H = o.H, L = 26, R = 18, T = 10, B = 24, y0 = H - B, days = l.map(o.day), ax = axis(days, k, Math.max(2, Math.min(7, Math.floor((W - L - R) / 46))));
      const X = q => r1(L + 8 + q * (W - L - R - 8)), Y = v => r1(T + (10 - v) * (y0 - T) / 10), on = o.metrics.filter(m => !off[m[0]]), xs = ax.pos.map(X), dots = l.length < 2 || (W - L - R - 8) / (l.length - 1) >= 7;
      Object.assign(p, { W, H, xs, days, on, Y, vals: l.map(r => on.map(m => val(m, r))) });
      const grid = [0, 2, 4, 6, 8, 10].map(v => `<line class="mlgL" x1="${L}" x2="${W - R + 6}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('');
      const lines = on.map((m, j) => { const pts = p.vals.map((r, i) => r[j] === null ? null : [xs[i], Y(r[j])]).filter(Boolean);
        return (pts.length > 1 ? `<path data-line="${m[0]}" fill="none" stroke="${m[2]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" d="M${pts.map(q => q.join(' ')).join('L')}"/>` : '') + (dots || pts.length === 1 ? pts.map(q => `<circle data-dot="${m[0]}" cx="${q[0]}" cy="${q[1]}" r="2.5" fill="#343438" stroke="${m[2]}" stroke-width="1.5"/>`).join('') : ''); }).join('');
      return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="추이 그래프 · 기록 ${l.length}회">${grid}${ax.ticks.map(t => `<text x="${X(t.p)}" y="${H - 6}" text-anchor="middle">${t.t}</text>`).join('')}${lines}<g class="mlgX"></g></svg>`;
    }
    // 카드 폭에 맞춰 다시 그려요 (화면에 들어간 직후·창 크기가 바뀔 때)
    function fit() { document.querySelectorAll('[data-mlgv]').forEach(v => { const kind = v.dataset.mlgv, w = v.clientWidth; if (!w || !plot[kind] || plot[kind].W === w) return; plot['w' + kind] = w; tip(v); v.querySelector('svg').outerHTML = picture(kind, w); }); }
    // 말풍선: i 번째 기록의 날짜와 켜진 항목 값. i 가 없으면 숨겨요
    function tip(v, i) {
      const p = plot[v.dataset.mlgv], g = v.querySelector('.mlgX'), t = v.querySelector('.mlgTip'); if (i == null) { g.innerHTML = ''; t.hidden = true; delete v.dataset.i; return; }
      if (v.dataset.i === String(i)) return; v.dataset.i = i; const x = p.xs[i], top = p.Y(10), end = p.Y(0);
      g.innerHTML = `<line class="mlgCur" x1="${x}" x2="${x}" y1="${top}" y2="${end}"/>` + p.on.map((m, j) => p.vals[i][j] === null ? '' : `<circle cx="${x}" cy="${p.Y(p.vals[i][j])}" r="5" fill="${m[2]}"/>`).join('');
      t.innerHTML = `<b>${dayText(p.days[i])}</b>` + p.on.map((m, j) => `<span><i style="background:${m[2]}"></i>${m[1]}<em>${p.vals[i][j] === null ? '–' : p.vals[i][j]}</em></span>`).join(''); t.hidden = false;
      const w = t.offsetWidth, h = t.offsetHeight, side = q => Math.max(0, Math.min(p.W - w, q));
      // 왼쪽·오른쪽 × 위·아래 중 선을 가장 덜 가리는 자리. 같으면 있던 자리 그대로
      const pts = []; p.vals.forEach((r, q) => r.forEach((u, j) => { if (u === null) return; pts.push([p.xs[q], p.Y(u)]); const z = p.vals[q + 1] && p.vals[q + 1][j]; if (z != null) pts.push([(p.xs[q] + p.xs[q + 1]) / 2, p.Y((u + z) / 2)]); }));
      const spots = [[side(x + 12), top], [side(x - 12 - w), top], [side(x + 12), end - h - 4], [side(x - 12 - w), end - h - 4]].map(([l, y], q) => ({ l, y, q, n: pts.filter(c => c[0] > l - 5 && c[0] < l + w + 5 && c[1] > y - 5 && c[1] < y + h + 5).length + (x > l - 8 && x < l + w + 8 ? 99 : 0) - (v.dataset.q === String(q) ? .5 : 0) }));
      const z = spots.reduce((a, c) => c.n < a.n ? c : a); v.dataset.q = z.q; t.style.left = z.l + 'px'; t.style.top = z.y + 'px';
    }
    if (typeof document !== 'undefined') {
      const css = document.createElement('style'); css.textContent = '.mlgDark.mlgDark{background:#343438;color:#fff;border:0;box-shadow:none}.mlgDark .mlgT{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:0 0 14px}.mlgDark .mlgT h2,.mlgDark .mlgT h3{margin:0;color:#fff;font-weight:650}.mlgDark .mlgT small{display:block;margin-top:3px;font-size:13px;font-weight:400;color:#bdbdc3}' +
        '.mlgR{display:inline-flex;background:#444449;border-radius:10px;padding:3px}.mlgR button{border:0;margin:0;background:none;font:inherit;font-size:13px;font-weight:500;color:#d1d1d5;padding:5px 11px;border-radius:8px;cursor:pointer;white-space:nowrap}.mlgR button[aria-pressed=true]{background:#ffe278;color:#262629;font-weight:600}.mlgDark button:focus-visible,.mlgDark select:focus-visible,.mlgV:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
        '.mlgDark [data-mlgm]{border:0;margin:0;background:none;font:inherit;color:#fff;cursor:pointer}.mlgDark [data-mlgm][aria-pressed=false]{opacity:.38}.mlgDark [data-mlgm] span{display:inline-flex;align-items:center;gap:7px;font-size:13px;font-weight:500;color:#d1d1d5;white-space:nowrap}.mlgDark i{flex:none;width:8px;height:8px;border-radius:50%}.mlgDark strong{font-size:26px;line-height:1.2;font-weight:650;color:#fff}.mlgDark strong small{font-size:13px;font-weight:400;color:#bdbdc3}' +
        '.mlgNow{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:0 0 14px}.mlgNow button{display:flex;flex-direction:column;align-items:center;gap:4px;padding:4px 6px}.mlgNow button+button{border-left:1px solid rgba(255,255,255,.12)!important;border-radius:0}.mlgKey{display:flex;justify-content:center;gap:4px 18px;flex-wrap:wrap;margin:4px 0 -8px}.mlgKey button{min-height:44px;padding:0 4px}' +
        '.mlgPart{display:flex;align-items:center;justify-content:space-between;gap:4px 14px;flex-wrap:wrap;margin:0 0 12px}.mlgPart>b{font-size:15px;font-weight:600}.mlgPart p{display:flex;align-items:baseline;gap:10px;margin:0}.mlgPart p span{font-size:13px;font-weight:400;color:#d1d1d5}.mlgDark .mlgPart select{width:auto!important;max-width:100%;min-height:40px;margin:0 0 0 -2px!important;padding:6px 28px 6px 2px!important;border:0!important;border-radius:6px;font-size:16px;font-weight:600;color:#fff!important;-webkit-appearance:none;appearance:none;background:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%278%27 viewBox=%270 0 12 8%27%3E%3Cpath d=%27M1 1.5l5 5 5-5%27 fill=%27none%27 stroke=%27%23fff%27 stroke-width=%271.6%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27/%3E%3C/svg%3E") no-repeat right 8px center/12px 8px!important}.mlgPart option{color:#262629;background:#fff}' +
        '.mlgV{position:relative;touch-action:pan-y;border-radius:6px}.mlgDark .mlgV svg{display:block;width:100%;height:auto;margin:0;stroke:none;fill:none}.mlgV text{fill:#bdbdc3;font-size:11px;font-weight:400}.mlgL{stroke:rgba(255,255,255,.12);stroke-width:1}.mlgCur{stroke:rgba(255,255,255,.5);stroke-width:1}.mlgE{margin:0;padding:48px 0;text-align:center;color:#bdbdc3}.mlgTip{position:absolute;padding:7px 10px;border-radius:8px;background:#fff;color:#262629;font-size:12px;pointer-events:none}.mlgTip[hidden]{display:none}.mlgTip b{display:block;margin-bottom:2px;font-weight:600}.mlgTip span{display:flex;align-items:center;gap:6px;line-height:1.55;font-weight:500;white-space:nowrap}.mlgTip em{margin-left:auto;padding-left:10px;font-style:normal;font-weight:650}'; document.head.appendChild(css);
      const over = e => e.target.closest && e.target.closest('[data-mlgv]'), hide = x => document.querySelectorAll('[data-mlgv][data-i]').forEach(v => v !== x && tip(v));
      const near = e => { const v = over(e); hide(v); if (!v) return; const p = plot[v.dataset.mlgv], x = e.clientX - v.getBoundingClientRect().left; let i = 0; p.xs.forEach((q, j) => { if (Math.abs(q - x) < Math.abs(p.xs[i] - x)) i = j; }); tip(v, i); };
      document.addEventListener('pointermove', near); document.addEventListener('pointerdown', near); window.addEventListener('resize', fit);
      document.addEventListener('focusout', e => { const v = over(e); if (v) tip(v); });
      document.addEventListener('keydown', e => { const v = over(e); if (!v) return; const n = plot[v.dataset.mlgv].xs.length, i = v.dataset.i === undefined ? n : +v.dataset.i; if (e.key === 'Escape') tip(v); else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); tip(v, Math.max(0, Math.min(n - 1, i + (e.key === 'ArrowLeft' ? -1 : 1)))); } });
      document.addEventListener('click', e => {   // 항목 켜고 끄기. 마지막 하나는 끄지 않아요
        const b = e.target.closest && e.target.closest('[data-mlgm]'); if (!b) return; const c = b.closest('[data-mlgc]'), kind = c.dataset.mlgc, m = b.dataset.mlgm;
        if (!off[m] && plot[kind].o.metrics.filter(x => !off[x[0]]).length < 2) return; off[m] = !off[m];
        c.innerHTML = draw[kind](); c.querySelector(`[data-mlgm="${m}"]`).focus({ preventScroll: true });
      });
      document.addEventListener('change', e => { if (e.target.matches && e.target.matches('[data-mlgsel]')) plot[e.target.closest('[data-mlgc]').dataset.mlgc].o.pickRegion(e.target.value); });
    }
    if (typeof document !== 'undefined') document.addEventListener('click', e => {   // 누른 칸만 다시 그려요 (화면 전체를 다시 그리지 않음)
      const h = e.target.closest && e.target.closest('[data-mlg]'), r = e.target.closest && e.target.closest('[data-mlgr]'), p = e.target.closest && e.target.closest('[data-mlgto]');
      if (p) turn(p, p.dataset.mlgto, p === p.parentNode.lastElementChild ? 1 : -1);
      if (h && body[h.dataset.mlg]) { const k = h.dataset.mlg, on = h.getAttribute('aria-expanded') !== 'true', b = h.nextElementSibling; open[k] = on; h.setAttribute('aria-expanded', on); b.hidden = !on; b.innerHTML = on ? body[k]() : ''; }
      if (r) { const c = r.closest('[data-mlgc]'), kind = c.dataset.mlgc; range[kind] = r.dataset.mlgr; c.innerHTML = draw[kind](); const f = c.querySelector('[aria-pressed=true]'); if (f) f.focus({ preventScroll: true }); }
    });
    if (typeof document !== 'undefined') document.addEventListener('change', e => { if (e.target.matches && e.target.matches('[data-mlgs]')) turn(e.target, e.target.value); });
    // 통증 이력(부위 1곳) 저장: 건수 제한 없이 서버가 받는 크기(45,000자)까지 모두 보관. 넘칠 때만 '처음 기록'은 남기고 두 번째로 오래된 것부터 빼요 (12-22 진우님: 처음 기록이 가장 중요)
    const KEEP_MAX = 43000;
    function keep(hist) {
      const h = hist.slice().sort((a, b) => a.d.localeCompare(b.d)), size = h.map(e => JSON.stringify(e).length + 1); let sum = size.reduce((a, b) => a + b, 0), n = 0;
      while (sum > KEEP_MAX && h.length - n > 2) sum -= size[++n];
      return n ? [h[0], ...h.slice(n + 1)] : h;
    }
    const reset = () => { [open, body, cur, page, off].forEach(o => Object.keys(o).forEach(k => delete o[k])); };   // 회원을 새로 열 때: 가장 최근 달로, 그래프 항목은 모두 켜기
    return { RANGES, pick, axis, pager, keep, fold, chart, COND, VAS, rangeOf, reset, label };
  })();
  /* MONTHLOG END */
  window.MLOG = MLOG;
  window.KO = KO;   // v37 화면 코드(회원 목록·상담·수업 추가)도 같은 검색을 써요
  const API = String(window.TEAM_API || '');
  const PASS_KEY = 'teamPass';
  const T = window.TEAM = { api: API, today: '', role: '', slot: '', gen: 1, adminIdx: 0, siteUrl: '', staff: [], codes: [], cIdx: {}, raw: null, prev: null, busy: 0 };
  const $ = s => document.querySelector(s);
  const esc = t => String(t == null ? '' : t).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const nowIso = () => new Date().toISOString();
  const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const newId = () => 'm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  // [12-22 진우님] 상담일 / 체험 예약 날짜 따로 (PC leadDayOf·leadTrialOf 와 같은 규칙). 예전 기록은 데이터 그대로, 읽을 때만:
  //   '체험 PT 예정'인데 상담일이 저장한 날·오늘보다 뒤면 그 날짜 = 체험 예약 날짜, 상담일 = 저장한 날
  const leadH = h => { const at0 = h.at ? Date.parse(h.at) : NaN, at = isNaN(at0) ? '' : new Date(at0 + 9 * 3600e3).toISOString().slice(0, 10), td = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const old = !h.trialDate && h.stage === '체험 PT 예정' && !!h.date && (h.date > (at || '9999') || h.date > td);
    return { date: old ? (at && at < h.date ? at : '') : h.date, trial: (h.trialDate || (old ? h.date : '')) + (h.time ? ' ' + h.time : ''), stage: h.stage, body: h.body }; };
  const ERR = { NEED_REASON: '삭제 사유를 2글자 이상 적어 주세요.', REFUNDED: '환불 완료된 수강권은 삭제할 수 없어요.', REFUND_WAIT: '환불 요청 중인 수강권이에요. 먼저 중단 취소 후 삭제해 주세요.', OLD_LESSONS: '오래된 수업이 연결된 수강권이라 삭제할 수 없어요.', LEAD_NO_APP: '상담 회원은 회원앱을 쓰지 않아요. 정식 회원으로 전환한 뒤 발급해 주세요.', ALREADY: '이미 중단된 수강권이에요.', NOT_FOUND: '기록을 찾지 못했어요. 새로고침 후 다시 시도해 주세요.', DUP_DATE: '같은 날짜에 이미 수업일지가 있어요. 누적 기록에서 그 일지를 [수정]해 주세요. 같은 날 두 번째 수업이면 스케줄에 그 시간 일정을 먼저 등록해 주세요.', DONE: '이미 완료된 수업이라 임시저장할 수 없어요. [수정 완료 및 전송]을 눌러 주세요.', NO_CONTENT: '운동 종목·내용을 적어 주세요.', BAD_DATE: '날짜를 오늘이나 지난 날짜로 골라 주세요.', BAD_VALUE: '입력값 범위를 확인해 주세요.', BAD_PASS: '비밀번호가 맞지 않거나 권한이 중지됐어요.', LOCKED: '비밀번호를 여러 번 틀려서 잠시 막혔어요. 10분 뒤에 다시 시도해 주세요.', FORBIDDEN: '내 담당 회원이 아니라서 저장할 수 없어요.', NO_SERVER: '서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.', DUP_ALIAS: '이미 쓰는 닉네임이에요.', BAD_ALIAS: '한글·영문·숫자 1~10자로 입력해 주세요.', DUP_COLOR: '다른 강사가 쓰는 색이에요.', SAME_PASS: '이전 강사 비밀번호가 그대로예요. 새 비밀번호를 정한 뒤 발급해 주세요.', PASS_LEN: '비밀번호는 6~40자로 정해 주세요.', PASS_TAKEN: '다른 강사가 쓰는 비밀번호예요. 다르게 정해 주세요.', BAD_SLOT: '강사 계정을 찾지 못했어요.', LEGACY: '아직 예전 방식 서버라 여기서 바꿀 수 없어요.', HAS_MEMBERS: '보류 중인 회원·상담 회원을 먼저 이관해 주세요.', BAD_OWNER: '담당으로 지정할 수 없는 강사예요.', BAD_PAY: '급여 설정 값을 확인해 주세요.', EXISTS: '이미 회원번호가 있어요.', CONVERTED: '이미 수강 회원으로 전환됐어요.', BAD_PASS_VALUE: '횟수와 금액을 확인해 주세요.', BAD_PASS_DATE: '결제일·시작일·만료일·기준일을 확인해 주세요. (만료일은 오늘 이후, 결제일·시작일·기준일은 오늘까지)', BAD_METHOD: '결제수단(현금·카드·계좌이체)과 금액을 확인해 주세요.', PAY_SUM: '결제수단별 금액의 합계가 결제금액과 같아야 해요.', ON_HOLD: '홀딩을 먼저 해제해 주세요.', ON_HOLD_LESSON: '홀딩 기간이에요. 홀딩을 해제한 뒤 차감 수업을 기록해 주세요.', CLOSED: '정산 마감된 달이에요. 대표가 마감을 해제해야 고칠 수 있어요.', NOT_READY: '모든 강사의 횟수 확인과 미작성 일지 정리가 끝나고, 그 달이 지나야 마감할 수 있어요.', MISSING_LOGS: '미작성 일지가 있어요. 일지를 먼저 작성해 주세요.', NO_LOGS: '이 달에 정산할 수업일지가 없어요.', PAID: '지급 완료된 달은 마감을 해제할 수 없어요.', NOT_CLOSED: '마감되지 않은 달이에요.', TOO_OLD: '오래된 달은 정산 화면에서 다룰 수 없어요.', BAD_MONTH: '이 달은 아직 확인할 수 없어요.', HAS_ISSUES: '정산 기준 확인 필요 항목을 먼저 해결해 주세요.', CONFIRMED: '확정된 정산이에요. 확정 취소 후 바꿀 수 있어요.', NOT_CONFIRMED: '확정되지 않은 정산이에요.', NEED_WHY: '사유를 적어 주세요.', USE_PAY_SETTING: '급여 설정은 적용 시작 월과 함께 저장해 주세요.', NO_CHANGE: '바뀐 내용이 없어요.', STOPPED: '권한이 중지된 강사예요.', BAD_LEAD_DATE: '상담일은 오늘까지예요. 앞으로의 날짜는 체험 예약 날짜에 넣어 주세요.', BAD_TRIAL_DATE: '체험 예약 날짜는 1년 안으로 골라 주세요.', NEED_TRIAL_DATE: '체험 예약 시간을 넣으려면 체험 예약 날짜도 골라 주세요.' };
  const errMsg = e => ERR[e && e.message] || ('저장하지 못했어요. (' + (e && e.message) + ')');

  const READS = { tall: 1, tsales: 1, all: 1, ver: 1, texam: 1 };
  async function rpc(req) {
    if (!API) throw new Error('NO_SERVER');
    req.as = 'coach'; req.pass = req._pass || T.pass; delete req._pass;
    const write = !READS[req.op] && !((req.op === 'tapp' || req.op === 'tnotify') && req.act !== 'set');   // 회원앱 관리·알림 설정 조회는 저장이 아니에요
    if (write && T.vers && T.lastAll) req.vers = T.vers;   // 저장 응답에 바뀐 탭만 함께 받아요 (저장 뒤 전체를 다시 받지 않게)
    let r; const t0 = performance.now(), op = req.op + (req.act ? ':' + req.act : '') + (req.full ? (req.vers ? ':부분' : ':full') : '');
    if (write) busyPill(1);
    T.inflight = (T.inflight || 0) + 1;
    try {
      for (let tries = 0; ; tries++) {
        // 실패 원인을 나눠서 기록해요: 네트워크(요청이 서버에 못 감) / 응답 형식(구글 오류 화면 등 JSON 아님) / 서버가 보낸 오류 코드
        let why = '', res = null;
        try { res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req), redirect: 'follow' }); }
        catch (e) { why = '네트워크' + (navigator.onLine === false ? '(오프라인)' : ''); }
        if (res) { const txt = await res.text().catch(() => ''); try { r = JSON.parse(txt); } catch (e) { why = '응답 형식 HTTP ' + res.status + (/<title>([^<]{1,60})/i.exec(txt) ? ' ' + /<title>([^<]{1,60})/i.exec(txt)[1] : ''); } }
        if (!why) break;
        T.time(op, t0, null, false, why);
        if (write || tries >= 1) throw new Error('NO_SERVER');   // 조회만 1초 뒤 한 번 더 시도해요 (저장은 중복될 수 있어 자동 재시도 안 함)
        await new Promise(ok => setTimeout(ok, 1000));
      }
    } finally { if (write) busyPill(-1); T.inflight--; }
    T.time(op, t0, r && r.t, !!(r && r.ok), r && !r.ok ? String(r.error || 'ERR') : '');
    if (r && r.ok && r.sync && r.sync.ok) { T.pendingSync = r.sync; T.pendingAt = Date.now(); }
    if (r && r.ok) return r;
    const err = new Error((r && r.error) || 'ERR'); err.r = r; throw err;
  }
  T.rpc = rpc;
  // 응답 속도 기록 (설정 → 응답 속도에서 확인). 서버 처리 시간(t)이 오면 함께 남겨요
  T.timings = [];
  T.time = (op, t0, st, ok, why) => { const ms = Math.round(performance.now() - t0); T.timings.unshift({ op, ms, server: st && st.total != null ? st.total : null, ok, why: why || '', at: new Date().toTimeString().slice(0, 8) }); if (!ok) console.warn('[team] 실패 ' + op + ' ' + (why || '')); T.timings.length = Math.min(T.timings.length, 40); console.info('[team] ' + op + ' ' + ms + 'ms' + (st && st.total != null ? ' (서버 ' + st.total + 'ms)' : '')); };
  // 처리 중 표시 (저장·전송 요청이 서버에 가 있는 동안 화면 위에 작게)
  let busyN = 0;
  function busyPill(d) {
    busyN = Math.max(0, busyN + d);
    let el = document.getElementById('busyPill');
    if (!el) { el = document.createElement('div'); el.id = 'busyPill'; el.setAttribute('role', 'status'); el.textContent = '서버에 저장하는 중…'; document.body.appendChild(el); }
    el.classList.toggle('on', busyN > 0);
  }
  // 받은 데이터에 합치기: 부분 응답(partial)이면 바뀐 탭만 바꿔 끼워요
  const verN = v => Number(String(v || '0').split('-')[0]) || 0;
  function merge(r) {
    if (!r || !r.all) return null;
    if (!r.partial || !T.lastAll || !T.lastTm) { T.vers = r.vers || null; T.verN = verN(r.all.ver); return [r.all, r]; }
    if (verN(r.all.ver) < (T.verN || 0)) return [T.lastAll, T.lastTm];   // 늦게 도착한 예전 응답은 버려요
    const A = Object.assign({}, T.lastAll, r.all, { data: Object.assign({}, T.lastAll.data, r.all.data) }), M = Object.assign({}, T.lastTm);
    Object.keys(r).forEach(k => { if (k !== 'all' && k !== 't' && k !== 'sync') M[k] = r[k]; });
    M.mustChangePass = !!r.mustChangePass;   // 부분 응답에도 매번 새로 (바꾼 뒤 예전 표시가 남지 않게)
    T.vers = r.vers || T.vers; T.verN = verN(r.all.ver);
    return [A, M];
  }
  // 전체 데이터 (all + tall) 한 번에. 처음이 아니면 바뀐 탭만 받아요. 서버가 예전 버전이면 두 번 나눠 받아요
  async function fetchAll() {
    try { const r = await rpc({ op: 'tall', full: true, vers: T.lastAll ? T.vers || undefined : undefined }); if (r.all) return merge(r); }
    catch (e) { if (e.message !== 'BAD_OP') throw e; }
    return Promise.all([rpc({ op: 'all' }), rpc({ op: 'tall' })]);
  }

  /* ── 로그인 화면 ── */
  function loginView(msg) {
    $('nav').hidden = true;
    $('header').innerHTML = '<span class=logo>BODY OFF GYM</span>';
    $('main').innerHTML = '<section class="box pad"><h1>BODY OFF TEAM</h1><p class=muted>강사용 앱' + (/test|테스트/i.test(window.TEAM_ENV || '') ? ' · 테스트 서버' : '') + '</p>' +
      '<form id=loginForm><label>비밀번호<input id=teamPw type=password autocomplete=current-password required></label>' +
      (msg ? '<p class=warn role=alert>' + esc(msg) + '</p>' : '') + '<button class=btn>로그인</button></form></section>';
    $('#loginForm').onsubmit = e => { e.preventDefault(); enter($('#teamPw').value, false); };
    setTimeout(() => { const p = $('#teamPw'); if (p) p.focus(); }, 50);
  }
  function loading(t) { $('nav').hidden = true; $('main').innerHTML = '<section class="box pad"><p class=muted>' + esc(t || '불러오는 중이에요…') + '</p></section>'; }

  async function enter(pw, silent) {
    T.pass = pw; loading();
    try {
      const [all, team] = await fetchAll();
      try { localStorage.setItem(PASS_KEY, pw); } catch (e) { /* 무시 */ }
      start(all, team);
      if (team.mustChangePass && T.forceChange) T.forceChange();   // [12-18] 임시 비밀번호 → 새 비밀번호부터
    } catch (e) {
      if (e.message === 'BAD_PASS') { try { localStorage.removeItem(PASS_KEY); } catch (e2) { /* 무시 */ } }
      loginView(e.message === 'BAD_PASS' && silent ? '다시 로그인해 주세요.' : (ERR[e.message] || ERR.NO_SERVER));
    }
  }

  T.enter = (pw, silent) => enter(pw, silent);
  T.logout = () => logout(false);
  let started = false;
  function start(all, team) {
    T.today = team.today || kstToday();
    const d = new Date(T.today + 'T00:00:00Z');
    T.dateLabel = (d.getUTCMonth() + 1) + '월 ' + d.getUTCDate() + '일 ' + '일월화수목금토'[d.getUTCDay()] + '요일';
    T.siteUrl = team.siteUrl || all.siteUrl || '';
    if (!started) {
      const src = document.getElementById('v37src').textContent;
      const s = document.createElement('script'); s.textContent = src; document.body.appendChild(s);   // v37 화면 코드 실행 (샘플 데이터는 아래에서 지워요)
      started = true; overrides(); lessonUi(); schedUi(); compUi();
    }
    apply(all, team);
    ownerFilter = admin ? me() : -1;   // [12-22 진우님] 대표는 회원 목록이 '전체 회원'이 아니라 대표 담당부터
    $('nav').hidden = false;
    go(0);
  }

  /* ══════════ [12-22 진우님] 선수 시합 (서버 tcomp, 계산은 공통 COMP — PC 와 같은 데이터·규칙) ══════════
     회원 상세 '시합' 탭(선수만)·목록 배지·선수 시합 필터·스케줄 마커와 카드·임박 안내.
     수업 건수·빈 시간·겹침·수강권·정산에는 넣지 않고, 컨디션·통증은 복사하지 않고 날짜로 연결만 해요 */
  const TROPHY = '<svg class=cpI viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v3.5M8.5 20.5h7"/></svg>';
  function compUi() {
    const W = window, OLD = {};   // OLD = 90일이 지난 기록 (버튼을 눌렀을 때만): 회원 ID → { notes, checkins, pains } | 'busy'
    const all = () => (T.raw && T.raw.comps) || [], byId = id => all().find(x => x._id === id) || null, idxOf = cid => T.cIdx[cid];
    const ath = i => { const p = people[i]; return !!p && !p.gone && !p.prospect && p.kind === '선수'; };
    const compsOf = i => ath(i) ? all().filter(x => x.clientId === cidOf(i)) : [];
    const TONE = { '예정': 'plan', '진행 중': 'now', '결과 미기록': 'miss', '완료': 'done', '취소': 'off' };
    const chip = x => { const s = COMP.state(x); return '<span class="cpC cp-' + TONE[s] + '">' + s + '</span>'; }, major = x => COMP.major(x) ? '<span class="cpC cp-major">주요 시합</span>' : '';
    const rows = (col, cid) => { const o = OLD[cid], ids = new Set(), out = []; (T.raw[col] || []).concat(o && o !== 'busy' ? o[col] : []).forEach(x => { if (x.clientId === cid && !ids.has(x._id)) { ids.add(x._id); out.push(x); } }); return out; };
    const hist = p => { const h = Array.isArray(p.hist) ? p.hist.filter(e => e && e.d) : []; return h.length ? h.slice().sort((a, b) => a.d.localeCompare(b.d)) : [{ d: p.updatedAt || '', v: Number(p.vas) || 0 }]; };

    /* 목록 배지 · 선수 시합 필터 */
    T.cpF = '';
    const FILTERS = [['', '전체 회원'], ['all', '전체 선수'], ['7', '7일 내 시합 예정'], ['14', '14일 내 시합 예정'], ['major', '주요 시합'], ['miss', '시합 결과 미기록']];
    const filtered = i => { const l = compsOf(i), f = T.cpF; return f === '7' || f === '14' ? COMP.within(l, +f) : f === 'major' ? COMP.upcoming(l).filter(COMP.major) : f === 'miss' ? COMP.missing(l).sort((a, b) => b.start.localeCompare(a.start)) : COMP.upcoming(l); };
    const found = (i, q) => T.cpF && q ? (T.cpF === 'all' ? compsOf(i).filter(x => x.status !== '취소') : filtered(i)).filter(x => COMP.hit(x, q)).sort((a, b) => (COMP.endOf(a) < COMP.today()) - (COMP.endOf(b) < COMP.today()) || a.start.localeCompare(b.start)) : [];
    T.cpBadge = i => {
      const on = page === 1 && !stack.length, x = on ? found(i, q)[0] || filtered(i)[0] : COMP.next(compsOf(i)); if (!x) return '';
      return '<span class=cpB>' + TROPHY + '<b>' + (COMP.dday(x) && x.status === '예정' ? COMP.dday(x) : COMP.state(x)) + '</b><span>· ' + esc(x.name) + '</span></span>';
    };
    T.cpBase = list => !T.cpF ? list : list.filter(i => T.cpF === 'all' ? ath(i) : filtered(i).length);
    T.cpHit = (i, q) => found(i, q).length > 0;
    T.cpSort = list => !T.cpF || q ? list : list.slice().sort((a, b) => { const x = filtered(a)[0], y = filtered(b)[0]; return !x || !y ? !x - !y : T.cpF === 'miss' ? y.start.localeCompare(x.start) : x.start.localeCompare(y.start); });
    T.cpSel = () => '<select class=cpSel aria-label="선수 시합 필터" onchange="TEAM.cpSet(this.value)">' + FILTERS.map(([v, l]) => '<option value="' + v + '"' + (v === T.cpF ? ' selected' : '') + '>' + l + '</option>').join('') + '</select>';
    T.cpSet = v => { T.cpF = v; q = ''; draw(); };
    T.cpNear = () => { consulting = 0; if (admin) ownerFilter = me(); go(1); T.cpSet('7'); };
    T.cpHome = list => { const n = list.filter(i => COMP.within(compsOf(i), 7).length).length; return n ? '<button class=row onclick="TEAM.cpNear()"><span class="badge cpBg">' + TROPHY + '</span><span class=grow>7일 내 시합 예정</span>' + n + '명' + I(6) + '</button>' : ''; };

    /* 회원 상세 > 시합 (세로 배치) */
    const cut = x => [x.event, x.rival ? 'vs ' + x.rival : '', x.place].filter(Boolean).map(esc).join(' · ');
    const ago = d => { const n = COMP.days(d, COMP.today()); return n === 0 ? '오늘' : n === 1 ? '어제' : n > 0 ? n + '일 전' : ''; };
    const dow = d => ' (' + '일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()] + ')', dot = d => d.slice(5).replace('-', '.'), days = x => x.start.replace(/-/g, '.') + dow(x.start) + (COMP.multi(x) ? ' ~ ' + (x.end.slice(0, 4) === x.start.slice(0, 4) ? dot(x.end) : x.end.replace(/-/g, '.')) + dow(x.end) : '');
    const metrics = cid => {   // 최근 기록 그대로 (없으면 미기록), PC 와 같은 값
      const L = (T.raw.checkins || []).filter(x => x.clientId === cid).sort((a, b) => b.date.localeCompare(a.date))[0], ps = (T.raw.pains || []).filter(p => p.clientId === cid), lastD = p => hist(p).pop().d;
      const top = ps.filter(p => +p.vas > 0).sort((a, b) => b.vas - a.vas)[0], pd = top ? lastD(top) : ps.map(lastD).sort().pop() || '';
      const ld = L && (L.sleep != null || L.fatigue != null) ? L.date : '', rec = d => dot(d) + ' 기록 · ' + ago(d);
      const cell = (l, v, d) => '<div><span>' + l + '</span>' + (v == null || v === '' ? '<b class=z>미기록</b>' : '<b>' + v + (typeof v === 'number' ? '<small> / 10</small>' : '') + '</b>') + (d && d !== ld ? '<em>' + dot(d) + ' 기록</em>' : '') + '</div>';   // 통증 기록일이 컨디션과 다르면 그 칸에 따로
      return '<div class=cpMh><b>최근 컨디션</b><small>' + (ld ? rec(ld) : '') + '</small></div><div class=cpM>' + cell('수면의 질', L ? L.sleep : null) + cell('근육 피로도', L ? L.fatigue : null) + cell(top ? '통증 · ' + esc(labelOf(top.regionId)) : '통증', top ? +top.vas : ps.length ? '없음' : null, pd) + '</div>';
    };
    const oldBtn = cid => OLD[cid] === 'busy' ? '<p class=muted>불러오는 중이에요…</p>' : OLD[cid] ? '' : bt('90일 지난 기록 불러오기', "TEAM.cpOld('" + cid + "')");
    const resBtn = (x, cls) => COMP.began(x) ? bt(x.status === '완료' ? '결과 수정' : '결과 기록', "TEAM.cpResult('" + x._id + "')", cls) : '<button type=button class="' + cls.replace(' svHot', '') + ' cpWait" disabled>결과 기록 · ' + dot(x.start) + '부터</button>';   // 시작 전에는 언제부터 적을 수 있는지 보여 줘요
    W.compTab = () => {
      const cid = cidOf(u), L = compsOf(u), up = COMP.upcoming(L), past = COMP.past(L), x = up[0], ev = y => [y.event, y.rival ? 'vs ' + y.rival : ''].filter(Boolean).map(esc).join(' · '), dd = x && COMP.dday(x), cnt = n => '<small class=cpN>' + n + '건</small>';
      const ns = rows('notes', cid).filter(n => n.match || n.cat === '시합·일정').sort((a, b) => b.date.localeCompare(a.date));
      const main = x ? '<div class=cpMain><div class=cpT><small>가장 가까운 시합</small>' + major(x) + chip(x) + '</div><div class=cpTop><div class="cpTile' + (/^D-/.test(dd) ? '' : ' w') + '"><b>' + dd + '</b><span>' + dot(x.start) + dow(x.start) + '</span>' + (COMP.multi(x) ? '<span>~ ' + dot(x.end) + dow(x.end) + '</span>' : '') + '</div><div class=cpInfo><h3>' + esc(x.name) + '</h3>' + (ev(x) ? '<p>' + ev(x) + '</p>' : '') + (x.place ? '<p>' + esc(x.place) + '</p>' : '') + '</div></div>' + metrics(cid) +
        '<small>시합 전 관리 메모</small><p class="keep' + (x.prep ? '' : ' muted') + '">' + (x.prep ? esc(x.prep) : '미기록') + '</p>' + bt('컨디션 기록 보기 ↗', 'tab(0)', 'cpLk') + '<div class="cpE two">' + resBtn(x, 'mini') + bt('상세 · 수정 〉', "TEAM.cpView('" + x._id + "')") + '</div></div>' : '<p class=muted>예정된 시합이 없어요.</p>';
      const old = y => { const r = y.result, ln = (l, s) => s ? '<div><dt>' + l + '</dt><dd>' + esc(s) + '</dd></div>' : ''; return '<div class=cpOld><div class=cpT><small>' + days(y) + '</small>' + major(y) + chip(y) + '</div><h3>' + esc(y.name) + '</h3>' + (cut(y) ? '<p class=muted>' + cut(y) + '</p>' : '') + '<dl class=cpRes>' + (r && y.status === '완료' ? ln('결과', r.outcome) + ln('복기', r.memo) : y.status === '취소' ? ln('사유', y.cancelWhy) : '') + '</dl><div class=cpE>' + (COMP.state(y) === '결과 미기록' ? bt('+ 경기 결과 기록', "TEAM.cpResult('" + y._id + "')") : '') + bt('상세 기록 보기 〉', "TEAM.cpView('" + y._id + "')", 'cpLk') + '</div></div>'; };
      return title('다가오는 시합' + cnt(up.length), bt('+ 시합 추가', 'TEAM.cpForm()', 'mini hot')) + box(main) + up.slice(1).map(y => '<button type=button class="box cpR" onclick="TEAM.cpView(\'' + y._id + '\')"><span class=grow><b>' + esc(y.name) + '</b><small>' + days(y) + (cut(y) ? ' · ' + cut(y) : '') + '</small></span>' + major(y) + '<span class="cpC cp-plan">' + COMP.dday(y) + '</span></button>').join('') +
        title('지난 시합' + cnt(past.length), past.length > 1 ? bt(T.cpAsc ? '오래된 순 ⌄' : '최근순 ⌄', 'TEAM.cpAsc=!TEAM.cpAsc;draw()', 'cpLk') : '') + box((T.cpAsc ? past.reverse() : past).map(old).join('') || '<p class=muted>지난 시합이 없어요.</p>') +
        '<details class="box pad cpNt"' + (T.cpNt ? ' open' : '') + ' ontoggle="TEAM.cpNt=this.open"><summary><b>기존 시합 관련 특이사항</b><small>이전 기록 원문 보기 · ' + ns.length + '건</small></summary>' + (ns.map(n => { const reg = L.find(y => y.noteId === n._id); return '<div class=entry><div class=line><b class=grow>' + md(n.date) + (n.matchTitle ? ' · ' + esc(n.matchTitle) : '') + '</b>' + (reg ? bt('등록한 시합', "TEAM.cpView('" + reg._id + "')") : bt('시합으로 등록', "TEAM.cpForm('',{note:'" + n._id + "'})")) + '</div>' + (n.text ? '<p class=keep>' + esc(n.text) + '</p>' : '') + '</div>'; }).join('') || '<p class=muted>최근 90일 안에 적은 기록이 없어요.</p>') + oldBtn(cid) + '</details>';
    };
    T.cpOld = async (cid, id) => {   // 누를 때만 그 회원 것 한 번. id 가 있으면 열려 있는 결과·상세 화면도 다시
      if (OLD[cid]) return; OLD[cid] = 'busy';
      try { const d = (await rpc({ op: 'tmember', clientId: cid })).data || {}; OLD[cid] = { notes: d.notes || [], checkins: d.checkins || [], pains: d.pains || [] }; } catch (e) { delete OLD[cid]; alert(errMsg(e)); }
      draw(); if (id && sheet.open) { const f = $('#cpF'), v = f && read(f); f ? T.cpResult(id, v) : T.cpView(id); }
    };
    const pf = W.profile;
    W.profile = i => { if (t === 5 && !ath(i)) t = 1; const x = COMP.next(compsOf(i)), h = pf(i); return x ? h.replace('</small></div>', () => '</small><button type=button class=cpHd onclick="tab(5)">' + T.cpBadge(i) + '</button></div>') : h; };

    /* 등록·수정 / 상세 / 결과·취소 */
    const inp = (l, n, v, x) => '<label>' + l + (x && x.rows ? '<textarea name=' + n + ' rows=' + x.rows + ' maxlength=' + x.max + ' placeholder="' + esc(x.ph || '') + '">' + esc(v || '') + '</textarea>' : '<input name=' + n + ' type=' + (x && x.type || 'text') + ' maxlength=' + (x && x.max || 80) + ' placeholder="' + esc(x && x.ph || '') + '" value="' + esc(v || '') + '">') + '</label>';
    const err = m => { const e = $('#cpErr'); if (e) { e.textContent = m; e.scrollIntoView({ block: 'nearest' }); } };
    const read = f => { const F = new FormData(f), o = Object.fromEntries(F); o.pains = F.getAll('pain'); return o; };
    T.cpForm = (id, o) => {
      const x = id ? byId(id) : null, cid = x ? x.clientId : cidOf(u), i = idxOf(cid), n = o && o.note ? rows('notes', cid).find(y => y._id === o.note) : null; if (!ath(i)) return;
      const v = x || { name: n && n.matchTitle || '', start: n ? n.date : COMP.today(), event: people[i].goal || '', level: '일반 시합' };   // 특이사항에서는 날짜·적어 둔 대회명만 채워요 (본문은 해석하지 않아요)
      T.cpLen = COMP.span(v.start, v.end && v.end !== v.start ? v.end : '');
      T.cpS = { id: x ? x._id : COMP.newId(), cid, rev: x ? x.rev : 0, isNew: !x, noteId: n ? n._id : '' };
      panel(x ? '시합 수정' : '시합 등록', '<form id=cpF novalidate oninput="TEAM.cpDate(event)" onsubmit="event.preventDefault();TEAM.cpSave(this)"><small>' + esc(names[i]) + (people[i].goal ? ' · ' + esc(people[i].goal) : '') + '</small>' + inp('대회명 *', 'name', v.name, { ph: '예: 동계 테니스 대회' }) +
        '<div class=pair>' + inp('시작일 *', 'start', v.start, { type: 'date' }) + inp('종료일 (선택)', 'end', v.end && v.end !== v.start ? v.end : '', { type: 'date' }) + '</div>' + inp('종목·부문', 'event', v.event) + inp('상대 선수·팀 (선택)', 'rival', v.rival, { ph: '상대 입력' }) + inp('장소 (선택)', 'place', v.place) +
        '<fieldset class="pick cpLv" role=radiogroup><legend>대회 중요도</legend>' + ['일반 시합', '주요 시합'].map(l => '<label><input type=radio name=level value="' + l + '"' + (l === v.level ? ' checked' : '') + '><span>' + l + '</span></label>').join('') + '</fieldset>' +
        inp('시합 전 관리 메모 · 코치만 봐요', 'prep', v.prep, { rows: 3, max: 1000, ph: '훈련 목표, 준비 사항, 컨디션 관리 등' }) + '<div class=warn role=alert id=cpErr></div><div class=cpF2>' + bt('취소', x ? "TEAM.cpView('" + id + "')" : 'sheet.close()', 'btn') + '<button class="btn svHot">저장</button></div></form>');
    };
    T.cpDate = e => { const t = e.target, f = t.form; if (t.name === 'start') f.end.value = COMP.moveEnd(t.value, f.end.value, T.cpLen); if (t.name === 'end') T.cpLen = COMP.span(f.start.value, t.value); };   // 시작일을 옮기면 종료일도 같은 기간만큼
    const send = async (req, msg, done) => {
      const S = T.cpS; if (!S || T.cpBusy) return; T.cpBusy = true; err('');
      sheet.querySelectorAll('button.btn').forEach(b => { b.disabled = true; });
      try { const r = await teamOp(Object.assign({ op: 'tcomp', id: S.id, clientId: S.cid, rev: S.rev }, req)); await reload(); toast(typeof msg === 'function' ? msg(r) : msg); done(); }
      catch (e) {
        if (e.message === 'BAD_PASS') return;
        if (e.message === 'CHANGED') { await reload(); const x = byId(S.id), l = x && (x.log || []).slice(-1)[0]; if (x) S.rev = x.rev; err(COMP.ERR.CHANGED + (l ? ' (' + (l.byName || '') + ' ' + l.act + ((l.changes || []).length ? ': ' + l.changes.map(c => c[0] + ' ' + (c[2] || '없음')).join(', ') : '') + ')' : '')); }
        else err(COMP.ERR[e.message] || errMsg(e));
      } finally { T.cpBusy = false; sheet.querySelectorAll('button.btn').forEach(b => { b.disabled = false; }); }
    };
    T.cpSave = f => {
      const S = T.cpS, r = read(f); delete r.pains;
      if (!r.name.trim()) return err(COMP.ERR.NO_NAME); if (!r.start) return err('시작일을 골라 주세요.'); if (r.end && r.end < r.start) return err('종료일이 시작일보다 빨라요.');
      return send({ act: 'save', rec: r, noteId: S.noteId || undefined }, S.isNew ? '시합을 등록했어요' : COMP.savedMsg, () => S.isNew ? sheet.close() : T.cpView(S.id));
    };
    const conds = x => rows('checkins', x.clientId).filter(c => c.date >= x.start && c.date <= COMP.today()).sort((a, b) => a.date.localeCompare(b.date));
    const pains = x => rows('pains', x.clientId).flatMap(p => hist(p).filter(h => h.v >= 1 && h.d >= x.start && h.d <= COMP.today()).map(h => ({ k: h.d + '|' + p.regionId, d: h.d, r: p.regionId, v: h.v }))).sort((a, b) => a.d.localeCompare(b.d));
    const cTxt = c => '수면 ' + (c.sleep ?? '-') + ' · 피로 ' + (c.fatigue ?? '-') + ' · 스트레스 ' + (c.stress ?? '-'), aged = x => COMP.days(x.start, COMP.today()) > 85;
    const oldIn = x => aged(x) && !OLD[x.clientId] ? bt('90일 지난 기록 불러오기', "TEAM.cpOld('" + x.clientId + "','" + x._id + "')") : '';
    T.cpResult = (id, keep) => {
      const x = byId(id); if (!x) return; const r = x.result || {}, cs = conds(x), ps = pains(x), after = cs.find(c => c.date >= COMP.endOf(x));
      const v = keep || { outcome: r.outcome, memo: r.memo, plan: r.plan, cond: x.result ? r.cond || '' : after ? after.date : '', pains: (r.pains || []).map(p => p.d + '|' + p.r) }, known = new Set(ps.map(p => p.k));
      if (!keep || !T.cpS || T.cpS.id !== id) T.cpS = { id, cid: x.clientId, rev: x.rev };
      const pk = v.pains.filter(k => !known.has(k)).map(k => ({ k, d: k.split('|')[0], r: k.split('|')[1], v: '' })).concat(ps);
      panel(x.status === '완료' ? '결과 수정' : '결과 기록', '<form id=cpF novalidate onsubmit="event.preventDefault();TEAM.cpDone(this)"><small>' + esc(x.name) + ' · ' + COMP.range(x) + '</small>' + inp('경기 결과', 'outcome', v.outcome, { max: 200, ph: '순위, 승패, 스코어 등' }) +
        '<label>경기 후 컨디션 (기존 기록 연결)<select name=cond><option value="">연결 안 함</option>' + (v.cond && !cs.some(c => c.date === v.cond) ? '<option selected value="' + esc(v.cond) + '">' + md(v.cond) + ' 기록</option>' : '') + cs.map(c => '<option value="' + c.date + '"' + (c.date === v.cond ? ' selected' : '') + '>' + md(c.date) + ' · ' + cTxt(c) + '</option>').join('') + '</select></label>' +
        '<fieldset class=cpK><legend>통증·불편 사항 (기존 기록 연결)</legend>' + (pk.map(p => '<label><input type=checkbox name=pain value="' + esc(p.k) + '"' + (v.pains.includes(p.k) ? ' checked' : '') + '><span>' + md(p.d) + ' ' + esc(labelOf(p.r)) + (p.v ? ' ' + p.v + '점' : '') + '</span></label>').join('') || '<small>시합 시작일 뒤에 적은 통증 기록이 없어요.</small>') + '</fieldset>' + oldIn(x) +
        inp('경기 복기', 'memo', v.memo, { rows: 4, max: 2000 }) + inp('이후 트레이닝 관리 방향', 'plan', v.plan, { rows: 3, max: 1000 }) + '<div class=warn role=alert id=cpErr></div><div class=cpF2>' + bt('취소', "TEAM.cpView('" + id + "')", 'btn') + '<button class="btn svHot">' + (x.status === '완료' ? '저장' : '저장하고 완료') + '</button></div></form>');
    };
    T.cpDone = f => { const r = read(f), id = T.cpS.id; return send({ act: 'result', result: { outcome: r.outcome, memo: r.memo, plan: r.plan, cond: r.cond, pains: r.pains.map(k => ({ d: k.split('|')[0], r: k.split('|')[1] })) } }, '결과를 저장했어요', () => T.cpView(id)); };
    T.cpView = id => {
      const x = byId(id); if (!x) return; const i = idxOf(x.clientId), r = x.result, dl = a => '<dl class=cpL>' + a.map(([l, v]) => v ? '<dt>' + l + '</dt><dd>' + v + '</dd>' : '').join('') + '</dl>', keep = s => s ? '<span class=keep>' + esc(s) + '</span>' : '';
      const ck = r && r.cond ? conds(x).find(c => c.date === r.cond) : null, pk = r ? pains(x) : [], when = s => { const k = new Date(Date.parse(s) + 9 * 3600e3).toISOString(); return k.slice(0, 10).replace(/-/g, '.') + ' ' + k.slice(11, 16); };
      T.cpS = { id, cid: x.clientId, rev: x.rev };
      panel(esc(x.name), '<div class=cpH>' + (x.status === '예정' && COMP.dday(x) ? '<span class=cpD>' + TROPHY + COMP.dday(x) + '</span>' : '') + major(x) + chip(x) + '</div>' +
        dl([['선수', '<button type=button class=cpGo onclick="TEAM.cpGo(\'' + x.clientId + '\')">' + esc(names[i]) + ' 〉</button>'], ['일정', COMP.range(x)], ['종목·부문', esc(x.event || '')], ['상대', esc(x.rival || '')], ['장소', esc(x.place || '')], ['시합 전 메모', keep(x.prep)], ['취소 사유', x.status === '취소' ? esc(x.cancelWhy || '') : '']]) +
        (r ? '<h4 class=cpS>결과 · 복기</h4>' + dl([['경기 결과', esc(r.outcome || '')], ['경기 후 컨디션', r.cond ? md(r.cond) + ' · ' + (ck ? cTxt(ck) : '기록을 불러오지 않았거나 지워졌어요') : ''], ['통증·불편', (r.pains || []).map(p => { const y = pk.find(z => z.k === p.d + '|' + p.r); return md(p.d) + ' ' + esc(labelOf(p.r)) + (y ? ' ' + y.v + '점' : ''); }).join(', ')], ['경기 복기', keep(r.memo)], ['이후 방향', keep(r.plan)]]) + (r.cond || (r.pains || []).length ? oldIn(x) : '') : '') +
        fold('변경 이력 ' + (x.log || []).length + '건', (x.log || []).slice().reverse().map(l => '<div class=entry><b>' + esc(l.act) + '</b> <small>' + esc(l.byName || '') + ' · ' + when(l.at) + (l.why ? ' · ' + esc(l.why) : '') + '</small>' + (l.changes || []).map(c => '<br><small>' + esc(c[0]) + ': ' + esc(c[1] || '없음') + ' → ' + esc(c[2] || '없음') + '</small>').join('') + '</div>').join('')) +
        '<div class=warn role=alert id=cpErr></div>' + (x.status !== '취소' ? resBtn(x, 'btn svHot') : '') + '<div class=pair>' + bt('날짜·내용 수정', "TEAM.cpForm('" + id + "')", 'btn') + (x.status === '취소' ? bt('예정으로 되돌리기', 'TEAM.cpStatus()', 'btn') : bt('시합 취소', "TEAM.cpCancel('" + id + "')", 'btn cancelBooking')) + '</div>');
    };
    T.cpCancel = id => { const x = byId(id); if (x) panel('시합 취소', '<form id=cpF onsubmit="event.preventDefault();TEAM.cpStatus(this)"><small>' + esc(x.name) + ' · ' + COMP.range(x) + '</small>' + inp('취소 사유 (선택)', 'why', '', { max: 200 }) + '<div class=warn role=alert id=cpErr></div><button class="btn cancelBooking">시합 취소</button>' + bt('그대로 두기', "TEAM.cpView('" + id + "')", 'btn') + '</form>'); };
    T.cpStatus = f => { const id = T.cpS.id; return send(f ? { act: 'status', status: '취소', why: read(f).why } : { act: 'status', status: '예정' }, f ? '시합을 취소했어요' : '예정으로 되돌렸어요', () => T.cpView(id)); };
    T.cpGo = cid => { sheet.close(); go(1); openMember(idxOf(cid)); tab(5); };

    /* 스케줄: 날짜 아래 마커 + 그날 시합 카드. 받은 데이터(대표 전체, 강사 담당 선수) 중 보고 있는 강사 것만 */
    const day = (d, cs) => COMP.on(all(), d).filter(x => { const i = idxOf(x.clientId); return ath(i) && cs.includes(own(i)); });
    T.cpMark = (d, cs) => { const n = day(d, cs).length; return n ? '<span class=cpDot aria-label="시합 ' + n + '건">' + TROPHY + (n > 1 ? n : '') + '</span>' : ''; };
    T.cpDay = (d, cs) => { const l = day(d, cs); return l.length ? '<div class=cpDay>' + l.map(x => { const st = COMP.state(x), dd = COMP.dday(x); return '<button type=button class=cpCard onclick="TEAM.cpView(\'' + x._id + '\')"><span class=cpCt>' + TROPHY + (x.status === '예정' && dd ? (/^D-/.test(dd) ? '시합 ' : '') + dd : '시합') + '<i class=grow></i>' + major(x) + (st === '완료' || st === '결과 미기록' ? chip(x) : '') + '</span><b>' + esc(x.name) + '</b><small>' + esc(names[idxOf(x.clientId)]) + (x.place ? ' · ' + esc(x.place) : '') + '</small></button>'; }).join('') + '</div>' : ''; };

    /* 임박 안내: 작성 중인 수업·훈련 날짜 기준 D-7 ~ D-1 (예약 추가·수정, 수업일지, 과제) */
    const guide = (i, d) => ath(i) && /^\d{4}-\d{2}-\d{2}$/.test(d || '') ? COMP.soon(compsOf(i), d).map(x => '<div class=cpG>' + TROPHY + '<span><b>시합 ' + COMP.dday(x, d) + ' · ' + esc(x.name) + '</b><small>' + COMP.range(x) + ' 시합 예정 · 해당 훈련일의 일정을 확인하세요.</small></span></div>').join('') : '';
    const live = () => document.querySelectorAll('[data-cpg]').forEach(el => {
      const f = el.closest('form'); if (!f) return; const a = f.elements, k = el.dataset.cpg, tp = k === 'book' ? (f.querySelector('input[name=type]:checked') || {}).value : '';
      const i = k !== 'book' ? u : tp === '개인일정' || !a.member || a.member.value === '' ? -1 : Number(a.member.value), td = COMP.today(); let d = a.d ? a.d.value : '';
      if (k === 'a' && d < td) d = td;   // 이미 시작한 과제는 오늘(다음 훈련)부터
      const h = guide(i, d); if (el.innerHTML !== h) el.innerHTML = h;
    });
    T.cpLive = live;
    ['input', 'change'].forEach(e => document.addEventListener(e, () => setTimeout(live, 0)));
    const fl = W.fields;
    W.fields = z => { const h = fl(z); if ((z !== 'l' && z !== 'a') || !ath(u)) return h; setTimeout(live, 0); return h.replace(/<form onsubmit="saveForm\(event\)">/, s => s + '<div data-cpg=' + z + '></div>'); };
    const bk = W.booking;
    W.booking = (id = 0) => { bk(id); const f = sheet.querySelector('form'), d = f && f.elements.d, l = d && d.closest('label'); if (l) { l.insertAdjacentHTML('afterend', '<div data-cpg=book></div>'); live(); } };

    if (!document.getElementById('teamComp')) document.head.insertAdjacentHTML('beforeend', '<style id=teamComp>' +
      '.cpI{width:14px;height:14px;flex:none}.cpB{display:inline-flex;align-items:center;gap:4px;max-width:100%;min-width:0;box-sizing:border-box;padding:3px 8px 3px 6px;border-radius:9px;background:#efeeeb;color:#4a4843;font-size:12px;font-weight:500;line-height:1.4;white-space:nowrap}.cpB b{flex:none;font-weight:600}.cpB>span{min-width:0;overflow:hidden;text-overflow:ellipsis}' +
      '.roster .memberDetailsLine .cpB{flex:none;max-width:calc(100% - 50px)}.person .grow>.cpB,.row .grow>.cpB{margin-left:6px;max-width:62%;vertical-align:middle}.cpHd{display:block;max-width:100%;margin-top:7px;min-height:0;text-align:left}.cpHd .cpB{padding:5px 10px 5px 8px;font-size:13px}.cpBg{background:#efeeeb!important;color:#4a4843}.cpBg svg{width:18px;height:18px}' +
      '#app select.cpSel{display:block;width:auto!important;height:40px!important;min-height:40px!important;margin:0 0 12px!important;padding:8px 34px 8px 13px!important;font-size:14px!important}' +
      '.cpC{flex:none;display:inline-block;font-size:12px;font-weight:500;line-height:1;padding:5px 8px;border-radius:9px;white-space:nowrap}.cp-plan{background:#efeeeb;color:#4a4843}.cp-now{background:#dedcd6;color:#2f2d2a}.cp-done{background:#e4f4ea;color:#2b7450}.cp-miss{background:#fdf0d6;color:#8a5a0c}.cp-off{background:#f1f1f0;color:#7d7a73}.cp-major{background:#fff;color:#3a3834;box-shadow:inset 0 0 0 1px #c9c6be}' +
      '.cpMain small,.cpOld small{color:#77736a}.cpN{margin-left:9px;font-size:13.5px;font-weight:400;color:#77736a}.cpT{display:flex;align-items:center;gap:6px;min-height:26px}.cpT small{flex:1}.cpH{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.cpD{display:inline-flex;align-items:center;gap:6px;font-size:20px;font-weight:700;margin-right:4px}.cpD svg{width:20px;height:20px}' +
      '.cpTop{display:flex;align-items:center;gap:14px;margin:10px 0 15px}.cpTile{flex:none;min-width:96px;box-sizing:border-box;padding:11px 10px;border-radius:14px;background:#f3f2ee;text-align:center}.cpTile b{display:block;font-size:27px;font-weight:700;line-height:1.25}.cpTile.w b{font-size:15.5px;line-height:1.7}.cpTile span{display:block;font-size:13px;color:#6a665e;line-height:1.45}.cpInfo{min-width:0}.cpInfo h3{font-size:19px;font-weight:700;margin:0 0 5px;overflow-wrap:anywhere}.cpInfo p{margin:2px 0;font-size:14px;color:#5f5b53;overflow-wrap:anywhere}' +
      '.cpMh{display:flex;align-items:center;justify-content:space-between;border-top:1px solid #e9e6df;padding-top:13px}.cpMh b{font-weight:600}.cpMain>.keep{margin:3px 0}.cpE{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px}.cpE .mini{min-height:42px;background:#fff;border:1px solid #e2dfd8}.cpE.two{margin-top:0}.cpE.two .mini{flex:1}#app .cpWait,#sheet .cpWait{background:#f3f2ee;color:#77736a;border:0;font-weight:500;opacity:1}.cpLk{min-height:42px;font-size:14px;color:#5f5b53}.cpOld{padding:4px 0 6px}.cpOld+.cpOld{border-top:1px solid #e9e6df;margin-top:10px;padding-top:14px}.cpOld h3{font-size:17px;font-weight:600;margin:6px 0 2px;overflow-wrap:anywhere}.cpOld>p{margin:0;font-size:14px}.cpRes{margin:0;font-size:14.5px}.cpRes>div{display:grid;grid-template-columns:34px minmax(0,1fr);gap:6px;margin-top:5px}.cpRes dt{color:#77736a}.cpRes dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden}.cpNt summary{display:block;list-style:none;position:relative;padding-right:22px}.cpNt summary::-webkit-details-marker{display:none}.cpNt summary:after{content:"›";position:absolute;right:2px;top:8px;font-size:20px;font-weight:400;color:#aaa69c}.cpNt[open] summary:after{transform:rotate(90deg)}.cpNt summary b{font-weight:600}.cpNt summary small{display:block;margin-top:4px;font-weight:400;color:#77736a}' +
      '.cpM{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;margin:9px 0 13px}.cpM>div{background:#f8f7f3;border-radius:12px;padding:10px 9px;min-width:0}.cpM span{display:block;font-size:12px;color:#77736a;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.cpM b{display:block;font-size:21px;font-weight:700;line-height:30px}.cpM b small{font-size:12px;font-weight:400;color:#77736a}.cpM b.z{font-size:14px;font-weight:500;color:#8d897f}.cpM em{display:block;font-style:normal;font-size:11.5px;line-height:1.45;color:#85817a}' +
      '.cpS{font-size:14px;font-weight:600;color:#5f5b53;margin:18px 0 4px}button.box.cpR{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:14px 16px;margin:10px 0;text-align:left;min-width:0}.cpR .grow{min-width:0}.cpR .grow>*{display:block;overflow-wrap:anywhere}.cpR b{font-weight:600}.cpR small{color:#77736a;margin-top:3px;line-height:1.45}#sheet .cpF2{display:grid;grid-template-columns:1fr 2fr;gap:10px;margin-top:6px}#sheet .cpF2 .btn:not(.svHot){background:#fff;color:#232326;border:1px solid #dfddd6}#sheet .cpLv label{flex:none}#sheet .cpLv label span{border:0;border-radius:99px;background:#f3f2ee;color:#3a3834;font-weight:500;padding-inline:20px}#sheet .cpLv input:checked+span{background:#ffe37c;color:#232326;font-weight:600}' +
      '.cpL{display:grid;grid-template-columns:86px minmax(0,1fr);gap:9px 10px;margin:14px 0 0;font-size:14.5px}.cpL dt{color:#77736a}.cpL dd{margin:0;overflow-wrap:anywhere}.cpL:empty{display:none}.cpGo{font-weight:600;text-decoration:underline;text-underline-offset:3px}#sheet .cpH{margin-top:8px}#sheet details{margin-top:16px}.cpK{border:0;margin:14px 0 0;padding:0;display:grid;gap:4px}.cpK legend{font-weight:600;padding:0 0 4px}#sheet .cpK legend{color:#5f5b53;font-size:14px}#sheet .cpK label{display:flex;align-items:center;gap:9px;margin:0;min-height:36px;font-weight:400}.cpK input{width:20px;height:20px;margin:0;flex:none}' +
      '.svD{align-content:start}.svDayH{flex-wrap:wrap}.cpDot{display:inline-flex;align-items:center;gap:1px;height:15px;margin-top:-4px;font-size:10.5px;font-weight:600;line-height:1;color:#5b5851}.cpDot svg{width:15px;height:15px}.cpDay{display:grid;gap:7px;margin:0 0 10px}.cpCard{display:block;width:100%;box-sizing:border-box;padding:13px 15px;border:1px solid #e3e0d8;border-radius:16px;background:#f3f2ee;color:#2f2d2a;text-align:left;min-width:0}.cpCt{display:flex;align-items:center;gap:7px;min-height:22px;font-size:13px;font-weight:500}.cpCt>svg{width:17px;height:17px}.cpCard>b,.cpCard>small{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cpCard>b{font-size:17px;font-weight:600;margin-top:5px}.cpCard>small{margin-top:4px;font-size:13.5px;color:#6a665e}' +
      '.cpG{display:flex;align-items:center;gap:11px;background:#f3f2ee;color:#2f2d2a;border-radius:12px;padding:11px 13px;margin:10px 0 0;line-height:1.4}.cpG svg{width:18px;height:18px}.cpG span{min-width:0;overflow-wrap:anywhere}.cpG b,.cpG small{display:block}.cpG b{font-size:14.5px;font-weight:600}#app .cpG small,#sheet .cpG small{margin-top:2px;font-size:12.5px;line-height:1.4;font-weight:400;color:#77736a}</style>');
  }

  /* ── 서버 데이터 → v37 구조 ── */
  const SPAIN = { head: 'head', 'head-back': 'head', 'neck-front': 'neck', 'neck-back': 'neck', chest: 'chest', abdomen: 'abdomen', 'upper-back': 'upper_back', 'lower-back': 'low_back', 'shoulder-front': 'shoulder', 'shoulder-back': 'shoulder', 'elbow-front': 'elbow', 'elbow-back': 'elbow', 'wrist-front': 'wrist', 'wrist-back': 'wrist', 'hip-front': 'hip', glute: 'glute', 'thigh-front': 'thigh', hamstring: 'hamstring', 'knee-front': 'knee', 'knee-back': 'knee', shin: 'shin', calf: 'calf', 'ankle-front': 'ankle', 'ankle-back': 'ankle' };
  function regionOfPoint(id) {   // v37 몸 그림 점 → 기존 부위 ID (knee-front-right → knee_r)
    const m = /^(.*?)(?:-(right|left))?$/.exec(id), base = SPAIN[m[1]];
    if (!base) return '';
    return m[2] ? base + (m[2] === 'right' ? '_r' : '_l') : base;
  }
  function pointOfRegion(r) {     // 기존 부위 ID → v37 점 (앞쪽 우선). foot 은 '발목·발'
    const side = /_r$/.test(r) ? 'right' : /_l$/.test(r) ? 'left' : '', base = r.replace(/_[rl]$/, '').replace(/^foot$/, 'ankle');
    for (const view of ['front', 'back']) {
      const p = painPointsByView[view].find(x => regionOfPoint(x.id) === (base === r.replace(/_[rl]$/, '') ? r : (side ? base + (side === 'right' ? '_r' : '_l') : base)) || (r.startsWith('foot') && regionOfPoint(x.id) === 'ankle' + r.slice(4)));
      if (p) return p;
    }
    return null;
  }
  const labelOf = (r, pt) => (pt && painPoints.get(pt) ? painPoints.get(pt).label : (pointOfRegion(r) || {}).label) || r;
  const SLEEPQ = { g: '좋음', m: '보통', b: '나쁨' }, DIET = { o: '관리하고 있어요', p: '신경 쓰며 노력 중', x: '관리 안 하고 있어요' };
  const jsDayToV = js => (js + 6) % 7;              // 기존 과제 요일(0=일) → v37(0=월)
  const vDayToJs = v => (Number(v) + 1) % 7;

  function apply(all, tm) {
    Object.keys(T.pay || {}).forEach(k => { if (!T.pay[k].loading) delete T.pay[k]; });   // 기록이 바뀌었을 수 있어서 정산 집계는 다시 받아요
    T.lastAll = all; T.lastTm = tm;
    T.raw = all.data; T.notices = tm.notices || []; T.lessonState = tm.lessonState || {}; T.drafts = tm.lessonDrafts || []; T.methods = tm.methods || ['현금', '카드', '계좌이체'];
    T.role = tm.me.role; T.slot = tm.me.slot; T.gen = tm.me.gen; T.lsSeen = tm.me.lsSeen || '';
    // 강사 목록
    T.staff = tm.staff.slice(); T.codes = T.staff.map(s => s.code);
    const cI = c => { const k = T.codes.indexOf(c); return k < 0 ? T.codes.indexOf('admin') : k; };
    T.cI = cI; T.adminIdx = T.codes.indexOf('admin');
    crew.splice(0, crew.length, ...T.staff.map(s => s.alias || (s.code === 'admin' ? '대표' : s.defName)));   // [12-18] 등록한 이름 우선 (대표도 이름을 정하면 그 이름)
    defaults.splice(0, defaults.length, ...T.staff.map(s => s.defName));
    live.splice(0, live.length, ...T.staff.map(s => s.code === 'admin' || s.active));
    T.palette = tm.palette || [];
    /* [12-22] 강사 팔레트 7색 (PC S_PAL 과 같은 값·같은 규칙): 버터 옐로·샌드·살구는 뺌(노랑 = 다음 수업·선택 강조 전용).
       왼쪽 선 = 예전 진한 색, 배경 = 예전보다 연한 색. 저장된 7색 먼저(앞 강사 우선) → 나머지(색 없음·예전 색)는 순서 색이 비었으면 그것, 아니면 남는 색 */
    staffPalette = [['라벤더', '#aa91dd', '#ede8f9'], ['민트', '#68bc98', '#e5f3ec'], ['피치', '#ee9986', '#f8e9e3'], ['스카이블루', '#77bade', '#e6f2f9'], ['로즈', '#d481aa', '#f4e6ed'], ['세이지', '#88a668', '#e9efe0'], ['더스티 블루', '#7d8fbd', '#e6e9f4']];
    const pal = c => c ? staffPalette.find(p => p[1] === String(c).toLowerCase()) || null : null, auto = [], used = [], P = staffPalette;
    T.staff.forEach((s, k) => { const p = pal(s.color); if (p && !used.includes(p)) { auto[k] = p; used.push(p); } });
    T.staff.forEach((s, k) => { if (!auto[k] && !used.includes(P[k % P.length])) { auto[k] = P[k % P.length]; used.push(auto[k]); } });
    T.staff.forEach((s, k) => { if (!auto[k]) { auto[k] = P.find(p => !used.includes(p)) || P[k % P.length]; used.push(auto[k]); } });
    paint.splice(0, paint.length, ...auto.map(p => p[1]));
    tints.splice(0, tints.length, ...auto.map(p => p[2]));
    admin = T.role === 'admin'; acting = cI(T.slot);
    refreshNames(); selected.clear(); crew.forEach((_, k) => selected.add(k));
    payrollRates.clear(); T.staff.forEach((s, k) => { if (s.pay) payrollRates.set(k, Object.assign({}, s.pay, s.pay.rules ? { rules: s.pay.rules.map(r => Object.assign({ mode: r.rate != null && r.pct == null ? 'fixed' : 'pct' }, r)) } : {})); });   // 서버 규칙 {count,pct} → v37 화면 규칙 {count,mode,pct}
    accounts.splice(0, accounts.length, ...(T.notices || []).filter(n => /권한|이관/.test(n.kind)).slice(-30).reverse().map(n => n.date + ' · ' + n.kind + ' · ' + (n.detail || n.coach || '')));
    // 샘플 비우기
    [slots, refunds, managerNotices, transferRequests, breaks, meetings, audit, recent].forEach(a => a.splice(0, a.length));
    [passes, payrollRecords, payrollAccount].forEach(m => m.clear()); closed.clear();
    [msgs, answers, tasks, reasons, draft, sessionLogs, approved].forEach(o => Object.keys(o).forEach(k => delete o[k]));
    Object.keys(data).forEach(k => delete data[k]);
    // 회원 (인덱스는 다시 불러와도 그대로 유지)
    const D0 = all.data, keep = T.cIdx;
    names.length = 0; people.length = 0; ids.length = 0;
    const creds = {}; (D0.creds || []).forEach(c => { creds[c._id] = c; });
    const order = D0.clients.slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'ko'));
    order.forEach(c => { if (keep[c._id] == null) keep[c._id] = Object.keys(keep).length; });
    T.byIdx = []; Object.keys(keep).forEach(id => { T.byIdx[keep[id]] = id; });
    const by = col => { const o = {}; (D0[col] || []).forEach(r => { (o[r.clientId] = o[r.clientId] || []).push(r); }); return o; };
    const CK = by('checkins'), TR = by('training'), PN = by('pains'), SP = by('selfpain'), TK = by('tasks'), TL = by('tlogs'), MS = by('msgs');
    const leadOf = {}; (tm.leads || []).forEach(l => { if (l.clientId) leadOf[l.clientId] = l; });
    T.byIdx.forEach((cid, i) => {
      const c = D0.clients.find(x => x._id === cid);
      if (!c || c.heldAsLead) { names[i] = ''; people[i] = { name: '', kind: '', coach: -2, gone: true };   /* heldAsLead = 기존 체험PT 회원 → 상담 회원으로 보여요 */ data[i] = { c: [], l: [], p: [], f: [], h: [], a: [], r: [] }; return; }
      names[i] = c.name || '';
      const cr = creds[cid], lead = leadOf[cid];
      people[i] = { _id: cid, closed: c.closed || null, name: c.name || '', kind: c.type === '선수' ? '선수' : '웰니스러버', goal: c.sport || '', sex: c.sex || '', age: c.age == null ? '' : c.age, note: c.note || '', number: cr ? cr.memberNo : '', coach: cI(c.owner || 'admin'), dob: c.dob || '', history: lead ? (lead.history || []).filter(h => !h.deleted).map(leadH) : undefined, raw: c };
      ids.push(i);
      const a = data[i] = { c: [], l: [], p: [], f: [], h: [], a: [], r: [] };
      a.c = (CK[cid] || []).map(x => ({ _id: x._id, d: x.date, x: x.sleep, y: x.fatigue, z: x.stress, sleepH: x.sleepH == null ? '' : x.sleepH, diet: x.diet || '', dietMemo: x.dietMemo || '', by: x.by === 'client' ? (x.editedBy ? '회원 · 코치 수정' : '회원') : '코치', raw: x })).sort((p, q) => q.d.localeCompare(p.d));
      a.l = (TR[cid] || []).filter(x => x.date).map(x => ({ _id: x._id, d: x.date, name: x.ex || (x.status && x.status !== '진행' ? x.status : ''), sets: x.sets || '', rpe: x.rpe == null ? '' : x.rpe, min: x.mins == null ? '' : x.mins, vas: x.vas == null ? '' : x.vas, area: x.painNote || '', comment: x.coachMemo || '', hours: x.sleepH == null ? null : x.sleepH, sleep: SLEEPQ[x.sleepQ] || null, diet: DIET[x.diet] || null, food: x.dietMemo || null, status: x.status || '', kind: x.kind || '일반 운동기록', use: x.kind ? (x.use || '') : '미차감', salary: x.kind ? (x.salary || '') : '제외' /* kind 없음 = 일반 운동기록 (차감·급여 미반영) */, reason: x.reason || '', unlinked: !!x.unlinked, coach: x.coach != null ? cI(x.coach) : cI(c.owner || 'admin'), raw: x })).sort((p, q) => q.d.localeCompare(p.d));
      // 통증: 코치가 반영한 기록(pains.hist) + 회원이 알린 확인 전 통증(selfpain)
      (PN[cid] || []).forEach(p => {
        const h = Array.isArray(p.hist) && p.hist.length ? p.hist : [{ d: p.updatedAt, v: p.vas, m: p.memo }];
        h.forEach(e => { if (e && e.d) a.p.push({ d: e.d, name: labelOf(p.regionId, e.pt), v: e.v, note: e.m || '', state: '반영', by: e.by === 'client' ? '회원' : '코치', region: p.regionId }); });
      });
      (SP[cid] || []).filter(x => !x.seen && !x.none).forEach(x => (x.items || []).forEach(it => {
        const pt = String(it.d || '').split(',')[0].split(':')[0];
        a.p.push({ d: x.date, name: labelOf(it.r, painPoints.has(pt) ? pt : ''), v: it.v, note: '회원 직접 입력', state: '대기', by: '회원', region: it.r, sp: x._id });
      }));
      a.p.sort((p, q) => q.d.localeCompare(p.d) || (p.state === '대기' ? -1 : 1));
      // 과제
      const logs = TL[cid] || [];
      a.a = (TK[cid] || []).slice().sort((p, q) => (p.order || 0) - (q.order || 0) || String(p.start).localeCompare(String(q.start))).map(t => {
        const log = {}; logs.filter(l => l.taskId === t._id).forEach(l => { log[l.date] = l.setsDone == null ? true : l.setsDone >= Math.max(1, Math.min(6, Math.round(+t.sets) || 1)); });
        return { _id: t._id, name: t.name || '', d: t.start || '', end: t.end || '', sets: t.sets || 1, reps: t.dose || '', days: (Array.isArray(t.days) && t.days.length ? t.days : [0, 1, 2, 3, 4, 5, 6]).map(jsDayToV).sort().join(''), note: String(t.how || '').split(' / ').join('\n'), feel: t.feel || '', stop: t.stop || '', video: t.video || '', log, raw: t };
      });
      // 메모: 미확인(read 아님)이 하나라도 있으면 '새 메모' (PC 와 같은 기준. 기간·건수 제한 없음 — 12-22 전에는 최근 14일의 최신 1건만 봐서 놓치는 메모가 있었어요)
      const ms = (MS[cid] || []).filter(x => x.text).sort((p, q) => q.date.localeCompare(p.date));
      if (ms[0]) { msgs[i] = esc(ms[0].text); if (!ms.some(x => !x.read)) answers[i] = '처리함'; }   // 회원 목록 '새 메모' 표시용
      // 오늘 상태 문구 · 과제 종료 알림
      const today = a.c.find(x => x.d === T.today), tp = a.p.filter(x => x.d === T.today).sort((p, q) => q.v - p.v)[0];
      if (tp) reasons[i] = tp.name + ' 통증 ' + tp.v + '점'; else if (today) reasons[i] = '수면 ' + today.x + ' · 피로 ' + today.y + ' · 스트레스 ' + today.z;
      const ends = a.a.map(t => t.end).filter(Boolean);
      if (ends.includes(T.today)) tasks[i] = '오늘 종료'; else if (ends.includes(add(T.today, 1))) tasks[i] = '내일 종료';
      else if (a.a.length && ends.length === a.a.length && ends.every(e => e < T.today) && ends.some(e => e >= add(T.today, -7))) tasks[i] = '과제 종료';
    });
    // 수강권 (TeamApp passes) → v37 passes Map (회원 인덱스별, 시작일 순)
    T.passPlan = tm.passPlan || {};
    const pkey = p => (p.startMode === 'after' ? '9999-12-31' : String(p.start || '')) + '|' + String(p.paid || '') + '|' + String(p.createdAt || '');   // 서버 차감 순서와 같게
    (tm.passes || []).slice().sort((p, q) => pkey(p).localeCompare(pkey(q))).forEach(p => {
      const i = keep[p.clientId]; if (i == null || !people[i] || people[i].gone) return;
      const U = p.usage || {};
      const o = { _id: p._id, type: p.type, mode: p.startMode === 'after' ? 'after' : 'date', days: p.days || null, state: U.state || '', coachName: crew[cI(p.coach)] || '', start: U.aStart || (p.startMode === 'after' ? '' : p.start), end: U.aEnd || (p.startMode === 'after' ? '' : p.end), createdAt: p.createdAt || '', from: p.from || p.start, used0: p.used0 || { regular: 0, service: 0 }, paid: p.paid, cost: p.cost, method: p.method, payments: p.payments || [], log: p.log || [], usage: p.usage || null, regular: +p.regular, service: +p.service, hold: p.hold || undefined, holdReason: p.holdReason || '', closedBy: p.closedBy || '' };
      if (p.payFlag) o.payFlag = p.payFlag; if (p.payOv) o.payOv = p.payOv;   // [12-18] 정산 예외·오버라이드 (결제 수정에서 보여요)
      if (p.stop) { o.stop = Object.assign({ i, coachName: crew[cI(p.stop.coach || p.coach)] || '', saleDate: p.paid, passId: p._id }, p.stop); refunds.push(o.stop); }   // 중단·환불 (서버 TeamApp tpass stop/refund)
      passes.set(i, (passes.get(i) || []).concat([o]));
    });
    // 스케줄 (TeamApp bookings·agenda) → v37 slots·breaks·meetings. 화면 번호(id)는 그릴 때마다 새로, 서버 ID 는 _id
    const SC = tm.sched || { bookings: [], agenda: [], hours: null };
    T.hours = SC.hours || { wk: ['08:00', '22:00'], we: ['08:00', '22:00'] };
    let sn = 0;
    (SC.bookings || []).forEach(b => {
      const i = keep[b.clientId], st = T.staff.find(x => x.code === b.coach);
      const type = b.type || '정규';
      slots.push({ id: ++sn, _id: b._id, coach: cI(b.coach), i: i == null ? -1 : i, type, title: b.title || '', clientId: b.clientId || '', leadId: b.leadId || '', state: b.state || '', name: type === '개인일정' ? (b.title || '개인일정') : b.name || (i != null ? names[i] : ''), d: b.date, time: b.time, len: Number(b.len) || 50, note: (b.adjust ? ADJ : '') + (b.note || ''), series: b.series || null, allDay: !!b.allDay, span: b.span && b.spanN > 1 ? { from: b.spanFrom, to: b.spanTo, n: b.spanN } : null, adjust: b.adjust || '', raw: b, past: !!(st && b.gen && Number(st.gen) !== Number(b.gen)) });
    });
    serial = sn;
    T.cancels = SC.cancels || []; T.passRaw = tm.passes || [];   // [12-20] 사전 취소한 예약(사유 보기용, 시간표·겹침엔 안 들어가요) · 사유 연결용 수강권 원본
    (SC.agenda || []).forEach(x => {
      if (x.kind === 'off') breaks.push({ _id: x._id, c: x.c === 'all' ? -1 : cI(x.c), start: x.start, end: x.end, label: x.label || '' });
      else if (x.kind === 'meet') meetings.push({ _id: x._id, d: x.date, time: x.time, len: Number(x.len) || 60, label: x.label || '' });
    });
    // 상담 회원 (아직 전환 전)
    T.leads = tm.leads || [];
    T.leads.filter(l => !l.clientId).forEach(l => {
      const i = names.length; names.push(l.name);
      people.push({ name: l.name, coach: cI(l.owner), kind: l.kind || '웰니스러버', goal: '', sex: '', age: '', note: '', number: '', history: (l.history || []).filter(h => !h.deleted).map(leadH)   /* [12-22] 삭제한 기록은 보관만 */, prospect: true, leadId: l._id });
      data[i] = { c: [], l: [], p: [], f: [], h: [], a: [], r: [] };
    });
    slots.forEach(b => { if (b.i < 0 && b.leadId && !b.clientId) { const j = people.findIndex(x => x && x.prospect && x.leadId === b.leadId); if (j >= 0) b.i = j; } });   // 상담 회원 체험 예약
    if (typeof u === 'number' && data[u]) m = data[u];   // 열려 있는 회원 화면도 새 데이터로
    // 대표 알림 (TeamApp notices)
    (T.notices || []).slice().reverse().forEach(n => managerNotices.push({ id: n._id, kind: n.kind, i: -1, member: n.member || '', coach: n.coach || '', date: n.date, detail: n.detail || '', ref: n.kind === '환불 요청' ? { status: ((tm.passes || []).find(p => p._id === n.passId) || {}).stop ? (tm.passes.find(p => p._id === n.passId).stop.status) : '완료' } : n.kind === '이관 요청' ? { state: '완료' } : null, read: n.read !== false || !n.by || n.by === 'admin' }));
  }

  async function reload() {
    const ps = Date.now() - (T.pendingAt || 0) < 15000 ? T.pendingSync : null; T.pendingSync = null;
    if (ps) { const m = merge(ps); if (m) { apply(m[0], m[1]); draw(); return true; } }   // 방금 저장 응답에 함께 온 최신 값 (추가 요청 없음)
    try { const [all, tm] = await fetchAll(); apply(all, tm); draw(); return true; }
    catch (e) { if (e.message === 'BAD_PASS') return logout(true); toast('최신 기록을 불러오지 못했어요. 잠시 후 화면을 당겨 새로고침해 주세요.'); console.warn('[team] reload', e); return false; }
  }
  T.reload = reload;
  async function save(ops, okMsg) {   // 기존 형식 그대로 batch 저장 → 성공하면 받은 데이터에 바로 반영해서 다시 그려요 (전체를 다시 받지 않음)
    T.busy++;
    let ok = false;
    try { await rpc({ op: 'batch', ops }); ok = true; toast(okMsg || '저장했어요'); }
    catch (e) { alert(errMsg(e)); if (e.message === 'BAD_PASS') { T.busy--; return logout(true); } }
    finally { T.busy--; }
    if (ok && T.pendingSync) { await reload(); return; }   // 저장 응답에 바뀐 탭이 함께 왔어요 (요청 1번으로 끝)
    if (ok && T.lastAll && T.lastTm) { ops.forEach(localApply); try { apply(T.lastAll, T.lastTm); draw(); if (ops.some(o => o.col === 'training' || o.col === 'clients')) reload();   /* 예전 서버: 수강권 잔여·담당 등 서버 계산 값은 뒤에서 한 번 더 받아요 */ return; } catch (e) { console.warn('[team] local apply', e); } }
    await reload();   // 실패했거나 반영할 수 없으면 서버 값으로 되돌려요
  }
  function localApply(o) {   // PC 화면과 같은 방식: put/patch/del 을 받은 데이터에 그대로 적용
    const D0 = T.lastAll.data; if (!D0[o.col]) D0[o.col] = [];
    const arr = D0[o.col], i = arr.findIndex(x => x._id === o.id);
    if (o.op === 'del') { if (i >= 0) arr.splice(i, 1); return; }
    if (o.op === 'patch') { if (i >= 0) { const d = Object.assign({}, arr[i]); Object.keys(o.data).forEach(k => { if (o.data[k] === null) delete d[k]; else d[k] = o.data[k]; }); arr[i] = d; } return; }
    const doc = Object.assign({ _id: o.id }, o.data); if (i >= 0) arr[i] = doc; else arr.push(doc);
  }
  async function teamOp(req, okMsg) {
    T.busy++;
    try { const r = await rpc(req); if (okMsg) toast(okMsg); return r; }
    catch (e) { if (e.message === 'BAD_PASS') { logout(true); throw e; } throw e; }
    finally { T.busy--; }
  }
  function toast(msg) { const t = $('#toast'); if (!t) return; t.textContent = msg; clearTimeout(T.tt); T.tt = setTimeout(() => { t.textContent = ''; }, 2000); }
  function logout(expired) {
    try { localStorage.removeItem(PASS_KEY); } catch (e) { /* 무시 */ }
    T.pass = ''; if (sheet && sheet.open) sheet.close(); loginView(expired ? '다시 로그인해 주세요.' : '');
    // [12-21 권한] 다른 계정으로 들어갈 때 이전 계정의 회원·수강권·정산·스케줄 기억과 선택 상태가 남지 않게 화면을 새로 열어요 (서버 읽기는 늘지 않아요)
    try { if (expired) sessionStorage.setItem('teamLoginMsg', '다시 로그인해 주세요.'); } catch (e) { /* 무시 */ }
    location.reload();
  }
  const cidOf = i => people[i] && people[i]._id;

  /* ── saveForm 이 로컬에 넣은 기록을 서버에 저장 ── */
  T.persist = function (z, o, u) {
    const cid = cidOf(u), prev = T.prev; T.prev = null;
    if (!cid) return;
    const ops = [];
    if (z === 'c') {   // 컨디션 + 수면·식단 (강사가 대신 입력·수정하면 by:'coach' / editedBy). 회원이 보낸 값과 합쳐서 저장
      const old = prev && prev.raw || {}, num = v => v === '' || v == null || isNaN(+v) ? null : +v;
      const sleepH = num(o.sleepH); if (sleepH != null && (sleepH < 0 || sleepH > 24 || sleepH * 2 % 1)) { alert('수면 시간은 0~24시간, 0.5시간 단위로 적어 주세요.'); return reload(); }
      if (prev && prev._id && prev.d !== o.d) ops.push({ op: 'del', col: 'checkins', id: prev._id });
      const same = prev && prev._id && prev.d === o.d;
      ops.push({ op: 'put', col: 'checkins', id: cid + '_' + o.d, data: Object.assign({}, same ? old : {}, { clientId: cid, date: o.d, sleep: +o.x, fatigue: +o.y, stress: +o.z, sleepH, diet: DIET[o.diet] ? o.diet : '', dietMemo: String(o.dietMemo || '').trim().slice(0, 300), updatedAt: nowIso() },
        same && old.by === 'client' ? { editedBy: T.slot, editedAt: nowIso() } : { by: 'coach' }) });
      delete ops[ops.length - 1].data._id;
    } else if (z === 'l') {
      const old = prev && prev.raw || {}, num = v => v === '' || v == null || isNaN(+v) ? null : +v, on = !o.status || o.status === '진행';
      const mode = T.lessonMode || 'done'; T.lessonMode = '';
      const rec = { clientId: cid, date: o.d, ex: on ? String(o.name || '').trim().slice(0, 1000) : '', sets: on ? String(o.sets || '').slice(0, 300) : '', rpe: on ? num(o.rpe) : null, mins: on ? num(o.min) : null, painNote: on ? String(o.area || '').slice(0, 300) : '', vas: on ? num(o.vas) : null, coachMemo: on ? String(o.comment || '').slice(0, 300) : '',
        status: o.status || '진행', kind: o.kind || '정규 PT', use: o.use || '', salary: o.salary || '', reason: String(o.reason || '').slice(0, 200) };
      if (o.kind === '일반 운동기록') {   // 일반 운동기록: 예전처럼 바로 저장 (수업 칸 없음 · 차감·급여·발행 없음)
        if (old.kind) { alert('완료된 수업은 일반 운동기록으로 바꿀 수 없어요. 수업 유형을 다시 골라 주세요.'); return reload(); }
        if (prev && prev._id && prev.d !== o.d) ops.push({ op: 'del', col: 'training', id: prev._id });
        const r2 = Object.assign({}, old, rec, { name: names[u], by: 'coach', updatedAt: nowIso() }); ['status', 'kind', 'use', 'salary', 'reason', '_id'].forEach(k => delete r2[k]);
        ops.push({ op: 'put', col: 'training', id: cid + '_' + o.d, data: r2 });
      } else {   // 임시저장 / 수업 완료 및 전송 — 서버가 한 번에 처리 (같은 수업 ID 유지, 중복 차감·중복 발행 없음)
        const draftId = T.draftId; T.draftId = '';
        T.reqId = T.reqId || ('q' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6));   // 같은 요청을 다시 보내도 한 번만 저장·차감
        const sb = T.slotBk; T.slotBk = null;   // [12-23] 스케줄에서 연 예약 (같은 날 두 번째 수업 구분)
        const req = mode === 'draft' ? { op: 'tlesson', act: 'draft', clientId: cid, id: draftId || '', rec } : { op: 'tlesson', act: 'complete', clientId: cid, id: prev && prev._id || '', draftId: draftId || '', reqId: T.reqId, rec, bk: sb && sb.i === u && sb.d === o.d ? sb.id : '' };
        if (admin && mode !== 'draft' && o.teacher && o.teacher !== (old.teacher || '')) req.teacher = o.teacher;   // 대표가 쓸 때 실제 진행 강사 지정 (이력은 서버)
        T.busy++;
        teamOp(req, mode === 'draft' ? '임시저장했어요. 회원앱에는 보이지 않아요' : prev && prev._id ? '수정해서 회원에게 다시 보냈어요' : '수업을 완료하고 회원에게 보냈어요')
          .then(async r => { T.reqId = ''; T.busy--; T.busy++; const ok = await reload(); if (ok && mode !== 'draft' && r && r.id && !m.l.some(x => x._id === r.id)) alert('서버에는 저장됐지만 화면에 아직 보이지 않아요. 잠시 뒤 새로고침해 주세요.'); else if (r && r.linkWhy) toast('저장했어요 · 수강권 연결 안 됨: ' + r.linkWhy); })
          .catch(e => { if (e.message === 'DUP_DATE' || e.message === 'DONE') T.reqId = ''; alert(errMsg(e) + (mode === 'draft' ? '' : '\n차감·발행은 되지 않았어요. 다시 눌러 주세요.')); return reload(); }).finally(() => { T.busy--; });
        return;
      }
    } else if (z === 'a') {
      const old = prev && prev.raw || null, id = old ? prev._id : newId();
      const days = String(o.days || '').split('').map(vDayToJs).sort();
      ops.push({ op: 'put', col: 'tasks', id, data: Object.assign({}, old || {}, { clientId: cid, name: String(o.name || '').trim(), how: String(o.note || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean).join(' / '), feel: String(o.feel || '').trim().slice(0, 200), stop: String(o.stop || '').trim().slice(0, 200), video: String(o.video || '').trim(), days, start: o.d || T.today, end: o.end || '', sets: Math.max(1, Math.min(6, Math.round(+o.sets) || 1)), dose: String(o.reps || '').trim().slice(0, 60), order: old ? (old.order || 1) : data[u].a.reduce((n, x) => Math.max(n, +(x.raw && x.raw.order) || 0), 0) + 1 }) });
      delete ops[0].data._id;
      const xp = T.exPicked; T.exPicked = null;   // [12-21] 운동사전에서 불러온 운동 → 내 최근 사용 (같은 저장 요청, PC 와 같은 pref 문서)
      if (xp && T.slot) { const pf = T.exPref(); ops.push({ op: 'put', col: 'exercises', id: 'pref_' + T.slot, data: { pref: T.slot, fav: pf.fav.slice(0, 300), recent: [xp].concat(pf.recent.filter(x => x !== xp)).slice(0, 30) } }); }
    } else if (z === 'p') {
      const pt = (painPointsByView.front.concat(painPointsByView.back)).find(p => p.label === o.name);
      const region = pt ? regionOfPoint(pt.id) : '';
      if (!region) { alert('몸 그림에서 부위를 골라 주세요.'); return reload(); }
      const ex = (T.raw.pains || []).find(p => p.clientId === cid && p.regionId === region);
      const hist = ex ? (Array.isArray(ex.hist) && ex.hist.length ? ex.hist.slice() : [{ d: ex.updatedAt, v: ex.vas, s: ex.symptoms || [], m: ex.memo || '' }]) : [];
      const nh = MLOG.keep(hist.filter(e => !(e.d === o.d && (e.pt || '') === pt.id) && !(e.d === o.d && !e.pt)).concat([{ d: o.d, v: +o.v, s: [], m: String(o.note || '').trim(), by: 'coach', pt: pt.id }]));
      const l = nh[nh.length - 1];
      ops.push({ op: 'put', col: 'pains', id: cid + '_' + region, data: { clientId: cid, regionId: region, vas: l.v, symptoms: l.s || [], memo: l.m || '', updatedAt: l.d, hist: nh } });
    } else {
      alert('운동검사 입력은 다음 단계에서 연결해요. 지금은 PC 화면에서 입력해 주세요.'); return reload();
    }
    save(ops);
  };

  /* ── 스케줄 (v37 화면 그대로, 저장은 서버 TeamApp tsched) ── */
  const ADJ = '일정 조정 필요 · ';   // 담당 이관 뒤 새 강사 일정과 겹친 예약 (목록에 그대로 보여요, 수정하면 사라져요)
  const toMin = t => Number(String(t).slice(0, 2)) * 60 + Number(String(t).slice(3, 5));
  const hoursOf = d => { const h = T.hours || { wk: ['08:00', '22:00'], we: ['08:00', '22:00'] }, w = new Date((d || T.today) + 'T00:00:00Z').getUTCDay(); return w === 0 || w === 6 ? h.we : h.wk; };
  T.hs = d => toMin(hoursOf(d)[0]); T.he = d => toMin(hoursOf(d)[1]);
  T.hoursLabel = () => { const h = T.hours || {}; return h.wk && h.we && h.wk.join() !== h.we.join() ? '평일 ' + h.wk.join('–') + ' · 주말 ' + h.we.join('–') : (h.wk || ['08:00', '22:00']).join('–'); };
  const SERR = { TOO_LONG: '기간은 한 번에 200일까지 등록할 수 있어요.', NOT_SERIES: '반복 일정이 아니에요.', BAD_DAYS: '반복 요일을 하나 이상 골라 주세요.', LOGGED_IN_SERIES: '이후 회차가 모두 이미 완료·정산 반영돼서 바꿀 회차가 없어요.', CHANGED: '계산한 뒤 예약·수강권이 바뀌었어요. 바뀐 예약 요약을 확인하고 다시 등록해 주세요.', COUNT_TYPE: '반복 횟수를 직접 입력해 주세요.', NO_LEFT: '새로 만들 횟수가 없어요.', BAD_COUNT: '반복 횟수를 1~200 사이로 적어 주세요.', CONFLICT: '다른 일정과 겹쳐요.', ALL_CONFLICT: '선택한 날짜가 모두 휴무이거나 다른 일정과 겹쳐요.', NO_TITLE: '일정 제목을 적어 주세요.', LEAD_TRIAL: '상담 회원은 체험으로만 예약할 수 있어요.', BAD_TYPE: '개인일정과 수업은 서로 바꿀 수 없어요. 삭제하고 새로 등록해 주세요.', NOT_YET: '당일 취소·노쇼는 수업 당일부터 처리할 수 있어요.', DUP_DATE: '이 날짜에 이미 수업일지가 있어요. 일지에서 수정해 주세요.', DONE_BOOKING: '당일 취소·노쇼로 처리한 예약은 바꿀 수 없어요.', ALL_OFF: '선택한 날짜가 모두 휴무예요.', OFF_OVERLAP: '이미 등록된 휴무와 겹쳐요.', LOGGED_IN_SERIES: '일지를 저장한 수업이 있어서 이후 전체를 함께 바꿀 수 없어요. 하나씩 바꿔 주세요.', CLOSED: '정산 마감된 달이에요.', BAD_TIME: '시간을 확인해 주세요. 하루 안에 끝나야 해요.', BAD_DATE: '날짜를 확인해 주세요. 휴무·회의는 오늘 이후로 잡아요.', BAD_DAYS: '반복할 요일을 선택해 주세요.', TOO_MANY: '한 번에 200회까지 등록할 수 있어요. 종료일을 앞당겨 주세요.', OUT_OF_HOURS: '센터 운영 시간 안에서 골라 주세요.' };
  const sErr = e => SERR[e && e.message] || errMsg(e);
  async function schedCall(req, okMsg) {   // 저장 → 응답에 함께 온 바뀐 스케줄로 다시 그려요
    const r = await teamOp(Object.assign({ op: 'tsched' }, req));
    await reload(); if (okMsg) toast(okMsg);
    return r;
  }
  function schedUi() {
    const W = window;
    /* [12-22] 대한민국 법정공휴일 — 스케줄 '참고용' 표시 (센터 휴무 설정과 별개, 예약·차감·정산에는 쓰지 않아요). PC index.html·모바일 team.js 같은 코드
       근거: 공휴일에 관한 법률·관공서의 공휴일에 관한 규정(2026.4.30 개정: 노동절 5/1·제헌절 7/17 공휴일, 2026년부터), 우주항공청 월력요항(2026·2027)
       - 해마다 자동 계산: 양력 공휴일 + 음력 공휴일(아래 표) + 대체공휴일 규칙(규정 제3조)
       - 음력 표(설날·부처님오신날·추석의 양력 날짜, 한국천문연구원 음력 기준) 2024~2050. 2051년 이후는 이 표에 한 줄씩 더하면 돼요
       - 선거일(임기만료 선거)·임시공휴일은 미리 알 수 없어서 KHOL_EXTRA 에 날짜·이름을 더해요 (정부 발표 뒤) */
    const KHOL_LUNAR = '2024:0210,0515,0917 2025:0129,0505,1006 2026:0217,0524,0925 2027:0207,0513,0915 2028:0127,0502,1003 2029:0213,0520,0922 2030:0203,0509,0912 2031:0123,0528,1001 2032:0211,0516,0919 2033:0131,0506,0908 2034:0219,0525,0927 2035:0208,0515,0916 2036:0128,0503,1004 2037:0215,0522,0924 2038:0204,0511,0913 2039:0124,0430,1002 2040:0212,0518,0921 2041:0201,0507,0910 2042:0122,0526,0928 2043:0210,0516,0917 2044:0130,0505,1005 2045:0217,0524,0925 2046:0206,0513,0915 2047:0126,0502,1004 2048:0214,0520,0922 2049:0202,0509,0911 2050:0123,0528,0930';
    const KHOL_EXTRA = [['2025-01-27', '임시공휴일'], ['2025-06-03', '대통령선거'], ['2026-06-03', '지방선거'], ['2028-04-12', '국회의원선거']];
    const KHOL = (() => {
      const memo = {}, lunar = {};
      KHOL_LUNAR.split(' ').forEach(x => { const [y, r] = x.split(':'); lunar[y] = r.split(','); });
      const iso = t => new Date(t).toISOString().slice(0, 10), add = (d, n) => iso(Date.parse(d + 'T00:00:00Z') + n * 864e5), wd = d => new Date(d + 'T00:00:00Z').getUTCDay();
      const year = y => {
        if (memo[y]) return memo[y];
        const L = [];   // [날짜, 이름, 대체 규칙 a(토·일·겹침) | b(일·겹침, 설·추석) | ''(대체 없음)]
        const P = (md, n, k) => L.push([y + '-' + md, n, k]);
        P('01-01', '신정', ''); P('03-01', '삼일절', 'a');
        if (y >= 2026) P('05-01', '노동절', 'a');
        P('05-05', '어린이날', 'a'); P('06-06', '현충일', '');
        if (y >= 2026) P('07-17', '제헌절', 'a');
        P('08-15', '광복절', 'a'); P('10-03', '개천절', 'a'); P('10-09', '한글날', 'a'); P('12-25', '크리스마스', 'a');
        const r = lunar[y];
        if (r) {
          const s = y + '-' + r[0].slice(0, 2) + '-' + r[0].slice(2), c = y + '-' + r[2].slice(0, 2) + '-' + r[2].slice(2);
          L.push([add(s, -1), '설날 연휴', 'b'], [s, '설날', 'b'], [add(s, 1), '설날 연휴', 'b']);
          L.push([y + '-' + r[1].slice(0, 2) + '-' + r[1].slice(2), '부처님오신날', 'a']);
          L.push([add(c, -1), '추석 연휴', 'b'], [c, '추석', 'b'], [add(c, 1), '추석 연휴', 'b']);
        }
        const out = {}, put = (d, n, sub) => { if (out[d]) out[d].n += '·' + n; else out[d] = { n, sub: !!sub }; };
        L.forEach(([d, n]) => put(d, n));
        KHOL_EXTRA.forEach(([d, n]) => { if (+d.slice(0, 4) === y) put(d, n); });
        // 대체공휴일 (규정 제3조): a = 토·일과 겹치면, b(설·추석) = 일요일과 겹치면, 둘 다 평일에 다른 공휴일과 겹치면 → 다음 첫 비공휴일(토·일·공휴일 아닌 날)
        const byD = {}; L.forEach(x => { (byD[x[0]] = byD[x[0]] || []).push(x); });
        Object.keys(byD).sort().forEach(d => {
          const H = byD[d].filter(x => x[2]), w = wd(d); let n = 0;
          if (!H.length) return;
          if (w === 0) n = H.length; else if (w === 6) n = H.filter(x => x[2] === 'a').length; else n = byD[d].length > 1 ? byD[d].length - 1 : 0;
          for (let k = 0; k < n; k++) {
            let s = add(d, 1); while (out[s] || wd(s) === 0 || wd(s) === 6) s = add(s, 1);
            put(s, '대체공휴일', 1);
          }
        });
        return (memo[y] = out);
      };
      return { of: d => (d && year(+d.slice(0, 4))[d]) || null, year, list: y => Object.entries(year(y)).sort().map(([d, v]) => ({ d, n: v.n, sub: v.sub })) };
    })();

    T.KHOL = KHOL;
    const HOL_TIP = '법정공휴일 (참고용) · 센터 휴무는 설정 → 휴무 설정에서 따로 정해요';
    const holIn = ds => (ds || []).map(d => [d, KHOL.of(d)]).filter(x => x[1]);
    const holTxt = h => h.slice(0, 4).map(([d, x]) => Number(d.slice(5, 7)) + '/' + Number(d.slice(8)) + ' ' + x.n).join(', ') + (h.length > 4 ? ' 외 ' + (h.length - 4) + '회' : '');
    // 기록 완료 = 그 날짜에 수업일지(수업 유형 있는 기록)가 있음. 다른 강사 회원(i=-1)은 화면에 기록이 없어요
    /* [12-23 진우님] 같은 회원이 하루 두 번 수업할 수 있어요. 예약 ↔ 수업일지 짝 (서버 schedPairs_ 와 같은 규칙):
       그날 예약 1건 = 예전 그대로(그 날짜 기록), 2건 이상 = ① 일지의 bk(예약 ID)·예약의 lessonId(노쇼) ② bk 없는 예전 일지는 남은 예약에 시간 순서대로 */
    const dayBooks = (i, d) => slots.filter(x => x.i === i && x.d === d && x.type !== '개인일정' && x._id).sort((p, q) => String(p.time).localeCompare(String(q.time)) || String(p._id).localeCompare(String(q._id)));
    const pairOf = b => {
      if (!(b.i >= 0 && data[b.i]) || b.type === '개인일정') return null;
      const bs = dayBooks(b.i, b.d), L = data[b.i].l;
      if (bs.length <= 1 || !bs.some(x => x._id === b._id)) return L.find(x => x.d === b.d && !!x.kind) || null;
      const rs = L.filter(x => x.d === b.d && x.raw && x.raw.kind).sort((p, q) => String(p.raw.doneAt || p.raw.updatedAt || '').localeCompare(String(q.raw.doneAt || q.raw.updatedAt || '')) || String(p._id).localeCompare(String(q._id)));
      const bk = {}, lg = {}, pair = (x, r) => { bk[x._id] = r; lg[r._id] = x; };
      rs.forEach(r => { const x = bs.find(y => !bk[y._id] && (r.raw.bk ? y._id === r.raw.bk : (y.raw || {}).lessonId === r._id)); if (x) pair(x, r); });
      rs.forEach(r => { if (lg[r._id] || r.raw.bk) return; const x = bs.find(y => !bk[y._id] && !(y.raw || {}).lessonId); if (x) pair(x, r); });
      return bk[b._id] || null;
    };
    logged = b => !!pairOf(b);
    T.slotLog = (b, list) => { const L = pairOf(b); if (L) return list.findIndex(x => x._id === L._id); return dayBooks(b.i, b.d).length >= 2 ? -1 : list.findIndex(x => x.d === b.d); };   // 스케줄에서 연 수업일지: 이 예약의 일지 (없으면 새로)
    // 새 수업일지를 그 날짜에 더 쓸 수 있는가: 그날 예약 2건 이상 + 수업일지가 예약 수보다 적을 때 (일반 운동기록은 예전처럼 하루 1건)
    T.lessonRoom = (i, d, idx, kind) => { if (kind === '일반 운동기록' || !data[i]) return false; const L = data[i].l, ed = idx >= 0 ? L[idx] : null; if (ed && ed.d === d) return false; const n = dayBooks(i, d).length; return n >= 2 && L.filter(x => x.d === d && x !== ed && x.raw && x.raw.kind).length < n && !L.some(x => x.d === d && x !== ed && !(x.raw && x.raw.kind)); };
    W.overlayRows = d => slots.filter(b => b.d === d && !b.past).map(b => Object.assign({}, b, { name: b.i >= 0 ? names[b.i] : b.name })).filter(b => selected.has(b.coach)).map(b => Object.assign({}, b, { a: toMin(b.time), end: toMin(b.time) + b.len })).sort((a, b) => a.a - b.a || a.coach - b.coach);
    // 회원 고르기: 강사 = 본인 담당 회원, 대표 = 모든 회원 (대신 등록하면 처리자로 남아요)
    W.optionsFor = (v = '', sel = -1) => '<option value="">회원 선택</option>' + KO.order((admin ? ids : staffIds()).filter(i => people[i] && !people[i].gone && !people[i].prospect && KO.hit(v, names[i], [people[i].number])), v, i => names[i], i => [people[i].number]).map(i => '<option value="' + i + '" ' + (sel === i ? 'selected' : '') + '>' + esc(names[i]) + ' · ' + (admin && people[i].coach !== me() ? crew[people[i].coach] + ' · ' : '') + people[i].kind + ' ' + (people[i].number || '') + '</option>').join('');
    // 대표: 스케줄 도구에 '운영 시간'
    const cal = W.calendarPage;
    W.calendarPage = () => { const h = cal(); return admin ? h.replace('＋ 센터 회의</button>', '＋ 센터 회의</button>' + bt('운영 시간', 'TEAM.hoursPanel()')) : h; };
    // 일정 유형 5가지: 정규·서비스·체험·개인일정 (+ 센터 회의는 '＋ 센터 회의'). 2:1·그룹 수업은 없어요
    const TYPES = ['정규', '서비스', '체험', '개인일정'];
    if (!document.getElementById('teamSched2')) document.head.insertAdjacentHTML('beforeend', '<style id=teamSched2>' +
      '.pick{display:flex;gap:6px;flex-wrap:wrap;margin:4px 0 10px;border:0;padding:0}.pick legend{font-size:13px;color:#8a877f;font-weight:700;margin-bottom:4px;padding:0}.pick label{flex:1 1 22%;margin:0}.pick input{position:absolute;opacity:0}.pick span{display:block;text-align:center;padding:10px 4px;border:1px solid #d9d5c8;border-radius:12px;background:#fff;font-size:13.5px;font-weight:700}.pick input:checked+span{background:#272729;color:#ffe582;border-color:#272729}.pick input:disabled+span{opacity:.35}' +
      '.pill.review{background:#efe9fb;color:#5b3fa8}.pill.exc{display:inline-block;background:#fff;color:#5f5b52;box-shadow:inset 0 0 0 1px #d3cfc4;font-size:11px;font-weight:600;line-height:1.2;padding:3px 7px;border-radius:9px;white-space:nowrap;vertical-align:2px;font-style:normal}.payTable{display:block;padding:4px 14px}.box.payTable .payline{display:grid;grid-template-columns:minmax(0,1fr) 44px minmax(100px,auto);gap:8px;width:100%;box-sizing:border-box;justify-items:stretch;justify-content:stretch;min-height:0;border-radius:0;flex:none}.payline{display:grid;grid-template-columns:minmax(0,1fr) 52px minmax(96px,auto);gap:8px;align-items:center;width:100%;padding:11px 0;border:0;border-bottom:1px solid #eee9dc;background:none;font:inherit;color:inherit;text-align:left}.payline:disabled{opacity:1}.payline span{text-align:right;color:#6d6a62;font-size:13.5px}.payline strong{text-align:right;white-space:nowrap}.payline.head{font-size:12px;color:#8a877f;padding:8px 0}.payline.head span:first-child{text-align:left}.payline.total{border-bottom:0;font-size:16px}.payline:not(:disabled):not(.head):not(.total) strong:after{content:" ›";color:#b7b2a5}.payrollOverview .payrollRow{width:100%;box-sizing:border-box;min-height:0;border-radius:0;justify-content:flex-start}.payrollRow{display:flex;gap:10px;align-items:center;width:100%;padding:12px 0;border:0;border-bottom:1px solid #eee9dc;background:none;font:inherit;text-align:left}.payrollRow small{display:block;color:#8a877f}.payrollRow b{white-space:nowrap}' +
      '.tchip{display:inline-block;margin-left:6px;padding:1px 7px;border:1px solid currentColor;border-radius:99px;font-size:11px;font-style:normal;font-weight:700;opacity:.6;vertical-align:1px}</style>');
    const lbl = b => b.type === '개인일정' ? (b.title || '개인일정') : b.i >= 0 && names[b.i] ? names[b.i] : b.name || '';
    const chip = b => '<em class=tchip>' + esc(b.type || '정규') + '</em>';
    /* [12-24 진우님] 개인일정 종일(allDay)·기간(span = 여러 날 묶음, 날짜마다 1건). 다른 유형에는 없는 값이라 예전 그대로예요 */
    const tmOf = b => b.allDay ? '종일' : b.time + ' – ' + endTime(b), mdS = d => +d.slice(5, 7) + '/' + +d.slice(8, 10);
    const spT = b => b && b.span ? mdS(b.span.from) + '~' + mdS(b.span.to) + ' · ' + b.span.n + '일' : '';
    const spSel = (b, on) => '<option value=one>이 날짜만 (' + mdS(b.d) + ')</option><option value=span' + (on ? ' selected' : '') + '>전체 기간 일정 (' + spT(b) + ')</option>';
    const isLead = i => i >= 0 && people[i] && people[i].prospect;
    // 내 스케줄: 내 일정 전체 (내 회원 수업 · 상담 회원 체험 · 개인일정)
    bookings = d => slots.filter(v => v.d === d && v.coach === me() && !v.past).sort((a, b) => a.time.localeCompare(b.time));
    W.agenda = (d, manage) => {
      const rows = bookings(d), lessons = rows.filter(b => b.type !== '개인일정'), done = lessons.filter(b => b.state === '노쇼' || logged(b)).length, pv = rows.length - lessons.length;
      return title(manage ? (d === D ? '오늘 수업' : md(d) + ' 수업') : '오늘 수업 · ' + md(d), manage ? bt('＋ 일정 추가', 'booking()', 'mini hot') : bt('스케줄 〉', 'chosen=D;go(4)')) + '<div class=summaryline>예약 ' + lessons.length + '명' + (d <= D ? '　·　기록 완료 ' + done + '명　·　미기록 ' + (lessons.length - done) + '명' : '') + (pv ? '　·　개인일정 ' + pv + '건' : '') + '</div><div class="box agenda">' + (rows.map(b => {
        const priv = b.type === '개인일정', ns = b.state === '노쇼', ok = !priv && (ns || logged(b)), future = d > D, act = future || priv || isLead(b.i) ? 'booking(' + b.id + ')' : 'openSlot(' + b.id + ')';
        const st = priv ? '개인일정' : ns ? '당일 취소·노쇼' : ok ? '✓ 기록 완료' : dayOff(b.coach, d) ? '휴무 · 조정 필요' : future ? '수업 예정' : '미기록';
        const rl = T.rsLine ? T.rsLine(b.raw) : '';
        return '<div class=session><button class=slot style="' + tone(b.coach) + '" onclick="' + act + '"><time>' + (b.allDay ? '종일' : b.time + '<small>' + endTime(b) + '</small>') + '</time><span class="grow ' + (ok ? 'finished' : '') + '"><strong>' + esc(lbl(b)) + chip(b) + '</strong><small>' + [st, b.series ? '반복' : spT(b), esc(b.note || (isLead(b.i) ? '상담 회원' : !priv && b.i >= 0 && people[b.i] ? people[b.i].kind : ''))].filter(Boolean).join(' · ') + '</small></span>' + (!future && manage && act.startsWith('openSlot') ? I(6) : '') + '</button>' + bt(manage ? '수정' : ok ? '보기' : '기록', manage ? 'booking(' + b.id + ')' : act, manage || ok ? 'mini' : 'mini hot') + '</div>' + rl;
      }).join('') + (T.rsCancelRows ? T.rsCancelRows(d) : '') || '<p class=muted>등록된 일정이 없어요.</p>') + '</div>';
    };
    // 전체 시간표: 유형은 이름 앞 작은 글씨, 다른 강사의 개인일정은 '개인일정'만
    W.overlayRows = d => slots.filter(b => b.d === d && !b.past && selected.has(b.coach)).map(b => Object.assign({}, b, { name: (b.type && b.type !== '정규' ? b.type + ' · ' : '') + (b.type === '개인일정' ? (b.title || '') : lbl(b)), a: toMin(b.time), end: toMin(b.time) + b.len })).map(b => Object.assign(b, { name: b.name.replace(/ · $/, '') })).sort((a, b) => a.a - b.a || a.coach - b.coach);
    const canEdit = b => admin || b.coach === me() || (b.i >= 0 && people[b.i] && people[b.i].coach === me());
    W.slotInfo = j => {
      const b = W.overlayRows(chosen)[j]; if (!b) return;
      const ok = canEdit(b) && !b.past;
      panel(crew[b.coach] + ' · 일정', box('<b>' + esc(b.type === '개인일정' && !b.title ? '개인일정' : lbl(b)) + chip(b) + '</b><p>' + chosen + '<br>' + (b.allDay ? '종일' : b.time + ' – ' + clock(b.end) + ' · ' + b.len + '분') + (b.span ? '<br>기간 ' + spT(b) : '') + (b.state === '노쇼' ? '<br>당일 취소·노쇼 처리됨' : '') + '</p>') + (T.rsLine ? T.rsLine(b.raw) : '') + (ok ? bt('일정 수정', 'booking(' + b.id + ')', 'btn') + bt('취소 · 삭제', 'TEAM.cancelPanel(' + b.id + ')', 'btn cancelBooking') : '<small>다른 코치의 일정은 조회만 가능해요.</small>'));
    };
    // 회원 고르기: 강사 = 본인 담당, 대표 = 전체 · 체험이면 상담 회원도
    W.optionsFor = (v = '', sel = -1) => '<option value="">' + (T.bkType === '체험' ? '회원·상담 회원 선택' : '회원 선택') + '</option>' + KO.order((admin ? ids : ids.filter(i => own(i) === me())).concat(T.bkType === '체험' || isLead(sel) ? people.map((x, i) => i).filter(i => isLead(i) && (admin || people[i].coach === me())) : []).filter(i => people[i] && !people[i].gone && (!people[i].prospect || T.bkType === '체험' || sel === i) && KO.hit(v, names[i], [people[i].number])), v, i => names[i], i => [people[i].number]).map(i => '<option value="' + i + '" ' + (sel === i ? 'selected' : '') + '>' + esc(names[i]) + ' · ' + (admin && people[i].coach !== me() ? crew[people[i].coach] + ' · ' : '') + (people[i].prospect ? '상담 회원' : people[i].kind + ' ' + (people[i].number || '')) + '</option>').join('');
    const typeState = f => {
      const t = (f.querySelector('[name=type]:checked') || {}).value || '정규', priv = t === '개인일정', sel = f.elements.member, q = f.querySelector('input[type=search]');
      T.bkType = t;
      [sel, q && q.closest('label')].forEach(x => { if (x) x.style.display = priv ? 'none' : ''; });
      sel.required = !priv;
      const keep = sel.value === '' ? -1 : Number(sel.value); sel.innerHTML = W.optionsFor(q ? q.value : '', keep);
      f.querySelector('[data-title]').style.display = priv ? '' : 'none'; f.elements.title.required = priv;
      const who = f.querySelector('[data-who]'); if (who) who.style.display = priv ? '' : 'none';
      const nl = f.elements.note && f.elements.note.closest('label'); if (nl) nl.firstChild.textContent = priv ? '메모 (본인·대표만 보여요)' : '수업 메모';
    };
    /* [12-22] 반복 일정 '이번 포함 이후 전체' = 반복 다시 짜기: 반복 요일·끝 기준(회차 수 / 종료일 / 수강권 잔여) + 미리 보기 (PC 와 같은 서버 reseries) */
    T.rsForm = (f, b) => {
      const sc = f.querySelector('[data-scope]') || (f.elements.scope && f.elements.scope.closest('label')); if (!sc) return;
      const mv = T.serRows(b).filter(x => x.d >= b.d && x.coach === b.coach && x.state !== '노쇼' && !(x.i >= 0 && logged(x)));
      const days = [...new Set(mv.map(x => T.wdOf(x.d)))].sort(), W = '월화수목금토일', linked = (b.type || '정규') !== '체험' && (b.type || '정규') !== '개인일정' && b.clientId;
      sc.insertAdjacentHTML('beforebegin', '<p class=svRuleP>↻ ' + esc(T.svRule(b)) + '</p>');
      sc.insertAdjacentHTML('afterend', '<div class=svRs data-rs hidden><fieldset class=svRsDays><legend>반복 요일</legend>' + W.split('').map((x, k) => '<label><input type=checkbox name=rday value=' + k + (days.includes(k) ? ' checked' : '') + '><span>' + x + '</span></label>').join('') + '</fieldset>' +
        '<label>끝 기준<select name=rend><option value=count>회차 수</option><option value=until>종료일</option>' + (linked ? '<option value=left>수강권 잔여 횟수</option>' : '') + '</select></label>' +
        '<label data-rc>회차<input name=rcount type=number min=1 max=200 inputmode=numeric value="' + (mv.length || 1) + '"></label><label data-ru hidden>종료일<input name=runtil type=date value="' + (mv.length ? mv[mv.length - 1].d : b.d) + '"></label>' +
        '<button type=button class="btn svRsBtn" onclick="TEAM.rsPrev(this.form)">미리 보기</button><div class=svRsPrev data-rp><small>미리 보기로 적용 회차·건너뛸 날짜·제외 회차를 확인한 뒤 저장해요.</small></div></div>');
      const sync = () => {
        const on = f.elements.scope && f.elements.scope.value === 'future', box = f.querySelector('[data-rs]'), end = f.elements.rend.value;
        box.hidden = !on; f.querySelector('[data-rc]').hidden = end !== 'count'; f.querySelector('[data-ru]').hidden = end !== 'until';
        const dl = f.elements.d && f.elements.d.closest('label'); if (dl && dl.firstChild && dl.firstChild.nodeType === 3) dl.firstChild.textContent = on ? '적용 시작일' : '날짜';
      };
      f.addEventListener('change', e => { if (['scope', 'rend', 'rday', 'rcount', 'runtil', 'd', 'time', 'len', 'allDay'].includes(e.target.name)) { T.rsP = null; const p = f.querySelector('[data-rp]'); if (p) p.innerHTML = '<small>값이 바뀌었어요. 미리 보기를 다시 눌러 주세요.</small>'; sync(); } });
      sync();
    };
    T.rsReq = (f, b) => {
      const e = f.elements, end = e.rend.value, days = [...f.querySelectorAll('[name=rday]:checked')].map(x => +x.value);
      return Object.assign({ act: 'reseries', id: b._id, date: e.d.value, time: e.time.value, len: Number(e.len.value), ...(e.allDay ? { allDay: e.allDay.checked } : {}), days, end, note: String(e.note && e.note.value || '').replace(ADJ, ''), code: e.code ? e.code.value : '', reason: e.chgReason ? e.chgReason.value : '' }, end === 'count' ? { count: Number(e.rcount.value) } : end === 'until' ? { until: e.runtil.value } : {});
    };
    const rsKn = k => ({ off: '휴무', dup: '겹침', meet: '센터 회의', hold: '홀딩', closed: '정산 마감' })[k] || k;
    T.rsPrev = async (f) => {
      const b = T.rsSlot; if (!b) return null;
      const req = T.rsReq(f, b), box = f.querySelector('[data-rp]'), warn = $('#conflict');
      if (!req.days.length) { box.innerHTML = '<small class=warn>반복 요일을 하나 이상 골라 주세요.</small>'; return null; }
      try {
        const P = await teamOp(Object.assign({ op: 'tsched', dry: 1 }, req)); T.rsP = P; T.rsQ = req;
        box.innerHTML = '<b>' + P.dates.length + '회 적용</b> <small>(옮김 ' + P.move + (P.add ? ' · 새로 추가 ' + P.add : '') + (P.drop ? ' · 남는 회차 정리 ' + P.drop : '') + ')</small>' +
          (P.first ? '<p>' + esc(P.first) + ' ~ ' + esc(P.last) + ' · ' + (P.allDay ? '종일' : esc(P.time) + ' · ' + P.len + '분') + '</p>' : '<p class=warn>적용할 날짜가 없어요</p>') +
          (P.nConflicts ? '<p class=warn>건너뛸 날짜 ' + P.nConflicts + '회 (' + Object.entries(P.kinds).map(([k, n]) => rsKn(k) + ' ' + n).join(' · ') + ') — 건너뛰고 이어서 채워요</p>' : '<p>휴무·겹침 없음</p>') +
          (P.keep.length ? '<p>그대로 두는 회차 ' + P.keep.length + '회 (이미 완료·정산 반영)</p>' : '<p>이미 완료·정산 반영된 회차 없음</p>') + (P.past ? '<p class=warn>지난 시간대 ' + P.past + '회 포함 (이력에 남아요)</p>' : '') + (P.drop ? '<p class=warn>남는 ' + P.drop + '회는 삭제 표시해요 (이력은 남아요)</p>' : '') + (hh => hh.length ? '<p class=svHolW>공휴일 포함 ' + hh.length + '회 (참고) · ' + esc(holTxt(hh)) + ' — 센터 휴무가 아니면 그대로 옮겨요</p>' : '')(holIn(P.dates));
        if (warn) warn.textContent = '';
        return P;
      } catch (er) { box.innerHTML = '<small class=warn>' + esc(sErr(er)) + '</small>'; T.rsP = null; return null; }
    };
    const bk0 = W.booking;
    W.booking = (id = 0) => {
      const b = id ? findSlot(id) : null;
      if (b && !canEdit(b)) return;
      T.rsSlot = b; T.rsP = null;
      T.bkType = b ? b.type || '정규' : '정규';
      bk0(id);
      const f = sheet.querySelector('form'); if (!f) return;
      f.insertAdjacentHTML('afterbegin', '<fieldset class=pick role=radiogroup><legend>일정 유형</legend>' + TYPES.map(t => '<label><input type=radio name=type value="' + t + '" ' + (t === T.bkType ? 'checked' : '') + (b && (t === '개인일정') !== (b.type === '개인일정') ? ' disabled' : '') + '><span>' + t + '</span></label>').join('') + '</fieldset>' +
        (admin && !b ? '<label data-who>누구의 일정<select name=who><option value="">대표 본인</option>' + crew.map((x, c) => live[c] && T.codes[c] && T.codes[c] !== 'admin' ? '<option value="' + c + '">' + esc(x) + '</option>' : '').join('') + '</select></label>' : '') +
        '<label data-title>일정 제목<input name=title maxlength=40 placeholder="예: 개인 운동, 외부 교육" value="' + esc(b && b.title || '') + '"></label>');
      f.addEventListener('change', e => { if (e.target.name === 'type') typeState(f); });
      const sb = f.querySelector('button.btn'); if (sb) sb.textContent = '저장';
      sheet.querySelectorAll('.cancelBooking').forEach(x => x.remove());   // 삭제 버튼 → '취소 · 삭제' 하나로 (사전 취소 / 당일 취소·노쇼 / 잘못 등록)
      if (b) f.insertAdjacentHTML('afterend', bt('취소 · 삭제', 'TEAM.cancelPanel(' + id + ')', 'btn cancelBooking'));
      if (b && sb) sb.insertAdjacentHTML('beforebegin', '<label>변경 사유 (날짜·시간을 바꿀 때, 선택)' + rsSel() + '</label><label>변경 메모<input name=chgReason maxlength=200 placeholder="선택 입력"></label>');
      if (b && b.type === '개인일정') {   // [12-24] 시작~종료 날짜 + 종일. 기간 일정은 '전체 기간'일 때만 기간을 바꿔요 (기본 = 이 날짜만)
        const el = f.elements, dl = el.d.closest('label'), pr = el.time.closest('.pair'), nm = dl.querySelector('[data-date-label]');
        if (b.allDay) { el.time.value = '10:00'; el.len.value = 50; }
        if (b.span) dl.insertAdjacentHTML('beforebegin', '<label>수정 범위<select name=scope>' + spSel(b) + '</select></label>');
        if (!b.series) dl.insertAdjacentHTML('afterend', '<label data-de>종료 날짜<input type=date name=dEnd value="' + b.d + '"></label>');
        pr.insertAdjacentHTML('beforebegin', '<label class=adChk><input type=checkbox name=allDay value=1' + (b.allDay ? ' checked' : '') + '> 종일</label>');
        let d0 = b.d;
        const sync = ch => {
          const all = !!b.span && el.scope.value === 'span', de = f.querySelector('[data-de]');
          if (ch === el.scope && b.span) { el.d.value = all ? b.span.from : b.d; el.dEnd.value = all ? b.span.to : b.d; }
          else if (ch === el.d && el.dEnd && (el.dEnd.value === d0 || el.dEnd.value < el.d.value)) el.dEnd.value = el.d.value;
          d0 = el.d.value; if (el.dEnd) el.dEnd.min = d0;
          if (de) { de.hidden = !!b.span && !all; if (nm) nm.textContent = de.hidden ? '날짜' : '시작 날짜'; } else if (nm) nm.textContent = '날짜';
          pr.hidden = el.allDay.checked; pr.style.display = pr.hidden ? 'none' : '';
          if (de) de.style.display = de.hidden ? 'none' : '';
        };
        f.addEventListener('change', e => sync(e.target)); sync();
      }
      if (b && b.series) T.rsForm(f, b);
      typeState(f);
      const t = sheet.querySelector('h2'); if (t && !id) t.textContent = '일정 추가';
    };
    W.saveBooking = async (e, id) => {
      e.preventDefault();
      const form = e.target, f = Object.fromEntries(new FormData(form)), warn = $('#conflict'), prev = id ? findSlot(id) : null, btn = form.querySelector('button.btn');
      const type = TYPES.includes(f.type) ? f.type : '정규', i = f.member === '' || f.member == null ? -1 : Number(f.member);
      const who = {};
      if (type === '개인일정') {
        if (!String(f.title || '').trim()) { warn.textContent = '일정 제목을 적어 주세요.'; return; }
        who.title = String(f.title).trim();
        if (admin && f.who) who.coach = T.codes[Number(f.who)];
      } else {
        if (!people[i]) { warn.textContent = '회원을 선택해 주세요.'; return; }
        if (people[i].prospect) { if (type !== '체험') { warn.textContent = '상담 회원은 체험으로만 예약할 수 있어요.'; return; } who.leadId = people[i].leadId; }
        else if (!cidOf(i)) { warn.textContent = '회원을 선택해 주세요.'; return; } else who.clientId = cidOf(i);
      }
      const ad = type === '개인일정' && !!f.allDay, until = f.dEnd && (!prev || !prev.span || f.scope === 'span') ? f.dEnd : f.d;   // [12-24] 종일 · 기간
      if (until < f.d) { warn.textContent = '종료 날짜는 시작 날짜와 같거나 뒤여야 해요.'; return; }
      if (!ad && toMin(f.time) + Number(f.len) > 1440) { warn.textContent = '하루 안에 끝나도록 시간을 조정해 주세요.'; return; }
      if (prev && type === '개인일정' && (f.scope === 'span' || until > f.d)) {   // [12-24] 전체 기간 수정 · 하루 일정을 여러 날로 (미리 확인 → 저장, PC 와 같은 서버 respan)
        const rq = Object.assign({ act: 'respan', id: prev._id, date: f.d, until, allDay: ad, note: String(f.note || '').replace(ADJ, '') }, ad ? {} : { time: f.time, len: Number(f.len) }, who);
        btn.disabled = true; warn.textContent = '';
        try {
          const P = await teamOp(Object.assign({ op: 'tsched', dry: 1 }, rq)), n = P.dates.length;
          if (!n) { btn.disabled = false; warn.textContent = '선택한 기간이 모두 휴무이거나 다른 일정과 겹쳐요.'; return; }
          if (!confirm("'" + who.title + "' 일정을 이렇게 바꿀까요?\n" + P.dates[0] + (n > 1 ? ' ~ ' + P.dates[n - 1] : '') + ' · ' + n + '일 · ' + (ad ? '종일' : f.time + ' · ' + f.len + '분') + (P.add ? '\n새로 추가 ' + P.add + '일' : '') + (P.drop ? '\n줄어든 ' + P.drop + '일은 삭제돼요' : '') + (P.conflicts.length ? '\n겹치거나 휴무인 ' + P.conflicts.length + '일은 빼요: ' + P.conflicts.slice(0, 5).map(x => mdS(x.date) + ' ' + x.why).join(', ') : '') + (P.past ? '\n지난 날짜 ' + P.past + '일 포함 (이력에 남아요)' : ''))) { btn.disabled = false; return; }
          await schedCall(Object.assign(rq, { expect: n })); sheet.close(); chosen = P.dates[0]; draw(); toast('기간 일정을 바꿨어요 (' + n + '일)');
        } catch (er) { btn.disabled = false; const c = er.r && er.r.conflicts; warn.textContent = c ? '겹치는 날짜가 있어 바꾸지 않았어요: ' + c.slice(0, 4).join(' / ') + (er.r.n > 4 ? ' 외 ' + (er.r.n - 4) + '일' : '') : sErr(er); }
        return;
      }
      let req;
      if (prev) req = Object.assign({ act: 'edit', id: prev._id, type, scope: f.scope === 'future' ? 'future' : 'one', date: f.d, time: f.time, len: Number(f.len), note: String(f.note || '').replace(ADJ, ''), code: f.code || '', reason: f.chgReason || '' }, type === '개인일정' ? { allDay: ad } : {}, who);
      else {
        req = Object.assign({ act: 'add', type, date: f.d, time: f.time, len: Number(f.len), note: f.note || '', mode: f.mode === 'weekly' ? 'weekly' : 'single' }, who);
        if (req.mode === 'weekly') {
          const days = selectedWeekdays(form);
          if (!repeatDates(f.d, f.until, days).length) { warn.textContent = '해당 기간에 선택한 요일이 없어요. 기간과 요일을 확인해 주세요.'; return; }
          Object.assign(req, { until: f.until, days });
        }
      }
      if (prev && prev.series && req.scope === 'future' && form.querySelector('[data-rs]')) {   // [12-22] 반복 다시 짜기: 미리 보기 → 확인 → 저장
        btn.disabled = true;
        const P = await T.rsPrev(form); btn.disabled = false; if (!P) return;
        if (!P.dates.length) { warn.textContent = '적용할 날짜가 없어요. 요일·기간을 확인해 주세요.'; return; }
        if (!confirm('이번 포함 이후 반복 일정을 ' + P.dates.length + '회로 바꿀까요?\n' + P.first + ' ~ ' + P.last + ' · ' + (P.allDay ? '종일' : P.time + ' · ' + P.len + '분') + '\n옮김 ' + P.move + '회' + (P.add ? ' · 새로 추가 ' + P.add + '회' : '') + (P.drop ? ' · 남는 ' + P.drop + '회 삭제 표시' : '') + (P.nConflicts ? '\n휴무·겹침 ' + P.nConflicts + '회는 건너뛰어요' : '') + (P.keep.length ? '\n이미 완료·정산 반영된 ' + P.keep.length + '회는 그대로 둬요' : '') + (P.past ? '\n지난 시간대 ' + P.past + '회 포함 (이력에 남아요)' : '') + '\n\n수강권 차감·급여는 예전처럼 수업일지 기준이에요.')) return;
        btn.disabled = true;
        try { await schedCall(Object.assign({}, T.rsQ, { expect: P.dates.length })); sheet.close(); chosen = P.first; draw(); toast('반복 일정을 바꿨어요 (' + P.dates.length + '회)'); }
        catch (er) { btn.disabled = false; warn.textContent = sErr(er); }
        return;
      }
      if (prev && prev.series && req.scope === 'future' && !confirm('이번 포함 이후 반복 일정을 함께 바꿀까요?')) return;
      if (prev && (prev.d !== req.date || prev.time !== req.time) && T.isPast(req.date, ad ? '23:59' : req.time) && !T.pastAsk(1, '변경: ' + req.date + ' ' + (ad ? '종일' : req.time))) return;
      btn.disabled = true; warn.textContent = '';
      let asked = false;
      try {
        if (req.mode === 'weekly') {   // 먼저 확인: 겹치는 날짜·남은 횟수
          const d = await teamOp(Object.assign({ op: 'tsched', dry: 1 }, req));
          if (!d.dates.length) { btn.disabled = false; warn.textContent = '선택한 날짜가 모두 휴무이거나 다른 일정과 겹쳐요.'; return; }
          let msg = '';
          if (d.conflicts.length) msg += '겹치는 ' + d.conflicts.length + '회는 빼고 ' + d.dates.length + '회만 등록해요.\n' + d.conflicts.slice(0, 8).map(c => '· ' + c.date + ' ' + c.why).join('\n') + (d.conflicts.length > 8 ? '\n· 외 ' + (d.conflicts.length - 8) + '회' : '') + '\n\n';
          if (d.over) msg += '참고: ' + d.warn + '\n예약은 횟수를 차감하지 않아요. 차감은 수업일지 기준이에요.\n\n';
          if (msg) { asked = true; if (!confirm(msg + '등록할까요?')) { btn.disabled = false; return; } }
          req.skipConflicts = 1;
        }
        const r = await schedCall(req);
        sheet.close(); chosen = r.dates ? r.dates[0] : f.d; draw();
        toast(prev ? (r.n > 1 ? r.n + '회 수정했어요' : '일정을 수정했어요.') : (type === '개인일정' ? '개인일정 ' : '수업 ') + r.dates.length + '회를 등록했어요.' + (r.skipped && r.skipped.length ? ' (겹치는 ' + r.skipped.length + '회 제외)' : ''));
        if (r.warn && !asked) setTimeout(() => alert('저장했어요.\n참고: ' + r.warn + '\n(예약은 횟수를 차감하지 않아요. 차감은 수업일지 기준이에요.)'), 50);
      } catch (err) {
        btn.disabled = false;
        const c = err.r && err.r.conflicts;
        warn.textContent = c ? c.slice(0, 4).join(' / ') + (err.r.n > 4 ? ' 외 ' + (err.r.n - 4) + '건' : '') + ' — 날짜나 시간을 조정해 주세요.' : sErr(err);
      }
    };
    /* [12-21 2차] 새 일정 등록 간소화 (진우님) — PC 와 같은 순서·같은 서버 계산(tsched dry · mode 'count')
       유형 → 회원(잔여 한 줄) → 1회/반복 → 날짜·시간 → 반복 요일 → 반복 횟수(잔여 전체/직접 입력) → 고급 설정(접힘) → 메모 → 예약 요약 → 하단 고정 등록 버튼
       예약은 차감하지 않아요 (차감·만료일 규칙은 수업일지 기준 그대로). 상세를 펼쳐도 다시 조회하지 않아요 */
    const NB_LINK = { '정규': 1, '서비스': 1 }, NB_WD = '월화수목금토일';
    const nbDow = d => '일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()];
    const nbYmd = d => d ? d.replace(/-/g, '.') + ' (' + nbDow(d) + ')' : '-';
    const nbMdK = d => d ? Number(d.slice(5, 7)) + '월 ' + Number(d.slice(8, 10)) + '일' : '';
    const nbMd = d => d ? Number(d.slice(5, 7)) + '/' + Number(d.slice(8, 10)) : '';
    const nbAmPm = t => { const h = Number(String(t).slice(0, 2)), m = String(t).slice(3, 5); return (h < 12 ? '오전 ' : '오후 ') + ((h % 12) || 12) + ':' + m; };
    const nbWd = d => (new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7;
    const nbPassLine = cid => {
      const ps = (T.passRaw || []).filter(p => p.clientId === cid && p.usage && ['이용 중', '홀딩 중', '예정'].includes(p.usage.state) && !(p.stop && p.stop.status === '대기'));
      if (!ps.length) return '<b class=nbRed>사용 가능한 수강권 없음</b>';
      return '정규 잔여 <b>' + ps.reduce((a, p) => a + (Number(p.usage.leftRegular) || 0), 0) + '회</b> · 서비스 잔여 <b>' + ps.reduce((a, p) => a + (Number(p.usage.leftService) || 0), 0) + '회</b>';
    };
    if (!document.getElementById('teamNb')) document.head.insertAdjacentHTML('beforeend', '<style id=teamNb>' +
      '.nbF .pick label{flex:1 1 0}.nbF [hidden]{display:none!important}.nbF label{margin:8px 0}.nbF .pair{gap:10px}' +
      '.nbF select,.nbF input[type=search],.nbF input[type=number],.nbF input[type=text],.nbF input[name=title]{height:48px;padding:0 12px;margin:4px 0}' +
      '.nbF input[type=date],.nbF input[type=time]{-webkit-appearance:none;appearance:none;height:48px;line-height:48px;padding:0 12px;margin:4px 0;text-align:left;display:block;min-width:0}' +
      '.nbF input::-webkit-date-and-time-value{text-align:left;margin:0}.nbF .pl{margin:0 2px 4px;font-size:13px;color:#3a3936}.nbRed{color:#b3261e}' +
      '#sheet .adChk{display:flex;align-items:center;gap:8px;margin:8px 0;font-size:15px}#sheet .adChk input{width:20px;height:20px;min-height:0;margin:0;accent-color:#272729}' +
      '.nbF [data-dp] [data-cpg]:empty{display:none}.nbF .nbL{font-size:14px;font-weight:600;color:#595853;margin:10px 0 0}.nbF .weekChoices{margin:6px 0 2px}.nbF .note{font-size:12.5px;color:#8a877f;margin:4px 2px}' +
      '.nbF details>summary{font-size:14px;color:#6d6a62;padding:10px 0 4px;list-style:none}.nbF details>summary::-webkit-details-marker{display:none}.nbF details>summary:after{content:" ⌄"}' +
      '.nbSum{background:#f6f4ee;border-radius:16px;padding:14px 16px;margin:12px 0 4px}.nbSum h4{margin:0 0 2px;font-size:13px;color:#6d6a62}.nbSum .big{font-size:28px;font-weight:800;color:#272729}.nbSum .big small{font-size:13px;font-weight:700;margin-right:6px}' +
      '.nbSum dl{display:grid;grid-template-columns:auto 1fr;gap:6px 10px;margin:8px 0 2px;font-size:14px}.nbSum dt{color:#8a877f}.nbSum dd{margin:0;text-align:right;font-weight:650}' +
      '.nbSum .inf{font-size:12.5px;color:#6d6a62;margin:6px 0 0;white-space:normal}.nbSum .w{background:#fff1dc;color:#8a4b00;border-radius:10px;padding:9px 11px;font-size:13px;margin:8px 0 0;line-height:1.45}.nbSum .w.r{background:#fdeceb;color:#a1261b}.nbSum .w button{text-decoration:underline;font-weight:700;color:inherit}' +
      '.nbSum details{margin-top:8px;border-top:1px solid #e6e2d6}.nbSum details>summary{font-size:13.5px;padding:9px 0 4px;list-style:none;color:#3a3936}.nbSum details>summary::-webkit-details-marker{display:none}.nbSum details>summary:after{content:" ⌄";color:#8a877f}' +
      '.nbSum .ps{padding:7px 0;border-top:1px solid #ece8dc;font-size:13px}.nbSum .ps small{display:block;color:#6d6a62}.nbSum .dl{max-height:220px;overflow:auto;font-size:13px;line-height:1.75}.nbSum .dl .late{color:#a1261b;font-weight:700}.nbSum .dl .x{color:#8a877f}' +
      '.nbFoot{position:sticky;bottom:-20px;margin:12px -20px -20px;padding:10px 20px calc(16px + env(safe-area-inset-bottom));background:#fcfbf7;border-top:1px solid #ece8dc;z-index:2}.nbFoot .btn{margin-top:0!important}.nbFoot .why{font-size:12px;color:#a1261b;text-align:center;margin:6px 0 0}</style>');
    // [12-21 진우님] 지난 시간대 일정(오늘 지난 시각·지난 날짜): 막지 않고 저장 때 확인만. 서버가 이력에 '지난 시간 등록'(처리자·시각)을 남기고, 정산 마감 달은 서버가 그대로 막아요
    /* [12-22] 반복 규칙 (받아 둔 예약에서 계산): '매주 화·목 10:00 · 8회 중 3회차 · 1/6~1/29' */
    const wdOf = d => (new Date(d + 'T00:00:00').getDay() + 6) % 7, md = d => +d.slice(5, 7) + '/' + +d.slice(8, 10);
    T.serRows = b => b && b.series && b.series !== 1 ? slots.filter(x => x.series === b.series).sort((p, q) => (p.d + p.time).localeCompare(q.d + q.time)) : [];
    T.svRule = (b, short) => {
      if (!b || !b.series) return '';
      const rows = T.serRows(b); if (!rows.length) return '반복 일정';
      const by = {}; rows.forEach(x => { const k = wdOf(x.d); (by[k] = by[k] || new Set()).add(x.allDay ? '종일' : x.time); });
      const ks = Object.keys(by).map(Number).sort(), times = [...new Set(rows.map(x => x.allDay ? '종일' : x.time))], W = '월화수목금토일';
      const txt = times.length === 1 ? '매주 ' + ks.map(k => W[k]).join('·') + ' ' + times[0] : '매주 ' + ks.map(k => W[k] + ' ' + [...by[k]].sort().join('/')).join(' · ');
      if (short) return txt;
      const i = rows.findIndex(x => x._id === b._id);
      return txt + ' · ' + rows.length + '회' + (i >= 0 ? ' 중 ' + (i + 1) + '회차' : '') + ' · ' + md(rows[0].d) + '~' + md(rows[rows.length - 1].d);
    };
    T.wdOf = wdOf;
    T.isPast = (d, t) => { const k = new Date(Date.now() + 9 * 3600e3), kd = k.toISOString().slice(0, 10); return d < kd || (d === kd && toMin(t) < k.getUTCHours() * 60 + k.getUTCMinutes()); };   // [12-22] 한국 시간(KST) 기준 (서버와 같게)
    T.pastAsk = (n, what) => confirm('지난 시간대 일정이에요' + (n > 1 ? ' (' + n + '회)' : '') + '.\n' + what + '\n\n이력에 \'지난 시간 등록\'과 처리자·시각이 남아요. 수강권 차감·급여는 예전처럼 수업일지 기준이고, 정산 마감된 달은 저장되지 않아요.\n\n그대로 ' + (what.startsWith('변경') ? '바꿀까요' : '등록할까요') + '?');
    const nbReq = () => {
      const N = T.nb, type = N.type, who = {}, p = people[N.i];
      if (type === '개인일정') { if (!String(N.title || '').trim()) return { err: '일정 제목을 적어 주세요.' }; who.title = String(N.title).trim(); if (admin && N.who !== '') who.coach = T.codes[Number(N.who)]; }
      else { if (!p) return { err: '회원을 선택해 주세요.' }; if (p.prospect) { if (type !== '체험') return { err: '상담 회원은 체험으로만 예약할 수 있어요.' }; who.leadId = p.leadId; } else who.clientId = cidOf(N.i); }
      const ad = type === '개인일정' && N.allDay, until = type === '개인일정' && !N.rep && N.dEnd ? N.dEnd : N.d;   // [12-24] 개인일정만: 시작~종료 날짜, 종일
      if (until < N.d) return { err: '종료 날짜는 시작 날짜와 같거나 뒤여야 해요.' };
      if (ad ? !N.d : !N.d || !/^\d\d:\d\d$/.test(N.time || '') || !(Number(N.len) >= 10)) return { err: '날짜·시간을 확인해 주세요.' };
      if (!ad && toMin(N.time) + Number(N.len) > 1440) return { err: '하루 안에 끝나도록 시간을 조정해 주세요.' };
      const req = Object.assign({ act: 'add', type, date: N.d }, ad ? { allDay: true } : { time: N.time, len: Number(N.len) }, { mode: N.rep ? 'count' : until > N.d ? 'span' : 'single' }, until > N.d ? { until } : {}, who);
      if (N.rep) {
        req.days = N.days.slice().sort(); if (!req.days.length) return { err: '반복 요일을 골라 주세요.' };
        req.fill = N.fill === 'drop' ? 'drop' : 'skip';
        if (N.cnt === 'num') { const n = Number(N.num); if (!(Number.isInteger(n) && n >= 1 && n <= 200)) return { err: '반복 횟수를 1~200 사이로 적어 주세요.' }; req.count = n; }
      }
      return { req, key: JSON.stringify(req) };
    };
    const nbInfo = () => {
      const d = T.nb && T.nb.prev; if (!d) return null;
      const c = d.count || null, dates = c ? c.dates : d.dates || [], warn = [], red = [];
      if (c) {
        if (c.linked && !c.left && c.direct) warn.push({ t: '사용 가능한 수강권이 없어요. 일정은 등록돼요.', s: '수업일지를 쓰면 차감 대기로 남았다가, 수업일이 이용 기간에 들어가는 수강권을 등록하면 그 수강권에서 차감돼요.' });   // [12-23 진우님] 다음 시간 결제 예약
        else if (c.linked && !c.left) red.push('사용 가능한 수강권이 없어요.');
        else if (c.linked && !c.direct && !c.need) red.push('새로 만들 횟수가 없어요. ' + c.type + ' 잔여 ' + c.left + '회를 이미 잡힌 예약 ' + c.booked + '회가 쓰고 있어요.');
        c.passes.forEach(p => { if (p.late) warn.push({ t: '⚠ 수강권 만료일 이후 수업이 ' + p.late + '회 포함되어 있어요.', s: nbMdK(p.end) + ' 만료' + (p.auto ? '(예상)' : '') + ' · 마지막 예약 ' + nbMdK(p.last), go: 1 }); if (p.early) warn.push({ t: '⚠ 수강권 시작일(' + nbMdK(p.start) + ') 전 수업이 ' + p.early + '회 있어요.' }); });
        if (c.over && c.left) warn.push({ t: '⚠ 수강권 잔여 횟수가 부족해요. 남은 횟수로는 ' + c.full + '회까지예요 (' + c.over + '회 초과).', go: 1 });
        else if (c.unassigned && c.unassigned.length && c.left) warn.push({ t: '⚠ 수강권이 자동 배정되지 않는 수업이 ' + c.unassigned.length + '회 있어요.', go: 1 });
        if (c.short && c.fill !== 'drop' && dates.length) warn.push({ t: '⚠ 2년 안에서 ' + dates.length + '회만 찾았어요.' });
        if (!c.direct && c.full > 200) warn.push({ t: '한 번에 200회까지 만들어요. 나머지 ' + (c.full - 200) + '회는 다음에 등록해 주세요.' });
      } else if (d.conflicts && d.conflicts.length && dates.length) warn.push({ t: '⚠ 겹치거나 휴무인 ' + d.conflicts.length + '일은 빼고 등록해요.', s: d.conflicts.slice(0, 5).map(x => nbMd(x.date) + ' ' + x.why).join(' · ') + (d.conflicts.length > 5 ? ' 외 ' + (d.conflicts.length - 5) + '일' : '') });
      else if (d.conflicts && d.conflicts.length > 1) red.push('선택한 기간이 모두 휴무이거나 다른 일정과 겹쳐요.');
      else if (d.conflicts && d.conflicts.length) red.push('이 날짜·시간은 등록할 수 없어요: ' + d.conflicts[0].why);
      const lateN = c ? c.passes.reduce((a, p) => a + p.late, 0) : 0, unN = c && c.linked && c.unassigned ? c.unassigned.length : 0;
      return { c, dates, warn, red, lateN, unN };
    };
    const nbPaint = () => {
      const N = T.nb, box = $('#nbSum'), go = $('#nbGo'), why = $('#nbWhy'); if (!N || !box) return;
      const I = nbInfo();
      if (!I) { box.innerHTML = '<h4>예약 요약</h4><div class=big><small>생성 예정</small>' + (N.loading ? '…' : '-') + '</div><p class=inf>' + esc(N.perr || (N.loading ? '계산 중이에요' : N.pend || '')) + '</p>'; go.disabled = true; go.textContent = '일정 등록'; why.textContent = N.loading ? '' : N.perr || N.pend || ''; return; }
      const pr = N.type === '개인일정', per = pr && !N.rep && !!N.dEnd && N.dEnd > N.d, un = per ? '일' : '회';
      const { c, dates, warn, red } = I, n = dates.length, kn = { off: '휴무', dup: '중복', meet: '회의', hold: '홀딩', closed: '정산 마감' };
      const inf = c && c.conflicts.length ? Object.keys(c.kinds || {}).map(k => kn[k] + ' ' + c.kinds[k] + '회').join(' · ') + (c.fill === 'drop' ? ' 제외' : ' 건너뛰기') + ' 적용' : '';
      let h = '<h4>예약 요약</h4><div class=big><small>생성 예정</small>' + n + un + '</div><dl>' + (N.rep ? '<dt>반복 요일</dt><dd>매주 ' + N.days.slice().sort().map(k => NB_WD[k]).join('·') + '</dd>' : '') + '<dt>' + (pr ? '일정 시간' : '수업 시간') + '</dt><dd>' + (pr && N.allDay ? '종일' : nbAmPm(N.time) + ' · ' + esc(N.len) + '분') + '</dd><dt>' + (pr ? (N.rep ? '첫 일정' : per ? '시작 날짜' : '날짜') : N.rep ? '첫 수업' : '수업일') + '</dt><dd>' + nbYmd(dates[0]) + '</dd>' + (per ? '<dt>종료 날짜</dt><dd>' + nbYmd(dates[n - 1]) + '</dd>' : '') + (N.rep ? '<dt>' + (pr ? '마지막 일정' : '마지막 수업') + '</dt><dd>' + nbYmd(dates[n - 1]) + '</dd>' : '') + '</dl>' + (inf ? '<p class=inf>' + esc(inf) + '</p>' : '');
      h += red.map(x => '<div class="w r">' + esc(x) + '</div>').join('') + warn.map(x => '<div class=w>' + esc(x.t) + (x.s ? '<br><span style="font-weight:400">' + esc(x.s) + '</span>' : '') + (x.go ? ' <button type=button onclick="TEAM.nbDates()">해당 일정 확인하기</button>' : '') + '</div>').join('');
      { const hh = holIn(dates); if (hh.length) h += '<div class="w hol">공휴일 포함 ' + hh.length + '회 (참고) · ' + esc(holTxt(hh)) + '<br><span style="font-weight:400">법정공휴일은 참고용이라 그대로 등록돼요. 센터가 쉬는 날이면 휴무 설정을 해 주세요.</span></div>'; }
      if (c && c.linked && c.passes.length) h += '<details data-o1' + (N.o1 ? ' open' : '') + '><summary>수강권별 배정 상세 보기</summary>' + c.passes.map((p, k) => '<div class=ps><b>' + (k + 1) + '. PT ' + p.regular + '회' + (p.service ? ' + 서비스 ' + p.service + '회' : '') + '</b> · ' + esc(p.state === '예정' ? '이용 예정' : p.state) + (p.auto ? ' · 소진 후 자동 시작' : '') + '<small>이용기간 ' + (p.start || p.end ? esc((p.start || '?') + ' ~ ' + (p.end || '?')) + (p.auto && p.start ? ' (예상)' : '') : '앞 수강권이 끝난 뒤') + '</small><small>잔여 정규 ' + p.leftRegular + ' · 서비스 ' + p.leftService + ' · 기존 예약 ' + p.booked + '회 → 이번 <b>' + p.take + '회</b>' + (p.take ? ' (' + nbMd(p.first) + (p.take > 1 ? '~' + nbMd(p.last) : '') + ')' : '') + '</small></div>').join('') + '<p class=inf>' + esc(c.type) + ' 잔여 ' + c.left + '회 − 앞으로의 ' + esc(c.type) + ' 예약 ' + c.booked + '회 = ' + c.full + '회' + (c.direct ? ' · 직접 입력 ' + c.need + '회' : '') + '. 차감 순서는 수업일지와 같아요 (시작일 빠른 수강권부터 → 소진 후 자동 시작). 예약만으로는 차감하지 않아요.</p></details>';
      if (c && (n || c.conflicts.length)) {
        const late = new Set(c.passes.flatMap(p => p.lateDates || [])), un = new Set(c.linked ? c.unassigned || [] : []); let no = 0;
        h += '<details data-o2' + (N.o2 ? ' open' : '') + '><summary>전체 예약 날짜 보기</summary><div class=dl>' + dates.map(d => ({ d, ok: 1 })).concat(c.conflicts.map(x => ({ d: x.date, why: x.why }))).sort((a, b) => a.d.localeCompare(b.d)).map(x => x.ok ? '<div class="' + (late.has(x.d) || un.has(x.d) ? 'late' : '') + '">' + (++no) + '회 · ' + nbYmd(x.d) + (KHOL.of(x.d) ? ' · ' + esc(KHOL.of(x.d).n) + '(공휴일)' : '') + (late.has(x.d) ? ' · 만료일 이후' : un.has(x.d) ? ' · 배정 수강권 없음' : '') + '</div>' : '<div class=x>– ' + nbYmd(x.d) + ' · ' + esc(x.why) + ' (' + (c.fill === 'drop' ? '제외' : '건너뜀') + ')</div>').join('') + '</div></details>';
      }
      box.innerHTML = h;
      box.querySelectorAll('details').forEach(x => x.addEventListener('toggle', () => { N[x.hasAttribute('data-o1') ? 'o1' : 'o2'] = x.open; }));
      go.disabled = !n || N.loading || T.nbBusy; go.textContent = T.nbBusy ? '등록 중…' : n + un + ' 일정 등록';
      why.textContent = !n && !red.length ? '등록할 수 있는 날짜가 없어요. 요일·시간을 바꿔 주세요.' : !n ? red[0] : '';
    };
    let nbT = 0, nbSeq = 0;
    const nbAuto = now => {
      clearTimeout(nbT);
      nbT = setTimeout(async () => {
        const N = T.nb; if (!N || !$('#nbSum')) return;
        const q = nbReq(); if (q.err) { N.prev = null; N.key = ''; N.pend = q.err; return nbPaint(); }
        N.pend = ''; if (q.key === N.key && N.prev) return nbPaint();
        const seq = ++nbSeq; N.loading = true; nbPaint();
        try { const d = await T.rpc(Object.assign({ op: 'tsched', dry: 1 }, q.req)); if (seq !== nbSeq || T.nb !== N) return; N.prev = d; N.key = q.key; N.perr = ''; }
        catch (e) { if (seq !== nbSeq || T.nb !== N) return; N.prev = null; N.key = ''; N.perr = sErr(e); }
        N.loading = false; nbPaint();
      }, now ? 0 : 280);
    };
    const nbSync = (f, ch) => {
      const N = T.nb, el = f.elements, type = (f.querySelector('[name=type]:checked') || {}).value || '정규', priv = type === '개인일정';
      if (ch && ch.name === 'type') { T.bkType = type; const keep = el.member.value === '' ? -1 : Number(el.member.value); el.member.innerHTML = W.optionsFor(el.q.value, keep); }
      N.type = type; N.i = el.member.value === '' ? -1 : Number(el.member.value); N.rep = !!(f.querySelector('[name=rep]:checked') || {}).value;
      if (ch === el.d && !N.daysSet) N.days = null;
      if (ch === el.d && el.d.value && (el.dEnd.value === N.d || el.dEnd.value < el.d.value)) el.dEnd.value = el.d.value;   // [12-24] 종료 날짜: 하루짜리면 시작 날짜를 따라가요
      const one = priv && !N.rep; el.dEnd.min = el.d.value; N.dEnd = one ? el.dEnd.value : ''; N.allDay = priv && el.allDay.checked;
      f.querySelector('[data-dp]').className = one ? 'pair' : ''; f.querySelector('[data-de]').hidden = !one; f.querySelector('[data-ad]').hidden = !priv; f.querySelector('[data-tm]').hidden = N.allDay;
      f.querySelector('[name=rep][value=""]').nextElementSibling.textContent = priv ? '하루·기간 등록' : '1회 등록';
      N.d = el.d.value; N.time = el.time.value; N.len = el.len.value; N.title = el.title.value; N.who = el.who ? el.who.value : ''; N.note = el.note.value;
      N.fill = (f.querySelector('[name=fill]:checked') || {}).value || 'skip';
      N.days = N.days || (N.d ? [nbWd(N.d)] : []);
      f.querySelectorAll('[data-wd]').forEach(b => b.setAttribute('aria-pressed', String(N.days.includes(Number(b.dataset.wd)))));
      f.querySelector('[data-m]').hidden = priv; f.querySelector('[data-p]').hidden = !priv;
      const p = people[N.i], linked0 = !!NB_LINK[type] && !!p && !p.prospect;
      // [12-23 진우님] 수강권이 없거나 그 유형 잔여가 없는 회원도 예약 → 반복 횟수는 직접 입력
      const leftT = linked0 ? (T.passRaw || []).filter(x => x.clientId === cidOf(N.i) && x.usage && ['이용 중', '홀딩 중', '예정'].includes(x.usage.state) && !(x.stop && x.stop.status === '대기')).reduce((a, x) => a + (Number(type === '서비스' ? x.usage.leftService : x.usage.leftRegular) || 0), 0) : 0, linked = linked0 && leftT > 0;
      f.querySelector('[data-pl]').innerHTML = !priv && p && !p.prospect ? nbPassLine(cidOf(N.i)) : '';
      f.querySelector('[data-dl]').textContent = N.rep ? '시작일' : priv ? '시작 날짜' : '날짜';
      f.querySelector('[data-r]').hidden = !N.rep;
      if (ch && ch.name === 'cnt') N.cntSet = ch.value; const all = f.querySelector('[name=cnt][value=all]'); all.disabled = !linked; if (!linked) f.querySelector('[name=cnt][value=num]').checked = true; else if (N.cntSet !== 'num') all.checked = true;   // 정규·서비스 회원이면 기본 = 잔여 횟수 전체
      N.cnt = (f.querySelector('[name=cnt]:checked') || {}).value || 'all'; el.num.hidden = N.cnt !== 'num'; N.num = el.num.value;
      const cn = f.querySelector('[data-cn]'); cn.hidden = !!NB_LINK[type] && !(linked0 && !linked); cn.textContent = linked0 && !linked ? '사용 가능한 ' + type + ' 잔여가 없어 횟수를 직접 입력해요.' : type + ' 일정은 수강권 횟수와 연동하지 않아 직접 입력해요.';
      if (!ch || !['note', 'q'].includes(ch.name)) nbAuto(!ch);
    };
    T.nbDates = () => { const N = T.nb; if (!N) return; N.o2 = true; nbPaint(); const x = $('#nbSum [data-o2]'); if (x) x.scrollIntoView({ block: 'nearest' }); };
    const nbOpen = () => {
      const d0 = chosen;   // [12-21 진우님] 지난 날짜를 보고 있으면 그 날짜로 (지난 시간대 등록 허용, 저장 때 확인)
      T.nb = { type: '정규', i: -1, rep: false, d: d0, time: '10:00', len: 50, days: null, cnt: 'all', num: '', fill: 'skip', note: '', title: '', who: '', prev: null, key: '', rid: '', o1: false, o2: false };
      T.bkType = '정규'; T.nbBusy = false;
      const pick = (name, list, on) => '<fieldset class=pick role=radiogroup><legend>' + list[0] + '</legend>' + list.slice(1).map(([v, l]) => '<label><input type=radio name=' + name + ' value="' + v + '"' + (v === on ? ' checked' : '') + '><span>' + l + '</span></label>').join('') + '</fieldset>';
      panel('일정 추가', '<form class=nbF id=nbF onsubmit="return false" novalidate>' +
        pick('type', ['일정 유형'].concat(TYPES.map(t => [t, t])), '정규') +
        '<div data-m><label>회원<span class=pair><input type=search name=q placeholder="이름 검색" autocomplete=off><select name=member aria-label="회원">' + W.optionsFor('', -1) + '</select></span></label><p class=pl data-pl></p></div>' +
        '<div data-p hidden>' + (admin ? '<label>누구의 일정<select name=who><option value="">대표 본인</option>' + crew.map((x, c) => live[c] && T.codes[c] && T.codes[c] !== 'admin' ? '<option value="' + c + '">' + esc(x) + '</option>' : '').join('') + '</select></label>' : '') + '<label>일정 제목<input name=title maxlength=40 placeholder="예: 개인 운동, 외부 교육"></label></div>' +
        pick('rep', ['등록 방식', ['', '1회 등록'], ['1', '반복 등록']], '') +
        '<div data-dp><label><span data-dl>날짜</span><input type=date name=d value="' + d0 + '"></label><label data-de hidden>종료 날짜<input type=date name=dEnd value="' + d0 + '"></label></div>' +
        '<label class=adChk data-ad hidden><input type=checkbox name=allDay value=1> 종일</label>' +
        '<div class=pair data-tm><label>시작 시간<input type=time name=time value="10:00"></label><label>수업 시간(분)<input type=number name=len min=10 max=600 inputmode=numeric value=50></label></div>' +
        '<div data-r hidden><div class=nbL>반복 요일</div><div role=group aria-label="반복 요일" class=weekChoices>' + NB_WD.split('').map((x, k) => '<button type=button data-wd="' + k + '" aria-label="' + x + '요일" aria-pressed=false>' + x + '</button>').join('') + '</div>' +
        pick('cnt', ['반복 횟수', ['all', '잔여 횟수 전체'], ['num', '직접 입력']], 'all') + '<input type=number name=num min=1 max=200 inputmode=numeric placeholder="횟수 (1~200)" hidden><p class=note data-cn hidden></p>' +
        '<details data-adv><summary>고급 설정</summary>' + pick('fill', ['휴무·중복 일정 처리', ['skip', '건너뛰고 이어서 채우기'], ['drop', '해당 회차 제외']], 'skip') + '</details></div>' +
        '<label>수업 메모 (선택)<textarea name=note rows=2 placeholder="선택 입력"></textarea></label>' +
        '<div class=nbSum id=nbSum></div><div class=warn role=alert id=conflict></div>' +
        '<div class=nbFoot><button type=button class=btn id=nbGo disabled>일정 등록</button><p class=why id=nbWhy></p></div></form>');
      const f = $('#nbF'); if (!f) return;
      f.addEventListener('change', e => nbSync(f, e.target));
      f.addEventListener('input', e => {
        const t = e.target;
        if (t.name === 'q') {
          const keep = f.elements.member.value === '' ? -1 : Number(f.elements.member.value); f.elements.member.innerHTML = W.optionsFor(t.value, keep);
          // [12-23] 진우님: 이름(초성)을 쓰는 동안 옆 칸에 가장 맞는 회원이 바로 골라져요 (0.25초 멈추면, 미리 보기 요청이 글자마다 가지 않게)
          clearTimeout(T.nbAutoT); T.nbAutoT = setTimeout(() => { const sel = f.elements.member, top = [...sel.options].find(o => o.value); if (!t.value.trim() || !top || top.value === sel.value) return; sel.value = top.value; sel.dispatchEvent(new Event('change', { bubbles: true })); }, 250);
          return;
        }
        if (['num', 'len', 'title'].includes(t.name)) nbSync(f, t);
      });
      f.querySelectorAll('[data-wd]').forEach(b => b.addEventListener('click', () => { const N = T.nb, k = Number(b.dataset.wd); N.days = N.days.includes(k) ? N.days.filter(x => x !== k) : N.days.concat([k]); N.daysSet = true; nbSync(f, b); }));
      $('#nbGo').addEventListener('click', () => T.nbSave());
      nbSync(f);
    };
    T.nbSave = async () => {
      const N = T.nb, f = $('#nbF'), warn = $('#conflict'); if (!N || !f || T.nbBusy) return;
      nbSync(f, f.elements.note);
      const q = nbReq(); if (q.err) { warn.textContent = q.err; return; }
      if (!N.prev || N.key !== q.key) return nbAuto(true);
      const I = nbInfo(), n = I.dates.length; if (!n) return;
      if (I.lateN || I.unN) { const m = []; if (I.lateN) m.push('수강권 만료일 이후 수업 ' + I.lateN + '회'); if (I.unN) m.push('수강권이 배정되지 않는 수업 ' + I.unN + '회'); if (!confirm(m.join(', ') + '가 포함되어 있어요.\n이 수업은 수업일지를 써도 차감되지 않을 수 있어요. (만료일·차감 규칙은 바뀌지 않아요)\n\n' + n + '회를 그대로 등록할까요?')) return; }
      const pt = q.req.allDay ? '23:59' : q.req.time, pw = q.req.allDay ? '종일' : pt, pd = I.dates.filter(d => T.isPast(d, pt));   // 종일은 그 날이 지나야 지난 일정
      if (pd.length && !T.pastAsk(pd.length, '등록: ' + pd.slice(0, 3).map(d => d + ' ' + pw).join(', ') + (pd.length > 3 ? ' 외' : ''))) return;
      const req = Object.assign({}, q.req, { note: N.note || '', reqId: N.rid || (N.rid = newId()) });
      if (N.rep) Object.assign(req, { expect: n, until: I.c.until, skipConflicts: 1 });
      const per = req.mode === 'span'; if (per) Object.assign(req, { expect: n, skipConflicts: 1 });
      T.nbBusy = true; nbPaint(); warn.textContent = '';
      try {
        const r = await schedCall(req);
        T.nb = null; sheet.close(); chosen = r.dates ? r.dates[0] : req.date; draw();
        toast((req.type === '개인일정' ? '개인일정 ' : '수업 ') + (r.dates ? r.dates.length : 1) + (per ? '일을' : '회를') + ' 등록했어요.' + (r.skipped && r.skipped.length ? ' (휴무·중복 ' + r.skipped.length + (per ? '일 제외)' : '회 건너뜀)') : ''));
      } catch (err) {
        T.nbBusy = false;
        if (err.message === 'CHANGED' && err.r && err.r.count && N.prev) N.prev = Object.assign({}, N.prev, { count: err.r.count, dates: err.r.count.dates });
        else if (err.message === 'CHANGED') { N.key = ''; nbAuto(true); }
        nbPaint();
        const c = err.r && err.r.conflicts; warn.textContent = c ? c.slice(0, 4).join(' / ') + ' — 날짜나 시간을 조정해 주세요.' : sErr(err);
      }
    };
    const bkNb = W.booking;
    W.booking = (id = 0) => { if (id) return bkNb(id); nbOpen(); };
    // 취소 · 삭제: 사전 취소(회원앱 알림) / 당일 취소·노쇼(차감·급여 각각 선택 → 수업일지로 남음) / 잘못 등록 삭제
    // [12-20] 취소·불참·변경 사유: 코드(선택) + 메모 (+ 보강 필요). 서버 SCHED_REASONS_ 와 같은 목록
    const rsList = () => (T.lastTm && T.lastTm.sched && T.lastTm.sched.reasons) || ['회원 개인 사정', '건강·부상', '업무·학업', '강사 사정', '센터 사정', '기타'];
    const rsSel = () => '<select name=code><option value="">사유 선택 (선택)</option>' + rsList().map(x => '<option>' + esc(x) + '</option>').join('') + '</select>';
    /* [12-20] 사유 보기 (PC 와 같은 규칙): 상태 취소=사전 취소 · 불참=당일 취소·노쇼 · 변경=시간 바꾸며 사유 남긴 것. 연결한 기록(홀딩·중단·수업일지)은 원래 기록에서 읽어요 */
    const trn = () => (T.raw && T.raw.training) || [];
    const rsName = c => crew[T.cI(c)] || (c === 'admin' ? '대표' : c || '');
    const rsLesson = b => (b.lessonId && trn().find(r => r._id === b.lessonId)) || (b.state === '노쇼' ? trn().find(r => r.clientId === b.clientId && r.date === b.date && r.status === '당일 취소·노쇼') : null);
    const rsStat = b => {
      if (!b) return null;
      if (b.del && b.del.kind === 'cancel') return Object.assign({ st: '취소', label: '사전 취소' }, b.del);
      if (b.state === '노쇼') { const r = b.reason || {}, L = rsLesson(b), lg = (b.log || []).filter(l => l.act === '당일 취소·노쇼').pop() || {}; return { st: '불참', label: '당일 취소·노쇼', code: r.code || '', why: r.why != null ? r.why : (lg.why || ''), ref: r.ref || (!r.code && !r.why && !lg.why && L && L.reason ? { kind: 'lesson', id: L._id } : null), makeup: !!r.makeup, at: r.at || lg.at, by: r.by || lg.by }; }
      const c = (b.log || []).filter(l => l.act === '변경' && l.moved && !l.undo && !l.undone).pop(); if (c && (c.code || c.why)) return { st: '변경', label: '일정 변경', code: c.code || '', why: c.why || '', at: c.at, by: c.by, from: c.from, to: c.to };
      return null;
    };
    const rsRefs = b => {
      if (!b || !b.clientId) return [];
      const out = [];
      T.passRaw.filter(p => p.clientId === b.clientId).forEach(p => {
        const hs = (p.log || []).filter(l => l.act === 'hold' && Array.isArray(l.hold));
        hs.forEach(l => { if (l.hold[0] <= b.date && b.date <= l.hold[1]) out.push({ kind: 'hold', id: p._id, at: l.at, text: '수강권 홀딩 ' + l.hold[0] + '~' + l.hold[1] + ' · ' + (l.reason || p.holdReason || '') }); });
        if (!hs.length && p.hold && p.hold[0] <= b.date && b.date <= p.hold[1]) out.push({ kind: 'hold', id: p._id, at: '', text: '수강권 홀딩 ' + p.hold[0] + '~' + p.hold[1] + ' · ' + (p.holdReason || '') });
        if (p.stop && p.stop.date <= b.date) out.push({ kind: 'stop', id: p._id, text: '수강 중단 ' + p.stop.date + ' · ' + (p.stop.reason || '') });
      });
      trn().filter(r => r.clientId === b.clientId && r.date === b.date && (r.reason || r.status === '당일 취소·노쇼')).forEach(r => out.push({ kind: 'lesson', id: r._id, text: '수업일지 ' + r.date + ' · ' + (r.status || '') + (r.reason ? ' · ' + r.reason : '') }));
      return out;
    };
    const rsRefText = (ref, b) => { if (!ref) return ''; const h = rsRefs(b).find(x => x.kind === ref.kind && x.id === ref.id && (ref.kind !== 'hold' || !ref.at || x.at === ref.at)); return h ? h.text : ref.kind === 'lesson' ? '수업일지' : '수강권 기록'; };
    const rsShort = (x, b) => { const t = x.code || x.why || (x.ref ? rsRefText(x.ref, b).replace(/^(수강권 |수업일지 )/, '') : ''); return t.length > 16 ? t.slice(0, 16) + '…' : t; };
    const rsAll = () => slots.map(s => s.raw).filter(Boolean).concat(T.cancels || []);
    if (!document.getElementById('teamRsn')) document.head.insertAdjacentHTML('beforeend', '<style id=teamRsn>.rsnLine{display:flex;gap:6px;align-items:center;width:100%;margin:6px 0 0;padding:7px 10px;border:1px solid #eee7d6;border-radius:12px;background:#fffaf0;font-size:12.5px;color:#4a4740;text-align:left;min-height:0}.rsnLine b{white-space:nowrap}.rsnLine span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rsnLine i{font-style:normal;color:#b7b2a5}.rsnLine.st-불참 b{color:#b52e3c}.rsnLine.st-변경 b{color:#aa530c}.rsnLine.st-취소 b{color:#6d6a62}.cxRow{opacity:.6}.cxEv{opacity:.55;background:repeating-linear-gradient(135deg,var(--tint),var(--tint) 6px,#fff 6px,#fff 9px)!important}.cxEv b{text-decoration:line-through}.cxRow time{text-decoration:line-through}.rsTable{width:100%;border-collapse:collapse;font-size:13.5px}.rsTable th{width:86px;text-align:left;color:#8a877f;font-weight:600;padding:8px 6px 8px 0;vertical-align:top}.rsTable td{padding:8px 0;border-bottom:1px solid #f0ede5;overflow-wrap:anywhere}.rsLog{font-size:12.5px;color:#5f5c55;margin:4px 0 0;padding:0 0 0 16px}</style>');
    // 카드 아래 한 줄: 상태 · 짧은 사유 › (누르면 상세)
    T.rsLine = b => { const x = rsStat(b); if (!x || !canEdit({ coach: T.cI(b.coach), i: keepIdx(b.clientId) })) return ''; return '<button class="rsnLine st-' + x.st + '" onclick="TEAM.rsInfo(\'' + b._id + '\')"><b>' + (x.st === '불참' ? '당일 취소·노쇼' : x.st) + '</b><span>' + esc(rsShort(x, b) || '사유 보기') + '</span><i>›</i></button>'; };
    const keepIdx = cid => { const k = T.cIdx && T.cIdx[cid]; return k == null ? -1 : k; };
    // 내 스케줄 목록 끝: 그날 사전 취소한 예약 (흐리게)
    // [12-21] 취소한 시간에 같은 강사의 다른 일정이 들어오면 취소 표시는 가려요 (사유 기록은 서버에 그대로)
    const cxShow = c => !slots.some(s => s.raw && !s.past && s.raw.coach === c.coach && s.d === c.date && toMin(s.time) < toMin(c.time) + Number(c.len) && toMin(c.time) < toMin(s.time) + s.len);
    T.cxShow = cxShow;
    T.rsCancelRows = d => (T.cancels || []).filter(b => b.date === d && T.cI(b.coach) === me() && cxShow(b)).sort((a, b) => a.time.localeCompare(b.time)).map(b => '<div class="session cxRow"><button class=slot style="' + tone(T.cI(b.coach)) + '" onclick="TEAM.rsInfo(\'' + b._id + '\')"><time>' + b.time + '<small>' + clock(toMin(b.time) + Number(b.len)) + '</small></time><span class=grow><strong>' + esc(b.type === '개인일정' ? (b.title || '개인일정') : (b.clientId && keepIdx(b.clientId) >= 0 ? names[keepIdx(b.clientId)] : b.name || '')) + chip(b) + '</strong><small>사전 취소</small></span></button>' + bt('사유', 'TEAM.rsInfo(\'' + b._id + '\')', 'mini') + '</div>' + T.rsLine(b)).join('');
    // [12-21] '전체' 시간표에도 취소한 수업 (흐리게 · 사유). 같은 시간에 다른 수업이 들어오면 가려요
    const sb0 = W.sharedBoard;
    W.sharedBoard = () => {
      const h = sb0(), rows = W.overlayRows(chosen), cols = [...selected].sort((a, b) => a - b), width = 100 / cols.length, scale = 1.1;
      const start = Math.floor(Math.min(480, ...rows.map(x => x.a)) / 60) * 60, end = Math.ceil(Math.max(1320, ...rows.map(x => x.end)) / 60) * 60;
      const cx = (T.cancels || []).filter(c => c.date === chosen && selected.has(T.cI(c.coach)) && cxShow(c) && toMin(c.time) >= start && toMin(c.time) < end);
      if (!cx.length) return h;
      const ev = cx.map(c => { const x = rsStat(c) || {}, a = toMin(c.time), nm = c.type === '개인일정' ? (c.title || '개인일정') : (keepIdx(c.clientId) >= 0 ? names[keepIdx(c.clientId)] : c.name || ''); return '<button class="event cxEv" style="' + tone(T.cI(c.coach)) + ';top:' + (a - start) * scale + 'px;height:' + Math.max(1, Number(c.len) * scale - 1) + 'px;left:' + cols.indexOf(T.cI(c.coach)) * width + '%;width:calc(' + width + '% - 2px)" aria-label="취소 ' + c.time + ' ' + esc(nm).replaceAll('"', '&quot;') + '" onclick="TEAM.rsInfo(\'' + c._id + '\')"><b>' + esc(nm) + '</b><small>취소' + (rsShort(x, c) ? ' · ' + esc(rsShort(x, c)) : '') + '</small></button>'; }).join('');
      return h.replace(/(<div class=timeline style="height:[^"]*">)/, '$1' + ev);
    };
    T.rsInfo = id => {
      const b = rsAll().find(x => x._id === id); if (!b) return toast('일정을 찾지 못했어요');
      const x = rsStat(b), L = rsLesson(b), when = v => esc(String(v || '').slice(0, 16).replace('T', ' ')), nm = b.type === '개인일정' ? (b.title || '개인일정') : (keepIdx(b.clientId) >= 0 ? names[keepIdx(b.clientId)] : b.name || '');
      const row = (k, v) => v ? '<tr><th>' + k + '</th><td>' + v + '</td></tr>' : '';
      let mk = '';
      if (x && x.st !== '변경') {
        if (!x.makeup) mk = '없음';
        else { const nb = rsAll().filter(o => !o.del && o.clientId && o.clientId === b.clientId && o._id !== b._id && o.date >= b.date && String(((o.log || [])[0] || {}).at || '') >= String(x.at || '')).sort((p, q) => (p.date + p.time).localeCompare(q.date + q.time))[0]; mk = nb ? '보강 예약 ' + esc(nb.date) + ' ' + esc(nb.time) + ' · ' + esc(rsName(nb.coach)) : '<b style="color:#aa530c">보강 필요 · 아직 보강 예약 없음</b>'; }
      }
      const use = !x ? '' : x.st === '취소' ? '차감 없음 (사전 취소는 수업일지를 만들지 않아요)' : x.st === '불참' ? (L ? esc(L.use || '차감') + ' <small>(수업일지 기준)</small>' : esc(b.use || '')) : '예약 변경은 차감과 관계없어요';
      const pay = !x ? '' : x.st === '취소' ? '정산 대상 아님' : x.st === '불참' ? (L ? '급여 ' + esc(L.salary || '인정') + ' → ' + (L.salary === '제외' ? '정산 제외' : '정산 포함') : '급여 ' + esc(b.salary || '')) : '수업일지 기준 (변경 전후 같은 수업)';
      const refT = x && x.ref ? rsRefText(x.ref, b) : '';
      const log = (b.log || []).map(l => '<li>' + when(l.at) + ' · ' + esc(rsName(l.by)) + ' · ' + esc(l.act === '당일 취소·노쇼' ? '불참' : l.undo ? '변경 (되돌리기)' : l.undone ? '변경 (되돌림)' : l.act) + (l.from && l.to ? ' · ' + esc(l.from + ' → ' + l.to) : '') + (l.code || l.why ? ' · ' + esc([l.code, l.why].filter(Boolean).join(' · ')) : '') + '</li>').join('');
      panel((x ? x.label : '일정') + ' · ' + nm, box('<p>' + esc(b.date) + ' ' + (b.allDay ? '종일' : esc(b.time) + ' – ' + clock(toMin(b.time) + Number(b.len))) + ' · ' + esc(rsName(b.coach)) + '</p><table class=rsTable>' + (x ? row('사유 코드', esc(x.code || '—')) + row('메모 원문', x.why ? esc(x.why) : '—') + row('연결한 기록', refT ? esc(refT) + ' <small>(원래 기록)</small>' : '') + row('처리', esc(rsName(x.by)) + ' · ' + when(x.at)) + row('수강권 차감', use) + row('보강', mk) + row('급여 정산', pay) + (x.st === '변경' ? row('바뀐 내용', esc((x.from || '') + ' → ' + (x.to || ''))) : '') : row('상태', '사유 없음')) + '</table>') + (log ? box('<b>변경 이력</b><ul class=rsLog>' + log + '</ul>') : ''));
    };
    T.cancelPanel = (id, future) => {
      const b = findSlot(id); if (!b || !canEdit(b)) return;
      const priv = b.type === '개인일정', ns = b.d <= D && !priv && b.state !== '노쇼' && !(b.i >= 0 && logged(b)), r = (n, v, t, on, dis) => '<label><input type=radio name=' + n + ' value=' + v + (on ? ' checked' : '') + (dis ? ' disabled' : '') + ' required><span>' + t + '</span></label>';
      panel(priv ? '일정 삭제' : '예약 취소', '<form onsubmit="event.preventDefault();TEAM.saveCancel(this,' + id + ')" onchange="TEAM.cancelState(this)"><p class=muted>' + esc(lbl(b)) + ' · ' + md(b.d) + ' ' + (b.allDay ? '종일' : b.time) + '</p>' +
        (priv ? '<input type=hidden name=how value=del>' : '<fieldset class=pick><legend>처리 방법</legend>' + r('how', 'before', '사전 취소', !ns) + r('how', 'noshow', '당일 취소·노쇼', ns, !ns) + r('how', 'del', '잘못 등록 · 삭제') + '</fieldset>' + (b.d > D ? '<small class=muted>당일 취소·노쇼는 수업 당일부터 처리할 수 있어요.</small>' : b.state === '노쇼' ? '<small class=muted>이미 당일 취소·노쇼로 처리했어요.</small>' : '')) +
        '<div data-ns' + (ns ? '' : ' hidden') + '><fieldset class=pick><legend>수강권</legend>' + r('use', '차감', '차감') + r('use', '미차감', '미차감') + '</fieldset><fieldset class=pick><legend>강사 급여</legend>' + r('salary', '인정', '인정') + r('salary', '제외', '제외') + '</fieldset><small class=muted>수업일지에 \'당일 취소·노쇼\'로 남고 회원앱에서 확인할 수 있어요.</small></div>' +
        (b.series ? '<label data-scope>범위<select name=scope><option value=one>이번만</option><option value=future ' + (future ? 'selected' : '') + '>이번 포함 이후 전체</option></select></label>' : b.span ? '<label data-scope>범위<select name=scope>' + spSel(b) + '</select></label>' : '') +
        (() => { const refs = rsRefs(b.raw); T.rsRefsNow = refs; return refs.length ? '<div data-ref style="margin:6px 0;padding:10px 12px;border-radius:12px;background:#eef3ff;font-size:13px"><b>이미 남긴 사유가 있어요.</b> 연결하면 다시 적지 않아도 돼요 (원래 기록을 보여 줘요).' + refs.map((r, k) => '<label style="display:flex;gap:8px;align-items:flex-start;margin-top:6px"><input type=radio name=ref value=' + k + ' style="width:auto;height:auto;min-height:0;margin:2px 0 0"> <span>' + esc(r.text) + '</span></label>').join('') + '<label style="display:flex;gap:8px;margin-top:6px"><input type=radio name=ref value="" checked style="width:auto;height:auto;min-height:0;margin:2px 0 0"> <span>연결 안 함</span></label></div>' : ''; })() +
        '<label data-rs>사유' + rsSel() + '</label><label data-rs>메모<input name=reason maxlength=200 placeholder="선택 입력"></label><label data-mk style="display:flex;gap:8px;align-items:center"><input type=checkbox name=makeup value=1 style="width:auto;height:auto;min-height:0;margin:0"> 보강 필요</label><div class=warn role=alert id=cancelWarn></div><button class=btn>확인</button></form>');
      T.cancelState(sheet.querySelector('form'));
    };
    T.cancelState = f => {
      const how = (f.querySelector('[name=how]:checked') || f.elements.how || {}).value, ns = how === 'noshow', box = f.querySelector('[data-ns]'), sc = f.querySelector('[data-scope]');
      box.style.display = ns ? '' : 'none'; box.querySelectorAll('input').forEach(x => { x.disabled = !ns; });
      if (sc) sc.style.display = ns ? 'none' : '';
      const mk = f.querySelector('[data-mk]'); if (mk) mk.style.display = how === 'del' ? 'none' : '';   // 잘못 등록 삭제엔 보강 없음
    };
    T.saveCancel = async (form, id) => {
      const b = findSlot(id), f = Object.fromEntries(new FormData(form)), how = f.how || 'del', warn = $('#cancelWarn'); if (!b) return;
      if (how === 'noshow' && (!f.use || !f.salary)) { warn.textContent = '수강권 차감과 급여 인정을 각각 골라 주세요.'; return; }
      const rs = { code: f.code || '', makeup: f.makeup && how !== 'del' ? 1 : 0 };
      const rf = f.ref !== undefined && f.ref !== '' && how !== 'del' ? (T.rsRefsNow || [])[Number(f.ref)] : null; if (rf) rs.ref = { kind: rf.kind, id: rf.id, at: rf.at || '' };
      const req = Object.assign(how === 'noshow' ? { act: 'cancel', how: 'noshow', id: b._id, use: f.use, salary: f.salary, reason: f.reason || '' } : { act: how === 'before' ? 'cancel' : 'del', id: b._id, scope: ['future', 'span'].includes(f.scope) ? f.scope : 'one', reason: f.reason || '' }, rs);
      const n = req.scope === 'future' ? seriesRows(b).length : 1;
      if (req.scope === 'span' && !confirm("'" + lbl(b) + "' 전체 기간 일정 " + spT(b) + '을 모두 삭제할까요?')) return;
      if (how !== 'noshow' && n > 1 && !confirm('이번 포함 ' + n + '회를 ' + (how === 'before' ? '취소' : '삭제') + '할까요?')) return;
      form.querySelector('button.btn').disabled = true;
      try {
        const r = await schedCall(req);
        sheet.close(); draw();
        toast(how === 'noshow' ? '당일 취소·노쇼로 처리했어요 (' + r.use + ' · 급여 ' + r.salary + ')' : how === 'before' ? (r.n > 1 ? r.n + '회 ' : '') + '예약을 취소했어요. 회원앱에 알려요' : (r.n > 1 ? r.n + '회 ' : '') + '삭제했어요');
      } catch (e) { form.querySelector('button.btn').disabled = false; warn.textContent = sErr(e); }
    };
    W.removeBooking = id => T.cancelPanel(id);
    // 담당 이관: 앞으로의 예약 처리 3가지 (함께 이관 / 기존 강사 유지 / 일정 조정 필요). 지난 수업·정산 기록은 그대로
    T.bkMode = '<fieldset class=pick><legend>앞으로의 예약</legend>' + [['move', '함께 이관'], ['keep', '기존 강사 유지'], ['adjust', '일정 조정 필요']].map(([v, t], j) => '<label><input type=radio name=bookings value=' + v + (j ? '' : ' checked') + '><span>' + t + '</span></label>').join('') + '</fieldset><small class=muted>함께 이관: 새 강사 일정으로 옮겨요 · 기존 강사 유지: 예약은 그대로 · 일정 조정 필요: 그대로 두고 표시만 해요. 지난 수업일지·정산 기록은 바뀌지 않아요.</small>';
    const pn = W.panel;
    W.panel = (t, h) => {
      if (admin && /submitTransfer\(|submitBulkTransfer\(|stopDemo\(event/.test(h)) {
        h = h.replace(' 이미 잡힌 예약은 전체 스케줄에서 확인해 주세요.', '').replace(' 기존 예약은 전체 스케줄에서 확인해 주세요.', '').replace(' 예약은 자동 이동하지 않아요.', '');
        const k = h.lastIndexOf('<button class=btn'); if (k > 0) h = h.slice(0, k) + T.bkMode + h.slice(k);
      }
      return pn(t, h);
    };
    W.deleteGroup = id => T.cancelPanel(id, true);
    W.saveBreak = async form => {
      const x = Object.fromEntries(new FormData(form)); x.c = Number(x.c);
      if (x.c !== me() && !(admin && x.c === -1)) return;
      if (x.start > x.end || x.start < D) return alert('오늘 이후의 기간을 확인해 주세요.');
      const hit = slots.filter(b => !b.past && (x.c < 0 || x.c === b.coach) && x.start <= b.d && b.d <= x.end && !logged(b)).length;
      if (hit && !confirm('기존 예약 ' + hit + '건이 있어요. 예약은 지우지 않고 "일정 조정 필요"로 표시해요. 등록할까요?')) return;
      try { await schedCall({ act: 'offAdd', c: x.c < 0 ? 'all' : 'me', start: x.start, end: x.end, label: x.label || '' }, '휴무를 등록했어요.'); chosen = x.start; sheet.close(); draw(); } catch (e) { alert(sErr(e)); }
    };
    W.restoreDay = async j => {
      const x = breaks[j]; if (!x || !(admin || x.c === me()) || !confirm('이 기간의 휴무를 해제할까요?')) return;
      try { await schedCall({ act: 'agendaDel', id: x._id }, '휴무를 해제했어요'); draw(); offPanel(); } catch (e) { alert(sErr(e)); }
    };
    W.saveMeeting = async form => {
      if (!admin) return;
      const f = Object.fromEntries(new FormData(form)), err = $('#meetingError');
      try { await schedCall({ act: 'meetAdd', date: f.d, time: f.time, len: Number(f.len), label: f.label }, '전체 코치 일정에 회의를 추가했어요.'); chosen = f.d; sheet.close(); draw(); }
      catch (e) { err.textContent = e.r && e.r.busy ? '이 시간에 일정이 있어요: ' + e.r.busy.join(', ') + ' · 모든 코치가 가능한 시간을 골라 주세요.' : sErr(e); }
    };
    W.removeMeeting = async j => {
      const x = meetings[j]; if (!admin || !x || !confirm('전체 코치 일정에서 이 회의를 삭제할까요?')) return;
      try { await schedCall({ act: 'agendaDel', id: x._id }, '회의를 삭제했어요.'); draw(); } catch (e) { alert(sErr(e)); }
    };
    // 월별 현황·정산관리: 집계는 서버(tpay)가 하고 v37 화면(달력·회원별 횟수·미작성)은 그 결과로 그려요. 금액은 진우님 기준 확정 뒤 연결
    const PAY = T.pay = {};
    T.payLoad = async ym => {
      if (PAY[ym]) return; PAY[ym] = { loading: true };
      try { PAY[ym] = await rpc({ op: 'tpay', act: 'month', ym }); syncPay(ym); }
      catch (e) { PAY[ym] = { error: e.message }; }
      draw();
    };
    function syncPay(ym) {   // 서버 확인·마감 상태를 v37 상태(approved·closed)로
      const v = PAY[ym]; if (!v || !v.coaches) return;
      if (v.closed) closed.add(ym); else closed.delete(ym);
      Object.keys(approved).forEach(k => { if (k.startsWith(ym + '/')) delete approved[k]; });
      v.coaches.forEach(a => { if (!a.past && a.ack && a.ack.valid) approved[ym + '/' + T.cI(a.slot)] = true; });
    }
    const sum0 = W.summary, mp0 = W.monthlyPage, pp0 = W.payPage, rem0 = T.rem0 || (() => '');
    W.summary = c => {   // 서버가 센 수업·미작성 예약 = 화면이 보여주는 것 (PC·모바일 같은 기준)
      const v = PAY[month];
      if (!v || !v.coaches) { if (!v) T.payLoad(month); return sum0(c); }
      const code = T.codes[c], logs = [], missing = [], at = id => people.findIndex(p => p && p._id === id);
      v.coaches.filter(a => a.slot === code && (admin || !a.past)).forEach(a => {
        a.logs.forEach(l => { const i = at(l.clientId), o = i >= 0 && data[i] ? data[i].l.find(x => x._id === l.id) : null; logs.push(Object.assign({}, o || { name: l.kind, use: l.use }, { d: l.date, kind: l.kind, status: l.status === '진행' ? '' : l.status, salary: l.cat ? (l.cat === 'none' ? '제외' : '인정') : l.salary, coach: c, i })); });
        a.missing.forEach(m => { const b = slots.find(x => x._id === m.id); missing.push(b || { id: -1, d: m.date, time: m.time, coach: c, i: at(m.clientId) }); });
      });
      logs.sort((p, q) => q.d.localeCompare(p.d));
      return stats(logs, missing);
    };
    const payAsOf = v => {   // [12-21] 수업일 다음 날 0시 집계 · 확인 뒤 바뀌면 재확인
      if (!v || !v.coaches) return '';
      const pend = v.coaches.filter(a => admin || a.slot === T.codes[me()]).reduce((n, a) => n + (a.pending || 0), 0), mine = coachPay(me());
      return (v.asOf ? '<p class=muted>' + md(v.asOf) + '까지 수업 집계 · 수업일 다음 날 0시에 반영돼요' + (pend ? ' · 오늘 수업 ' + pend + '건은 내일 0시에 들어가요' : '') + '. 회원 확인 여부와는 상관없어요.</p>' : '')
        + (!admin && mine && mine.ack && !mine.ack.valid ? '<p class=warn>확인한 뒤 정산 ' + esc(mine.ack.why || '내용') + '이 바뀌었어요' + (mine.ack.amount != null ? ' (확인 때 ' + mine.ack.count + '회 · ' + won(mine.ack.amount) + ' → 지금 ' + mine.total + '회 · ' + won((mine.pay.snap || mine.pay).total) + ')' : '') + '. 다시 확인해 주세요.</p>' : '');
    };
    const payNote = () => { const v = PAY[month] || {}; return payAsOf(v) + (v.trial ? box('<b>검증 기간</b><p class=muted>' + Number(month.slice(5)) + '월은 새 시스템 검증 기간이에요. 실제 급여는 기존 방식대로 지급하고, 여기서는 횟수·내역 확인과 시험 마감·해제만 해요. 공식 정산은 2027년 1월 수업부터예요.</p>') : '') + (v.error ? box('<p class=muted>정산 집계를 받지 못했어요. (' + esc(ERR[v.error] || v.error) + ')</p>') : v.loading ? box('<p class=muted>정산 집계를 받는 중이에요…</p>') : ''); };
    W.monthlyPage = c => payNote() + mp0(c);
    W.payPage = () => { if (!admin) return ''; const v = PAY[month] || {}; return payNote() + pp0() + (v.closed && detail < 0 ? bt('마감 해제', 'TEAM.payReopen()', 'btn') : ''); };
    /* 금액 (12-17 진우님 Q5~Q13): 서버 계산 결과 그대로 표시 (PC·모바일·CSV 같은 숫자). 확정된 달은 확정 때 금액(snap). */
    const CATS = [['reg', '정규 수업'], ['svc', '서비스 수업'], ['trial', '체험 수업'], ['noshow', '당일 취소·노쇼 급여 인정']], PSTATE = { draft: '확정 대기', confirmed: '확정', paid: '지급 완료' };
    const wonN = v => v == null ? '–' : won(v), sumOf = xs => (xs || []).reduce((n, x) => n + Number(x.amount || 0), 0);
    T.payA = [];
    const payReg = a => { T.payA.push(a); return T.payA.length - 1; };
    const coachPay = c => { const v = PAY[month]; return v && v.coaches ? v.coaches.find(a => a.slot === T.codes[c] && !a.past) || null : null; };
    const payTable = a => {
      const k = payReg(a), p = a.pay, src = p.snap || p, cats = src.cats;
      const tr = (label, n, amt, on) => '<button class=payline ' + (on ? 'onclick="' + on + '"' : 'disabled') + '><b>' + label + '</b><span>' + (n == null ? '—' : n + '회') + '</span><strong>' + amt + '</strong></button>';
      return '<div class="box payTable"><div class="payline head"><span>정산 항목</span><span>횟수</span><span>금액</span></div>'
        + tr('기본급' + (p.baseAdj && !p.snap ? ' <small>조정</small>' : ''), null, won(src.base), '')
        + CATS.map(([c, l]) => tr(l, cats[c].n, won(cats[c].amount), 'TEAM.payLines(' + k + ',\'' + c + '\')')).join('')
        + tr('보너스', null, won(sumOf(src.bonus)), sumOf(src.bonus) ? 'TEAM.payMoney(' + k + ',\'bonus\')' : '')
        + tr('기타 차감', null, (sumOf(src.deduct) ? '−' : '') + won(sumOf(src.deduct)), sumOf(src.deduct) ? 'TEAM.payMoney(' + k + ',\'deduct\')' : '')
        + '<div class="payline total"><b>세전 급여 합계</b><span></span><strong>' + won(src.total) + '</strong></div></div>';
    };
    // [12-24 진우님] 정산 예외 (서버 split·exc 그대로, PC 와 같은 값): 대표 = 일반/예외 분리 금액·사유, 강사 = 칩만
    const excN = a => { const s = a && a.pay && a.pay.split; return s && s.exc ? s.exc.n : 0; };
    const excWhy = l => l.flag ? l.flag.memo : (y => y ? y.t.replace(/^정산 예외( · )?/, '') : '')((l.review || []).find(y => /^F:/.test(y.k)));
    const excSplit = xs => { const L = xs.filter(a => a.pay.split && a.pay.split.gen), S = (k, f) => L.reduce((n, a) => n + a.pay.split[k][f], 0); return S('exc', 'n') ? '<p class=muted style="margin:8px 2px">수업 금액 = 일반 정산 ' + S('gen', 'n') + '회 ' + won(S('gen', 'amount')) + ' + 정산 예외 ' + S('exc', 'n') + '회 ' + won(S('exc', 'amount')) + '</p>' : ''; };
    const payWarn = a => {
      const p = a.pay, out = [];
      if (excN(a)) out.push(admin ? excSplit([a]) : '<p class=muted style="margin:8px 2px"><span class="pill exc">정산 예외</span> 수업 ' + excN(a) + '회가 세전 합계에 들어 있어요.</p>');
      if (p.issues.length && !p.snap) out.push('<p class=warn>정산 기준 확인 필요 ' + p.issues.length + '건 · ' + esc([...new Set(p.issues.map(x => x.issue))].join(', ')) + (admin ? ' ' + bt('강사 설정', 'payrollSettings(' + T.cI(a.slot) + ')', 'mini') : '') + '</p>');
      if (p.changed) out.push('<p class=warn>확정 뒤 수업 기록이나 기준이 바뀌었어요. 확정 금액은 그대로이고, 반영하려면 확정 취소 후 다시 확정해 주세요. (현재 계산 ' + won(p.total) + ')</p>');
      if (p.review && p.review.need) out.push('<p class=warn><span class="pill review">확인필요</span> ' + (admin ? '정산 예외·수강권 예외 단가/비율·' : '') + '결제금액 0원·수강권 미연결·수강권 연결 오류 수업 ' + p.review.need + '건이 있어요. 항목별 상세에서 확인해 주세요.' + (admin && a.slot !== '?' && p.state === 'draft' ? ' ' + bt('확인됨', 'TEAM.payReview(' + payReg(a) + ')', 'mini') : '') + '</p>');
      if (admin && p.costChanged && !p.snap) out.push('<p class=warn>결제금액이 바뀐 수강권 수업 ' + p.costChanged + '건 ' + bt('변경 예상 보기', 'TEAM.payRebase(' + payReg(a) + ')', 'mini') + '</p>');
      return out.join('');
    };
    // [12-19] 강사 상세 맨 위: 접힌 조정 영역 (지금 조정액 한 줄 요약 + 참고 차액 한 줄, 자동 입력 없음)
    const payAdjTop = a => {
      if (!admin || a.slot === '?') return '';
      const p = a.pay, s = p.snap || p, v = PAY[month] || {}, can = p.state === 'draft' && !v.closed, k = payReg(a);
      const ab = (s.bonus || []).filter(x => x.adj), ad = (s.deduct || []).filter(x => x.adj);
      const sum = [p.baseAdj ? '기본급 ' + won(p.baseAdj.amount) + ' (이 달만 조정)' : '기본급 설정값', '보너스 ' + won(sumOf(s.bonus)) + (ab.length ? ' (수기 조정 ' + won(sumOf(ab)) + ')' : ''), '기타 차감 ' + (sumOf(s.deduct) ? '−' : '') + won(sumOf(s.deduct)) + (ad.length ? ' (수기 조정 ' + won(sumOf(ad)) + ')' : '')].join(' · ');
      const sg = n => (n < 0 ? '−' : '+') + won(Math.abs(n)), R = p.refDiff || {}, RA = R.applied || {}, RP = R.pending || {};
      const rd = R.n ? '<p><b>참고 차액 ' + sg(R.amount) + '</b> <small class=muted>' + [RA.n ? '오버라이드 반영분 ' + sg(RA.amount) + ' (' + RA.n + '건, 이미 지급액에 들어 있어요)' : '', RP.n ? '미반영분 ' + sg(RP.amount) + ' (' + RP.n + '건, 고정 금액 방식이라 계산에 안 쓰였어요 · 수기 조정 참고)' : ''].filter(Boolean).join(' · ') + ' · 자동으로 넣지 않아요</small></p>' : '<p><small class=muted>참고 차액 없음</small></p>';
      return '<details class="box pad adjTop"><summary><b>기본급 조정 · 보너스 · 기타 차감</b><small style="display:block;color:#8a877f">' + esc(sum) + '</small></summary>' + rd + (can ? bt('조정 입력', 'TEAM.payAdj(' + k + ')', 'mini') : '') + '</details>';
    };
    const payActions = a => {
      if (!admin || a.slot === '?') return '';
      const k = payReg(a), st = a.pay.state, v = PAY[month] || {};
      if (st === 'paid') return '<p class=muted>지급 완료 · ' + esc(a.pay.paidOn) + ' · ' + won(a.pay.paidAmount) + (v.trial ? ' (검증용 기록)' : '') + '</p>';
      if (st === 'confirmed') return '<div class=pair>' + bt('지급 완료', 'TEAM.payPaid(' + k + ')', 'btn') + bt('확정 취소', 'TEAM.payUnconfirm(' + k + ')', 'btn') + '</div>';
      return bt((v.trial ? '검증용 ' : '') + '정산액 확정', 'TEAM.payConfirm(' + k + ')', 'btn');
    };
    W.personalPayroll = c => {
      if (!admin && c !== me()) return '';
      const v = PAY[month]; if (!v || !v.coaches) return '';
      const a = coachPay(c);
      if (!a) return box(row('이번 달 급여', '<span class="pill level1">수업 없음</span>') + '<p class=muted>이 달에 정산할 수업이 없어요.</p>');
      return '<section class="box pad payout"><div class=line><h2 class=grow>' + esc(a.alias) + ' · ' + labelMonth() + '</h2><span class="pill ' + (a.pay.state === 'paid' ? 'level2' : 'level1') + '">' + (admin ? PSTATE[a.pay.state] : a.pay.state === 'draft' ? '예상 급여' : PSTATE[a.pay.state]) + '</span></div></section>' + payAdjTop(a) + payTable(a) + payWarn(a) + payActions(a);
    };
    W.payrollOverview = () => {
      const v = PAY[month]; if (!admin || !v || !v.coaches) return '';
      const list = v.coaches.filter(a => a.logs.length || a.pay.state !== 'draft' || a.pay.base);
      return title('강사별 급여', bt('세무사용 CSV', 'TEAM.payCsv()')) + '<section class="box pad payrollOverview"><div class="pair payrollTotals"><div><small>세전 급여 합계</small><b>' + won(v.total) + '</b></div><div><small>지급 완료</small><b>' + won(list.filter(a => a.pay.state === 'paid').reduce((n, a) => n + a.pay.paidAmount, 0)) + '</b></div></div>'
        + excSplit(list) + list.map(a => { const k = payReg(a); return '<button class=payrollRow onclick="TEAM.payCoach(' + k + ')"><span class=grow><b>' + esc(a.alias) + '</b><small>인정 ' + a.total + '회' + (a.pay.issues.length ? ' · 확인 필요 ' + a.pay.issues.length : '') + (a.pay.review && a.pay.review.need ? ' <span class="pill review">확인필요 ' + a.pay.review.need + '</span>' : '') + (excN(a) ? ' <span class="pill exc">정산 예외 ' + excN(a) + '</span>' : '') + '</small></span><span><b>' + won(a.pay.snap ? a.pay.snap.total : a.pay.total) + '</b><small>' + PSTATE[a.pay.state] + '</small></span></button>'; }).join('')
        + '</section>' + box(fold('정산 처리 이력', (v.log || []).slice().reverse().map(e => '<div style="margin:0 0 10px"><small>' + esc(String(e.at).slice(5, 16).replace('T', ' ')) + ' · ' + esc(crew[T.cI(e.by)] || e.by) + '</small><br>' + esc(e.act) + (e.slot ? ' · ' + esc(crew[T.cI(e.slot)] || e.slot) : '') + (e.before != null || e.after != null ? ' · ' + wonN(e.before) + ' → ' + wonN(e.after) : '') + (e.why ? ' · ' + esc(e.why) : '') + ((e.items || []).length ? '<details><summary class=muted>항목 ' + e.items.length + '건</summary>' + e.items.map(x => '<small style="display:block">' + (x.date ? esc(String(x.date).slice(5)) + ' ' : '') + esc(x.name || '') + ' · ' + esc(x.t || '') + (x.amount != null ? ' · ' + (x.amount < 0 ? '−' : '') + won(Math.abs(x.amount)) : '') + '</small>').join('') + '</details>' : '') + '</div>').join('') || empty));
    };
    T.payCoach = k => { const a = T.payA[k]; panel(esc(a.alias) + ' · ' + labelMonth(), payAdjTop(a) + payTable(a) + payWarn(a) + payActions(a)); };
    const lineRow = (l, a) => '<div class=logrow><span class=grow>' + esc(md(l.date)) + ' · ' + esc(l.name) + '<small>' + (l.src ? esc(l.src) + (l.writer && l.writer !== l.slot ? ' · 작성 ' + esc(crew[T.cI(l.writer)] || l.writer) : '') + ' · ' : '') + esc(l.kind) + (l.status && l.status !== '진행' ? ' · ' + esc(l.status) : '') + (l.passType ? ' · ' + l.passType + ' ' + l.regular + '회권' : '') + (l.unit != null ? ' · 회당 기준 ' + won(l.unit) : '') + (l.rule ? ' · ' + esc(l.rule) : '') + (l.src && l.src !== '일지 강사' ? ' · ' + l.src : '') + (l.issue ? ' · <b class=warn>' + esc(l.issue) + '</b>' : '') + (l.newUnit != null ? ' · 결제금액 변경 → ' + won(l.newUnit) + ' (예상 ' + wonN(l.newAmount) + ')' : '') + (l.exc ? ' <span class="pill exc">정산 예외' + (admin && excWhy(l) ? ' · ' + esc(excWhy(l)) : '') + '</span>' + ((l.review || []).some(y => /^F:/.test(y.k) && !y.seen) && a && !a.pay.snap ? ' <span class="pill review">확인필요</span>' : '') : '') + (l.review || []).filter(y => !/^F:/.test(y.k)).map(y => ' <span class="pill ' + (y.seen || (a && a.pay.snap) ? '' : 'review') + '">' + esc(y.t) + '</span>').join('') + '</small></span><b>' + (l.exc && !admin && l.cat !== 'none' && !l.issue ? '합계에 포함' : l.amount == null ? '–' : won(l.amount)) + '<small>' + (l.cat === 'none' ? '급여 미인정' : '급여 인정') + '</small></b>' + (admin && a && !a.pay.snap && !(PAY[month] || {}).closed && l.id ? bt('강사', 'TEAM.payTeacher(\'' + l.id + '\')', 'mini') : '') + '</div>';
    T.payLines = (k, cat) => {
      const a = T.payA[k], src = a.pay.snap ? a.pay.snap.lines : a.logs, ls = src.filter(l => l.cat === cat), none = cat === 'noshow' ? src.filter(l => l.cat === 'none' && l.status !== '진행') : src.filter(l => l.cat === 'none' && l.status === '진행' && (cat === 'reg' ? !['서비스', '체험 PT'].includes(l.kind) : l.kind === (cat === 'svc' ? '서비스' : '체험 PT')));
      panel(esc(a.alias) + ' · ' + (CATS.find(x => x[0] === cat) || [])[1], (ls.map(l => lineRow(l, a)).join('') || empty) + (none.length ? fold('급여 미인정 ' + none.length + '건 (0원)', none.map(l => lineRow(l, a)).join('')) : '') + '<p class=subline>합계 ' + won(ls.reduce((n, l) => n + (l.amount || 0), 0)) + (!admin && ls.some(l => l.exc) ? ' (정산 예외 ' + ls.filter(l => l.exc).length + '건 제외 · 세전 합계에는 들어 있어요)' : '') + (a.pay.snap ? ' · 확정 당시 내역' : '') + '</p>');
    };
    T.payMoney = (k, key) => { const a = T.payA[k], xs = (a.pay.snap || a.pay)[key]; panel(key === 'bonus' ? '보너스' : '기타 차감', xs.map(x => row((x.adj ? '<span class=pill>수기 조정</span> ' : '') + esc(x.why), won(x.amount))).join('') || empty); };
    const moneyRows = (name, xs) => '<div id=pm_' + name + '>' + (xs.length ? xs : [{}]).map(x => '<div class="pair pm"><label>금액 (원)<input type=number min=0 step=1 inputmode=numeric data-a value="' + (x.amount || '') + '"></label><label>사유·메모<input maxlength=100 data-w value="' + esc(x.why || '') + '"></label><label style="display:flex;align-items:center;gap:6px"><input type=checkbox data-j style="width:auto"' + (x.adj ? ' checked' : '') + '>수기 조정</label></div>').join('') + '</div>' + bt('＋ 추가', 'TEAM.payMoreRow(\'' + name + '\')', 'mini hot');
    T.payMoreRow = name => document.getElementById('pm_' + name).insertAdjacentHTML('beforeend', '<div class="pair pm"><label>금액 (원)<input type=number min=0 step=1 inputmode=numeric data-a></label><label>사유·메모<input maxlength=100 data-w></label><label style="display:flex;align-items:center;gap:6px"><input type=checkbox data-j style="width:auto">수기 조정</label></div>');
    T.payAdj = k => {
      const a = T.payA[k], p = a.pay;
      panel('기본급 조정 · 보너스 · 기타 차감', '<form onsubmit="TEAM.paySaveAdj(event,' + k + ')"><p><b>' + esc(a.alias) + ' · ' + labelMonth() + '</b></p>'
        + '<fieldset class=packageRule><legend>이 달 기본급</legend><p class=subline>강사 설정 기본급 ' + wonN(p.baseSet) + '. 월중 입사·퇴사·계정 교체 때만 이 달 금액을 조정해요 (설정은 그대로).</p><div class=pair><label>조정 금액 (원)<input name=base type=number min=0 step=1 inputmode=numeric placeholder="조정 안 함" value="' + (p.baseAdj ? p.baseAdj.amount : '') + '"></label><label>사유<input name=baseWhy maxlength=100 value="' + esc(p.baseAdj ? p.baseAdj.why : '') + '"></label></div></fieldset>'
        + '<fieldset class=packageRule><legend>보너스</legend>' + moneyRows('bonus', p.bonus) + '</fieldset><fieldset class=packageRule><legend>기타 차감</legend>' + moneyRows('deduct', p.deduct) + '</fieldset>'
        + '<p id=payAdjWarn class=warn role=alert></p><button class=btn>저장</button></form>');
    };
    T.paySaveAdj = async (e, k) => {
      e.preventDefault(); const a = T.payA[k], f = e.target, warn = document.getElementById('payAdjWarn');
      const list = n => [...f.querySelectorAll('#pm_' + n + ' .pm')].map(r => Object.assign({ amount: Number(r.querySelector('[data-a]').value || 0), why: r.querySelector('[data-w]').value.trim() }, (r.querySelector('[data-j]') || {}).checked ? { adj: true } : {})).filter(x => x.amount > 0 || x.why);
      const bonus = list('bonus'), deduct = list('deduct');
      if ([...bonus, ...deduct].some(x => !x.amount || !x.why)) { warn.textContent = '금액과 사유를 함께 입력해 주세요.'; return; }
      const bv = f.elements.base.value.trim(), bw = f.elements.baseWhy.value.trim();
      if (bv !== '' && !bw) { warn.textContent = '기본급 조정 사유를 적어 주세요.'; return; }
      try { PAY[month] = await rpc({ op: 'tpay', act: 'adj', ym: month, slot: a.slot, gen: a.gen, baseAdj: bv === '' ? null : { amount: Number(bv), why: bw }, bonus, deduct }); syncPay(month); toast('저장했어요'); sheet.close(); } catch (er) { warn.textContent = errMsg(er); } draw();
    };
    const payDo = async (req, msg) => { try { PAY[month] = await rpc(Object.assign({ op: 'tpay', ym: month }, req)); syncPay(month); toast(msg); if (sheet.open) sheet.close(); } catch (e) { alert(errMsg(e)); } draw(); };
    T.payReview = k => { const a = T.payA[k]; payDo({ act: 'review', slot: a.slot, gen: a.gen }, '확인됨으로 처리했어요'); };
    T.payConfirm = k => { const a = T.payA[k], v = PAY[month] || {}; if (a.pay.issues.length) return alert('정산 기준 확인 필요 항목을 먼저 해결해 주세요.'); if (confirm(labelMonth() + ' ' + a.alias + ' 정산액 ' + won(a.pay.total) + '을 ' + (v.trial ? '검증용으로 ' : '') + '확정할까요? 확정 금액은 설정이 바뀌어도 그대로 보관돼요.')) payDo({ act: 'confirm', slot: a.slot, gen: a.gen }, '확정했어요'); };
    T.payUnconfirm = k => { const a = T.payA[k], why = (prompt('확정을 취소할까요? 사유를 적어 주세요.') || '').trim(); if (why) payDo({ act: 'unconfirm', slot: a.slot, gen: a.gen, why }, '확정을 취소했어요'); };
    T.payPaid = k => {
      const a = T.payA[k];
      panel('지급 완료', '<form onsubmit="event.preventDefault();TEAM.paySavePaid(this,' + k + ')"><p><b>' + esc(a.alias) + ' · ' + labelMonth() + '</b> 확정 ' + won(a.pay.snap.total) + '</p><label>지급일<input type=date name=on required value="' + T.today + '" max="' + T.today + '"></label><label>지급 금액 (원)<input type=number name=amt min=0 step=1 required value="' + a.pay.snap.total + '"></label><button class=btn>지급 완료 기록</button><p class=subline>지급 완료 뒤에는 확정 취소와 마감 해제를 할 수 없어요.</p></form>');
    };
    T.paySavePaid = (f, k) => { const a = T.payA[k]; payDo({ act: 'paid', slot: a.slot, gen: a.gen, paidOn: f.elements.on.value, paidAmount: Number(f.elements.amt.value) }, '지급 완료로 기록했어요'); };
    T.payTeacher = id => panel('실제 수업 강사', '<form onsubmit="event.preventDefault();TEAM.paySaveTeacher(this,\'' + id + '\')"><label>수업한 강사<select name=slot>' + T.codes.map((c, i) => live[i] ? '<option value="' + c + '">' + esc(crew[i]) + '</option>' : '').join('') + '</select></label><label>사유 (선택)<input name=why maxlength=100 placeholder="예: 대체 수업"></label><button class=btn>지정</button><p class=subline>수업료는 지정한 강사에게 계산돼요. 회원 담당은 바뀌지 않아요.</p></form>');
    T.paySaveTeacher = (f, id) => payDo({ act: 'teacher', id, slot: f.elements.slot.value, why: f.elements.why.value.trim() }, '수업 강사를 지정했어요');
    T.payRebase = k => {
      const a = T.payA[k], ls = a.logs.filter(l => l.newUnit != null), by = {};
      ls.forEach(l => { (by[l.passId] = by[l.passId] || []).push(l); });
      panel('결제금액 변경 재계산', Object.keys(by).map(pid => { const xs = by[pid], d = xs.reduce((n, l) => n + ((l.newAmount || 0) - (l.amount || 0)), 0); return box('<b>' + esc(xs[0].name) + ' · ' + xs[0].regular + '회권</b><p>회당 기준 ' + won(xs[0].unit) + ' → ' + won(xs[0].newUnit) + ' · 수업 ' + xs.length + '건 · 예상 ' + (d >= 0 ? '+' : '') + won(d) + '</p>' + bt('재계산', 'TEAM.payDoRebase(\'' + pid + '\')', 'btn')); }).join('') + '<p class=subline>확정·지급된 정산은 바뀌지 않아요. 처리자·일시·사유와 변경 전후 금액이 기록돼요.</p>');
    };
    T.payDoRebase = pid => { const why = (prompt('재계산 사유를 적어 주세요.') || '').trim(); if (why) payDo({ act: 'rebase', passId: pid, why }, '재계산했어요'); };
    T.payCsv = () => {   // 세무사 전달용 (세전 금액, 3.3%·4대보험 계산 없음). 화면과 같은 서버 계산값
      const v = PAY[month]; if (!admin || !v || !v.coaches) return;
      const cell = x => typeof x === 'number' ? String(x) : csvCell(x == null ? '' : x), rows = [['강사', '상태', '기본급', '정규 횟수', '정규 금액', '서비스 횟수', '서비스 금액', '체험 횟수', '체험 금액', '노쇼 인정 횟수', '노쇼 인정 금액', '보너스', '기타 차감', '세전 급여', '지급일', '지급액', '일반 정산 수업 금액', '정산 예외 수업 금액']];
      v.coaches.forEach(a => { const s = a.pay.snap || a.pay, c = s.cats; rows.push([a.alias, PSTATE[a.pay.state], s.base, c.reg.n, c.reg.amount, c.svc.n, c.svc.amount, c.trial.n, c.trial.amount, c.noshow.n, c.noshow.amount, sumOf(s.bonus), sumOf(s.deduct), s.total, a.pay.paidOn, a.pay.paidAmount, a.pay.split ? a.pay.split.gen.amount : '', a.pay.split ? a.pay.split.exc.amount : '']); });
      rows.push([]); rows.push(['강사', '수업일', '회원', '수업 유형', '상태', '급여 인정', '수강권', '정규 횟수', '회당 기준', '적용 규칙', '지급 금액', '확인 필요', '정산 구분']);
      v.coaches.forEach(a => ((a.pay.snap && a.pay.snap.lines) || a.logs).forEach(l => rows.push([a.alias, l.date, l.name, l.kind, l.status, l.cat === 'none' ? '미인정' : '인정', l.passType, l.regular, l.unit, l.rule, l.amount, l.issue || '', l.exc ? '정산 예외' : '일반'])));
      v.coaches.forEach(a => { const s = a.pay.snap || a.pay; (s.bonus || []).forEach(x => rows.push([a.alias, '', '', x.adj ? '수기 조정(+)' : '보너스', '', '', '', '', '', x.why, x.amount, ''])); (s.deduct || []).forEach(x => rows.push([a.alias, '', '', x.adj ? '수기 조정(−)' : '기타 차감', '', '', '', '', '', x.why, -x.amount, ''])); });
      downloadFile(new Blob(['\ufeff' + rows.map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), month + '-급여정산' + (v.trial ? '-검증용' : '') + '.csv');
    };
    const payAct = async (req, msg) => { try { PAY[month] = await rpc(Object.assign({ op: 'tpay', ym: month }, req)); syncPay(month); toast(msg); } catch (e) { alert(errMsg(e)); delete PAY[month]; } draw(); };
    W.confirmMonth = () => { const a = summary(me()); if (!a.logs.length || a.missing.length || closed.has(month)) return; payAct({ act: 'ack' }, '대표 정산표에 반영했어요'); };
    W.closeMonth = () => { const v = PAY[month]; if (!admin || !v || !v.ready) return; if (!confirm(labelMonth() + (v.trial ? ' 검증용 마감을 할까요? 실제 급여에는 쓰지 않아요. 마감하면 그 달 일지가 잠기고, 마감 해제로 되돌릴 수 있어요.' : ' 정산을 마감하고 일지를 잠글까요?'))) return; payAct({ act: 'close' }, v.trial ? '검증용으로 마감했어요' : '정산을 마감했어요'); };
    T.payReopen = () => { if (!admin) return; const why = (prompt(labelMonth() + ' 마감을 해제할까요? 사유를 적어 주세요.') || '').trim(); if (!why) return; payAct({ act: 'reopen', why }, '마감을 해제했어요'); };
    // 대표: 센터 운영 시간 (설정 화면 아래)
    T.hoursPanel = () => panel('센터 운영 시간', '<form onsubmit="event.preventDefault();TEAM.saveHours(this)"><p class=muted>빈 시간 찾기와 센터 회의가 이 시간 안에서 계산돼요.</p><div class=pair><label>평일 시작<input type=time name=ws value="' + T.hours.wk[0] + '" required></label><label>평일 끝<input type=time name=we value="' + T.hours.wk[1] + '" required></label></div><div class=pair><label>주말 시작<input type=time name=ss value="' + T.hours.we[0] + '" required></label><label>주말 끝<input type=time name=se value="' + T.hours.we[1] + '" required></label></div><button class=btn>저장</button></form>');
    T.saveHours = async form => {
      const f = Object.fromEntries(new FormData(form));
      try { await schedCall({ act: 'hours', wk: [f.ws, f.we], we: [f.ss, f.se] }, '운영 시간을 저장했어요'); sheet.close(); draw(); } catch (e) { alert(sErr(e)); }
    };
    /* ── [12-21] 모바일 스케줄 화면 개편 (진우님 시안) — 화면만 바꿔요 (서버 요청·저장·권한·읽기 그대로)
       상단: 스케줄 제목 · 오늘 · 설정(휴무·센터 회의·공통 빈 시간·운영 시간) · 노란 ＋ / 탭 4개 그대로
       주간 달력: 테두리·날짜 입력칸 없이 연월(누르면 달력) · 좌우 화살표 · 월~일 같은 너비 · 선택한 날만 버터옐로우 · 일정 점 · 좌우 스와이프
       목록: '오늘 수업 N건'(개인일정·센터 회의·노쇼 제외) + 빈 시간 찾기 · 두 줄 수업 카드(누르면 상세 → 일지·수정·취소) · 빈 시간 '＋ 15:00–17:00 예약 가능'
       전체: 강사별 일간 시간표(시간축 고정·좌우 스크롤·시간 비례 카드·현재 시간선은 오늘만, 1분마다 기기 시간으로) */
    const SV_TC = { '정규': 'reg', '서비스': 'svc', '체험': 'trial', '개인일정': 'priv', '센터 회의': 'meet' };
    const svChip = t => '<em class="svChip sv-' + (SV_TC[t] || 'reg') + '">' + esc(t) + '</em>';
    /* [12-22] 수업형태 칩 테마 = 센터 설정 settings/chips (PC 와 같은 값·같은 프리셋). 기본 = 흰 칩 + 색 테두리 → 어떤 강사 색·노란 '다음 수업' 위에서도 보여요 */
    const CHIP_PRE = [['그레이', '#666666', '#ececec'], ['그린', '#487c6b', '#dcebe5'], ['퍼플', '#7d64a6', '#ebe5f4'], ['블루', '#3f6f9f', '#dde8f3'], ['코랄', '#b05a45', '#f7e1da'], ['골드', '#8a6a12', '#f6ecd0']];   // [12-22] 정규 회색·서비스 그린·체험 퍼플 (PC 와 같은 값)
    const CHIP_TY = [['reg', '정규', 'reg'], ['svc', '서비스', 'svc'], ['try', '체험', 'trial']], CHIP_DEF = { theme: 'outline', reg: 0, svc: 1, try: 2 };
    T.chipCss = (c, sel) => CHIP_TY.map(([k, , m]) => { const p = CHIP_PRE[c[k]] || CHIP_PRE[CHIP_DEF[k]];
      return sel(m) + '{' + (c.theme === 'solid' ? 'background:' + p[1] + ';color:#fff;box-shadow:none' : c.theme === 'soft' ? 'background:' + p[2] + ';color:' + p[1] + ';box-shadow:inset 0 0 0 1px rgba(255,255,255,.75)' : 'background:#fff;color:' + p[1] + ';box-shadow:inset 0 0 0 1px ' + p[1]) + '}'; }).join('');
    T.chipNow = () => { const st = (T.lastAll && T.lastAll.data && T.lastAll.data.settings) || [], r = st.find(x => x && x._id === 'chips'), c = Object.assign({}, CHIP_DEF, (r && r.v) || {}); if (!['outline', 'solid', 'soft'].includes(c.theme)) c.theme = 'outline'; return c; };
    T.chipApply = () => {
      const c = T.chipNow(), key = JSON.stringify(c); if (T.chipKey === key && document.getElementById('svChipTheme')) return; T.chipKey = key;
      let el = document.getElementById('svChipTheme'); if (!el) { el = document.createElement('style'); el.id = 'svChipTheme'; document.head.appendChild(el); }
      el.textContent = T.chipCss(c, m => 'html .svChip.sv-' + m);
    };
    T.chipSet = d => {   // 대표: 강사 설정 → 수업형태 칩 (PC 설정과 같은 값)
      if (!admin) return; const c = T.chipD = d || T.chipD || T.chipNow();
      const prev = '<style>' + T.chipCss(c, m => '.chipPrev .svChip.sv-' + m) + '</style>';
      const th = [['outline', '흰 칩 + 테두리 (권장)'], ['solid', '진한 칩'], ['soft', '연한 칩 (예전)']].map(([v, l]) => '<button type=button class="chipB' + (c.theme === v ? ' on' : '') + '" onclick="TEAM.chipPick(\'theme\',\'' + v + '\')">' + l + '</button>').join('');
      const rows = CHIP_TY.map(([k, l]) => '<p class=chipL>' + l + '</p><div class=chipRow>' + CHIP_PRE.map((p, i) => '<button type=button class="chipB' + (c[k] === i ? ' on' : '') + '" onclick="TEAM.chipPick(\'' + k + '\',' + i + ')"><i style="background:' + p[2] + ';box-shadow:inset 0 0 0 4px ' + p[1] + '"></i>' + p[0] + '</button>').join('') + '</div>').join('');
      const grid = staffPalette.map(p => '<div class=chipCard style="--c:' + p[1] + ';--tint:' + p[2] + '"><b>' + esc(p[0]) + '</b><span>' + CHIP_TY.map(([, l, m]) => '<em class="svChip sv-' + m + '">' + l + '</em>').join('') + '</span></div>').join('');
      panel('수업형태 칩', prev + '<p class=muted style="margin:0 0 10px">스케줄의 정규·서비스·체험 칩 모양과 색이에요. 강사 색 7가지 위 미리 보기를 보고 골라 주세요. PC와 같은 값이에요.</p><div class=chipRow>' + th + '</div>' + rows + '<div class=chipPrev>' + grid + '</div>' +
        '<div class=pair style="margin-top:14px">' + bt('저장', 'TEAM.chipSave()', 'mini hot') + bt('기본값으로', 'TEAM.chipReset()', 'mini') + '</div>' + bt('강사 설정으로', 'settings()', 'back'));
    };
    T.chipPick = (k, v) => { const c = Object.assign({}, T.chipD || T.chipNow()); c[k] = v; T.chipSet(c); };
    T.chipReset = () => T.chipSet(Object.assign({}, CHIP_DEF));
    T.chipSave = async () => { const v = Object.assign({}, CHIP_DEF, T.chipD || {}); T.chipD = null; await save([{ op: 'put', col: 'settings', id: 'chips', data: { v } }], '칩 설정을 저장했어요');
      const d = T.lastAll && T.lastAll.data; if (d) { d.settings = (d.settings || []).filter(x => x && x._id !== 'chips').concat([{ _id: 'chips', v }]); }   // 받아 둔 설정에 바로 반영 (다시 받지 않아도 화면이 같은 값)
      T.chipApply(); draw(); W.settings(); };
    const svNowMin = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
    const SVG = p => '<svg viewBox="0 0 24 24" aria-hidden=true fill=none stroke=currentColor stroke-width=2 stroke-linecap=round stroke-linejoin=round>' + p + '</svg>';
    const SV_GO = SVG('<path d="m9 6 6 6-6 6"/>'), SV_FIND = SVG('<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>'), SV_OK = SVG('<path d="m5 12.5 4.2 4.2L19 7"/>'),
      SV_SET = SVG('<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>');
    const svDow = d => '일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()];
    const svDay = d => Number(d.slice(5, 7)) + '월 ' + Number(d.slice(8, 10)) + '일 (' + svDow(d) + ')';
    const svLeft = b => {   // 회원 유형 옆 잔여: 정규 = 정규 잔여, 서비스 = 서비스 잔여 (일정 추가 화면과 같은 수강권 기준)
      if (!b.clientId || !NB_LINK[b.type]) return '';
      const ps = (T.passRaw || []).filter(p => p.clientId === b.clientId && p.usage && ['이용 중', '홀딩 중', '예정'].includes(p.usage.state) && !(p.stop && p.stop.status === '대기'));
      if (!ps.length) return '수강권 없음';
      return '잔여 ' + ps.reduce((a, p) => a + (Number(b.type === '서비스' ? p.usage.leftService : p.usage.leftRegular) || 0), 0) + '회';
    };
    const svIsLesson = b => b.type !== '개인일정' && b.state !== '노쇼';
    const svCount = rows => rows.filter(svIsLesson).length;
    const svCard = (b, next, now) => {
      const priv = b.type === '개인일정', ns = b.state === '노쇼', lead = isLead(b.i), end = toMin(b.time) + b.len, past = b.d < D || (b.d === D && end <= now);
      const note = esc(String(b.note || '').replace(ADJ, ''));
      let sub;
      if (priv) sub = '개인일정' + (b.span ? ' · ' + spT(b) : b.series ? ' · ↻ 반복' : '') + (note ? ' · ' + note : '');
      else if (ns) sub = '<span class=svNs>당일 취소·노쇼</span>';
      else if (logged(b)) sub = '<span class=svOk>' + SV_OK + '일지 작성 완료</span>';
      else if (b.adjust || dayOff(b.coach, b.d)) sub = '<span class=svWarn>' + (dayOff(b.coach, b.d) ? '휴무 · ' : '') + '일정 조정 필요</span>';
      else if (past && !lead && b.i >= 0) sub = '<span class=svMiss><i></i>일지 미작성</span>';
      else sub = [lead ? '상담 회원' : b.i >= 0 && people[b.i] ? esc(people[b.i].kind || '') : '', svLeft(b), b.series ? '<span class=svRep>↻ 반복</span>' : '', note].filter(Boolean).join(' · ');
      return '<button type=button style="' + tone(b.coach) + '" class="svc' + (T.svCanDrag && T.svCanDrag(b) ? ' mv' : '') + (next ? ' svNext' : '') + (priv ? ' priv' : past ? ' past' : '') + '" data-sv="' + b.id + '" onclick="TEAM.svOpen(' + b.id + ')" aria-label="' + esc(b.time + ' ' + lbl(b)).replaceAll('"', '&quot;') + '"><span class=t><b>' + (b.allDay ? '종일</b>' : b.time + '</b><small>' + endTime(b) + '</small>') + '</span><i class=bar></i><span class=m><span class=l1><strong>' + esc(lbl(b)) + '</strong>' + svChip(b.type || '정규') + (next ? '<em class=svBadge>다음 수업</em>' : '') + '</span><span class=l2>' + (sub || '&nbsp;') + '</span></span><span class=go>' + SV_GO + '</span></button>' + (T.rsLine ? T.rsLine(b.raw) : '');
    };
    const svCxCard = c => {
      const x = rsStat(c) || {}, nm = c.type === '개인일정' ? (c.title || '개인일정') : (keepIdx(c.clientId) >= 0 ? names[keepIdx(c.clientId)] : c.name || '');
      return '<button type=button style="' + tone(T.cI(c.coach)) + '" class="svc cx" onclick="TEAM.rsInfo(\'' + c._id + '\')"><span class=t><b>' + esc(c.time) + '</b><small>' + clock(toMin(c.time) + Number(c.len)) + '</small></span><i class=bar></i><span class=m><span class=l1><strong>' + esc(nm) + '</strong>' + svChip(c.type || '정규') + '</span><span class=l2>사전 취소' + (rsShort(x, c) ? ' · ' + esc(rsShort(x, c)) : '') + '</span></span><span class=go>' + SV_GO + '</span></button>';
    };
    const svMeetCard = m => {
      const j = meetings.indexOf(m);
      return '<' + (admin ? 'button type=button onclick="TEAM.svMeet(' + j + ')"' : 'div') + ' class="svc meet"><span class=t><b>' + m.time + '</b><small>' + endTime(m) + '</small></span><i class=bar></i><span class=m><span class=l1><strong>' + esc(m.label || '센터 회의') + '</strong>' + svChip('센터 회의') + '</span><span class=l2>전체 코치</span></span>' + (admin ? '<span class=go>' + SV_GO + '</span></button>' : '</div>');
    };
    const svList = d => {
      const rows = bookings(d), now = d === D ? svNowMin() : d < D ? 1e9 : -1, it = [];
      rows.forEach(b => it.push({ a: toMin(b.time), o: 1, h: null, b }));
      (T.cancels || []).filter(c => c.date === d && T.cI(c.coach) === me() && cxShow(c)).forEach(c => it.push({ a: toMin(c.time), o: 2, h: svCxCard(c) }));
      meetingRows(d).forEach(m => it.push({ a: toMin(m.time), o: 0, h: svMeetCard(m) }));
      it.sort((x, y) => x.a - y.a || x.o - y.o);
      const nx = d === D ? rows.find(b => svIsLesson(b) && toMin(b.time) > now) : null;   // 다음 수업 = 오늘, 아직 시작 전인 첫 수업 (개인일정·노쇼·취소 제외)
      const h = it.map(x => x.b ? svCard(x.b, x.b === nx, now) : x.h).join('');
      return '<div class=svList>' + (h || '<p class=svEmpty>등록된 일정이 없어요.</p>') + '</div>';
    };
    /* [12-23 진우님] 정산 잠금: 정산관리(대표)·월별 현황(본인 급여)을 열 때마다 지금 로그인한 계정의 비밀번호를 다시 확인 (서버 요청 없음) */
    T.payOk = false;
    W.payLockPage = () => '<div class=svMon><section class="box pad"><h2>' + (admin ? '정산' : '내 정산') + '</h2><p class=muted>열 때마다 ' + (T.role === 'admin' ? '대표' : '로그인할 때 쓰는 본인') + ' 비밀번호를 다시 확인해요.</p><form onsubmit="event.preventDefault();TEAM.payUnlock(this)"><label>비밀번호<input name=pin type=password autocomplete=current-password required></label><p id=payPinError role=alert class=warn></p><button class=btn>열기</button></form></section></div>';
    T.payUnlock = form => { const pin = form.pin.value; if (!pin || pin !== T.pass) { const el = document.getElementById('payPinError'); if (el) el.textContent = '비밀번호를 확인해 주세요.'; return; } T.payOk = true; draw(); };
    const go1 = W.go; W.go = n => { T.payOk = false; return go1(n); };
    W.calendarPage = () => {
      T.chipApply();
      const active = pay ? 3 : monthly ? 1 : shared ? 2 : 0, day = active === 0 || active === 2;
      const top = '<div class=svTop><h1 class=svH>스케줄</h1>' + (day ? '<div class=svAct>' + bt('오늘', 'pickDay(D)', 'svToday') + '<button type=button class=svSet aria-label="일정 설정" onclick="TEAM.svSettings()">' + SV_SET + '</button><button type=button class=svAdd aria-label="일정 추가" onclick="booking()">＋</button></div>' : '') + '</div>' +
        '<div class="scheduleSwitch svTabs">' + ['내 스케줄', '월별 현황', '전체', ...(admin ? ['정산관리'] : [])].map((v, i) => bt(v, 'scheduleView(' + i + ')', active === i ? 'current' : '')).join('') + '</div>';
      if (!(pay && admin) && !monthly) T.payOk = false;   // [12-23 진우님] 정산관리·월별 현황(본인 급여)을 떠나면 다시 잠겨요
      if ((pay && admin || monthly) && !T.payOk) return '<div class=sv2>' + top + '</div>' + W.payLockPage();
      if (pay && admin) return '<div class=sv2>' + top + '</div>' + W.payPage();   // 정산관리
      if (monthly) return '<div class=sv2>' + top + '</div>' + W.monthlyPage(me());
      const off = (new Date(chosen + 'T00:00:00Z').getUTCDay() + 6) % 7, cs = shared ? [...selected] : [me()];
      const cal = '<section class=svCal aria-label="주간 달력"><div class=svYm><button type=button class=svArr aria-label="이전 주" onclick="shiftDay(-7)">‹</button><label class=svYmL><span>' + chosen.slice(0, 4) + '년 ' + Number(chosen.slice(5, 7)) + '월</span><input type=date aria-label="날짜 선택" value="' + chosen + '" onclick="try{this.showPicker()}catch(e){}" onchange="pickDay(this.value)"></label><button type=button class=svArr aria-label="다음 주" onclick="shiftDay(7)">›</button></div>' +
        '<div class=svWk>' + seq(7).map(j => {
          const d = add(chosen, j - off), dot = cs.some(c => dayOff(c, d)) ? 'off' : ((shared ? W.overlayRows(d) : bookings(d)).length || meetingRows(d).length) ? 'on' : '';
          return '<button type=button data-d="' + d + '" class="svD' + (d === chosen ? ' sel' : '') + (d === D ? ' today' : '') + (KHOL.of(d) ? ' hol' : '') + '" onclick="shiftDay(' + (j - off) + ')" aria-label="' + svDay(d) + (KHOL.of(d) ? ' ' + esc(KHOL.of(d).n) : '') + '"' + (KHOL.of(d) ? ' title="' + esc(KHOL.of(d).n + ' · ' + HOL_TIP) + '"' : '') + (d === chosen ? ' aria-current=date' : '') + '><small>' + '월화수목금토일'[j] + '</small><b>' + Number(d.slice(-2)) + '</b>' + (T.cpMark(d, cs) && dot !== 'off' ? '' : '<i class="' + dot + '"></i>') + T.cpMark(d, cs) + '</button>';
        }).join('') + '</div></section>';
      const rows = shared ? W.overlayRows(chosen) : bookings(chosen), n = svCount(rows);
      const hd = KHOL.of(chosen), dh = (hd ? '<p class=svHolL title="' + esc(HOL_TIP) + '"><b>' + esc(hd.n) + '</b> 법정공휴일 · 참고용 (센터 휴무 아님)</p>' : '') + '<div class=svDayH' + (hd ? ' style="margin-top:6px"' : '') + '><h2>' + (chosen === D ? '오늘' : svDay(chosen)) + (shared ? ' 전체 수업 ' : ' 수업 ') + n + '건</h2><button type=button class="svFind' + (shared && T.svFreeOn ? ' on' : '') + '" ' + (shared ? 'aria-expanded="' + !!T.svFreeOn + '" onclick="TEAM.svFreeOn=!TEAM.svFreeOn;draw()"' : 'onclick="openings()"') + '>' + SV_FIND + (shared ? '공통 빈 시간' : '빈 시간 찾기') + '</button></div>';
      if (!shared) { T.svMin = false; return '<div class=sv2>' + top + cal + dh + offNotice() + T.cpDay(chosen, cs) + svList(chosen) + '</div>'; }
      // [12-24] 전체: 시간표를 내리면 위쪽을 한 줄(날짜 · 건수)로 접어요
      const mini = '<div class=svMini><button type=button class=svArr aria-label="이전 날" onclick="shiftDay(-1)">‹</button><button type=button class=svMiniT aria-label="위쪽 펼치기" onclick="TEAM.svMinSet(false)"><b>' + (chosen === D ? '오늘 · ' : '') + svDay(chosen) + '</b><span>전체 ' + n + '건</span><i aria-hidden=true>⌄</i></button><button type=button class=svArr aria-label="다음 날" onclick="shiftDay(1)">›</button></div>';
      return '<div class="sv2' + (T.svMin ? ' svMin' : '') + '"><div class=svFold><div>' + top + cal + dh + offNotice() + T.cpDay(chosen, cs) + '</div></div>' + mini + W.sharedBoard() + '</div>';
    };

    /* [12-21 2차] 월별 현황 순서: 월 선택 → 요약(정산 인정) → 달력 → 이미지 저장·공유 → 회원별 수업 횟수 → 세전 급여·상세 → 정산 횟수 확인
       검증 기간 안내는 접는 배지. 급여 조정·확정·지급은 정산관리(대표)에서만. 이미지에는 금액 없음(예전 그대로 횟수만) */
    const svVer = () => { const v = PAY[month] || {}; return (v.trial ? '<details class=svVer><summary><span class=svVerB>검증 기간</span><span>' + Number(month.slice(5)) + '월 · 실제 급여는 기존 방식대로</span></summary><p>새 시스템 검증 기간이에요. 여기서는 횟수·내역 확인과 시험 마감·해제만 해요. 공식 정산은 2027년 1월 수업부터예요.</p></details>' : '') + (v.error ? box('<p class=muted>정산 집계를 받지 못했어요. (' + esc(ERR[v.error] || v.error) + ')</p>') : v.loading ? '<p class=svLoad>정산 집계를 받는 중이에요…</p>' : ''); };
    W.headerStats = (t, a) => '<div class="monthhero svHero"><div class=svHeroL><b>' + esc(t === '급여 정산' ? '전체 강사' : String(t).replace(' · ' + labelMonth(), '')) + ' · 정산 인정</b><div class=parts><span>진행 <b>' + a.reg + '회</b></span><span>서비스 <b>' + a.trial + '회</b></span><span>불참 <b>' + (a.abs || 0) + '회</b></span><span>미작성 <b>' + a.missing.length + '건</b></span></div></div><strong>' + a.total + '회</strong></div>';
    W.personalPayroll = c => {
      if (!admin && c !== me()) return '';
      const v = PAY[month]; if (!v || !v.coaches) return '';
      const a = coachPay(c), inPay = pay && admin;
      if (!a) return title('급여 상세') + box('<p class=muted>이 달에 정산할 수업이 없어요.</p>');
      const s2 = a.pay.snap || a.pay, st = admin ? PSTATE[a.pay.state] : a.pay.state === 'draft' ? '예상 급여' : PSTATE[a.pay.state];
      return title('급여 상세') + '<div class=svPayH><div><small>세전 급여 합계</small><b>' + won(s2.total) + '</b></div><span class="pill ' + (a.pay.state === 'paid' ? 'level2' : 'level1') + '">' + st + '</span></div>' + (inPay ? payAdjTop(a) : '') + payTable(a) + payWarn(a) + (inPay ? payActions(a) : '');
    };
    if (!T.mg0) { T.mg0 = W.monthGrid; W.monthGrid = c => T.mg0(c).replace(/<button class="daycell ([^"]*)"([^>]*onclick="dayDetail\(\d+,(\d+)\)")><small>(\d+)<\/small>/g, (m, cl, at, j) => { const d = monthDate(+j), h = KHOL.of(d); return h ? '<button class="daycell ' + cl + ' hol"' + at + ' title="' + esc(h.n + ' · ' + HOL_TIP) + '"><small>' + j + '</small>' : m; }); }
    W.monthlyPage = c => {
      const a = summary(c), ok = approved[key(c)];
      const acts = (closed.has(month) ? box('🔒 정산 마감') : c !== me() ? box(ok ? '코치 확인 완료' : '코치 확인 대기') : ok ? box('✓ 확인 완료 · 대표 정산표에 반영됨') : a.missing.length ? '<p class=paynote>미작성 일지를 확인한 뒤 횟수를 확정해 주세요.</p>' : a.logs.length ? bt(labelMonth() + ' 정산 ' + a.total + '회 확인 완료', 'confirmMonth()', 'btn') : '<p class=muted>이 달에 확인할 수업이 없어요.</p>');
      return '<div class=svMon>' + svVer() + monthbar() + monthGrid(c) + '<div class="pair svExp">' + bt('이미지 저장', 'exportMonth(' + c + ',false)') + bt('공유', 'exportMonth(' + c + ',true)', 'mini hot') + '</div>' +
        ledger(crew.map((_, j) => j === c ? a : null)) + W.personalPayroll(c) +
        title('정산 횟수 확인') + (a.missing.length ? box(fold('일지 미작성 · ' + a.missing.length + '건', a.missing.map(missingLink).join(''))) : '') + '<div class=monthactions>' + acts + '<p class=subline>급여 정산을 인정한 일지만 집계해요. 확인 뒤 기록이 바뀌면 다시 확인해야 해요.</p></div></div>';
    };
    W.payPage = () => {
      if (!admin) return ''; const v = PAY[month] || {};
      let h = pp0();
      if (detail < 0) {
        h = h.replace('<h1>정산관리</h1>', '');
        h = h.replace('<section class="box pad payrollOverview">', '<p class=svHint>강사를 누르면 기본급 조정 · 보너스 · 기타 차감 · 금액 확정 · 지급을 관리해요.</p><section class="box pad payrollOverview">');
        h = h.replace(/<div class=title><h2 class=grow>회원별 수업 횟수<\/h2><\/div>(<section class="box pad">[\s\S]*?<\/section>)/, (m0, b0) => '<section class="box pad svFoldBox">' + fold('회원별 수업 횟수', b0) + '</section>');
      }
      return '<div class="svMon svPay">' + svVer() + h + (v.closed && detail < 0 ? bt('마감 해제', 'TEAM.payReopen()', 'btn') : '') + '</div>';
    };
    // 카드 → 상세 (예전 '수정' 버튼 · 일지 열기는 여기로)
    T.svOpen = id => {
      const b = findSlot(id); if (!b) return;
      const priv = b.type === '개인일정', ns = b.state === 'noshow' || b.state === '노쇼', ed = canEdit(b) && !b.past, done = !priv && logged(b);
      const canLog = !priv && !ns && !isLead(b.i) && b.d <= D && b.i >= 0 && !b.past && b.coach === me() && own(b.i) === me();
      const st = priv ? '개인일정' : ns ? '당일 취소·노쇼' : done ? '✓ 일지 작성 완료' : b.d > D ? '수업 예정' : isLead(b.i) ? '체험 · 상담 회원' : '일지 미작성';
      const info = [b.i >= 0 && people[b.i] && !priv ? (isLead(b.i) ? '상담 회원' : esc(people[b.i].kind || '')) : '', priv ? '' : svLeft(b)].filter(Boolean).join(' · ');
      panel(esc(lbl(b)), '<div class=svDet><p class=svDetT><b>' + svDay(b.d) + '</b> ' + (b.allDay ? '종일' : b.time + ' – ' + endTime(b) + ' · ' + b.len + '분') + '</p><p class=svDetC>' + svChip(b.type || '정규') + '<span>' + st + '</span>' + '</p>' + (info ? '<p class=svDetI>' + info + '</p>' : '') + (b.series ? '<p class="svDetI svRep">↻ ' + esc(T.svRule(b)) + '</p>' : b.span ? '<p class=svDetI>기간 ' + spT(b) + '</p>' : '') + (b.note ? '<p class=svDetI>메모 · ' + esc(String(b.note).replace(ADJ, '일정 조정 필요 · ')) + '</p>' : '') + '</div>' +
        (T.rsLine ? T.rsLine(b.raw) : '') +
        (canLog ? bt(done ? '수업일지 보기' : '수업일지 작성', 'sheet.close();openSlot(' + id + ')', 'btn' + (done ? '' : ' svHot')) : '') +
        (ed ? bt('일정 수정', 'booking(' + id + ')', 'btn') + bt('취소 · 삭제', 'TEAM.cancelPanel(' + id + ')', 'btn cancelBooking') : '<small class=muted>다른 코치의 일정은 조회만 가능해요.</small>'));
    };
    T.svMeet = j => { const m = meetings[j]; if (!m || !admin) return; panel('센터 회의', '<div class=svDet><p class=svDetT><b>' + svDay(m.d) + '</b> ' + m.time + ' – ' + endTime(m) + ' · ' + m.len + '분</p><p class=svDetC>' + svChip('센터 회의') + '<span>' + esc(m.label || '') + ' · 전체 코치</span></p></div>' + bt('회의 삭제', 'sheet.close();removeMeeting(' + j + ')', 'btn cancelBooking')); };
    // 빈 시간 → 그 날짜·시작 시간이 들어간 일정 추가 화면 (예약 요약도 그 시간으로 다시 계산)
    T.svFill = (d, a) => {
      chosen = d; draw(); booking();   // [12-21 진우님] 지난 날짜·시간도 그대로 (저장 때 확인)
      const f = $('#nbF'); if (!f) return;
      f.elements.d.value = chosen; f.elements.time.value = clock(a);
      f.elements.time.dispatchEvent(new Event('change', { bubbles: true }));
    };
    W.fillSlot = (j, a) => T.svFill(add(chosen < D ? D : chosen, j), a);   // 빈 시간 찾기 목록에서 고른 시간도 같은 방식
    W.newFree = a => { if (selected.has(me())) T.svFill(chosen, a); };
    // 설정 메뉴: 휴무 설정 · 센터 회의(대표) · 공통 빈 시간(대표) · 운영 시간(대표)
    T.svSettings = () => {
      const it = (t, s, f) => '<button type=button class=svMenuI onclick="' + f + '"><b>' + t + '</b><small>' + s + '</small>' + SV_GO + '</button>';
      panel('일정 설정', '<div class=svMenu>' + it('휴무 설정', '내 휴무' + (admin ? ' · 센터 전체 휴무·공휴일' : '') + ' 등록·해제', 'offPanel()') +
        (admin ? it('센터 회의 추가', '전체 코치 일정에 회의 넣기', 'meetingForm()') + it('공통 빈 시간 · 회의', '7일간 모든 코치가 비는 시간', 'commonMeetingTimes()') + it('운영 시간', T.hoursLabel(), 'TEAM.hoursPanel()') : '') + '</div>');
    };
    // 주간 달력 좌우 스와이프 → 이전·다음 주
    if (!T.svSwipe) {
      T.svSwipe = 1; let sx = 0, sy = 0, on = false;
      document.addEventListener('touchstart', e => { on = !!(e.target.closest && e.target.closest('.svCal')); if (on) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
      document.addEventListener('touchend', e => { if (!on) return; on = false; const t = e.changedTouches[0], dx = t.clientX - sx, dy = t.clientY - sy; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.4) shiftDay(dx < 0 ? 7 : -7); }, { passive: true });
    }
    // 전체: 강사별 일간 시간표
    const SV_PX = 1.15;   // 1분 = 1.15px (1시간 69px)
    const svPack = evs => {   // 같은 강사 칸에서 겹치면 나란히
      evs.sort((x, y) => x.a - y.a || y.end - x.end); let cl = [], ce = -1;
      const flush = () => { const n = Math.max(...cl.map(e => e.k)) + 1; cl.forEach(e => { e.n = n; }); cl = []; };
      evs.forEach(e => { if (cl.length && e.a >= ce) { flush(); ce = -1; } const used = cl.filter(o => o.end > e.a).map(o => o.k); let k = 0; while (used.includes(k)) k++; e.k = k; cl.push(e); ce = Math.max(ce, e.end); });
      if (cl.length) flush(); return evs;
    };
    const svNowPos = () => { const b = document.querySelector('.svbBody'); if (!b) return; const s = Number(b.dataset.s), e = Number(b.dataset.e), n = svNowMin(), on = b.dataset.d === D && n >= s && n <= e;
      b.querySelectorAll('[data-svnow]').forEach(x => { x.hidden = !on; x.style.top = (n - s) * SV_PX + 'px'; if (x.tagName === 'TIME') x.textContent = clock(n); }); };
    if (!T.svTick) T.svTick = setInterval(svNowPos, 60000);   // 1분마다 위치만 옮겨요 (다시 그리기·서버 요청 없음)
    T.svNowPos = svNowPos;
    W.sharedBoard = () => {
      T.chipApply();
      const rows = W.overlayRows(chosen), cols = [...selected].sort((a, b) => a - b);
      const cx = (T.cancels || []).filter(c => c.date === chosen && selected.has(T.cI(c.coach)) && cxShow(c));
      const ms = meetingRows(chosen).map(m => ({ a: toMin(m.time), end: toMin(m.time) + m.len, m }));
      const spans = rows.filter(r => !r.allDay).map(r => [r.a, r.end]).concat(cx.map(c => [toMin(c.time), toMin(c.time) + Number(c.len)]), ms.map(m => [m.a, m.end]));
      const s = Math.floor(Math.min(T.hs(chosen), ...spans.map(x => x[0])) / 60) * 60, e = Math.ceil(Math.max(T.he(chosen), ...spans.map(x => x[1])) / 60) * 60, H = (e - s) * SV_PX;
      rows.forEach(r => { if (r.allDay) { r.a = s; r.end = e; } });   // [12-24] 종일 = 그 강사 칸 전체를 막아 표시
      const chips = [-1, ...seq(crew.length).filter(i => live[i])].map(i => '<button type=button style="' + (i < 0 ? '--c:#28282c;--tint:#eae9e5' : tone(i)) + '" data-c="' + i + '"' + (T.svFocus === i ? ' class=fo' : '') + ' aria-pressed="' + (i < 0 ? cols.length === seq(crew.length).filter(k => live[k]).length : selected.has(i)) + '" onclick="TEAM.svChip(' + i + ')">' + (i < 0 ? '모두' : '<i></i>' + esc(crew[i])) + '</button>').join('');
      const free = cols.some(c => dayOff(c, chosen)) ? [] : freeTimes(rows.concat(ms).map(x => ({ a: x.a, end: x.end })).sort((x, y) => x.a - y.a), Math.max(s, chosen === D ? Math.ceil(svNowMin() / 10) * 10 : 0), e).filter(([a, b]) => b - a >= 50);
      const freeH = !T.svFreeOn ? '' : !free.length ? '<p class=svbNoFree>50분 이상 공통 빈 시간이 없어요.</p>' : '<div class=svbFree>' + free.map(([a, b]) => bt('＋ ' + clock(a) + '–' + clock(b), admin ? 'meetingFromGap(' + a + ',' + b + ')' : selected.has(me()) ? 'newFree(' + a + ',' + b + ')' : '', '')).join('') + '</div>';
      const grid = seq((e - s) / 30 + 1).map(j => '<div class="svbL' + (j % 2 ? ' h' : '') + '" style="top:' + j * 30 * SV_PX + 'px"></div>').join('');
      const axis = seq((e - s) / 60 + 1).map(j => '<span style="top:' + j * 60 * SV_PX + 'px">' + clock(s + j * 60) + '</span>').join('');
      const lane = c => {
        const evs = svPack(rows.map((r, j) => ({ a: r.a, end: r.end, r, j })).filter(x => x.r.coach === c).concat(cx.filter(x => T.cI(x.coach) === c).map(x => ({ a: toMin(x.time), end: toMin(x.time) + Number(x.len), c: x }))));
        const offH = dayOff(c, chosen) ? '<div class=svbOff><span>휴무</span></div>' : '';
        return '<div class=svbLane data-c="' + c + '">' + offH + evs.map(x => {
          const pos = 'top:' + (x.a - s) * SV_PX + 'px;height:' + Math.max(18, (x.end - x.a) * SV_PX - 2) + 'px;left:calc(' + x.k + ' * 100% / ' + x.n + ' + 2px);width:calc(100% / ' + x.n + ' - 4px)';
          if (x.c) { const z = rsStat(x.c) || {}, nm = x.c.type === '개인일정' ? (x.c.title || '개인일정') : (keepIdx(x.c.clientId) >= 0 ? names[keepIdx(x.c.clientId)] : x.c.name || ''); return '<button type=button class="svbEv cx" style="' + pos + '" onclick="TEAM.rsInfo(\'' + x.c._id + '\')" aria-label="취소 ' + esc(x.c.time + ' ' + nm).replaceAll('"', '&quot;') + '"><b>' + esc(nm) + '</b><small>취소' + (rsShort(z, x.c) ? ' · ' + esc(rsShort(z, x.c)) : '') + '</small></button>'; }
          const r = x.r, t = r.type || '정규', nm = t === '개인일정' ? (r.title || '개인일정') : lbl(r), done = t !== '개인일정' && logged(r);
          return '<button type=button data-sv="' + r.id + '" class="svbEv sv-' + (SV_TC[t] || 'reg') + (r.state === '노쇼' ? ' ns' : '') + (r.allDay ? ' ad' : '') + (T.svCanDrag && T.svCanDrag(r) ? ' mv' : '') + '" style="' + pos + ';' + tone(c) + '" onclick="slotInfo(' + x.j + ')" aria-label="' + esc(crew[c] + ' ' + r.time + ' ' + nm).replaceAll('"', '&quot;') + '"><b class=svbN><span class=svbNm>' + esc(nm) + '</span>' + (r.series ? '<i class=svRepI aria-label="반복">↻</i>' : '') + '<em class="svChip svS sv-' + (SV_TC[t] || 'reg') + '" title="' + esc(t) + '">' + esc(t.slice(0, 1)) + '</em></b><small class=svbT>' + (r.allDay ? '종일' : r.time + '–' + clock(r.end)) + (done ? '<span class=svbOk aria-label="일지 완료">✓</span>' : '') + (r.state === '노쇼' ? ' · 노쇼' : '') + '</small></button>';   // [12-22] 진우님: 첫 줄 = 이름·반복·수업형태, 아랫줄 = 시간만(끝 시간 안 잘리게)
        }).join('') + '</div>';
      };
      const meet = ms.map(m => '<div class=svbMeet style="top:' + (m.a - s) * SV_PX + 'px;height:' + (m.end - m.a) * SV_PX + 'px"><span>센터 회의 · ' + esc(m.m.label || '') + '</span></div>').join('');
      clearTimeout(T.svST); T.svST = setTimeout(() => { const sc = document.querySelector('.svbScroll'); if (sc) T.svProg = Date.now(); if (sc) sc.scrollTop = chosen === D ? Math.max(0, (svNowMin() - s) * SV_PX - 90) : 0; }, 0);   // 열면 지금 시간대부터
      const nowOn = chosen === D, n = svNowMin(), nt = (n - s) * SV_PX, hid = nowOn && n >= s && n <= e ? '' : ' hidden';
      const ctl = '<div class=svCtl><div class=teamPick>' + chips + '</div><button type=button class="svMxT' + (T.svMx ? ' on' : '') + '" aria-pressed="' + !!T.svMx + '" onclick="TEAM.svMxSet(' + !T.svMx + ')">' + SV_MX + '한눈에</button></div>';
      if (T.svMx) return ctl + freeH + svMatrix(rows, cols, cx, ms, s, e);
      return ctl + freeH +
        '<section class=svBoard><div class=svbScroll><div class=svbIn style="--n:' + cols.length + '">' +
        '<div class=svbHead><span class=svbCorner></span>' + cols.map(c => '<span class=svbName style="' + tone(c) + '"><i></i>' + esc(crew[c]) + '</span>').join('') + '</div>' +
        '<div class=svbBody data-s="' + s + '" data-e="' + e + '" data-d="' + chosen + '" style="height:' + H + 'px"><div class=svbAxis>' + axis + '<time data-svnow class=svbNowT style="top:' + nt + 'px"' + hid + '>' + clock(n) + '</time></div>' +
        '<div class=svbLanes>' + grid + meet + cols.map(lane).join('') + '<div data-svnow class=svbNow style="top:' + nt + 'px"' + hid + '></div></div></div>' +
        '</div></div></section>';
    };
    /* ── [12-24 진우님] 전체 시간표 가독성
       1) 강사 칩: '모두'일 때 누르면 그 강사 열로 부드럽게 가로 이동(스냅) · 같은 칩을 한 번 더 누르면 그 강사만 (예전 필터)
       2) 한눈에 보기: 1시간 줄 × 강사 좁은 열. 칸 = 수업형태 칩 색 + 짧은 이름 (칩 설정 색 그대로). 칸 누르면 상세·수정, 2건 이상이면 목록
       3) 시간표를 아래로 내리면 위쪽(제목·탭·주간 달력)을 한 줄로 접어요. 맨 위로 올리거나 날짜 줄을 누르면 다시 펼쳐요
       화면만 바꿔요 (서버 요청·데이터 그대로) */
    const SV_MX = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="2.5" y="2.5" width="6" height="6" rx="1.5"/><rect x="11.5" y="2.5" width="6" height="6" rx="1.5"/><rect x="2.5" y="11.5" width="6" height="6" rx="1.5"/><rect x="11.5" y="11.5" width="6" height="6" rx="1.5"/></svg>';
    try { T.svMx = localStorage.getItem('svMx') === '1'; } catch (e) {}
    T.svMxSet = on => { T.svMx = !!on; T.svFocus = null; try { localStorage.setItem('svMx', on ? '1' : '0'); } catch (e) {} draw(); };
    const svAllOn = () => seq(crew.length).filter(k => live[k]).every(k => selected.has(k));
    const svGoCol = (i, smooth) => {   // 그 강사 열로 가로 이동 (시간표) · 한눈에 보기는 열만 잠깐 강조
      const sc = document.querySelector('.svbScroll'); if (!sc) return;
      const ln = sc.querySelector('[data-c="' + i + '"]');
      if (ln && !T.svMx) { const ax = sc.querySelector('.svbAxis'), x = ln.offsetLeft - (ax ? ax.offsetWidth : 46); T.svProg = Date.now(); sc.scrollTo({ left: Math.max(0, x), behavior: smooth ? 'smooth' : 'auto' }); }
      sc.querySelectorAll('.svFl').forEach(x => x.classList.remove('svFl'));
      sc.querySelectorAll('[data-c="' + i + '"].svbName, [data-c="' + i + '"].mxN').forEach(x => { x.classList.add('svFl'); setTimeout(() => x.classList.remove('svFl'), 1300); });
    };
    T.svChip = i => {
      if (i >= 0 && svAllOn() && T.svFocus !== i) {   // 모두: 필터는 그대로, 그 강사 열로
        T.svFocus = i; document.querySelectorAll('.svCtl .teamPick button').forEach(b => b.classList.toggle('fo', Number(b.dataset.c) === i));
        const cb = document.querySelector('.svCtl .teamPick button[data-c="' + i + '"]'); if (cb && cb.scrollIntoView) cb.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
        return svGoCol(i, true);
      }
      T.svFocus = null; const keep = T.svMin; toggleCoach(i); T.svMin = keep;
      if (i >= 0 && selected.has(i)) setTimeout(() => svGoCol(i, false), 30);
    };
    // 한눈에 보기
    const svShort = t => { t = String(t || ''); return t.length > 4 ? t.slice(0, 3) + '…' : t; };
    const svMatrix = (rows, cols, cx, ms, s, e) => {
      const off = c => dayOff(c, chosen), items = c => rows.map((r, j) => ({ r, j })).filter(x => x.r.coach === c).map(x => ({ a: x.r.allDay ? -1 : x.r.a, end: x.r.allDay ? -1 : x.r.end, ...x }))
        .concat(cx.filter(x => T.cI(x.coach) === c).map(x => ({ a: toMin(x.time), end: toMin(x.time) + Number(x.len), c: x })));
      const per = {}; cols.forEach(c => { per[c] = items(c); });
      const pill = x => {
        if (x.c) { const nm = x.c.type === '개인일정' ? (x.c.title || '개인일정') : (keepIdx(x.c.clientId) >= 0 ? names[keepIdx(x.c.clientId)] : x.c.name || ''); return '<span class="mxP cx">' + esc(svShort(nm)) + '</span>'; }
        const r = x.r, t = r.type || '정규', nm = t === '개인일정' ? (r.title || '개인') : lbl(r), hf = !r.allDay && r.a % 60 >= 20;   // 시작이 :20 이후면 칸 아래쪽에 (정각은 위)
        return '<span class="mxP svChip sv-' + (SV_TC[t] || 'reg') + (r.state === '노쇼' ? ' ns' : '') + (hf ? ' hf' : '') + '" title="' + (r.allDay ? '종일' : r.time + '–' + clock(r.end)) + '">' + esc(svShort(nm)) + '</span>';
      };
      const cell = (c, list, cont, h) => {
        const n = list.length, cls = 'mxC' + (off(c) ? ' off' : '') + (cont && !n ? ' cont' : '');
        const lab = crew[c] + ' ' + (h < 0 ? '종일' : h / 60 + '시') + ' ' + (n ? n + '건' : cont ? '이어지는 일정' : '비어 있음');
        const inner = list.slice(0, 2).map(pill).join('') + (n > 2 ? '<span class=mxMore>+' + (n - 2) + '</span>' : '');
        if (!n) return '<span class="' + cls + '" style="' + tone(c) + '" aria-label="' + esc(lab) + '"></span>';
        const act = n === 1 ? (list[0].c ? "TEAM.rsInfo('" + list[0].c._id + "')" : 'slotInfo(' + list[0].j + ')') : 'TEAM.svMxCell(' + c + ',' + h + ')';
        return '<button type=button class="' + cls + '" style="' + tone(c) + '" onclick="' + act + '" aria-label="' + esc(lab) + '">' + inner + '</button>';
      };
      T.svMxData = { per, s, e };
      const cnt = c => per[c].filter(x => x.r && svIsLesson(x.r)).length;
      const head = '<div class="mxR mxH"><span class=mxA></span>' + cols.map(c => '<span class=mxN data-c="' + c + '" style="' + tone(c) + '"><b><i></i>' + esc(crew[c]) + '</b><small>' + (off(c) ? '휴무' : cnt(c) + '건') + '</small></span>').join('') + '</div>';
      const ad = cols.some(c => per[c].some(x => x.a < 0)) ? '<div class="mxR mxAd"><span class=mxA>종일</span>' + cols.map(c => cell(c, per[c].filter(x => x.a < 0), false, -1)).join('') + '</div>' : '';
      const n = svNowMin(), now = chosen === D && n >= s && n < e;
      let body = '';
      for (let h = s; h < e; h += 60) {
        ms.filter(m => m.a >= h && m.a < h + 60).forEach(m => { const j = meetings.indexOf(m.m); body += '<' + (admin && j >= 0 ? 'button type=button onclick="TEAM.svMeet(' + j + ')"' : 'div') + ' class=mxMeet><span>' + clock(m.a) + '–' + clock(m.end) + '</span><b>센터 회의</b>' + (m.m.label ? '<small>' + esc(m.m.label) + '</small>' : '') + '</' + (admin && j >= 0 ? 'button' : 'div') + '>'; });
        const mt = ms.some(m => m.a < h + 60 && m.end > h);
        body += '<div class="mxR' + (mt ? ' mt' : '') + '" data-h="' + h + '"><span class=mxA>' + clock(h) + '</span>' + cols.map(c => cell(c, per[c].filter(x => x.a >= h && x.a < h + 60), per[c].some(x => x.a >= 0 && x.a < h && x.end > h), h)).join('') +
          (now && n >= h && n < h + 60 ? '<i class=mxNow data-mxnow style="top:' + ((n - h) / 60 * 100).toFixed(1) + '%"></i>' : '') + '</div>';
      }
      clearTimeout(T.svST); T.svST = setTimeout(() => { const sc = document.querySelector('.svbScroll'), r = sc && sc.querySelector('.mxNow'); if (sc) { T.svProg = Date.now(); sc.scrollTop = r ? Math.max(0, r.parentNode.offsetTop - 120) : 0; } }, 0);
      const leg = '<p class=mxLeg>' + [['정규', 'reg'], ['서비스', 'svc'], ['체험', 'trial'], ['개인일정', 'priv']].map(([l, m]) => '<span class="svChip sv-' + m + '">' + l + '</span>').join('') + '<span class="mxP cx">취소</span></p>';
      return '<section class="svBoard mx"><div class=svbScroll><div class=mxIn style="--n:' + cols.length + '">' + head + ad + body + '</div></div></section>' + leg;
    };
    T.svMxCell = (c, h) => {
      const d = T.svMxData; if (!d || !d.per[c]) return;
      const list = d.per[c].filter(x => h < 0 ? x.a < 0 : x.a >= h && x.a < h + 60);
      panel(esc(crew[c]) + ' · ' + (h < 0 ? '종일' : h / 60 + '시'), '<div class=svList style="padding-bottom:0">' + list.map(x => {
        if (x.c) { const nm = x.c.type === '개인일정' ? (x.c.title || '개인일정') : (keepIdx(x.c.clientId) >= 0 ? names[keepIdx(x.c.clientId)] : x.c.name || ''); return '<button type=button class="svc cx" style="' + tone(c) + '" onclick="TEAM.rsInfo(\'' + x.c._id + '\')"><span class=t><b>' + esc(x.c.time) + '</b><small>' + clock(x.end) + '</small></span><i class=bar></i><span class=m><span class=l1><strong>' + esc(nm) + '</strong>' + svChip(x.c.type || '정규') + '</span><span class=l2>사전 취소</span></span><span class=go>' + SV_GO + '</span></button>'; }
        const r = x.r, t = r.type || '정규';
        return '<button type=button class="svc' + (t === '개인일정' ? ' priv' : '') + '" style="' + tone(c) + '" onclick="slotInfo(' + x.j + ')"><span class=t><b>' + (r.allDay ? '종일</b>' : r.time + '</b><small>' + clock(r.end) + '</small>') + '</span><i class=bar></i><span class=m><span class=l1><strong>' + esc(t === '개인일정' ? (r.title || '개인일정') : lbl(r)) + '</strong>' + svChip(t) + '</span><span class=l2>' + (r.state === '노쇼' ? '당일 취소·노쇼' : logged(r) ? '✓ 완료' : r.series ? '↻ 반복' : '&nbsp;') + '</span></span><span class=go>' + SV_GO + '</span></button>';
      }).join('') + '</div>');
    };
    const mxNowPos = () => { const ln = document.querySelector('[data-mxnow]'), b = document.querySelector('.mxIn'); if (!b) return; const n = svNowMin(), r = [...b.querySelectorAll('.mxR[data-h]')].find(x => n >= +x.dataset.h && n < +x.dataset.h + 60);
      if (!r || chosen !== D) { if (ln) ln.remove(); return; } const el = ln || Object.assign(document.createElement('i'), { className: 'mxNow' }); el.setAttribute('data-mxnow', ''); el.style.top = ((n - r.dataset.h) / 60 * 100).toFixed(1) + '%'; if (el.parentNode !== r) r.appendChild(el); };
    if (!T.svTick2) T.svTick2 = setInterval(mxNowPos, 60000);
    // 위쪽 접기: 시간표 안을 아래로 내리면 접고, 맨 위로 올리면 펼쳐요 (프로그램이 옮긴 스크롤은 무시)
    T.svMinSet = on => { if (T.svMin === !!on) return; T.svMin = !!on; T.svMinAt = Date.now(); const v = document.querySelector('.sv2'); if (v) v.classList.toggle('svMin', T.svMin); };
    if (!T.svMinL) {
      T.svMinL = 1; let last = 0, user = 0;
      const touch = () => { user = Date.now(); };   // 손가락·휠로 내린 것만 (일정 끌기 중 자동 스크롤·프로그램 이동은 빼요)
      document.addEventListener('touchmove', touch, { passive: true }); document.addEventListener('wheel', touch, { passive: true });
      document.addEventListener('scroll', ev => {
        const sc = ev.target; if (!sc || !sc.classList || !sc.classList.contains('svbScroll') || !shared) return;
        const y = sc.scrollTop, dy = y - last; last = y; if (Date.now() - user > 1200 || document.documentElement.classList.contains('svDragging') || Date.now() - (T.svProg || 0) < 600 || Date.now() - (T.svMinAt || 0) < 350) return;
        if (!T.svMin && dy > 0 && y > 24 && sc.scrollHeight - sc.clientHeight > 160) T.svMinSet(true);
        else if (T.svMin && y <= 1 && dy < 0) T.svMinSet(false);
      }, true);
    }
    if (!document.getElementById('teamSv2')) document.head.insertAdjacentHTML('beforeend', '<style id=teamSv2>' +
      '.svCtl{display:flex;align-items:center;gap:8px;margin:0 0 10px}.sv2 .svCtl .teamPick{flex:1;min-width:0;margin:0}.svMxT{flex:none;display:flex;align-items:center;gap:5px;height:36px;min-height:36px;padding:0 11px;border-radius:12px;background:#f2f0ea;color:#232326;font-size:13.5px;font-weight:700;white-space:nowrap}.svMxT svg{width:16px;height:16px}.svMxT.on{background:#28282c;color:#ffe37c}' +
      '.sv2 .teamPick button.fo{box-shadow:0 0 0 2px var(--c)}.svbScroll{scroll-snap-type:x proximity;scroll-padding-left:46px}.svbLane{scroll-snap-align:start}.svbName{transition:background .3s}.svbName.svFl,.mxN.svFl{background:var(--tint)}' +
      '.svFold{display:grid;grid-template-rows:1fr;transition:grid-template-rows .24s ease,opacity .2s}.svFold>div{min-height:0;overflow:hidden}.svMin .svFold{grid-template-rows:0fr;opacity:0;pointer-events:none}' +
      '.svMini{display:none;align-items:center;gap:6px;margin:12px 0 10px}.svMin .svMini{display:flex}.svMiniT{flex:1;min-width:0;display:flex;align-items:center;justify-content:center;gap:8px;height:36px;min-height:36px;border-radius:12px;background:#f7f5ef;color:#232326;padding:0 10px}.svMiniT b{font-size:15px;font-weight:750;white-space:nowrap}.svMiniT span{font-size:13px;color:#6d6a62;white-space:nowrap}.svMiniT i{font-style:normal;color:#8a877f;font-size:14px;line-height:1}' +
      '.svMin .svbScroll{max-height:max(360px,calc(100vh - 230px));max-height:max(360px,calc(100dvh - 230px))}' +
      '.mxIn{display:grid;min-width:0}.mxR{position:relative;display:grid;grid-template-columns:40px repeat(var(--n),minmax(0,1fr));border-top:1px solid #f0efea}.mxH{position:sticky;top:0;z-index:5;background:#fff;border-top:0;border-bottom:1px solid #e8e5dd}' +
      '.mxA{display:flex;align-items:flex-start;justify-content:flex-end;padding:6px 6px 0 0;font-size:11px;color:#8a877f;font-variant-numeric:tabular-nums}.mxN{min-width:0;display:grid;justify-items:center;gap:1px;padding:8px 2px 7px;transition:background .3s}.mxN b{max-width:100%;font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mxN b i{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--c);margin-right:3px;vertical-align:1px}.mxN small{font-size:11px;color:#8a877f;font-variant-numeric:tabular-nums}' +
      '.mxC{min-width:0;min-height:46px;display:flex;flex-direction:column;justify-content:flex-start;gap:3px;padding:3px;border:0;border-left:1px solid #f0efea;border-radius:0;background:none;font:inherit;color:inherit;box-sizing:border-box;text-align:center}button.mxC{cursor:pointer}button.mxC:active{background:#faf8f2}.mxC.cont{background:var(--tint);opacity:.55}.mxC.off{background:repeating-linear-gradient(135deg,#f4f3f0,#f4f3f0 5px,#fff 5px,#fff 9px)}.mxR.mt .mxC{background-color:#eef3f9}' +
      '.mxP{display:block;max-width:100%;box-sizing:border-box;padding:4px 2px;border-radius:7px;font-size:11.5px;font-weight:600;line-height:1.15;white-space:nowrap;overflow:hidden;text-overflow:clip;letter-spacing:-.03em}.mxP.hf{margin-top:auto}.mxAd .mxC{min-height:34px;justify-content:center}.mxIn .mxP.sv-priv{background:#efefec}.mxP.ns{text-decoration:line-through;opacity:.6}.mxP.cx{background:#f3f3f1;color:#8a877f;text-decoration:line-through}.mxMore{font-size:10.5px;color:#6d6a62;font-weight:650;line-height:1}' +
      '.mxAd{background:#fafaf8}.mxAd .mxA{align-items:center;padding-top:0}.mxMeet{display:flex;align-items:center;gap:7px;width:100%;min-height:0;margin:0;padding:6px 10px 6px 46px;border:0;border-top:1px solid #dfe7f1;border-radius:0;background:#E3EBF5;color:#2e4a6e;font:inherit;font-size:12px;text-align:left;box-sizing:border-box}.mxMeet span{font-variant-numeric:tabular-nums;font-weight:600}.mxMeet b{font-weight:750}.mxMeet small{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.mxNow{position:absolute;left:36px;right:0;height:0;border-top:2px solid #e5484d;z-index:3;pointer-events:none}.mxNow:before{content:"";position:absolute;left:-4px;top:-5px;width:8px;height:8px;border-radius:50%;background:#e5484d}' +
      '.mxLeg{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:0 2px calc(84px + env(safe-area-inset-bottom));font-size:11px}.mxLeg .svChip,.mxLeg .mxP{display:inline-block;width:auto;font-size:11px;padding:3px 7px}.sv2 .svBoard.mx{margin-bottom:8px}' +
      '.sv2 .svTop{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:22px 0 16px}.sv2 .svH{margin:0;font-size:27px;letter-spacing:-.055em}' +
      '.svAct{display:flex;align-items:center;gap:8px}.svAct button{height:42px;min-height:42px;border-radius:13px;display:grid;place-items:center;font-weight:700}.svToday{background:#f2f0ea;padding:0 15px;font-size:15px;color:#232326}' +
      '.svSet{width:42px;background:#f2f0ea;color:#4a4740}.svSet svg{width:20px;height:20px}.svAdd{width:50px;background:#ffe37c;color:#232326;font-size:24px;line-height:1}' +
      '.sv2 .svTabs{margin:0 0 20px}.sv2 .svTabs button{padding:10px 2px}' +
      '.svCal{touch-action:pan-y;user-select:none;-webkit-user-select:none}.svYm{display:grid;grid-template-columns:38px 1fr 38px;align-items:center;margin:0 0 16px}' +
      '.svArr{width:38px;height:36px;min-height:36px;border-radius:12px;background:#f2f0ea;font-size:20px;line-height:1;color:#3a3936;display:grid;place-items:center;padding:0}' +
      '.svYmL{position:relative;justify-self:center;margin:0;padding:4px 10px;font-size:19px;font-weight:800;letter-spacing:-.03em;color:#232326}.svYmL input{position:absolute;inset:0;width:100%;height:100%;opacity:0;margin:0;padding:0;border:0;min-height:0;cursor:pointer;-webkit-appearance:none;appearance:none}' +
      '.svD.hol small,.svD.hol b{color:#b0306a}.svD.hol.sel b{color:#232326}.svD.hol.sel small{color:#b0306a}.svHolL{margin:20px 0 0;font-size:13px;color:#8a2453}.svHolL b{display:inline-block;background:#fbe8f0;color:#b0306a;border-radius:10px;padding:2px 9px;margin-right:6px;font-weight:650}.svHolW{color:#8a2453}#nbSum .w.hol{background:#fbe8f0;color:#8a2453}.daycell.hol small{color:#b0306a}' +
      '.svWk{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px}' +
      '.svD{display:grid;justify-items:center;gap:6px;padding:8px 0 8px;background:none;min-height:0;border-radius:16px}.svD small{font-size:13px;font-weight:600;color:#8a877f;line-height:1}.svD b{font-size:19px;font-weight:750;line-height:1.1;font-variant-numeric:tabular-nums;color:#232326}' +
      '.svD.today:not(.sel) b{color:#b0860c}.svD.sel{background:#ffe37c}.svD.sel small{color:#4a4740}.svD.sel i.on{background:#3a3936}.svD i{width:5px;height:5px;border-radius:50%;background:transparent}.svD i.on{background:#b9972e}.svD i.off{background:#ec7160}' +
      '.svDayH{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:24px 0 12px}.svDayH h2{font-size:21px;font-weight:800;letter-spacing:-.04em;margin:0;white-space:nowrap}' +
      '.svFind{display:flex;align-items:center;gap:6px;height:38px;min-height:38px;padding:0 13px;border-radius:13px;background:#f2f0ea;font-size:14px;font-weight:700;color:#232326;white-space:nowrap}.svFind svg{width:17px;height:17px}' +
      '.sv2 .offnote{margin:0 0 10px}.svList{display:grid;gap:9px;padding-bottom:calc(84px + env(safe-area-inset-bottom))}.svEmpty{margin:4px 2px;color:#8a877f;font-size:14px}' +
      '.svc{display:flex;align-items:center;width:100%;padding:12px 12px 12px 14px;background:#fff;border:1px solid #e8e5dd;border-left:4px solid var(--c,#d8d4ca);border-radius:18px;text-align:left;font:inherit;color:#232326;min-height:0;gap:0;box-sizing:border-box}' +
      '.svc .t{flex:none;width:56px;display:grid;gap:3px}.svc .t b{font-size:18px;font-weight:800;font-variant-numeric:tabular-nums;letter-spacing:-.02em}.svc .t small{font-size:13px;font-weight:600;color:#9a968c;font-variant-numeric:tabular-nums}' +
      '.svc .bar{flex:none;width:2px;align-self:stretch;margin:2px 14px 2px 6px;border-radius:2px;background:#d8d4ca}.svc .m{flex:1;min-width:0;display:grid;gap:5px}' +
      '.svc .l1{display:flex;align-items:center;gap:7px;min-width:0}.svc .l1 strong{font-size:16.5px;font-weight:650;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;letter-spacing:-.02em}' +
      '.svc .l2{font-size:13.5px;color:#6d6a62;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.svc .go{flex:none;display:grid;width:18px;margin-left:6px}.svc .go svg{width:18px;height:18px;color:#aaa69c}' +
      '.svChip{flex:none;font-style:normal;font-size:11.5px;font-weight:500;line-height:1;padding:4px 8px;border-radius:99px}.sv-reg{background:#FFF1BF;color:#765700}.sv-svc{background:#DDF4E7;color:#1d6a42}.sv-trial{background:#EEE5FA;color:#5a3d9e}.svChip.sv-priv{background:#fff;color:#777670;box-shadow:inset 0 0 0 1px #777670}.sv-meet{background:#E3EBF5;color:#2e4a6e}' +
      '.svBadge{flex:none;margin-left:auto;font-style:normal;background:#28282c;color:#ffe37c;font-size:12px;font-weight:750;line-height:1;padding:6px 9px;border-radius:9px;white-space:nowrap}' +
      '.svc.svNext{background:#fdf1c4;border-color:#efe0a6;border-left-color:var(--c,#d8d4ca)}.svc.svNext .bar{background:#dcae1d}.svc.past{background:#fcfbf8}.svc.past .t b,.svc.past .l1 strong{color:#5a5852}.svc.past .t small{color:#aeaaa1}' +
      '.svc.priv{background:#f3f3f1;border-color:#ebebe8}.svc.meet{background:#f6f9fd;border-color:#e3ebf5;border-left-color:#9fb5d3}.svc.meet .bar{background:#b9c9de}.svc.cx{opacity:.58;background:#fbfbfa}.svc.cx .t b,.svc.cx .l1 strong{text-decoration:line-through}' +
      '.svOk{display:inline-flex;align-items:center;gap:4px;color:#277653;font-weight:650}.svOk svg{width:15px;height:15px}.svMiss{display:inline-flex;align-items:center;gap:6px;color:#c25a10;font-weight:650}.svMiss i{width:7px;height:7px;border-radius:50%;background:#f08a24}.svWarn{color:#b5462d;font-weight:650}.svNs{color:#a23a3a;font-weight:650}' +
      '.svFree{width:100%;min-height:0;padding:11px 12px;border-radius:16px;background:#f8f6ef;border:0;font-size:14.5px;font-weight:700;color:#4f4c43;text-align:center;font-variant-numeric:tabular-nums}' +
      '.svList .rsnLine{margin:-4px 0 0}.svDet{background:#f7f5ef;border-radius:16px;padding:14px 16px;margin:0 0 12px}.svDet p{margin:0}.svDetT{font-size:16px}.svDetC{display:flex;align-items:center;gap:8px;margin-top:8px!important;font-size:14px;font-weight:650}.svDetI{margin-top:6px!important;font-size:13.5px;color:#6d6a62}.btn.svHot{background:#ffe37c;color:#232326}' +
      '.svMenu{display:grid;gap:8px}.svMenuI{display:grid;grid-template-columns:1fr 18px;align-items:center;gap:2px 8px;width:100%;padding:14px 14px 14px 16px;border-radius:16px;background:#f7f5ef;text-align:left;min-height:0}.svMenuI b{font-size:15.5px}.svMenuI small{grid-row:2;font-size:12.5px;color:#8a877f}.svMenuI svg{grid-row:1/3;grid-column:2;width:18px;color:#aaa69c}' +
      '.sv2 .teamPick{margin:0 0 10px;flex-wrap:nowrap;overflow-x:auto;padding-bottom:2px}.sv2 .teamPick button{flex:none;white-space:nowrap}.svbFree{display:flex;gap:7px;overflow-x:auto;margin:0 0 10px;padding-bottom:2px}.svbFree button{flex:none;min-height:0;padding:9px 12px;border-radius:12px;background:#f7f4ea;font-size:13.5px;font-weight:700;color:#4f4c43;font-variant-numeric:tabular-nums}' +
      '.svBoard{isolation:isolate;border:1px solid #e8e5dd;border-radius:18px;background:#fff;overflow:hidden;margin-bottom:calc(84px + env(safe-area-inset-bottom))}.svbScroll{overflow:auto;max-height:max(360px,calc(100vh - 360px));max-height:max(360px,calc(100dvh - 360px));-webkit-overflow-scrolling:touch;overscroll-behavior:contain}' +
      '.svbIn{min-width:calc(46px + var(--n) * 104px)}.svbHead{display:flex;border-bottom:1px solid #eeebe3;position:sticky;top:0;z-index:9;background:#fff}.svbCorner{flex:none;width:46px;position:sticky;left:0;background:#fff;z-index:10}' +
      '.svbName{flex:1 1 0;min-width:104px;padding:10px 4px;text-align:center;font-size:13px;font-weight:750;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.svbName i{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--c);margin-right:5px;vertical-align:1px}' +
      '.svbBody{position:relative;display:flex;margin:10px 0 12px}.svbAxis{flex:none;width:46px;position:sticky;left:0;z-index:7;background:#fff}.svbAxis span{position:absolute;right:7px;transform:translateY(-50%);font-size:11px;color:#8a877f;font-variant-numeric:tabular-nums}' +
      '.svbLanes{position:relative;flex:1;display:flex}.svbL{position:absolute;left:0;right:0;border-top:1px solid #ecebe6;pointer-events:none}.svbL.h{border-top-style:dashed;border-top-color:#f3f2ee}' +
      '.svbLane{position:relative;flex:1 1 0;min-width:104px;border-left:1px solid #f0efea}.svbOff{position:absolute;inset:0;background:repeating-linear-gradient(135deg,#f4f3f0,#f4f3f0 6px,#fff 6px,#fff 11px);display:grid;place-items:start center;padding-top:8px;font-size:12px;color:#8a877f;font-weight:700}' +
      '.svbEv{position:absolute;z-index:2;min-height:0;padding:4px 7px;border-radius:9px;border:0;border-left:3px solid var(--c,#c9b98a);background:var(--tint,#fff);text-align:left;display:flex;flex-direction:column;justify-content:flex-start;overflow:hidden;color:#232326;box-sizing:border-box}' +
      '.svbEv b,.svbEv small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}.svbEv b{font-size:12.5px;font-weight:600}.svbEv small{font-size:11px;color:#6d6a62;margin-top:1px}' +
      '.svbEv b{font-size:13px}.svbEv small{color:#3f3d39}.svbEv.sv-priv{background:#f1f1ef;border-left-color:#a9a7a2}.svbEv.ns{opacity:.6}.svFind.on{background:#28282c;color:#ffe37c}.svbNoFree{font-size:13px;color:#8a877f;margin:0 2px 10px}' +
      '.svbEv.ad{overflow:clip}.svbEv.ad>b{position:sticky;top:44px}.svbEv.ad>small{position:sticky;top:62px}' +
      '.svbOk{color:#2f9d6a;font-weight:700;margin-right:3px}.svbEv .svChip.svS{display:inline-block;font-size:10px;padding:1px 3px;margin-right:3px;vertical-align:0;line-height:1.1}.chipRow{display:flex;flex-wrap:wrap;gap:6px;margin:4px 0 8px}.chipL{margin:10px 0 2px;font-weight:700;font-size:14px}.chipB{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:4px 11px 4px 7px;border-radius:18px;border:1.5px solid #e3e0d9;background:#fff;font:inherit;font-size:13px;color:#232326;width:auto;margin:0}.chipB.on{border-color:#232326;font-weight:700}.chipB i{width:18px;height:18px;border-radius:50%}.chipPrev{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:10px}.chipCard{display:flex;flex-direction:column;gap:5px;padding:8px 9px;border-radius:10px;background:var(--tint);border-left:3px solid var(--c);font-size:12.5px}.chipCard span{display:flex;gap:4px;flex-wrap:wrap}.chipEntry{display:flex;justify-content:space-between;width:100%;margin-top:12px}' +
      '.svbEv b.svbN{display:flex;align-items:center;gap:3px;min-width:0;max-width:100%}.svbNm{flex:0 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.svbN .svRepI{flex:none;margin:0 0 0 1px}.svbN .svChip.svS{flex:none;margin:0 0 0 1px}.svbEv small.svbT{font-variant-numeric:tabular-nums;letter-spacing:-.01em;text-overflow:clip}.svbT .svbOk{margin:0 0 0 3px}' +
      '.svbEv.cx{opacity:.55;background:repeating-linear-gradient(135deg,#f7f7f5,#f7f7f5 6px,#fff 6px,#fff 9px);border-left-color:#bdbab2}.svbEv.cx b{text-decoration:line-through}' +
      '.svbMeet{position:absolute;left:0;right:0;z-index:1;background:#E3EBF5;border-top:2px solid #9fb5d3;pointer-events:none;overflow:hidden}.svbMeet span{position:sticky;left:52px;display:inline-block;padding:3px 8px;font-size:11.5px;font-weight:750;color:#2e4a6e}' +
      '.svbNow{position:absolute;left:0;right:0;height:0;border-top:1.5px solid #e5484d;z-index:6;pointer-events:none}.svbNowT{position:absolute;right:2px;transform:translateY(-50%);z-index:7;background:#e5484d;color:#fff;font-size:10.5px;font-weight:750;line-height:1;padding:3px 4px;border-radius:6px;font-variant-numeric:tabular-nums}' +
      '.svbNowT:after{content:"";position:absolute;right:-6px;top:50%;width:7px;height:7px;margin-top:-3.5px;border-radius:50%;background:#e5484d}' +
      '@media (max-width:360px){.sv2 .svTop{margin:16px 0 12px}.sv2 .svTabs{margin-bottom:14px}.svYm{margin-bottom:12px}.svDayH{margin:18px 0 10px}.svDayH h2{font-size:19px}.svc .t{width:50px}.svc .t b{font-size:16.5px}.svc .bar{margin:2px 10px 2px 4px}.svFind{padding:0 10px}}' +
      '@media (max-height:720px){.sv2 .svTop{margin:12px 0 12px}.svAct button{height:38px;min-height:38px}.sv2 .svH{font-size:24px}.sv2 .svTabs{margin-bottom:14px}.sv2 .svTabs button{padding:9px 2px}.svYm{margin-bottom:10px}.svArr{height:32px;min-height:32px}.svWk{margin-top:5px}.svD b{height:38px}.svDayH{margin:16px 0 10px}.svDayH h2{font-size:19px}.svFind{height:34px;min-height:34px}}' +
      '.svMon{padding-bottom:calc(84px + env(safe-area-inset-bottom))}.svMon .monthbar{margin:0 0 12px}.svMon .sheetcard{margin:0 0 12px}' +
      '.svHero{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:14px 18px}.svHeroL{min-width:0}.svHeroL>b{font-size:15px}.svHero .parts{margin-top:7px;gap:4px 9px;font-size:12px;color:#d9d6cf}.svHero .parts b{color:#fff}.svHero strong{flex:none;font-size:30px;line-height:1}' +
      '.svMon .svExp{margin:0 0 4px}.svMon .ledger strong{background:#FBF5E3}.svPayH{display:flex;align-items:center;justify-content:space-between;gap:10px;background:#28282c;color:#fff;border-radius:18px;padding:13px 18px;margin:0 0 10px}.svPayH small{display:block;font-size:12px;color:#d9d6cf}.svPayH b{font-size:22px;color:#ffe37c;letter-spacing:-.02em}' +
      '.svVer{margin:0 0 12px;font-size:13px}.svVer summary{display:flex;align-items:center;gap:8px;list-style:none;color:#6d6a62;font-weight:600}.svVer summary::-webkit-details-marker{display:none}.svVer summary:after{content:"⌄";margin-left:auto;color:#a9a59b}.svVerB{flex:none;background:#fff1bf;color:#765700;font-weight:750;font-size:12px;border-radius:9px;padding:4px 8px}.svVer p{margin:8px 2px 0;color:#6d6a62;line-height:1.5}' +
      '.svLoad{font-size:13px;color:#8a877f;margin:0 0 10px}.svHint{font-size:12.5px;color:#8a877f;margin:-4px 2px 8px}.svFoldBox summary{padding:2px 0}.svPay .monthbar{margin-top:0}' +
      '[hidden].svbNow,[hidden].svbNowT{display:none}</style>');

    /* ── [12-21] 일정 드래그 이동 (진우님) — 아이폰·모바일 터치
       카드를 길게 누르면(450ms) 드래그 모드: 진동(가능한 기기)·카드 확대·그림자. 그 전에 손가락이 움직이면 평소 스크롤 그대로.
       드래그 중에만 스크롤을 막아요(touch-action:none + touchmove 막기). 끝나면 원래대로.
       놓을 곳: 위 주간 달력 날짜(같은 시간으로 날짜 이동) · '전체' 시간표 칸(10분 단위 시간·강사 칸). 점선 미리 보기·안내, 화면 끝 자동 스크롤.
       저장 = 기존 일정 수정(tsched edit, 서버 검사 그대로), 수강권 차감·급여·수업일지는 건드리지 않아요. 옮긴 뒤 '되돌리기'(8초) = tsched undo.
       막음/확인 규칙은 PC 와 같아요 (겹침·휴무·회의·같은 회원 같은 날 = 막음, 운영 시간 밖·지난 시간 = 확인, 수업은 담당 강사 칸만) */
    const SV_SNAP = 10, SV_HOLD = 450;
    const svWho = b => b.clientId ? 'C' + b.clientId : b.leadId ? 'L' + b.leadId : '';
    T.svCanDrag = b => !!b && !b.past && !b.allDay && canEdit(b) && b.state !== '노쇼' && b.state !== 'noshow' && !(b.type !== '개인일정' && logged(b));
    const svCheck = (b, d, m, c) => {
      const len = Number(b.len), e = m + len, who = svWho(b);
      if (c !== b.coach) {
        if (b.type !== '개인일정') return { lv: 'block', msg: '수업은 회원 담당 강사 일정이에요' };
        if (!admin) return { lv: 'block', msg: '다른 강사 칸으로는 옮길 수 없어요' };
      }
      if (dayOff(c, d)) return { lv: 'block', msg: '휴무일이에요' };
      if (meetingRows(d).some(x => m < toMin(x.time) + Number(x.len) && e > toMin(x.time))) return { lv: 'block', msg: '센터 회의 시간과 겹쳐요' };
      const same = slots.filter(x => x.id !== b.id && x.d === d && !x.past);
      if (who && same.some(x => svWho(x) === who)) return { lv: 'block', msg: '이 회원의 예약이 그날 이미 있어요' };
      const hit = same.find(x => x.coach === c && m < toMin(x.time) + Number(x.len) && e > toMin(x.time));
      if (hit) return { lv: 'block', msg: '다른 일정과 겹쳐요 (' + (hit.allDay ? '종일' : hit.time + '–' + clock(toMin(hit.time) + Number(hit.len))) + ')' };
      if (m < T.hs(d) || e > T.he(d)) return { lv: 'warn', msg: '운영 시간 밖이에요' };
      if (T.isPast(d, clock(m))) return { lv: 'warn', msg: '지난 시간대예요 (이력에 남아요)' };
      return { lv: '', msg: '' };
    };
    const svHaptic = () => {
      try { if (navigator.vibrate && navigator.vibrate(15)) return; } catch (e) { /* 없음 */ }
      try { let l = document.getElementById('svHap'); if (!l) { l = document.createElement('label'); l.id = 'svHap'; l.style.cssText = 'position:fixed;left:-99px;top:0;opacity:0;pointer-events:none;margin:0'; l.innerHTML = '<input type=checkbox switch>'; document.body.appendChild(l); } l.click(); } catch (e) { /* iOS 18 Safari 스위치 햅틱. 안 되면 화면 표시만 */ }
    };
    let G = null, svEat = 0, svUT = 0;
    const svEnd = cancel => {
      const g = G; G = null; if (!g) return null;
      clearTimeout(g.t); clearTimeout(g.at); cancelAnimationFrame(g.raf);
      document.documentElement.classList.remove('svDragging');
      g.el.classList.remove('svLift', 'svSrc');
      if (g.fly) g.fly.remove();
      document.querySelectorAll('#svDrop,#svDragHint').forEach(x => x.remove());
      document.querySelectorAll('.svD.svOver').forEach(x => x.classList.remove('svOver'));
      if (!g.on) return null;
      svEat = Date.now() + 500;
      return cancel ? null : g;
    };
    const svOn = () => {
      const g = G; if (!g || g.on) return; g.on = true;
      document.documentElement.classList.add('svDragging');
      g.el.classList.add('svSrc');
      const r = g.el.getBoundingClientRect(), f = g.el.cloneNode(true);
      f.removeAttribute('onclick'); f.removeAttribute('data-sv'); f.setAttribute('aria-hidden', 'true'); f.classList.add('svFly'); f.classList.remove('svSrc', 'svLift');
      f.style.cssText = (g.el.getAttribute('style') || '').split(';').filter(z => /^\s*--/.test(z)).join(';') + ';width:' + r.width + 'px;height:' + r.height + 'px;left:0;top:0';
      document.body.appendChild(f); g.fly = f; g.w = r.width; g.h = r.height;
      const hint = document.createElement('div'); hint.id = 'svDragHint'; hint.setAttribute('role', 'status');
      hint.textContent = g.tip = shared ? '시간표 칸이나 위 날짜에 놓아 주세요 · 밖에 놓으면 취소' : '위 날짜에 놓으면 같은 시간으로 옮겨요 (‹ › 위에서 잠시 = 다른 주) · 시간은 \'전체\' 시간표에서';
      document.body.appendChild(hint);
      svHaptic();
      svMove(g.pt.x, g.pt.y);
      const loop = () => { if (!G || !G.on) return; svAuto(); G.raf = requestAnimationFrame(loop); }; g.raf = requestAnimationFrame(loop);
    };
    const svAuto = () => {
      const g = G, p = g.pt, E = 56, H = innerHeight, sp = d => Math.ceil(Math.min(1, (E - d) / E) * 12);
      const sc = document.querySelector('.svbScroll');
      if (sc && shared) {
        const r = sc.getBoundingClientRect(); let dy = 0, dx = 0;
        if (p.y > r.bottom - E && p.y < r.bottom + 40) dy = sp(Math.max(0, r.bottom - p.y)); else if (p.y < r.top + 70 && p.y > r.top) dy = -sp(Math.max(0, p.y - r.top - 30));
        if (p.x > r.right - 36) dx = 8; else if (p.x < r.left + 60 && p.x > r.left) dx = -8;
        const t0 = sc.scrollTop, l0 = sc.scrollLeft; sc.scrollTop += dy; sc.scrollLeft += dx;
        if (sc.scrollTop !== t0 || sc.scrollLeft !== l0) return svMove(p.x, p.y);
      }
      let wy = 0; if (p.y > H - E - 70) wy = sp(Math.max(0, H - 70 - p.y)); else if (p.y < E) wy = -sp(p.y);
      if (wy) { const y0 = scrollY; scrollBy(0, wy); if (scrollY !== y0) svMove(p.x, p.y); }
    };
    const svMove = (x, y) => {
      const g = G; if (!g) return; g.pt = { x, y }; if (!g.on) return;
      g.fly.style.transform = 'translate(' + (x - g.dx) + 'px,' + (y - g.dy) + 'px) scale(1.04)';
      const el = document.elementFromPoint(x, y), day = el && el.closest && el.closest('.svD[data-d]'), lane = el && el.closest && el.closest('.svbLane[data-c]');
      document.querySelectorAll('.svD.svOver').forEach(z => { if (z !== day) z.classList.remove('svOver'); });
      const arr = el && el.closest && el.closest('.svArr');   // 화살표 위에서 잠시 머물면 이전·다음 주로 (다른 주 날짜로 옮길 때)
      if (arr && !g.at) g.at = setTimeout(() => { g.at = 0; if (G === g && g.on) { shiftDay(/이전/.test(arr.getAttribute('aria-label') || '') ? -7 : 7); svMove(g.pt.x, g.pt.y); } }, 650);
      if (!arr && g.at) { clearTimeout(g.at); g.at = 0; }
      let pv = document.getElementById('svDrop');
      const b = g.b, len = Number(b.len);
      if (day) {
        day.classList.add('svOver'); if (pv) pv.hidden = true;
        const d = day.dataset.d, m = toMin(b.time); g.to = { d, m, c: b.coach, chk: svCheck(b, d, m, b.coach) };
        const hint = document.getElementById('svDragHint'); if (hint) { hint.className = g.to.chk.lv; hint.textContent = d === b.d ? '원래 날짜예요' : svDay(d) + ' ' + b.time + '으로' + (g.to.chk.msg ? ' · ' + g.to.chk.msg : ' 옮겨요'); }
        return;
      }
      if (!lane) { g.to = null; if (pv) pv.hidden = true; const hint = document.getElementById('svDragHint'); if (hint) { hint.className = ''; hint.textContent = g.tip; } return; }
      const body = lane.closest('.svbBody'), s0 = Number(body.dataset.s), e0 = Number(body.dataset.e), r = lane.getBoundingClientRect();
      let m = Math.round((s0 + (y - g.dy - r.top) / SV_PX) / SV_SNAP) * SV_SNAP; m = Math.max(s0, Math.min(m, e0 - len, 1440 - len));
      const c = Number(lane.dataset.c), d = body.dataset.d, chk = svCheck(b, d, m, c);
      g.to = { d, m, c, chk };
      if (!pv || pv.parentNode !== lane) { if (pv) pv.remove(); pv = document.createElement('div'); pv.id = 'svDrop'; pv.setAttribute('aria-hidden', 'true'); lane.appendChild(pv); }
      pv.hidden = false; pv.className = chk.lv; pv.style.top = (m - s0) * SV_PX + 'px'; pv.style.height = Math.max(18, len * SV_PX - 2) + 'px';
      pv.textContent = clock(m) + '–' + clock(m + len) + (c !== b.coach ? ' · ' + crew[c] : '');
      const hint = document.getElementById('svDragHint'); if (hint) { hint.className = chk.lv; hint.textContent = crew[c] + ' · ' + clock(m) + '–' + clock(m + len) + (d === b.d && m === toMin(b.time) && c === b.coach ? ' · 원래 자리' : chk.msg ? ' · ' + chk.msg : ''); }
    };
    const svAsk = (title, text, opts) => new Promise(ok => {
      const w = document.createElement('div'); w.id = 'svDlg'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true');
      w.innerHTML = '<div class=box><h3>' + esc(title) + '</h3><p>' + esc(text) + '</p>' + opts.map((o, k) => '<button type=button data-k="' + k + '"' + (k ? '' : ' class=pri') + '><b>' + esc(o.label) + '</b><small>' + esc(o.sub || '') + '</small></button>').join('') + '<button type=button class=cx data-k="-1">취소 (옮기지 않아요)</button></div>';
      w.addEventListener('click', e => { const bt = e.target.closest('button[data-k]'); if (!bt && e.target !== w) return; w.remove(); const k = bt ? Number(bt.dataset.k) : -1; ok(k < 0 ? null : opts[k].value); });
      document.body.appendChild(w);
    });
    const svSave = async req => {
      try { return await schedCall(req); }
      catch (e) { const c = e.r && e.r.conflicts; alert((req.act === 'undo' ? '되돌리지 못했어요.' : '옮기지 못했어요.') + '\n' + (c ? c.slice(0, 5).join('\n') : sErr(e))); await reload(); return null; }
    };
    const svUndoShow = (text, rows) => {
      let u = document.getElementById('svUndo');
      if (!u) { u = document.createElement('div'); u.id = 'svUndo'; u.setAttribute('role', 'status'); document.body.appendChild(u); }
      clearTimeout(svUT); if (!rows || !rows.length) { u.hidden = true; return; }
      u.innerHTML = '<span>옮겼어요 · ' + esc(text) + '</span><button type=button data-u=1>되돌리기</button><button type=button class=x data-u=0 aria-label="닫기">✕</button>';
      u.hidden = false; u._rows = rows; svUT = setTimeout(() => { u.hidden = true; u._rows = null; }, 8000);
    };
    T.svUndo = async () => {
      const u = document.getElementById('svUndo'); if (!u || u.hidden || !u._rows) return;
      const rows = u._rows; u._rows = null; u.hidden = true; clearTimeout(svUT);
      if (await svSave({ act: 'undo', rows })) toast('원래대로 되돌렸어요');
    };
    const svDrop = async g => {
      const b = g.b, to = g.to; if (!to) return toast('옮기기를 취소했어요');
      if (to.d === b.d && to.m === toMin(b.time) && to.c === b.coach) return;
      if (to.chk.lv === 'block') return alert('옮길 수 없어요.\n' + to.chk.msg);
      const time = clock(to.m), from = svDay(b.d) + ' ' + b.time, dest = svDay(to.d) + ' ' + time + (to.c !== b.coach ? ' · ' + crew[to.c] : '');
      if (to.chk.lv === 'warn' && !confirm(to.chk.msg + '.\n' + lbl(b) + ' ' + from + ' → ' + dest + '\n그래도 옮길까요?')) return;
      let scope = 'one';
      if (b.series) {
        const n = slots.filter(x => x.series && x.series === b.series && x.d >= b.d && x.coach === b.coach && !x.past).length;
        scope = await svAsk('반복 일정을 옮겨요', lbl(b) + ' · ' + from + ' → ' + dest, [{ label: '이 일정만 이동', sub: '이 날만 옮기고 반복에서 빠져요', value: 'one' }, { label: '이후 일정도 함께 이동' + (n > 1 ? ' (' + n + '회)' : ''), sub: time + ' 시작 · 같은 간격으로 모두 옮겨요', value: 'future' }]);
        if (!scope) return;
      }
      if (b.span) {   // [12-24] 여러 날 개인일정
        scope = await svAsk('기간 일정을 옮겨요', lbl(b) + ' · ' + from + ' → ' + dest, [{ label: '이 날짜만 이동', sub: '이 날만 옮기고 기간 묶음에서 빠져요', value: 'one' }, { label: '전체 기간 함께 이동 (' + b.span.n + '일)', sub: time + ' 시작 · 같은 간격으로 모두 옮겨요', value: 'span' }]);
        if (!scope) return;
      }
      const r = await svSave(Object.assign({ act: 'edit', id: b.raw._id, scope, date: to.d, time }, to.c !== b.coach ? { coach: T.codes[to.c] } : {}));
      if (!r) return;
      if (!shared) { chosen = to.d; draw(); }
      if (r.warn) setTimeout(() => alert('옮겼어요.\n참고: ' + r.warn + '\n(예약은 횟수를 차감하지 않아요. 차감은 수업일지 기준이에요.)'), 50);
      svUndoShow(lbl(b) + ' ' + from + ' → ' + dest + (r.n > 1 ? ' 외 ' + (r.n - 1) + '회' : ''), r.undo);
    };
    if (!T.svDragOn) {
      T.svDragOn = 1;
      document.addEventListener('touchstart', e => {
        if (G || e.touches.length !== 1) return;
        const el = e.target.closest && e.target.closest('.svc.mv[data-sv],.svbEv.mv[data-sv]'); if (!el) return;
        const b = findSlot(Number(el.dataset.sv)); if (!T.svCanDrag(b)) return;
        const t = e.touches[0], r = el.getBoundingClientRect();
        G = { b, el, x0: t.clientX, y0: t.clientY, dx: t.clientX - r.left, dy: t.clientY - r.top, pt: { x: t.clientX, y: t.clientY }, on: false };
        el.classList.add('svLift');
        G.t = setTimeout(() => { if (G && !G.on) svOn(); }, SV_HOLD);
      }, { passive: true });
      document.addEventListener('touchmove', e => {
        const g = G; if (!g) return; const t = e.touches[0];
        if (!g.on) { if (Math.hypot(t.clientX - g.x0, t.clientY - g.y0) > 8) svEnd(true); return; }
        e.preventDefault(); svMove(t.clientX, t.clientY);
      }, { passive: false });
      document.addEventListener('touchend', () => { if (!G) return; const g = svEnd(false); if (g) svDrop(g); });
      document.addEventListener('touchcancel', () => { if (G) svEnd(true); });
      document.addEventListener('contextmenu', e => { if (G) e.preventDefault(); });
      document.addEventListener('click', e => {
        const ub = e.target.closest && e.target.closest('#svUndo button'); if (ub) { if (ub.dataset.u === '1') T.svUndo(); else { const u = document.getElementById('svUndo'); u.hidden = true; u._rows = null; } return; }
        if (svEat > Date.now() && e.target.closest && e.target.closest('.svc,.svbEv,.svbLane,.svD,.svArr')) { e.preventDefault(); e.stopPropagation(); svEat = 0; }   // 놓은 뒤 따라오는 클릭만 (선택 창 버튼은 그대로)
      }, true);
      document.head.insertAdjacentHTML('beforeend', '<style id=teamSvDrag>' +
        '.svRep{color:#5f5b53;font-weight:600}.svRepI{font-style:normal;font-size:11px;margin-right:3px;opacity:.8}.svRuleP{margin:4px 0 10px;padding:9px 12px;border-radius:12px;background:#f5f4f0;font-size:14px;color:#3a3834}' +
        '.svRs{margin:4px 0 12px;padding:12px;border:1.5px dashed #d8cf9f;border-radius:14px;background:#fffdf4;display:grid;gap:10px}.svRs[hidden]{display:none}.svRs label[hidden]{display:none}' +
        '.svRsDays{display:flex;gap:6px;border:0;padding:0;margin:0;flex-wrap:wrap}.svRsDays legend{font-size:13px;color:#6d6a62;margin-bottom:6px}.svRsDays label{margin:0}.svRsDays input{position:absolute;opacity:0;pointer-events:none}.svRsDays span{display:inline-grid;place-items:center;width:38px;height:38px;border-radius:19px;border:1px solid #e3e0d9;background:#fff;font-size:15px}.svRsDays input:checked+span{background:#ffdb62;border-color:#e9c84a;font-weight:700}' +
        '.svRsPrev{padding:10px 12px;border-radius:12px;background:#fff;border:1px solid #ece7d4;font-size:13.5px;line-height:1.5}.svRsPrev p{margin:2px 0}.svRsPrev .warn{color:#a3530c}' +
        '.svc.mv,.svbEv.mv{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}' +
        '.svc.svLift,.svbEv.svLift{transform:scale(1.03);box-shadow:0 10px 26px rgba(28,24,20,.22);transition:transform .35s ease-out,box-shadow .35s;position:relative;z-index:4}.svbEv.svLift{position:absolute}' +
        '.svc.svSrc,.svbEv.svSrc{opacity:.3;transform:none;box-shadow:none}' +
        '.svFly{position:fixed!important;left:0;top:0;z-index:9999;pointer-events:none;margin:0!important;box-shadow:0 18px 38px rgba(28,24,20,.3)!important;opacity:.96;transform-origin:30% 30%}' +
        'html.svDragging,html.svDragging body{touch-action:none;overscroll-behavior:none;-webkit-user-select:none;user-select:none}html.svDragging .svbScroll{touch-action:none}' +
        '.svD.svOver{outline:2px dashed #28282c;outline-offset:-2px;background:#fff1bd}' +
        '#svDrop{position:absolute;left:2px;right:2px;z-index:5;box-sizing:border-box;border:2px dashed #28282c;border-radius:9px;background:#fff1bd;pointer-events:none;font-size:11.5px;font-weight:800;padding:2px 5px;white-space:nowrap;overflow:hidden;font-variant-numeric:tabular-nums}#svDrop.warn{border-color:#c77700;background:#ffe6bf}#svDrop.block{border-color:#d0453f;background:#fbe1df;color:#a12d2a}' +
        '#svDragHint{position:fixed;left:12px;right:12px;top:calc(10px + env(safe-area-inset-top));z-index:9998;padding:10px 14px;border-radius:12px;background:#28282c;color:#fff;font-size:13.5px;font-weight:650;text-align:center;box-shadow:0 8px 22px rgba(0,0,0,.2);pointer-events:none}#svDragHint.warn{background:#a86400}#svDragHint.block{background:#c23a34}' +
        '#svUndo{position:fixed;left:12px;right:12px;bottom:calc(96px + env(safe-area-inset-bottom));z-index:60;display:flex;align-items:center;gap:8px;padding:9px 8px 9px 14px;border-radius:14px;background:#28282c;color:#fff;font-size:13.5px;box-shadow:0 12px 30px rgba(0,0,0,.25);max-width:520px;margin:0 auto}#svUndo[hidden]{display:none}#svUndo span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#svUndo button{flex:none;min-height:0;height:36px;padding:0 12px;border-radius:10px;background:#ffe37c;color:#28282c;font-weight:750;font-size:14px}#svUndo button.x{background:none;color:#bdbab3;padding:0 8px}' +
        '#svDlg{position:fixed;inset:0;z-index:10000;background:rgba(20,18,16,.42);display:flex;align-items:flex-end;justify-content:center;padding:12px 12px calc(12px + env(safe-area-inset-bottom))}#svDlg .box{width:100%;max-width:480px;background:#fff;border-radius:22px;padding:20px 16px 10px}#svDlg h3{margin:0 0 4px;font-size:18px}#svDlg p{margin:0 0 14px;font-size:13.5px;color:#6d6a62}' +
        '#svDlg button[data-k]{display:block;width:100%;text-align:left;margin:0 0 8px;padding:13px 14px;border-radius:14px;background:#f7f5ef;min-height:0}#svDlg button b{display:block;font-size:15.5px}#svDlg button small{font-size:12.5px;color:#7a766d}#svDlg button.pri{background:#ffe37c}#svDlg button.cx{background:none;text-align:center;color:#8a877f;font-size:14.5px}' +
        '</style>');
    }
  }

  T.openExam = (tab, open) => {
    const cid = cidOf(u); if (!cid) return;
    let ov = document.getElementById('examOverlay');
    if (ov) ov.remove();
    ov = document.createElement('div'); ov.id = 'examOverlay'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true');
    ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#fff;display:flex;flex-direction:column';
    ov.innerHTML = '<div style="display:flex;align-items:center;gap:8px;padding:10px 12px;border-bottom:1px solid #e5e2d8;padding-top:max(10px,env(safe-area-inset-top))"><b style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(names[u]) + ' · ' + (tab === 'cardio' ? '심폐지구력' : '기능평가') + '</b><button class=mini type=button id=examClose style="width:auto;flex:none;padding:8px 16px">닫기</button></div>'
      + '<iframe title="' + (tab === 'cardio' ? '심폐지구력' : '기능평가') + '" style="flex:1;border:0;width:100%" src="../pc/?embed=' + tab + '&cid=' + encodeURIComponent(cid) + (open ? '&open=' + encodeURIComponent(open) : '') + '"></iframe>';
    document.body.appendChild(ov);
    document.getElementById('examClose').onclick = () => { ov.remove(); T.exRes = {}; reload(); };   // 닫으면 저장·발행 결과를 다시 받아요
  };

  /* ── v37 함수 덮어쓰기 ── */
  function soon(what) { toast((what || '이 기능') + '은 다음 단계에서 연결해요.'); }
  function overrides() {
    const W = window;
    W.modeBar = () => T.role === 'admin' && !admin ? '<div class=mode>' + bt('대표 화면으로 돌아가기', 'switchCoachView(true)', 'active') + '</div>' : '';
    T.rem0 = W.payReminder; W.payReminder = () => '';   // 정산 마감 알림: schedUi 의 정산 연결이 서버 마감 상태로 다시 켜요
    W.stopActions = () => ''; W.dailyCard = () => '';
    // [12-21] 회원 상세 탭 순서: 트레이닝 · 컨디션 · 통증 · 과제 · 운동검사 (PC 와 같은 흐름). 내부 번호(t)는 그대로라 tab(1) 같은 바로가기는 그대로, 처음 열면 트레이닝
    const TAB_ORD = [1, 0, 2, 4, 5, 3], TAB_LBL = ['트레이닝', '컨디션', '통증', '과제', '시합', '운동검사'];   // [12-22] 시합(5)은 선수 회원만
    const pf0 = W.profile;
    W.profile = i => pf0(i).replace(/<div class="tabs ">(?:<button[^>]*onclick="tab\(\d\)"[^>]*>[^<]*<\/button>){5}<\/div>/, () => '<div class="tabs memberTabs">' + TAB_ORD.map((n, j) => n === 5 && people[i].kind !== '선수' ? '' : bt(TAB_LBL[j], 'tab(' + n + ')', n === t ? 'sel' : '')).join('') + '</div>');
    const in0 = W.init;
    W.init = i => { in0(i); if (t === 0) t = 1; };
    W.nextCard = i => people[i] && people[i].prospect ? (people[i].history ? box(fold('상담 · 체험 PT 기록 ' + people[i].history.length + '건', timeline(i))) : '') : box(row('다음 예약', '') + '<div class=next>' + upcoming(i) + '</div>' + (people[i] && people[i].history ? fold('상담 · 체험 PT 기록 ' + people[i].history.length + '건', timeline(i)) : ''));
    W.exams = () => {   // 운동검사: 기능평가 · 심폐지구력 · 결과리포트(준비 중). 검사일별 [수정] = PC 와 같은 입력 화면, [결과] = 회원앱과 같은 계산·그래프 + 발행
      const k = s === 1 ? 1 : s === 2 ? 2 : 0, cid = cidOf(u), R = T.raw || {};
      const tabsHtml = tabs(['기능평가', '심폐지구력', '결과리포트'], k, 'sub', 'memberAssessmentTabs');
      const META = ['_id', 'clientId', 'date', 'sex', 'dob', 'height', 'weight', 'sit', 'hand', 'hours', 'years', 'painloc', 'vas', 'examiner', 'examinerSlot', 'updatedAt', 'createdAt', 'id', 'name', 'cv', 'coachOpinion', 'coachHome', 'coachNext', 'owner', 'fSt', 'rSt', 'fAt', 'rAt'];
      const rs = (R.assessments || []).filter(x => x.clientId === cid).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
      const isRun = key => /^run/.test(key), val = v => v !== undefined && v !== null && v !== '';
      // [12-18] 검사 상태: 완료(회원앱 반영) / 작성 중(강사만). 예전 검사는 발행·공개돼 있던 것만 완료 (PC fState·rState, 서버 maFState_·maRState_ 와 같은 규칙)
      const res = (R.results || []).find(x => x._id === cid), until = res && res.snap && res.snap.date || '';
      const fSt = r => r.fSt === 'done' || r.fSt === 'draft' ? r.fSt : (R.apub || []).some(x => x._id === r._id) ? 'done' : 'draft';
      const rSt = r => r.rSt === 'done' || r.rSt === 'draft' ? r.rSt : until && String(r.date) <= until ? 'done' : 'draft';
      const stOf = r => (k === 1 ? rSt(r) : fSt(r)) === 'done' ? ['ok', '완료 · 회원앱 반영'] : ['none', '작성 중 · 강사만'];
      const tab = k === 1 ? 'cardio' : 'assess', V = T.exView && T.exView.cid === cid && T.exView.kind === tab ? T.exView : null;
      let body;
      if (k === 2) body = reportComingSoon();
      else if (V) body = T.examView(V);
      else {
        const list = k === 1 ? rs.filter(r => val(r.runDist) || val(r.runTime)) : rs.filter(r => Object.keys(r).some(key => !META.includes(key) && !isRun(key) && !/^ob_/.test(key) && val(r[key])));
        const line = r => { const st = stOf(r), sub = k === 1 ? esc((r.runTest || '') + ' · ' + (val(r.runDist) ? r.runDist + ' m' : r.runTime)) : '';
          return '<div class="row exRow"><span class=grow><b>' + esc(md(r.date)) + '</b>' + (r.examiner ? ' <small>' + esc(T.exWho(r)) + '</small>' : '') + (sub ? '<br><small>' + sub + '</small>' : '') + '<br><small class="exSt exSt-' + st[0] + '">' + st[1] + '</small>' + '</span>' +
            '<button type=button class=mini onclick="TEAM.openExam(\'' + tab + '\',\'' + esc(r._id) + '\')">수정</button><button type=button class="mini exResBtn" onclick="TEAM.examOpen(\'' + esc(cid) + '\',\'' + tab + '\',\'' + esc(r._id) + '\')">결과</button></div>'; };
        body = box(list.length ? list.map(line).join('') : '<p class=muted>' + (k === 1 ? '아직 심폐지구력 기록이 없어요.' : '아직 기능평가 기록이 없어요.') + '</p>') + (k === 1 ? bt('+ 심폐지구력 기록', "TEAM.openExam('cardio','new')", 'btn') : bt('+ 새 기능평가', "TEAM.openExam('assess','new')", 'btn'));
      }
      return '<div class=memberAssessment><h2 class=memberAssessmentTitle>운동검사</h2>' + tabsHtml + body + '</div>';
    };
    /* ── [12-18 진우님] 검사일별 결과: 발행 전에도 강사가 확인, 결과 화면에서 회원앱 발행·재발행 ──
       값은 서버 texam(id) 이 회원앱과 같은 계산(Calc.gs)으로 만들어요. 화면 모양은 회원앱 그래프 그대로 */
    T.exRes = {}; T.exCardio = {}; T.exView = null;
    const shortD = d => d ? Number(d.slice(5, 7)) + '/' + Number(d.slice(8, 10)) : '';
    T.exWho = r => { const st = r.examinerSlot && (T.staff || []).find(x => x.code === r.examinerSlot); return st && st.alias || r.examiner; };   // 예전 '스탭2' 기록도 지금 이름으로
    const exTop = () => { const el = document.querySelector('.memberAssessment'); if (el) el.scrollIntoView({ block: 'start' }); };   // 결과·목록을 바꾸면 운동검사 제목 위치로
    T.examOpen = (cid, kind, id) => { T.exView = { cid, kind, id }; draw(); exTop(); };
    T.examBack = () => { T.exView = null; draw(); exTop(); };
    T.examLoad = async V => {
      const k = V.cid + '|' + V.kind + '|' + V.id;
      if (T.exRes[k] && T.exRes[k].busy) return;
      T.exRes[k] = { busy: true };
      try { T.exRes[k] = await rpc({ op: 'texam', cid: V.cid, kind: V.kind, id: V.id }); }
      catch (e) { T.exRes[k] = { err: e.message === 'BAD_OP' ? '서버를 업데이트한 뒤에 볼 수 있어요.' : e.message === 'FORBIDDEN' ? '담당 회원만 볼 수 있어요.' : e.message === 'NOT_FOUND' ? '검사를 찾지 못했어요. 목록에서 다시 골라 주세요.' : '불러오지 못했어요. (' + e.message + ')' }; }
      if (T.exView && T.exView.cid === V.cid && T.exView.id === V.id) draw();
    };
    T.examCardioTab = (cid, i) => { T.exCardio[cid] = i; draw(); };
    T.examView = V => {
      const k = V.cid + '|' + V.kind + '|' + V.id, X = T.exRes[k], back = '<button type=button class="mini exBack" onclick="TEAM.examBack()">‹ 목록</button>';
      if (!X) { T.examLoad(V); return back + box('<p class=muted role=status>검사 결과를 불러오는 중이에요…</p>'); }
      if (X.busy) return back + box('<p class=muted role=status>검사 결과를 불러오는 중이에요…</p>');
      if (X.err) return back + box('<p class=muted role=status>' + esc(X.err) + '</p>' + bt('다시 불러오기', "TEAM.exRes['" + esc(k) + "']=null;draw()", 'mini'));
      const stTxt = X.st === 'done' ? '완료 · 회원앱에 보이는 검사예요' : '작성 중 · 강사만 볼 수 있어요. [수정]에서 검사 완료를 누르면 회원앱에 반영돼요';
      const stBox = '<section class="box pad exPub"><div class=line><b class=grow>회원앱</b><small class="exSt exSt-' + (X.st === 'done' ? 'ok' : 'none') + '">' + esc(stTxt) + '</small></div>' + (X.kind === 'cardio' && X.st === 'done' && X.memberDate && X.memberDate !== X.date ? '<p class="muted exSmall">회원앱 결과 카드는 완료한 최신 검사(' + esc(shortD(X.memberDate)) + ')를 보여 주고, 이 기록은 그래프와 전체 기록에 들어가요.</p>' : '') + '</section>';
      const head = back + '<div class="line exHead"><b class=grow>' + esc(shortD(X.date)) + ' ' + (X.kind === 'cardio' ? '심폐지구력' : '기능평가') + ' 결과</b><small>검사자 ' + esc(X.examiner || '미기록') + '</small></div>';
      const main = X.kind === 'cardio' ? (X.result ? examCardio(X, V.cid) : box('<p class=muted>결과를 계산할 수 없어요. (' + esc(X.why || '') + ')</p>')) : examRadar(X);
      return head + stBox + main + '<div class=box><button type=button class="row exEdit" onclick="TEAM.openExam(\'' + V.kind + '\',\'' + esc(V.id) + '\')"><span class=grow>이 검사 수치 수정</span>〉</button></div>';
    };
    function examRadar(X) {
      const A = X.assess;
      if (!A || !A.n || !A.axes || !A.axes.length) return box('<p class=muted>이 검사에는 점수로 바꿀 수 있는 항목이 아직 없어요. [수정]에서 측정값을 확인해 주세요.</p>');
      const n = A.n, recs = A.recs, latest = recs[recs.length - 1], axes = A.axes;
      const label = r => r.kind === 'first' ? '첫 검사' : r.kind === 'previous' ? '직전' : n === 1 ? '첫 검사' : '이번 검사';
      const cx = 180, cy = 158, radius = 98, angles = axes.map((_, i) => (i / axes.length) * Math.PI * 2 - Math.PI / 2);
      const pt = (a, d) => [(cx + Math.cos(a) * d).toFixed(1), (cy + Math.sin(a) * d).toFixed(1)];
      const poly = vals => angles.map((a, i) => vals[i] == null ? null : pt(a, radius * vals[i] / 100).join(',')).filter(Boolean).join(' ');   // 측정하지 않은 영역은 건너뛰어요 (회원앱과 같아요)
      const rings = [25, 50, 75, 100].map(v => '<polygon class=radar-grid points="' + poly(axes.map(() => v)) + '"/>').join('');
      const spokes = angles.map(a => { const [x, y] = pt(a, radius); return '<line class=radar-spoke x1="' + cx + '" y1="' + cy + '" x2="' + x + '" y2="' + y + '"/>'; }).join('');
      const labels = axes.map((ax, i) => { const [x, ry] = pt(angles[i], 126), bits = ax.split(' '), yy = Number(ry), lines = bits.length > 1 ? [bits.slice(0, -1).join(' '), bits[bits.length - 1]] : bits; return '<text x="' + x + '" text-anchor="middle">' + lines.map((l, j) => '<tspan x="' + x + '" y="' + (yy + 3 + j * 12 - (lines.length - 1) * 6) + '">' + esc(l) + '</tspan>').join('') + '</text>'; }).join('');
      const valsOf = r => axes.map(a => r.s[a]);
      const shapes = recs.map(r => { const k = n === 1 ? 'latest' : r.kind; if (valsOf(r).filter(v => v != null).length < 2) return ''; return '<polygon class="radar-' + k + '" points="' + poly(valsOf(r)) + '" fill="' + (k === 'latest' ? 'url(#exRadarFill)' : 'none') + '" stroke-width="' + (k === 'latest' ? 2.5 : 1.6) + '" stroke-linejoin="round"/>'; }).join('');
      const markers = angles.map((a, i) => { if (latest.s[axes[i]] == null) return ''; const [x, y] = pt(a, radius * latest.s[axes[i]] / 100); return '<circle class=radar-points cx="' + x + '" cy="' + y + '" r="3"/>'; }).join('');
      const legend = recs.map(r => '<span class="radar-key--' + (n === 1 ? 'latest' : r.kind) + '"><i aria-hidden="true"></i><strong>' + label(r) + '</strong> ' + r.no + '차 · ' + esc(shortD(r.date)) + '</span>').join('');
      const few = axes.length < 3;
      const head = '<tr><th scope=col>항목</th>' + recs.map(r => '<th scope=col>' + label(r) + '<br><small>' + esc(shortD(r.date)) + '</small></th>').join('') + '</tr>';
      const rows = axes.map(a => '<tr><th scope=row>' + esc(a) + '</th>' + recs.map(r => '<td>' + (r.s[a] == null ? '–' : r.s[a]) + '</td>').join('') + '</tr>').join('');
      const who = recs.map(r => label(r) + ' ' + esc(shortD(r.date)) + ' · ' + esc(r.examiner || '검사자 미기록')).join('<br>');
      return '<figure class=radar-card><div class=radar-card-head><div><h2>기능평가 변화</h2><p class=radar-cohort>' + (A.type === 'general' ? '웰니스러버' : '선수') + ' 항목 · ' + (n > 1 ? '이전 검사와 비교' : '첫 검사') + '</p></div><p class=radar-latest-date>' + latest.no + '차 · ' + esc(shortD(latest.date)) + '</p></div>' +
        (few ? '<p class=cardio-caption>측정한 항목이 3개 미만이라 그래프는 그리지 않아요. 아래 항목별 점수에서 확인해 주세요.</p>' : '<svg class=radar-chart viewBox="0 0 360 320" role="img" aria-label="기능평가 항목별 검사 비교 방사형 그래프"><defs><radialGradient id="exRadarFill"><stop offset="0" stop-color="#ffdf6f" stop-opacity=".33"/><stop offset="1" stop-color="#ffcf46" stop-opacity=".14"/></radialGradient></defs>' + rings + spokes + shapes + markers + labels + '<text x="180" y="308" text-anchor="middle" class=radar-label-caption>0–100점</text></svg>') +
        '<figcaption class=radar-key>' + legend + '</figcaption><p class=exWho>' + who + '</p></figure>' +
        '<details class="box pad radar-details" open><summary>항목별 점수 보기</summary><table class=radar-values><thead>' + head + '</thead><tbody>' + rows + '</tbody></table><p class="muted exSmall">' + (A.type === 'general' ? '점수는 움직임 검사(FMS)와 앵클 런지 기록을 0~100점으로 바꾼 값이에요. 좌우가 있는 검사는 약한 쪽을 반영해요.' : '점수는 상세 검사 기록을 0~100점으로 바꾼 값이에요. 좌우가 있는 검사는 약한 쪽을 반영해요.') + ' 측정하지 않은 항목은 0점으로 그리지 않아요.</p></details>';
    }
    const CT = [{ key: '5분', title: '5분 테스트', unit: '달린 거리 (m)', time: false, step: 100 }, { key: '12분', title: '12분 테스트', unit: '달린 거리 (m)', time: false, step: 100 }, { key: '2.4km', title: '2.4km 테스트', unit: '완주 시간 (분:초) · 짧을수록 빠른 기록', time: true, step: 30 }];
    const fmtM = v => new Intl.NumberFormat('ko-KR').format(v) + ' m', fmtT = v => Math.floor(v / 60) + ':' + String(Math.round(v % 60)).padStart(2, '0');
    const dms = d => Date.parse(d + 'T00:00:00Z');
    function cardioChart(all, P) {   // 회원앱 renderCardioTestChart 와 같은 그래프 (최근 4회)
      const fmt = P.time ? fmtT : fmtM, recs = all.slice(-4);
      if (!recs.length) return '<figure class=cardio-test-chart><h2>' + P.title + '</h2><p class=cardio-caption>아직 기록이 없어요.</p></figure>';
      const vals = recs.map(r => r.v), low = Math.max(0, Math.floor(Math.min(...vals) / P.step) * P.step), high = Math.max(low + P.step * 2, Math.ceil(Math.max(...vals) / P.step) * P.step);
      const f0 = dms(recs[0].date), f1 = dms(recs[recs.length - 1].date);
      const x = d => f0 === f1 ? 179 : 55 + (dms(d) - f0) / (f1 - f0) * 245, y = v => 94 - (v - low) / (high - low) * 76;
      const pts = recs.map(r => ({ x: x(r.date), y: y(r.v) }));
      let curve = 'M' + pts[0].x + ' ' + pts[0].y;
      for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], sp = (b.x - a.x) * .38; curve += ' C' + (a.x + sp) + ' ' + a.y + ' ' + (b.x - sp) + ' ' + b.y + ' ' + b.x + ' ' + b.y; }
      const lp = pts[pts.length - 1];
      const grid = [low, Math.round((low + high) / 2), high].map(v => '<line class=cardio-test-grid x1="51" x2="305" y1="' + y(v) + '" y2="' + y(v) + '"/><text x="45" y="' + (y(v) + 4) + '" text-anchor="end">' + fmt(v).replace(' m', '') + '</text>').join('');
      const marks = recs.map((r, i) => '<circle class="cardio-test-dot' + (i === recs.length - 1 ? ' is-latest' : '') + '" cx="' + x(r.date) + '" cy="' + y(r.v) + '" r="3.5"/>').join('');
      const step = Math.ceil(recs.length / 5), labels = recs.map((r, i) => i % step === 0 || i === recs.length - 1 ? '<text x="' + x(r.date) + '" y="115" text-anchor="middle">' + shortD(r.date) + '</text>' : '').join('');
      const grad = '<defs><linearGradient id=exCardioFill x2="0%" y2="100%"><stop offset="0%" stop-color="#9b927b" stop-opacity=".22"/><stop offset="100%" stop-color="#9b927b" stop-opacity="0"/></linearGradient></defs>';
      const area = pts.length > 1 ? '<path d="' + curve + ' L' + lp.x + ' 94 L' + pts[0].x + ' 94 Z" fill="url(#exCardioFill)"/>' : '';
      const rows = all.map((r, i) => '<tr><th scope=row>' + (i + 1) + '차 · ' + esc(r.date) + '</th><td>' + fmt(r.v) + '</td></tr>').reverse().join('');
      return '<figure class=cardio-test-chart><div class=cardio-test-chart-head><div><h2>' + P.title + '</h2><p class=cardio-caption>' + P.unit + '</p><p class=cardio-caption>최근 ' + recs.length + '회</p></div><strong>' + fmt(recs[recs.length - 1].v) + '</strong></div><svg viewBox="0 0 320 125" role="img" aria-label="' + P.title + ' 최근 ' + recs.length + '회 선그래프">' + grad + grid + area +
        '<line class=cardio-test-guide x1="' + lp.x + '" x2="' + lp.x + '" y1="15" y2="94"/>' + (pts.length > 1 ? '<path class=cardio-test-line d="' + curve + '"/>' : '') + '<circle cx="' + lp.x + '" cy="' + lp.y + '" r="8" fill="#f7d970" fill-opacity=".28"/>' + marks + labels +
        '</svg><details class=cardio-test-log><summary>전체 날짜별 기록 보기 · ' + all.length + '회</summary><table class=radar-values><thead><tr><th scope=col>검사 날짜</th><th scope=col>기록</th></tr></thead><tbody>' + rows + '</tbody></table></details></figure>';
    }
    function examCardio(X, cid) {
      const r = X.result;
      if (!r) return box('<p class=muted>아직 회원앱에 공개한 심폐지구력 결과가 없어요. 심폐지구력 탭에서 결과를 공개하면 여기와 회원앱에 함께 보여요.</p>');
      const ti = CT.findIndex(t => t.key === r.short), sel = T.exCardio[cid] != null ? T.exCardio[cid] : ti >= 0 ? ti : 0, P = CT[sel];
      const all = (X.cardio || []).filter(x => x.t === P.key).sort((a, b) => a.date.localeCompare(b.date));
      const health = r.hfzTxt ? ['건강 체력 기준', r.hfzTxt, '추정 최대산소섭취량 ' + r.vo2 + ' mL/kg/min'] : ['최대산소섭취량', r.vo2 == null ? '–' : r.vo2 + ' mL/kg/min', '달리기 기록으로 추정한 값이에요'];
      const hero = '<section class="history-card history-chart-card cardio-hero"><div class=cardio-hero-top><h2>심폐지구력 결과</h2><span>' + (X.type === 'general' ? '웰니스러버' : '선수') + '</span></div><p class=cardio-test-meta>' + esc(shortD(r.date)) + ' 검사 · ' + esc(r.test) + ' · 검사자 ' + esc(r.examiner || '미기록') + '</p>' +
        (r.change ? '<p class=cardio-change>지난 검사(' + esc(shortD(r.change.prevDate)) + ') 대비 ' + esc(r.change.dTxt) + ' · ' + esc(r.change.txt) + '</p>' : '') +
        '<dl class=cardio-metrics><div><dt>기록</dt><dd>' + esc(r.recTxt) + '</dd></div><div><dt>페이스</dt><dd>' + esc(r.paceTxt) + '</dd></div><div><dt>' + health[0] + '</dt><dd>' + esc(health[1]) + '</dd><small>' + esc(health[2]) + '</small></div></dl></section>';
      const tabsC = '<div class=cardio-test-tabs role=tablist aria-label="심폐지구력 테스트 선택">' + CT.map((t, i) => '<button type=button role=tab aria-selected="' + (i === sel) + '" tabindex="' + (i === sel ? 0 : -1) + '" onclick="TEAM.examCardioTab(\'' + esc(cid) + '\',' + i + ')">' + t.key + '</button>').join('') + '</div>';
      const compare = '<section class="box cardio-compare-card"><h2 class=cardio-compare-title>기록 비교</h2><div class=cardio-test-folder>' + tabsC + '<div role=tabpanel>' + cardioChart(all, P) + '</div></div></section>';
      const zones = (r.zones || []).length ? box('<h2 class=exH>운동 구간</h2><p class=cardio-caption>최신 검사로 계산한 운동 강도 구간이에요.</p><div class=cardio-zone-list>' + r.zones.map(z => '<details class=cardio-zone><summary><span>' + esc(z.name) + '</span></summary><dl>' + [['야외 페이스', z.pace], ['심박수', z.hr ? z.hr + ' bpm' : ''], ['운동 강도 (RPE)', z.rpe]].filter(f => f[1]).map(f => '<div><dt>' + f[0] + '</dt><dd>' + esc(f[1]) + '</dd></div>').join('') + '</dl></details>').join('') + '</div>') : '';
      const goal = r.goalTxt ? '<section class="box pad cardio-goal"><h2 class=exH>다음 목표</h2><strong>' + esc(r.short + ' ' + r.goalTxt) + '</strong><p class=cardio-caption>' + esc([r.goalNote, r.retest ? '재검사 권장 ' + r.retest : ''].filter(Boolean).join(' · ')) + '</p></section>' : '';
      const cmp = r.cmp && r.lvIdx != null && r.lvIdx >= 0;
      const peer = cmp ? '<details class="box pad cardio-peer"><summary><span>' + (r.kind === 'youth' ? '일반 청소년과 비교' : '같은 성별·연령과 비교') + '</span> <span class=cardio-caption>참고</span></summary><p class=cardio-peer-value>' + esc(r.pctTxt + (r.lvTxt ? ' · ' + r.lvTxt + ' 등급' : '')) + '</p><p class=cardio-caption>' + esc([r.group, r.fitAge ? (r.kind === 'youth' ? '심폐 나이 (참고) ' : '심폐 나이 ') + r.fitAge + (r.fitAgeSub ? ' (' + r.fitAgeSub + ')' : '') : '', r.kind === 'youth' ? '일반 청소년 자료와 견준 참고값' : ''].filter(Boolean).join(' · ')) + '</p><div class=cardio-peer-track style="--peer-position:' + Math.max(2, Math.min(98, r.pos || 0)) + '%" aria-hidden=true></div><div class=cardio-peer-axis aria-hidden=true><span>낮은 쪽</span><span>높은 쪽</span></div></details>' : '';
      return hero + compare + zones + goal + peer;
    }
    W.alerts = () => (T.lessonQs().length ? bt('<b>수업 문의 ' + T.lessonQs().length + '건</b> 〉', 'lessonInbox()', 'row hotRow') : '') + (T.lessonNewConf().length ? bt('회원 수업 확인 ' + T.lessonNewConf().length + '건 〉', 'lessonInbox()', 'row') : '') + (newSelfPain().length ? bt('회원이 알린 통증 ' + newSelfPain().length + '건 〉', 'sheet.close();go(1)', 'row') : '') + (pending().length ? bt('확인할 메모 ' + pending().length + '건 〉', "sheet.close();go(3);inbTab(1)", 'row') : '');
 
    W.memberDemo = () => soon('회원앱 미리보기'); W.dailyInbox = () => soon('수면·식단');
    W.logoutDemo = () => { if (confirm('로그아웃할까요?')) logout(false); };
    // [12-18] 설정 메뉴: 모두 '내 계정'(이름·비밀번호), 대표는 '강사 설정'도
    W.accountMenu = () => panel('설정', '<div class=accountMenu>' + bt('내 계정', 'myAccount()', 'row accountMenuItem') + (admin ? bt('강사 설정', 'settings()', 'row accountMenuItem') + bt('매출현황', 'salesTab()', 'row accountMenuItem') : '') + bt('로그아웃', 'logoutDemo()', 'row accountMenuItem signout') + '</div>');
    // [12-22 진우님] PC '안내 글'(credMsg)과 같은 내용. 비밀번호는 발급 직후 화면에서만 넣고, 회원 정보 화면 안내문엔 넣지 않아요 (예전 '기존 아이콘 삭제' 줄은 12-18 주소 유지로 필요 없어 뺐어요)
    W.invitation = (i, no, pin) => ['[바디오프짐] 회원 전용 앱 안내', '', '1) 아래 주소를 폰에서 열어 주세요.', T.siteUrl || '(회원 앱 주소)', '', '2) 회원번호와 비밀번호로 로그인해요. 처음 한 번만 하면 다음부터 자동으로 들어가져요.', '회원번호: ' + (no || (people[i] && people[i].number) || ''), '비밀번호: ' + (pin || '따로 안내받은 비밀번호'), '',
      '3) 홈 화면에 추가하면 앱처럼 쓸 수 있어요.', '아이폰: 사파리 공유 버튼 → 홈 화면에 추가', '안드로이드: 크롬 메뉴 → 홈 화면에 추가(앱 설치)', '추가한 뒤에는 홈 화면의 앱 아이콘을 눌러 열고, 그 앱에서 한 번 로그인해 주세요.', '', '비밀번호는 다른 사람에게 알려주지 마세요. 잊으면 코치에게 말씀해 주세요.'].join('\n');
    pending = () => T.inbMemos(0).filter(x => !x.read);   // [12-22] 확인할 메모 = 내 담당 미확인 메모 전부
    W.reflect = (j, v) => {
      const x = m.p[j], cid = cidOf(u); if (!x || !x.sp) return;
      const ops = [{ op: 'patch', col: 'selfpain', id: x.sp, data: v ? { seen: true, imported: true } : { seen: true } }];
      if (v) {   // 기존 PC 화면의 '통증 기록에 반영'과 같은 방식
        const sp = (T.raw.selfpain || []).find(y => y._id === x.sp);
        (sp && sp.items || []).forEach(it => {
          const ex = (T.raw.pains || []).find(p => p.clientId === cid && p.regionId === it.r);
          const hist = ex ? (Array.isArray(ex.hist) && ex.hist.length ? ex.hist.slice() : [{ d: ex.updatedAt, v: ex.vas, s: ex.symptoms || [], m: ex.memo || '' }]) : [];
          const same = hist.find(e => e.d === sp.date); if (same && same.by !== 'client') return;
          const nh = MLOG.keep(hist.filter(e => e.d !== sp.date).concat([{ d: sp.date, v: it.v, s: [], m: '고객 직접 입력', by: 'client' }])), l = nh[nh.length - 1];
          ops.push({ op: 'put', col: 'pains', id: cid + '_' + it.r, data: { clientId: cid, regionId: it.r, vas: l.v, symptoms: l.s || [], memo: l.m || '', updatedAt: l.d, hist: nh } });
        });
      }
      save(ops, v ? '통증 기록에 반영했어요' : '확인했어요');
    };
    W.tick = (j, n) => {
      const a = m.a[j], d = add(D, w * 7 - (new Date(D).getUTCDay() + 6) % 7 + n), cid = cidOf(u); if (!a || !a._id || d > D) return;
      const id = a._id + '_' + d;
      save([a.log[d] ? { op: 'del', col: 'tlogs', id } : { op: 'put', col: 'tlogs', id, data: { clientId: cid, taskId: a._id, date: d, setsDone: Math.max(1, Math.min(6, Math.round(+a.sets) || 1)), done: true, by: 'coach', at: nowIso() } }], a.log[d] ? '체크를 해제했어요' : '체크했어요');
    };
    /* [12-22 진우님] 등록된 과제 순서: 과제 이름 왼쪽 손잡이를 끌어 놓으면 바로 저장 (버튼 없음, PC 와 같은 order 번호 → 회원앱도 같은 순서). 손잡이 밖은 평소처럼 스크롤 */
    let ordDrag = null, ordQ = Promise.resolve();
    if (!document.getElementById('teamOrd')) document.head.insertAdjacentHTML('beforeend', '<style id=teamOrd>.ordH{display:inline-block;vertical-align:middle;margin:-13px 0 -13px -14px;padding:13px 14px;line-height:0;color:#a8a59c;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;cursor:grab}.ordH svg{width:12px;height:18px}.ordH circle{fill:currentColor;stroke:none}.ordR.drag{background:#fff6cf;box-shadow:0 4px 16px #0003}</style>');
    T.ordH = () => edit || m.a.length < 2 ? '' : '<span class=ordH role=img aria-label="끌어서 순서 바꾸기"><svg viewBox="0 0 12 18"><circle cx=3 cy=3 r=1.6 /><circle cx=9 cy=3 r=1.6 /><circle cx=3 cy=9 r=1.6 /><circle cx=9 cy=9 r=1.6 /><circle cx=3 cy=15 r=1.6 /><circle cx=9 cy=15 r=1.6 /></svg></span>';
    T.ordRow = (x, h) => '<section class="box pad ordR" data-id="' + esc(x._id || '') + '">' + h + '</section>';
    const ordSave = ids => {
      const ops = ids.map((id, i) => { const x = m.a.find(y => y._id === id); return !x || !x.raw || x.raw.order === i + 1 ? null : { op: 'patch', col: 'tasks', id, data: { order: i + 1 } }; }).filter(Boolean);
      if (!ops.length) return draw();
      // 화면은 바로 새 순서로 (수정·삭제 버튼이 옛 순서를 가리키지 않게), 저장은 차례대로. 실패하면 서버 값으로 되돌아가요
      ops.forEach(o => { const x = m.a.find(y => y._id === o.id); x.raw = Object.assign({}, x.raw, o.data); localApply(o); });
      m.a.sort((p, q) => (p.raw && p.raw.order || 0) - (q.raw && q.raw.order || 0)); draw();
      ordQ = ordQ.then(() => save(ops, '과제 순서를 바꿨어요')).catch(() => { });
    };
    const ordMove = () => {   // 끄는 칸은 그대로 두고 옆 칸을 옮겨요 (터치가 끊기지 않게)
      const g = ordDrag; if (!g) return;
      if (!g.row.isConnected) { const n = [...document.querySelectorAll('.ordR')].find(x => x.dataset.id === g.key); if (!n) { ordDrag = null; T.busy--; return; } g.row = n; n.classList.add('drag'); }   // 그 사이 화면이 다시 그려졌으면 이어서
      const r = g.row, mid = x => { const b = x.getBoundingClientRect(); return b.top + b.height / 2; }, pv = () => { const p = r.previousElementSibling; return p && p.classList.contains('ordR') ? p : null; }, nx = () => { const p = r.nextElementSibling; return p && p.classList.contains('ordR') ? p : null; };
      let p; while ((p = pv()) && g.y < mid(p)) r.after(p);
      while ((p = nx()) && g.y > mid(p)) r.before(p);
    };
    const ordScroll = () => {   // 화면 위·아래 끝까지 끌면 천천히 스크롤 (아래는 메뉴 높이만큼 일찍)
      const g = ordDrag; if (!g) return;
      const v = g.y < 90 ? -8 : g.y > innerHeight - 130 ? 8 : 0; if (v && g.moved) { scrollBy(0, v); ordMove(); }
      requestAnimationFrame(ordScroll);
    };
    document.addEventListener('pointerdown', e => {
      const h = e.target.closest && e.target.closest('.ordH'); if (!h || e.button > 0 || ordDrag) return;
      e.preventDefault(); const row = h.closest('.ordR'); ordDrag = { row, key: row.dataset.id, id: e.pointerId, y: e.clientY }; row.classList.add('drag'); T.busy++; requestAnimationFrame(ordScroll);   // busy: 끄는 동안 자동 새로고침으로 다시 그리지 않게
    });
    document.addEventListener('pointermove', e => { if (ordDrag && e.pointerId === ordDrag.id) { ordDrag.y = e.clientY; ordDrag.moved = true; ordMove(); } });
    const ordDrop = e => {
      if (!ordDrag || e.pointerId !== ordDrag.id) return;
      const box = ordDrag.row.parentNode; ordDrag = null; T.busy--;
      if (e.type === 'pointercancel' || !box) return draw();   // 끊기면 원래 순서로
      ordSave([...box.querySelectorAll('.ordR')].map(x => x.dataset.id));
    };
    document.addEventListener('pointerup', ordDrop); document.addEventListener('pointercancel', ordDrop);
    W.action = (j, n) => {
      const a = m.a[j]; if (!a || !a._id) return;
      if (n === 1) return save([{ op: 'patch', col: 'tasks', id: a._id, data: { end: add(a.end && a.end > D ? a.end : D, 14) } }], '2주 연장했어요');
      if (n === 2 && confirm('오늘부터 종료할까요?')) return save([{ op: 'patch', col: 'tasks', id: a._id, data: { end: add(D, -1) } }], '종료했어요');
      if (n === 3 && confirm('과제와 수행 기록을 삭제할까요?')) {
        const ls = (T.raw.tlogs || []).filter(l => l.taskId === a._id).map(l => ({ op: 'del', col: 'tlogs', id: l._id }));
        return save([{ op: 'del', col: 'tasks', id: a._id }].concat(ls), '삭제했어요');
      }
    };
    W.deleteEntry = j => { const o = m.l[j]; if (o && o._id && confirm('수업 기록을 삭제할까요?')) save([{ op: 'del', col: 'training', id: o._id }], '삭제했어요'); };
    W.saveShort = i => { const v = $('#shortNote').value.trim(); sheet.close(); save([{ op: 'patch', col: 'clients', id: cidOf(i), data: { note: v } }], '메모를 저장했어요').then(() => info(i)); };
    W.saveInfo = (e, i) => {
      e.preventDefault(); const p = Object.fromEntries(new FormData(e.target)); p.name = String(p.name || '').trim(); if (!p.name) return e.target.elements.name.focus();
      const d = { name: p.name, type: p.kind === '선수' ? '선수' : '웰니스러버', sport: String(p.goal || '').trim(), sex: p.sex || '', note: String(p.note || '').trim(), dob: p.dob || '' };
      if (d.dob && ageOn(d.dob, D) === '') return alert('생년월일을 확인해 주세요 (오늘 이전 날짜).');
      if (d.dob) d.age = ageOn(d.dob, D);   // [12-20] 생년월일을 넣으면 나이(만)도 같이 저장 · 비우면 기존 나이 칸은 그대로 (나이만 있는 회원 호환)
      if (i < 0) {
        const id = newId(); Object.assign(d, { createdAt: D }); if (!d.dob) d.age = null; if (admin) d.owner = T.codes[Number(p.coach)] || 'admin';
        const next = e.submitter && e.submitter.value === 'pass';
        sheet.close(); save([{ op: 'put', col: 'clients', id, data: d }], '회원을 추가했어요').then(() => { if (next) passAfter(id); });
      } else {
        const ck = e.target.elements.closed, was = people[i] && people[i].closed;
        if (ck) { if (ck.checked && !was) d.closed = { date: D, by: T.codes[me()] || '' }; else if (!ck.checked && was) d.closed = null; }   // null = 칸 지우기 (patch)
        if (ck && people[i]) people[i].closed = ck.checked ? (was || d.closed) : null;
        sheet.close(); save([{ op: 'patch', col: 'clients', id: cidOf(i), data: d }], '저장했어요').then(() => info(i));
      }
    };
    W.issue = i => {
      const p = people[i], renew = !!p.number;
      panel(renew ? '비밀번호 재발급' : '회원번호 발급', box('<b>' + esc(p.name) + '</b><p>' + (renew ? '회원번호는 유지하고 비밀번호만 다시 발급해요. 회원 앱에 로그인된 기기는 다시 로그인해야 해요.' : '회원번호와 비밀번호를 한 번에 발급해요.') + '</p>') + bt(renew ? '재발급' : '발급', 'finishIssue(' + i + ')', 'btn') + bt('취소', 'info(' + i + ')', 'btn'));
    };
    W.finishIssue = async i => {
      const p = people[i];
      try {
        const r = await teamOp({ op: 'cred', act: p.number ? 'reset' : 'issue', clientId: cidOf(i) });
        await reload();
        panel('회원 앱 안내', box('<b>' + esc(p.name) + '</b><p>회원번호 <b>' + esc(r.memberNo) + '</b> · 비밀번호 <b>' + esc(r.pin) + '</b></p><small>비밀번호는 지금 한 번만 보여요. 아래 안내문을 회원에게 보내 주세요.</small>') +
          '<textarea id=invite rows=12 readonly>' + esc(invitation(i, r.memberNo, r.pin)) + '</textarea>' + bt('안내문 복사', 'copyInvite(false)', 'mini hot') + '<small id=copyResult role=status></small>' + bt('회원 정보로', 'info(' + i + ')', 'btn'));
      } catch (e) { alert(errMsg(e)); }
    };
    const origInfo = W.info;
    W.info = (i, done, editingNote) => {
      origInfo(i, false, editingNote);
      appLine(i);
      // 시안 문구·수강권 칸 정리
      sheet.querySelectorAll('.account small').forEach(sm => { if (/시안/.test(sm.textContent)) sm.textContent = sm.textContent.replace(' · 시안', ''); });
      if (!canPass(i, "new")) [...sheet.querySelectorAll('section.box')].forEach(b => { const x = b.querySelector('[onclick^="passForm"]'); if (x) x.remove(); });
    };
    /* 회원앱 관리 (새 서버 전용): 회원 앱 로그인 칸 안에 한 줄. 상태는 서버가 판단해요 (예전 서버는 BAD_OP → 한 줄을 숨겨요) */
    const APP_TONE = { active: '', upcoming: '', nopass: '', allowed: '', hold: '', lead: 'warn', grace: 'warn', expired: 'stop', refunded: 'stop', manual: 'stop' };
    const APP_NAME = { active: '이용 중', upcoming: '이용 예정', nopass: '수강권 없음', allowed: '대표 허용', lead: '상담 회원', hold: '홀딩', grace: '유예', expired: '정지(유예 종료)', refunded: '정지(환불)', manual: '정지(대표)' };
    const ymd = d => d ? Number(d.slice(5, 7)) + '월 ' + Number(d.slice(8, 10)) + '일' : '';
    async function appLine(i) {
      const acc = sheet.querySelector('.account'); if (!acc || !cidOf(i)) return;
      acc.insertAdjacentHTML('beforeend', '<button class=appLine onclick="appMgr(' + i + ')"><span>회원앱 관리</span><b id=appSt>확인 중</b></button>');
      let r; try { r = await rpc({ op: 'tapp', clientId: cidOf(i) }); } catch (e) { const b = acc.querySelector('.appLine'); if (b) b.remove(); return; }
      const st = document.getElementById('appSt'); if (!st || !r || !r.ok) return;
      if (r.st === 'lead') { acc.remove(); return; }   // 상담 회원은 회원앱을 쓰지 않아요 (정식 전환 뒤 발급)
      st.className = APP_TONE[r.st] || ''; st.textContent = r.label + (r.st === 'grace' && r.graceEnd ? ' ~' + ymd(r.graceEnd) : '') + (r.notify ? '' : ' · 알림 끔');
    }
    W.appMgr = async (i, msg) => {
      let r; try { r = await rpc({ op: 'tapp', clientId: cidOf(i) }); } catch (e) { return alert(errMsg(e)); }
      const p = people[i], kv = (k, v) => '<div class=line style="justify-content:space-between;padding:6px 0"><small>' + k + '</small><span>' + v + '</span></div>';
      const info = box('<div style="padding:12px 0">' + row(esc(p.name), '<span class="stage ' + (APP_TONE[r.st] || '') + '">' + esc(r.label) + '</span>') +
        kv('회원번호', r.memberNo ? esc(r.memberNo) : '미발급') +
        (r.end ? kv('수강 종료일', esc(r.end)) : '') +
        (r.st === 'grace' ? kv('유예 종료', r.refundWait ? '환불 처리 후 결정' : esc(r.graceEnd) + ' 23:59') : '') +
        kv('앱 알림 받는 기기', r.pushDevices ? r.pushDevices + '대' : '없음') +
        (r.stop ? kv('정지 사유', esc(r.stop.why)) : '') + '</div>');
      const note = r.st === 'grace' ? '<small>유예 중에는 기록 조회·마지막 수업 확인만 돼요. 새 컨디션·과제 입력과 정기 알림은 멈춰요.</small>' : r.blocked ? '<small>회원앱 로그인과 모든 알림이 멈춘 상태예요. 회원번호와 기록은 그대로 있어요.</small>' : '';
      const notif = '<label class=line style="justify-content:space-between"><span>정기 알림 (과제·컨디션·수업 전날)</span><input type=checkbox ' + (r.notify ? 'checked' : '') + ' onchange="appSet(' + i + ',{notify:this.checked})"></label>';
      let adm = '';
      if (r.admin) {
        adm = '<details class=appAdmin><summary>대표 관리</summary>' +
          (r.stop ? '<p>대표가 정지한 회원이에요. 재등록해도 해제 전까지 정지가 유지돼요.</p><button class=btn onclick="appStop(' + i + ',false)">정지 해제</button>'
            : '<form onsubmit="appStop(' + i + ',true,event)"><input name=why maxlength=100 placeholder="정지 사유 (필수)" required><button class=btn>회원앱 이용 정지</button></form>') +
          (r.st === 'grace' && !r.refundWait ? '<form onsubmit="appGrace(' + i + ',event)" style="margin-top:12px"><label>유예 연장 (마지막 날)<input type=date name=d min="' + kstToday() + '" value="' + esc(r.graceUntil || r.graceEnd) + '"></label><button class="mini hot">연장 저장</button>' + (r.graceUntil ? ' <button type=button class=mini onclick="appSet(' + i + ',{graceUntil:\'\'})">연장 취소</button>' : '') + '</form>' : '') +
          (['grace', 'expired', 'allowed'].includes(r.st) || r.allow ? '<label class=line style="justify-content:space-between;margin-top:12px"><span>수강권 없이 이용 허용</span><input type=checkbox ' + (r.allow ? 'checked' : '') + ' onchange="appSet(' + i + ',{allow:this.checked})"></label>' : '') +
          '</details>';
      }
      const log = (r.log || []).length ? '<details><summary>변경 이력 (' + r.log.length + ')</summary>' + r.log.slice(0, 20).map(x => '<div class=logrow><span class=grow>' + esc(x.why || '') + '<small>' + esc(String(x.at || '').slice(0, 16).replace('T', ' ')) + ' · ' + esc(x.by === 'auto' ? '자동' : (crew[T.cI(x.by)] || x.by)) + (x.from !== x.to ? ' · ' + esc(APP_NAME[x.from] || '처음') + ' → ' + esc(APP_NAME[x.to] || x.to) : '') + '</small></span></div>').join('') + '</details>' : '';
      panel('회원앱 관리', (msg ? '<p class=warn>' + esc(msg) + '</p>' : '') + info + note + box('<div style="padding:4px 0">' + notif + '</div>') + adm + log + bt('회원 정보로', 'info(' + i + ')', 'btn'));
    };
    W.appSet = async (i, o) => {
      try { const r = await teamOp(Object.assign({ op: 'tapp', act: 'set', clientId: cidOf(i) }, o), '저장했어요'); if (!r.ok) throw new Error(r.error); W.appMgr(i); }
      catch (e) { W.appMgr(i, errMsg(e)); }
    };
    W.appStop = (i, on, e) => {
      if (e) e.preventDefault();
      const why = on ? e.target.elements.why.value.trim() : '';
      if (on && !confirm(people[i].name + ' 회원의 회원앱 이용을 정지할까요? 바로 로그인과 알림이 멈춰요.')) return;
      W.appSet(i, { stop: { on, why } });
    };
    W.appGrace = (i, e) => { e.preventDefault(); W.appSet(i, { graceUntil: e.target.elements.d.value }); };
    const origEdit = W.editInfo;
    W.editInfo = (i, f) => {
      origEdit(i, f); const sm = sheet.querySelector('form small'); if (sm && /가상 회원/.test(sm.textContent)) sm.remove();
      { // [12-20] 생년월일 옆 만 나이 자동 표시 (생년월일은 선택). 생년월일 없이 나이만 있던 회원은 기존 나이를 보여줘요
        const dob = sheet.querySelector('form input[name=dob]'), old = i >= 0 && people[i] && people[i].age !== '' && people[i].age != null ? people[i].age : '';
        if (dob) {
          dob.insertAdjacentHTML('afterend', '<small id=dobAge></small>'); const out = sheet.querySelector('#dobAge');
          { const lb = dob.closest('label'), tn = lb && [...lb.childNodes].find(n => n.nodeType === 3 && n.textContent.trim() === '생년월일'); if (tn) tn.textContent = '생년월일 (선택)'; }   // [12-22 진우님] 라벨에 (선택), 아래 설명은 없앰
          const upd = () => { const a = ageOn(dob.value, D); out.textContent = dob.value && a === '' ? '오늘 이전 날짜로 입력해 주세요' : ''; };   // 나이는 저장할 때 자동 계산 (아래 줄은 잘못된 날짜일 때만)
          dob.addEventListener('input', upd); dob.addEventListener('change', upd); upd();
        }
      }
      const fm = sheet.querySelector('form'), btn = fm && fm.querySelector('button.btn');
      // [12-22 진우님] 새 회원: '추가 후 수강권 등록' = 회원을 먼저 저장하고 그 회원의 수강권 등록 화면(passForm, PC와 같은 tpass add)을 바로 열어요
      if (fm && btn && i < 0) btn.insertAdjacentHTML('afterend', '<button class=btn name=next value=pass style="background:#fff;color:#272729;border:1px solid #dcd7cb">추가 후 수강권 등록</button>');
      if (fm && btn && i >= 0 && people[i] && !people[i].prospect) btn.insertAdjacentHTML('beforebegin', '<label style="display:flex;align-items:center;gap:8px"><input type=checkbox name=closed style="width:auto"' + (people[i].closed ? ' checked' : '') + '> 수강 종료로 표시</label><small>수강권 없이 \'종료\'로 분류해요. 이용 중·예정 수강권이 생기면 진행 중이 우선해요.</small>');   // [12-18] 수동 종료
    };
    // 담당 이관 (대표)
    W.applyMemberTransfer = () => {};
    W.submitTransfer = async (i, form) => {
      const f = Object.fromEntries(new FormData(form)), dest = f.dest === '' ? null : Number(f.dest);
      if (!admin) return soon('이관 요청');
      if (dest == null || !live[dest] || dest === own(i)) return alert('다른 활성 강사를 선택해 주세요.');
      try { await teamOp({ op: 'ttransfer', ids: [cidOf(i)], to: T.codes[dest], note: String(f.note || '').trim(), bookings: f.bookings || 'move' }, '회원 담당을 변경했어요'); await reload(); info(i); } catch (e) { alert(errMsg(e)); }
    };
    W.submitBulkTransfer = async (c, form) => {
      const v = new FormData(form).get('dest'); if (v === '') return;
      const dest = Number(v), list = ids.filter(i => own(i) === c).map(cidOf), leads = T.leads.filter(l => !l.clientId && l.owner === T.codes[c]).map(l => l._id);
      if (!confirm(list.length + '명을 ' + crew[dest] + ' 강사에게 이관할까요?')) return;
      try { await teamOp({ op: 'ttransfer', ids: list, leadIds: leads, to: T.codes[dest], note: '일괄 이관', bookings: new FormData(form).get('bookings') || 'move' }, '담당 강사를 변경했어요'); await reload(); settings(); } catch (e) { alert(errMsg(e)); }
    };
    W.transferActions = i => admin ? box(row('담당 강사 이관', bt('회원 이관', 'transferForm(' + i + ')'))) : '';
    // 강사 설정
    W.saveAlias = async e => {
      e.preventDefault(); const v = e.target.elements.alias.value.trim();
      try { await teamOp({ op: 'talias', alias: v }, '닉네임을 변경했어요'); sheet.close(); await reload(); } catch (er) { $('#aliasWarn').textContent = errMsg(er); }
    };
    /* 강사 급여 설정 (12-17 진우님 Q1·Q3·Q4): 정규 수업 = 고정 금액 또는 비율(%) 중 하나, 기본값 + 수강권 횟수별 규칙(같은 단위, 기본 한 칸 + 추가),
       횟수가 정확히 맞는 규칙 우선 → 없으면 기본값 → 기본값도 없으면 '정산 기준 미설정'. 서비스·체험은 따로 회당 고정. 빈칸 = 미설정(0원과 구분). 대표만. */
    const payRule = (mode, r) => '<div class="pair payRule"><label>수강권 횟수<input data-count type=number min=1 step=1 inputmode=numeric placeholder="예: 20" value="' + (r && r.count != null ? r.count : '') + '"></label>'
      + '<label>' + (mode === 'pct' ? '비율 (%)' : '회당 금액 (원)') + '<input data-v type=number min=0 ' + (mode === 'pct' ? 'max=100 step=.1 inputmode=decimal' : 'step=1 inputmode=numeric') + ' value="' + (r ? (mode === 'pct' ? (r.pct != null ? r.pct : '') : (r.rate != null ? r.rate : '')) : '') + '"></label></div>';
    const payBody = (mode, r) => {
      const rules = (r.mode === mode && r.rules && r.rules.length ? r.rules : [null]).map(x => payRule(mode, x)).join('');
      const def = mode === 'pct' ? r.pct : r.rate, same = r.mode === mode;
      return '<label>' + (mode === 'pct' ? '기본 정산 비율 (%)' : '기본 회당 단가 (원)') + '<input name=def type=number min=0 ' + (mode === 'pct' ? 'max=100 step=.1 inputmode=decimal' : 'step=1 inputmode=numeric') + ' placeholder="미설정" value="' + (same && def != null ? def : '') + '"></label>'
        + (mode === 'pct' ? '<p class=subline>수강권 회당 금액(결제금액 ÷ 정규 횟수)에 곱해요.</p>' : '')
        + '<div class=title><h2 class=grow>수강권 횟수별 정산</h2>' + bt('＋ 추가', 'TEAM.payAddRule()', 'mini hot') + '</div><p class=subline>등록 횟수가 정확히 같은 규칙이 먼저 적용되고, 없으면 기본값이 적용돼요. 비워 둔 칸은 저장하지 않아요.</p><div id=payRules>' + rules + '</div>';
    };
    W.payrollSettings = (c, fromStaff) => {
      if (!admin || !crew[c]) return;
      const r = payrollRates.get(c) || {}, mode = r.mode === 'pct' ? 'pct' : 'fixed', num = (k, v) => '<input name=' + k + ' type=number min=0 step=1 inputmode=numeric placeholder="미설정" value="' + (v == null ? '' : v) + '">';
      panel('강사 설정', '<form onsubmit="savePayrollSettings(event,' + c + ',' + !!fromStaff + ')" class=payForm><p><b>' + staffDot(c) + esc(crew[c]) + '</b></p>'
        + '<details class=paySetBox open><summary><b>급여 설정</b> <span class=subline>대표만 볼 수 있어요</span></summary>'
        + '<label>월 기본급 (원)<input name=base type=number min=0 step=1 inputmode=numeric value="' + (r.base || 0) + '"></label>'
        + '<label>정규 수업 정산 방식<select name=mode onchange="TEAM.payMode(this)"><option value=fixed>고정 금액</option><option value=pct' + (mode === 'pct' ? ' selected' : '') + '>비율 (%)</option></select></label>'
        + '<div id=payBody>' + payBody(mode, r) + '</div>'
        + '<fieldset class=packageRule><legend>서비스 · 체험 수업 (회당 고정)</legend><label>서비스 수업 단가 (원)' + num('svcRate', r.svcRate) + '</label><label>체험 수업 단가 (원)' + num('trialRate', r.trialRate) + '</label><p class=subline>정규 수업 방식과 따로 적용돼요. 0원도 입력할 수 있어요.</p></fieldset>'
        + '<label>적용 시작 월<select name=from>' + payMonths().map(m => '<option value=' + m + (m === payYmNow() ? ' selected' : '') + '>' + ymLabel(m) + ' 수업부터</option>').join('') + '</select></label><p class=subline>저장 전에 바뀌는 예상 금액을 먼저 보여드려요. 확정·지급 완료된 달은 바뀌지 않아요.</p></details>'
        + staffColorField(c) + '<p id=packageError role=alert class=warn></p><button class=btn>강사 설정 저장</button></form>' + bt('돌아가기', fromStaff ? 'settings()' : 'sheet.close()', 'back'));
      const f = document.querySelector('.payForm'); if (f) { f.dataset.sig = paySig(f); f.dataset.color = f.elements.staffColor ? f.elements.staffColor.value : ''; }
    };
    const payYmNow = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7), ymLabel = m => m.slice(0, 4) + '년 ' + Number(m.slice(5)) + '월';
    const payMonths = () => { const out = [], to = (() => { const [y, mo] = payYmNow().split('-').map(Number), t = y * 12 + mo + 1; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); })(); const f0 = Object.values(T.pay || {}).map(v => v && v.from).filter(Boolean).sort()[0] || '2026-12'; for (let m = f0 < '2026-12' ? f0 : '2026-12'; m <= to; m = (() => { const [y, mo] = m.split('-').map(Number); return mo === 12 ? (y + 1) + '-01' : y + '-' + String(mo + 1).padStart(2, '0'); })()) out.push(m); return out; };
    const paySig = f => JSON.stringify([...new FormData(f)].filter(([k]) => k !== 'from' && k !== 'staffColor').concat([...f.querySelectorAll('.payRule')].map(b => [b.querySelector('[data-count]').value, b.querySelector('[data-v]').value])));
    T.payMode = sel => { const c = crew.findIndex((_, k) => sel.form.getAttribute('onsubmit').includes('(event,' + k + ',')); document.getElementById('payBody').innerHTML = payBody(sel.value, payrollRates.get(c) || {}); };
    T.payAddRule = () => { const m = document.querySelector('.payForm select[name=mode]').value; document.getElementById('payRules').insertAdjacentHTML('beforeend', payRule(m)); };
    W.savePayrollSettings = async (event, c, fromStaff) => {
      event.preventDefault();
      const f = event.target, el = f.elements, warn = $('#packageError'), mode = el.mode.value === 'pct' ? 'pct' : 'fixed';
      if (!f.checkValidity()) { warn.textContent = '입력값을 확인해 주세요.'; return; }
      const val = v => String(v).trim() === '' ? null : Number(v);
      const rules = [...f.querySelectorAll('.payRule')].map(b => ({ count: val(b.querySelector('[data-count]').value), v: val(b.querySelector('[data-v]').value) })).filter(x => x.count != null || x.v != null);
      if (rules.some(x => x.count == null || x.v == null)) { warn.textContent = '횟수별 규칙은 횟수와 ' + (mode === 'pct' ? '비율' : '금액') + '을 함께 입력해 주세요.'; return; }
      if (new Set(rules.map(x => x.count)).size !== rules.length) { warn.textContent = '같은 횟수의 규칙은 하나만 저장할 수 있어요.'; return; }
      const pay = { base: val(el.base.value) || 0, mode, svcRate: val(el.svcRate.value), trialRate: val(el.trialRate.value), rules: rules.map(x => mode === 'pct' ? { count: x.count, pct: x.v } : { count: x.count, rate: x.v }) };
      pay[mode === 'pct' ? 'pct' : 'rate'] = val(el.def.value);
      const ci = el.staffColor ? Number(el.staffColor.value) : NaN, color = Number.isInteger(ci) && staffPalette[ci] ? staffPalette[ci][1] : null, from = el.from.value, slot = T.codes[c];
      try {
        if (paySig(f) !== f.dataset.sig) {
          const pv = (await rpc({ op: 'tpay', act: 'setPreview', slot, from, pay })).preview || [];
          const lines = pv.map(d => ymLabel(d.ym) + ': ' + (d.kept ? (d.state === 'paid' ? '지급 완료' : '확정됨') + ' · 변경 없음' : (d.before === d.after ? '변경 없음 (' + won(d.after) + ')' : won(d.before) + ' → ' + won(d.after)) + (d.issuesAfter ? ' · 기준 확인 필요 ' + d.issuesAfter + '건' : '')));
          if (!confirm(crew[c] + ' 강사 급여 설정을 ' + ymLabel(from) + ' 수업부터 적용할까요?' + (lines.length ? '\n\n예상 세전 급여\n' + lines.join('\n') : '\n\n이미 지난 달에는 영향이 없어요.'))) return;
          await rpc({ op: 'tpay', act: 'setting', slot, from, pay });
          for (const k in T.pay) delete T.pay[k];
        }
        if (color && el.staffColor.value !== f.dataset.color) await teamOp({ op: 'tstaff', code: slot, color });
        toast('강사 설정을 저장했어요'); await reload(); fromStaff ? settings() : sheet.close();
      } catch (e) { warn.textContent = errMsg(e); }
    };
    W.stopDemo = async (e, c) => {
      e.preventDefault(); const v = e.target.elements.dest ? e.target.elements.dest.value : '-1', dest = Number(v === '' ? -1 : v);
      const list = ids.filter(i => own(i) === c).map(cidOf), leads = T.leads.filter(l => !l.clientId && l.owner === T.codes[c]).map(l => l._id);
      try {
        if (live[c]) { if (!confirm(crew[c] + ' 강사의 권한을 중지할까요? 다음 요청부터 바로 로그인 화면으로 돌아가요.')) return; await teamOp({ op: 'tstop', code: T.codes[c] }); }
        if (dest >= 0 && (list.length || leads.length)) await teamOp({ op: 'ttransfer', ids: list, leadIds: leads, to: T.codes[dest], note: '강사 권한 중지에 따른 이관', bookings: (e.target.elements.bookings || {}).value || 'move' });
        toast('처리했어요'); await reload(); settings();
      } catch (er) { alert(errMsg(er)); }
    };
    // 회원앱 알림 설정 (대표). 새 서버에서만 보여요 (예전 서버는 BAD_OP → 숨김)
    const NOTI = [['task', '오늘의 운동과제', '오늘 과제가 있는 회원에게', true], ['cond', '컨디션 작성 안내', '오늘 컨디션을 안 쓴 회원에게', true], ['remind', '수업 전날 예약 안내', '다음 날 예약이 있는 회원에게', true],
      ['lesson', '수업일지 도착', '', false], ['reply', '코치님 답장 도착', '', false], ['booking', '수업 예약 등록·변경·취소', '', false], ['pass', '수강권 등록·재등록', '', false], ['report', '기능평가·결과 리포트 발행', '', false]];
    async function notifyBox() {
      const box = document.getElementById('notifyBox'); if (!box) return;
      let r; try { r = await rpc({ op: 'tnotify' }); } catch (e) { box.remove(); return; }
      const hours = h => Array.from({ length: 24 }, (_, i) => '<option value=' + i + (i === h ? ' selected' : '') + '>' + (i < 12 ? '오전 ' : '오후 ') + (i % 12 || 12) + '시</option>').join('');
      box.innerHTML = '<details class=notifySet><summary>회원앱 운영 설정</summary><form onsubmit="notifySave(event)" style="display:grid;gap:8px;margin-top:8px">' +
        '<b>수강 종료 후 유예기간</b><label style="display:flex;gap:8px;align-items:center;margin:0"><span style="flex:1">종료 다음 날부터, 기록 조회만 가능<br><small class=muted>지나면 회원앱 이용이 자동으로 정지돼요</small></span><select name=grace style="width:auto;flex:none">' + [0, 3, 7, 14, 30].map(d => '<option value=' + d + ((r.cfg.grace == null ? 7 : r.cfg.grace) === d ? ' selected' : '') + '>' + (d ? d + '일' : '없음') + '</option>').join('') + '</select></label>' +
        (r.push && !r.push.ready ? '<p class=muted>앱 푸시가 아직 준비되지 않았어요 (' + esc(r.push.why || '') + '). 알림함에는 기록돼요.</p>' : '') +
        '<b>정기 알림 (한국 시간)</b>' + NOTI.filter(x => x[3]).map(x => '<label style="display:flex;gap:8px;align-items:center"><input type=checkbox name=' + x[0] + '_on' + (r.cfg[x[0]].on ? ' checked' : '') + '><span style="flex:1">' + x[1] + '<br><small class=muted>' + x[2] + '</small></span><select name=' + x[0] + '_hour style="width:auto;flex:none">' + hours(r.cfg[x[0]].hour) + '</select></label>').join('') +
        '<b>즉시 알림</b>' + NOTI.filter(x => !x[3]).map(x => '<label style="display:flex;gap:8px;align-items:center"><input type=checkbox name=' + x[0] + '_on' + (r.cfg[x[0]].on ? ' checked' : '') + '><span>' + x[1] + '</span></label>').join('') +
        '<small class=muted>푸시는 알림을 켠 회원에게만 가요. 유예·정지 회원은 정기 알림에서 빠지고, 홀딩·상담 회원은 과제 알림만 받아요.</small><button class=btn>설정 저장</button></form></details>';
    }
    W.notifySave = async e => {
      e.preventDefault(); const f = e.target.elements, cfg = {};
      NOTI.forEach(x => { cfg[x[0]] = { on: f[x[0] + '_on'].checked }; if (x[3]) cfg[x[0]].hour = Number(f[x[0] + '_hour'].value); });
      if (f.grace) cfg.grace = Number(f.grace.value);
      try { await teamOp({ op: 'tnotify', act: 'set', cfg }, '회원앱 운영 설정을 저장했어요'); } catch (er) { alert(errMsg(er)); }
    };
    /* ── [12-18 진우님] 내 계정 · 강사 설정 ──
       내 계정: 이름(모든 화면에 같은 이름) · 비밀번호 변경(현재/새/확인). 대표 강사 설정: 등록한 강사만 표(강사 구분 · 이름 · 상태) + ＋ 강사 추가.
       비밀번호는 서버에 해시로만 있어서 대표도 볼 수 없고, 대표는 '임시 비밀번호'로 초기화만 해요 → 그 강사는 다음 로그인 때 새 비밀번호로 바꿔요. */
    const PERR = { BAD_CUR: '현재 비밀번호가 맞지 않아요.', PASS_LEN: '비밀번호 길이를 확인해 주세요.', SAME_PASS: '지금 비밀번호와 다른 비밀번호로 정해 주세요.', PASS_TAKEN: '사용할 수 없는 비밀번호예요. 다른 비밀번호로 정해 주세요.', DUP_ALIAS: '이미 다른 강사가 쓰는 이름이에요.', BAD_ALIAS: '한글·영문·숫자 1~10자로 입력해 주세요.', FORBIDDEN: '대표만 할 수 있어요.', LOCKED: '여러 번 틀려서 잠시 막혔어요. 10분 뒤에 다시 해 주세요.', STOPPED: '중지된 강사는 먼저 다시 사용으로 바꿔 주세요.' };
    const perr = e => PERR[e && e.message] || errMsg(e);
    const minPass = () => T.role === 'admin' ? 8 : 6;
    const passFields = (cur) => (cur ? '<label>현재 비밀번호<input name=cur type=password autocomplete=current-password required></label>' : '') +
      '<label>새 비밀번호<input name=np type=password minlength=' + minPass() + ' maxlength=40 autocomplete=new-password required></label><label>새 비밀번호 확인<input name=np2 type=password minlength=' + minPass() + ' maxlength=40 autocomplete=new-password required></label><small>' + minPass() + '자 이상. 다른 강사와 같은 비밀번호는 쓸 수 없어요.</small>';
    async function changeMyPass(cur, np, np2) {
      if (np !== np2) throw new Error('새 비밀번호와 확인이 달라요.');
      if (np.length < minPass()) throw new Error('새 비밀번호는 ' + minPass() + '자 이상이에요.');
      await rpc({ op: 'tmypass', cur, newPass: np });
      T.pass = np; try { localStorage.setItem(PASS_KEY, np); } catch (e) { /* 무시 */ }
    }
    T.changeMyPass = changeMyPass;
    W.myAccount = () => {
      const k = T.codes.indexOf(T.slot), s = T.staff[k] || {};
      panel('내 계정', box('<div class=pad style="margin:0;padding:14px 0"><p class=muted style="margin:0">' + esc(T.role === 'admin' ? '대표' : s.defName || '') + (T.role === 'admin' ? '' : ' · 담당 회원 ' + staffIds().length + '명') + '</p></div>') +
        '<form onsubmit="saveAlias(event)"><label>이름<input maxlength=10 name=alias required value="' + esc(crew[k] || '') + '"></label><small>회원 목록·스케줄·수업일지·수강권·급여 정산·운동검사·회원앱 담당 코치에 이 이름이 보여요.</small><p id=aliasWarn class=warn></p><button class=btn>이름 저장</button></form>' +
        '<form onsubmit="saveMyPass(event)" style="margin-top:22px"><h3 style="margin:0">비밀번호 변경</h3>' + passFields(true) + '<p id=myPassWarn class=warn role=alert></p><button class=btn>비밀번호 변경</button></form>' +
        (T.role === 'admin' ? bt('강사 설정으로', 'settings()', 'back') : ''));
    };
    W.saveMyPass = async e => {
      e.preventDefault(); const f = e.target.elements, warn = $('#myPassWarn');
      try { await changeMyPass(f.cur.value, f.np.value, f.np2.value); toast('비밀번호를 바꿨어요'); sheet.close(); }
      catch (er) { warn.textContent = er.message && /[가-힣]/.test(er.message) ? er.message : perr(er); }
    };
    // 임시 비밀번호로 들어온 강사: 새 비밀번호를 정해야 앱을 쓸 수 있어요 (현재 비밀번호 = 방금 입력한 임시 비밀번호)
    T.forceChange = (msg) => {
      $('nav').hidden = true;
      $('header').innerHTML = '<span class=logo>BODY OFF GYM</span>';
      $('main').innerHTML = '<section class="box pad"><h1 style="margin-top:6px">비밀번호를 바꿔 주세요</h1><p class=muted>대표님이 정한 임시 비밀번호로 로그인했어요. 나만 아는 새 비밀번호로 바꾼 뒤 사용할 수 있어요.</p>' +
        '<form id=forcePass>' + passFields(false) + (msg ? '<p class=warn role=alert>' + esc(msg) + '</p>' : '<p class=warn role=alert></p>') + '<button class=btn>새 비밀번호로 시작</button></form>' + bt('로그아웃', 'TEAM.logout()', 'back') + '</section>';
      $('#forcePass').onsubmit = async ev => {
        ev.preventDefault(); const f = ev.target.elements, warn = ev.target.querySelector('.warn');
        try { await changeMyPass(T.pass, f.np.value, f.np2.value); toast('비밀번호를 바꿨어요'); T.enter(T.pass, true); }
        catch (er) { warn.textContent = er.message && /[가-힣]/.test(er.message) ? er.message : perr(er); }
      };
    };
    const ST = x => x.stopped ? ['중지', 'level3'] : !x.on || !x.hasPass ? ['비밀번호 미설정', 'level1'] : x.temp ? ['사용 중 · 임시 비밀번호', 'level2'] : ['사용 중', 'level2'];
    W.settings = async () => {
      if (!admin) return W.myAccount();
      panel('강사 설정', '<p class=muted>불러오는 중이에요…</p>');
      let sl = null; try { const r = await rpc({ op: 'tslots' }); sl = r.slots; T.slotList = sl; } catch (e) { sl = null; }
      if (!sheet.open) return;
      if (!sl) sl = T.slotList = T.staff.map((x, k) => ({ code: x.code, label: x.defName, name: x.alias, on: true, hasPass: true, stopped: x.stopped, members: ids.filter(i => own(i) === k).length, leads: 0 }));   // 예전 서버(강사 계정 관리 없음): 지금 목록으로
      const nT = sl.filter(x => x.code !== 'admin').length, grip = nT > 1 && T.slotOrdOk !== false;   // [12-22] 손잡이로 끌어 순서 바꾸기 (PC 와 같은 순서·스케줄도 같은 순서)
      const rows = sl.map((x, j) => { const [t, cls] = ST(x), k = T.codes.indexOf(x.code), h = grip && x.code !== 'admin' ? '<span class=slotH role=img aria-label="끌어서 순서 바꾸기" onclick="event.stopPropagation()"><svg viewBox="0 0 12 18"><circle cx=3 cy=3 r=1.6 /><circle cx=9 cy=3 r=1.6 /><circle cx=3 cy=9 r=1.6 /><circle cx=9 cy=9 r=1.6 /><circle cx=3 cy=15 r=1.6 /><circle cx=9 cy=15 r=1.6 /></svg></span>' : grip ? '<span class=slotSp></span>' : '';
        return '<tr' + (x.code === 'admin' ? '' : ' class=slotR data-code="' + esc(x.code) + '"') + ' onclick="' + (x.code === 'admin' ? 'myAccount()' : 'TEAM.slotTap(' + j + ')') + '" style="cursor:pointer"><td style="text-align:left;white-space:nowrap">' + h + esc(x.label) + '</td><td>' + (k >= 0 ? staffDot(k) : '') + '<b>' + esc(x.name) + '</b></td><td><span class="pill ' + cls + '">' + t + '</span></td></tr>'; }).join('');
      panel('강사 설정', '<table class=staffTable><tr><th style="text-align:left">강사 구분</th><th>이름</th><th>상태</th></tr>' + rows +
        '<tr onclick="addStaffForm()" style="cursor:pointer"><td style="text-align:left" colspan=3><b>＋ 강사 추가</b></td></tr></table>' +
        '<small>줄을 누르면 이름·비밀번호 초기화·급여 설정·상태를 관리해요. ' + (grip ? '왼쪽 손잡이를 끌면 순서가 바뀌어요(스케줄도 같은 순서). ' : '') + '대표도 강사의 비밀번호는 볼 수 없어요.</small>' +
        '<button type=button class="row accountMenuItem chipEntry" onclick="TEAM.chipD=null;TEAM.chipSet()"><b>수업형태 칩</b><span class=muted>정규·서비스·체험 칩 모양·색</span></button>' +
        fold('변경 이력', accounts.map(x => '<p>' + esc(x) + '</p>').join('') || empty) + '<div id=notifyBox></div>');
      notifyBox();
      sheet.insertAdjacentHTML('beforeend', '<details class=speedLog><summary>응답 속도 기록 (최근 ' + T.timings.length + '건)</summary>' + (T.timings.length ? table(['시각', '요청', '걸린 시간', '서버 처리'], T.timings.map(x => [x.at, esc(x.op), x.ms + 'ms' + (x.ok ? '' : ' · 실패' + (x.why ? ' (' + esc(x.why) + ')' : '')), x.server == null ? '–' : x.server + 'ms'])) : '<p class=muted>아직 기록이 없어요.</p>') + '</details>');
    };
    /* [12-22 진우님] 강사 설정 순서: 손잡이를 끌어 놓으면 바로 저장 (tslotOrder → 강사 번호가 새 순서, PC·모바일 스케줄·강사 칩 같은 순서). 손잡이 밖은 평소처럼 스크롤 */
    if (!document.getElementById('teamSlotOrd')) document.head.insertAdjacentHTML('beforeend', '<style id=teamSlotOrd>.slotH{display:inline-block;vertical-align:middle;margin:-12px 2px -12px -12px;padding:12px 8px 12px 12px;line-height:0;color:#a8a59c;touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;cursor:grab}.slotH svg{width:12px;height:18px}.slotH circle{fill:currentColor;stroke:none}.slotSp{display:inline-block;width:22px}tr.slotR.drag td{background:#fff6cf}</style>');
    let slotDrag = null, slotDropAt = 0;
    T.slotTap = j => { if (Date.now() - slotDropAt > 600) W.staffDetail(j); };   // 끌어 놓은 직후의 누름은 무시 (상세가 열리지 않게)
    const slotMove = () => {
      const g = slotDrag; if (!g || !g.row.isConnected) return;
      const r = g.row, mid = x => { const b = x.getBoundingClientRect(); return b.top + b.height / 2; }, ok = x => x && x.classList && x.classList.contains('slotR');
      let p; while (ok(p = r.previousElementSibling) && g.y < mid(p)) r.after(p);
      while (ok(p = r.nextElementSibling) && g.y > mid(p)) r.before(p);
    };
    const slotSave = async codes => {
      const cur = (T.slotList || []).filter(x => x.code !== 'admin').map(x => x.code);
      if (codes.join() === cur.join()) return W.settings();
      T.busy++;
      try {
        // 색을 아직 정하지 않은 강사는 순서대로 정해지는 색이라, 지금 보이는 색을 먼저 저장해서 순서를 바꿔도 색이 그대로예요
        for (let k = 0; k < T.staff.length; k++) { const st = T.staff[k]; if ((st.code === 'admin' || st.active !== false) && !staffPalette.some(p => p[1] === String(st.color || '').toLowerCase())) { try { await rpc({ op: 'tstaff', code: st.code, color: paint[k] }); } catch (e) { /* 순서는 그대로 바꿔요 */ } } }
        const r = await rpc({ op: 'tslotOrder', codes }); T.slotList = r.slots || T.slotList; toast('강사 순서를 바꿨어요. 스케줄도 이 순서로 보여요');
      } catch (e) { alert(e.message === 'CHANGED' ? '그 사이 강사 정보가 바뀌었어요. 새 목록에서 다시 해 주세요.' : e.message === 'BAD_OP' || e.message === 'FORBIDDEN' ? '이 서버에서는 순서를 바꿀 수 없어요.' : errMsg(e)); if (e.message === 'BAD_OP') T.slotOrdOk = false; }
      finally { T.busy--; }
      await reload(); if (sheet.open) W.settings();
    };
    document.addEventListener('pointerdown', e => {
      const h = e.target.closest && e.target.closest('.slotH'); if (!h || e.button > 0 || slotDrag) return;
      e.preventDefault(); const row = h.closest('.slotR'); if (!row) return; slotDrag = { row, id: e.pointerId, y: e.clientY }; row.classList.add('drag'); T.busy++;
    });
    document.addEventListener('pointermove', e => { if (slotDrag && e.pointerId === slotDrag.id) { slotDrag.y = e.clientY; slotMove(); } });
    const slotDrop = e => {
      if (!slotDrag || e.pointerId !== slotDrag.id) return;
      const g = slotDrag; slotDrag = null; T.busy--; g.row.classList.remove('drag'); slotDropAt = Date.now();
      if (e.type === 'pointercancel' || !g.row.isConnected) return W.settings();
      slotSave([...g.row.parentNode.querySelectorAll('.slotR')].map(x => x.dataset.code));
    };
    document.addEventListener('pointerup', slotDrop); document.addEventListener('pointercancel', slotDrop);
    W.staffDetail = j => {
      const x = (T.slotList || [])[j]; if (!admin || !x) return;
      const c = T.codes.indexOf(x.code), n = c >= 0 ? ids.filter(i => own(i) === c).length : x.members, [t, cls] = ST(x);
      panel(esc(x.label) + ' · ' + esc(x.name), box('<div class=pad style="margin:0;padding:12px 0">' + row((c >= 0 ? staffDot(c) : '') + '<b>' + esc(x.name) + '</b>', '<span class="pill ' + cls + '">' + t + '</span>') + '<p class=muted style="margin:6px 0 0">담당 회원 ' + n + '명' + (x.leads ? ' · 상담 ' + x.leads + '명' : '') + '</p></div>') +
        (x.stopped ? '' : '<form onsubmit="staffRename(event,' + j + ')"><label>이름<input name=alias maxlength=10 required value="' + esc(x.name === x.label ? '' : x.name) + '" placeholder="예: 김민지"></label><p id=renameWarn class=warn></p><button class=btn>이름 저장</button></form>') +
        '<form onsubmit="staffResetPass(event,' + j + ')" style="margin-top:22px"><h3 style="margin:0">' + (x.hasPass ? '비밀번호 초기화' : '임시 비밀번호 설정') + '</h3><p class=muted style="margin:4px 0">' + (x.hasPass ? '비밀번호를 잊었을 때 임시 비밀번호로 바꿔요. 지금 비밀번호는 대표도 볼 수 없어요.' : '임시 비밀번호를 정하면 바로 로그인할 수 있어요.') + ' 강사는 첫 로그인 때 새 비밀번호로 바꿔요.</p>' +
        '<label>임시 비밀번호<input name=pw type=text minlength=6 maxlength=40 autocomplete=off required placeholder="6자 이상"></label><p id=resetWarn class=warn></p><button class=btn>' + (x.hasPass ? '임시 비밀번호로 초기화' : '임시 비밀번호 설정') + '</button></form>' +
        (c >= 0 && !x.stopped ? '<div class=pair style="margin-top:18px">' + bt('급여 설정', 'payrollSettings(' + c + ',true)', 'mini hot') + bt('화면 보기', 'preview(' + c + ')', 'mini') + '</div>' : '') +
        (c >= 0 ? '<div class=pair style="margin-top:8px">' + (x.stopped ? bt('다시 사용', 'staffResume(' + j + ')', 'mini hot') : bt('권한 중지', 'stopPanel(' + c + ')', 'mini level0')) + (n ? bt(x.stopped ? '보류 회원 이관' : '회원 일괄 이관', (x.stopped ? 'stopPanel(' : 'bulkTransferPanel(') + c + ')', 'mini') : '') + '</div>' : '') +
        (x.stopped ? '<small>다시 사용 = 같은 강사가 돌아올 때예요 (기록·급여가 이어져요). 새로 온 강사는 ＋ 강사 추가로 등록해 주세요.</small>' : '') +
        bt('강사 설정으로', 'settings()', 'back'));
    };
    W.staffRename = async (e, j) => {
      e.preventDefault(); const x = T.slotList[j], v = e.target.elements.alias.value.trim();
      try { await teamOp({ op: 'tstaff', code: x.code, alias: v }, '이름을 바꿨어요'); accounts.unshift(x.label + ' · ' + x.name + ' → ' + v); await reload(); W.settings(); } catch (er) { $('#renameWarn').textContent = perr(er); }
    };
    W.staffResetPass = async (e, j) => {
      e.preventDefault(); const x = T.slotList[j], pw = e.target.elements.pw.value;
      if (!confirm(x.name + ' 강사의 비밀번호를 임시 비밀번호로 바꿀까요? 지금 로그인된 기기는 로그아웃돼요.')) return;
      try { await teamOp({ op: 'tslotPass', code: x.code, newPass: pw }, '임시 비밀번호를 정했어요. 강사에게 직접 알려 주세요.'); await reload(); W.settings(); } catch (er) { $('#resetWarn').textContent = perr(er); }
    };
    W.staffResume = async j => {
      const x = T.slotList[j]; if (!confirm(x.name + ' 강사를 다시 사용할까요? 같은 강사로 기록·급여가 이어져요.')) return;
      try { await teamOp({ op: 'tresume', code: x.code }, '다시 사용으로 바꿨어요'); await reload(); W.settings(); } catch (er) { alert(perr(er)); }
    };
    W.addStaffForm = () => {
      if (!admin) return;
      const nos = (T.slotList || []).map(x => Number((/^강사 (\d+)$/.exec(x.label) || [])[1]) || 0), next = Math.max(0, ...nos) + 1;
      panel('강사 추가', '<form onsubmit="addStaff(event)"><p class=muted style="margin:0">강사 ' + next + '(으)로 등록돼요. 화면에는 아래 이름이 보여요.</p><label>이름<input name=alias maxlength=10 required placeholder="예: 김민지"></label>' +
        '<label>임시 비밀번호<input name=pw type=text minlength=6 maxlength=40 autocomplete=off required placeholder="6자 이상"></label><small>강사에게 직접 알려 주세요. 첫 로그인 때 강사가 새 비밀번호로 바꿔요.</small><p id=newStaffWarning class=warn role=alert></p><button class=btn>강사 추가</button></form>' + bt('강사 설정으로', 'settings()', 'back'));
    };
    W.addStaff = async e => {
      e.preventDefault(); const f = e.target.elements;
      try { const r = await teamOp({ op: 'tslotAdd', name: f.alias.value.trim(), newPass: f.pw.value }, '강사를 추가했어요'); accounts.unshift((r.label || '') + ' · ' + f.alias.value.trim() + ' 추가'); await reload(); W.settings(); }
      catch (er) { $('#newStaffWarning').textContent = perr(er); }
    };
    W.slotPassSave = () => W.settings();
    W.grantDemo = () => W.settings();
    W.staffCaption = c => c === -1 ? '전체 회원' : c === T.adminIdx ? '대표 직속' : !live[c] ? crew[c] + ' · 중지' : crew[c];   // [12-18] '강사 2 · 민지' 대신 등록한 이름만
    // 수강권: 차감 규칙은 서버 TeamApp lessonDebit_·passUsage_ 와 같아요. 이관 수강권은 기준일 이후 일지 + 이관 전 사용 횟수(used0)
    W.usage = (i, pass, omit) => {
      const from = pass.from || pass.start, u0 = pass.used0 || { regular: 0, service: 0 };
      const records = data[i].l.filter(log => log !== omit && log.d >= pass.start && log.d >= from && log.d <= pass.end && (!pass.stop || log.d <= pass.stop.date));
      const used = records.filter(debit), sv = used.filter(log => log.kind === '서비스').length;
      const service = sv + u0.service, regular = used.length - sv + u0.regular;
      const local = { records, service, regular, used: regular + service, left: pass.regular + pass.service - regular - service };
      if (!omit && pass.usage) Object.assign(local, { service: pass.usage.service, regular: pass.usage.regular, used: pass.usage.used, left: pass.usage.left });   // 표시 값은 서버 계산(TeamApp passUsage_). 화면 계산은 저장 전 미리보기용
      return local;
    };
    const METHODS = ['현금', '카드', '계좌이체'];
    const payText = p => (p.payments && p.payments.length ? p.payments.map(x => x.method + ' ' + won(x.amount)).join(' + ') : (p.method || '수단 미기록'));
    const ACT = { add: '신규 등록', migrate: '기존 수강권 이관', hold: '홀딩', unhold: '홀딩 해제', pay: '결제금액 수정', close: '새 수강권으로 종료' };
    const whoName = (slot) => { const k = T.codes.indexOf(slot); return k < 0 ? slot : (slot === 'admin' ? '대표' : crew[k]); };
    const origPassCard = W.passCard;
    W.passCard = i => {
      let h = origPassCard(i); const p = passOn(i) || (passes.get(i) || []).at(-1); if (!p) return canPass(i, 'new') ? h : h.replace(/<button[^>]*passForm\([^<]*<\/button>/g, '');
      if (!canPass(i, 'new')) h = h.replace(/<button[^>]*passForm\([^<]*<\/button>/g, '');
      if (!canPass(i, 'hold')) h = h.replace(/<button[^>]*passHold\([^<]*<\/button>/g, '');
      if (p.type === 'migrate') h = h.replace('</small></summary>', ' · 기존 수강권 이관 (기준일 ' + p.from + ', 이관 전 사용 ' + (p.used0.regular + p.used0.service) + '회 · 매출 제외)</small></summary>');
      // 결제금액: 금액(굵게)과 결제수단(작은 회색, 복합결제는 수단별 한 줄)을 두 줄로 · 오른쪽 정렬 · 금액은 줄바꿈 없이
      const pays = p.payments && p.payments.length ? p.payments.map(x => '<small><span>' + esc(x.method) + '</span> <span class=num>' + won(x.amount) + '</span></small>').join('') : '<small>' + esc(p.method || '수단 미기록') + '</small>';
      h = h.replace(row('결제금액', won(p.cost) + ' · ' + esc(p.method || '수단 미기록')), '<div class="line payRow"><b class=grow>결제금액</b><div class=payAmt><strong class=num>' + won(p.cost) + '</strong>' + (p.payments && p.payments.length > 1 ? pays : pays.replace(/ <span class=num>[^<]*<\/span>/, '')) + '</div></div>');
      const extra = (admin ? bt('결제금액 수정', 'payEdit(' + i + ')') : '') + bt('변경 이력', 'passLog(' + i + ')');
      return h.replace('<div class="line passActions">', '<div class="line passActions">' + extra);
    };
    W.passLog = i => {
      const list = (passes.get(i) || []).slice().reverse();
      panel('수강권 변경 이력', list.map(p => box('<b>' + p.start + ' ~ ' + p.end + (p.type === 'migrate' ? ' · 이관' : '') + '</b>' + (p.log || []).slice().reverse().map(l => '<p><small>' + esc(String(l.at || '').slice(0, 16).replace('T', ' ')) + ' · ' + esc(whoName(l.by)) + '</small><br>' + esc(ACT[l.act] || l.act) + (l.cost ? ' · ' + won(l.cost[0]) + ' → ' + won(l.cost[1]) : '') + (l.end ? ' · 만료 ' + l.end[0] + ' → ' + l.end[1] : '') + (l.reason ? ' · ' + esc(l.reason) : '') + '</p>').join(''))).join('') || '<p>기록이 없어요.</p>');
    };
    // 결제수단: 선택형 박스 + 금액, 수단 추가 버튼(복합결제), 합계 = 결제금액
    function payRow(k, m, amt) {
      return '<div class=payRow data-k=' + k + '><fieldset class=payChoices><legend>결제수단 ' + (k + 1) + '</legend>' + METHODS.map(x => '<label><input type=radio name="pm' + k + '" value="' + x + '" ' + (x === m ? 'checked' : '') + '><span>' + x + '</span></label>').join('') + '</fieldset><label>금액 (원)<input name="pa' + k + '" type=number min=0 inputmode=numeric value="' + (amt == null ? '' : amt) + '"></label>' + (k ? bt('삭제', 'payRemove(this)', 'mini') : '') + '</div>';
    }
    function payBlock(list) { return '<div id=payRows>' + (list && list.length ? list : [{}]).map((x, k) => payRow(k, x.method, x.amount)).join('') + '</div>' + bt('＋ 결제수단 추가', 'payAdd()', 'mini') + '<p id=paySum class=muted aria-live=polite></p>'; }
    // [12-22 진우님] 결제금액을 넣고 결제수단을 고르면 그 줄 금액을 자동으로 채워요(결제금액 − 다른 줄 합계). 이미 적은 금액은 그대로, 채운 뒤 고칠 수 있어요
    if (!T.payAuto) { T.payAuto = true; document.addEventListener('change', e => {
      const t = e.target; if (!t || t.type !== 'radio' || !/^pm\d+$/.test(t.name || '')) return;
      const form = t.form, k = t.name.slice(2), inp = form && form.elements['pa' + k], cost = form && form.elements.cost ? +form.elements.cost.value || 0 : 0;
      if (!inp || inp.value !== '' || !(cost > 0)) return;
      const rest = payRest(form, k);
      if (rest > 0) { inp.value = rest; inp.dataset.auto = '1'; paySum(form); }
    });
    // 자동으로 채운 칸은 결제금액을 바꾸거나 줄을 지우면 다시 맞추고, 직접 고친 칸은 그대로 둬요
    document.addEventListener('input', e => { const t = e.target; if (!t || !t.form) return; if (/^pa\d+$/.test(t.name || '')) delete t.dataset.auto; else if (t.name === 'cost') payRefill(t.form); }); }
    function payRest(form, k) { return (+form.elements.cost.value || 0) - [...form.querySelectorAll('.payRow')].filter(r => r.dataset.k !== k).reduce((a, r) => a + (+(form.elements['pa' + r.dataset.k] || {}).value || 0), 0); }
    function payRefill(form) { if (!form || !form.elements.cost) return; [...form.querySelectorAll('.payRow')].forEach(r => { const inp = form.elements['pa' + r.dataset.k]; if (inp && inp.dataset.auto) { const v = payRest(form, r.dataset.k); inp.value = v > 0 ? v : ''; } }); paySum(form); }
    W.payAdd = () => { const box = $('#payRows'), k = box.children.length ? Math.max(...[...box.children].map(r => +r.dataset.k)) + 1 : 0; box.insertAdjacentHTML('beforeend', payRow(k)); paySum(box.closest('form')); };
    W.payRemove = b => { const f = b.closest('form'); b.closest('.payRow').remove(); payRefill(f); };
    function readPays(form) { return [...form.querySelectorAll('.payRow')].map(r => { const k = r.dataset.k, m = (form.querySelector('[name="pm' + k + '"]:checked') || {}).value || '', v = form.elements['pa' + k].value; return { method: m, amount: v === '' ? 0 : +v }; }).filter(x => x.method || x.amount); }
    function paySum(form) {
      const el = form.querySelector('#paySum'); if (!el) return;
      const ps = readPays(form), sum = ps.reduce((a, x) => a + x.amount, 0), cost = +form.elements.cost.value || 0;
      el.textContent = ps.length ? '결제수단 합계 ' + won(sum) + (sum === cost ? ' · 결제금액과 같아요' : ' · 결제금액과 ' + won(Math.abs(cost - sum)) + ' 차이') : '';
      el.className = ps.length && sum !== cost ? 'warn' : 'muted';
    }
    function checkPays(form, required) {
      const ps = readPays(form), cost = +form.elements.cost.value;
      if (!ps.length) return required ? (alert('결제수단을 선택해 주세요.'), null) : [];
      if (ps.some(x => !METHODS.includes(x.method) || !(x.amount > 0))) return alert('결제수단마다 수단과 금액을 입력해 주세요.'), null;
      if (ps.reduce((a, x) => a + x.amount, 0) !== cost) return alert('결제수단별 금액의 합계가 결제금액과 같아야 해요.'), null;
      return ps;
    }
    W.passForm = (i, fromInfo) => {
      const p = people[i]; if (!p) return;
      // [12-22 진우님] 수강권 등록 칸 줄 맞춤: 고르는 칸 이름도 다른 칸 이름과 같은 글자·간격, 두 줄이 돼도 버튼 높이 같게, 숫자칸 화살표 없앰
      if (!document.getElementById('passFormCss')) document.head.insertAdjacentHTML('beforeend', '<style id=passFormCss>' +
        '#sheet .passF fieldset.payChoices{margin:12px 0 4px;align-items:stretch}#sheet .passF .payChoices legend{font-size:14px;font-weight:600;color:#595853;margin:0 0 6px}' +
        '#sheet .passF .payChoices label{display:flex;margin:0}#sheet .passF .payChoices span{flex:1;display:flex;align-items:center;justify-content:center;min-height:46px;box-sizing:border-box;padding:8px 6px;line-height:1.3;word-break:keep-all}' +
        '#sheet .passF input[type=number]::-webkit-inner-spin-button,#sheet .passF input[type=number]::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}#sheet .passF input[type=number]{-moz-appearance:textfield}' +
        '#sheet .passF .flagL{display:flex;align-items:center;gap:8px;flex-wrap:wrap}#sheet .passF .flagL b{font-weight:600;white-space:nowrap}#sheet .passF .flagL input{margin:0}#sheet .passF .flagL small{font-weight:400}</style>');
      if (p.prospect) return convertForm(i);
      if (!canPass(i, 'new')) return alert('본인 담당 회원만 수강권을 등록할 수 있어요.');
      const hasOpen = (passes.get(i) || []).some(x => ['이용 중', '홀딩 중', '예정'].includes(x.state) && x.usage && x.usage.left > 0);
      const f = (label, name, value, type = 'number', extra = '') => '<label>' + label + '<input name=' + name + ' type=' + type + ' value="' + value + '" required ' + (type === 'number' ? 'min=0 inputmode=numeric' : '') + ' ' + extra + '></label>';
      panel('수강권 등록', '<form class=passF onsubmit="event.preventDefault();registerPass(' + i + ',this,' + !!fromInfo + ')"><p>' + esc(names[i]) + ' · 1:1 퍼스널 트레이닝</p>' +
        (canPass(i, 'migrate') ? '<fieldset class=payChoices><legend>등록 방식</legend><label><input type=radio name=type value=new checked><span>신규 결제</span></label><label><input type=radio name=type value=migrate><span>기존 수강권 이관</span></label></fieldset>' : '<input type=hidden name=type value=new>') +
        '<p id=passTypeNote class=muted>결제일 기준으로 매출에 반영되고, 시작일부터 수업일지로 자동 차감돼요.' + (admin ? '' : ' 등록하면 대표에게 바로 알림이 가요.') + '</p>' +
        '<div class=pair>' + f('최초 유료 횟수', 'regular', 20, 'number', 'min=1') + f('서비스 횟수', 'service', 0) + '</div>' +
        f('결제금액 (원)', 'cost', '') + '<div id=payWrap>' + payBlock() + '</div>' + f('결제일', 'paid', D, 'date', 'max="' + D + '"') +
        '<fieldset class=payChoices name=modeBox><legend>이용 시작</legend><label><input type=radio name=startMode value=after ' + (hasOpen ? 'checked' : '') + '><span>소진 후 자동</span></label><label><input type=radio name=startMode value=date ' + (hasOpen ? '' : 'checked') + '><span>지정한 날짜부터</span></label></fieldset>' +
        '<div id=afterBox>' + f('이용기간 (일)', 'days', pdDaysM(20), 'number', 'min=1 max=1000') + pdBtns() + '<small>실제 첫 차감 수업 날짜부터 이용기간이 시작돼요. 그 전에는 유효기간이 줄지 않아요.</small></div>' +
        '<div class=pair id=dateBox>' + f('시작일 (이용기간)', 'start', D, 'date', 'max="' + add(D, 366) + '"') + f('만료일 (유효기간)', 'end', add(D, pdDaysM(20) - 1), 'date', 'min="' + D + '"') + '</div><div id=dateDur>' + pdBtns() + '<small>만료일 = 시작일부터 고른 일수(시작일 포함)</small></div>' +
        '<fieldset name=mig hidden disabled><legend>이관 정보</legend>' + f('이관 기준일', 'from', D, 'date', 'max="' + D + '"') + '<div class=pair>' + f('남은 유료 횟수', 'leftRegular', '') + f('남은 서비스 횟수', 'leftService', 0) + '</div><small>기준일 수업을 차감하기 전 기준으로 입력해 주세요. 기준일 당일 수업부터 차감·급여 집계되고, 그 전 일지는 과거 기록으로만 남아요. 이관 결제금액은 매출에 들어가지 않고, 결제금액 ÷ 최초 유료 횟수가 급여 회당 기준이 돼요. 결제수단은 아는 경우에만 입력해 주세요.</small><p id=migUsed aria-live=polite></p></fieldset>' +
        flagRow(null) + '<p class=muted><small>결제 건마다 따로 등록돼요. 기존 수강권 횟수에 합치지 않고, 기존 수강권은 그대로 이어서 써요.</small></p><button class=btn>등록</button></form>' + (fromInfo ? bt('회원 정보로 돌아가기', 'info(' + i + ')', 'btn') : ''));
      const form = sheet.querySelector('form'); form.dataset.i = i;
      form.addEventListener('input', e => { pdInput(form, e.target); passTypeChange(form); }); form.addEventListener('change', () => passTypeChange(form)); passTypeChange(form); pdMark(form);
    };
    /* [12-22 진우님] 이용기간 버튼 = PC 설정의 '수강권 유효기간 기준'(settings/passdays) 일수. 횟수를 바꾸면 그 횟수의 기준 일수로 맞추고(버튼·일수·만료일을 직접 고치면 그대로 둠), 지정한 날짜부터 시작일 때도 같은 버튼으로 만료일을 정해요. */
    const PD_DEF = [{ n: 8, days: 60 }, { n: 10, days: 60 }, { n: 16, days: 90 }, { n: 20, days: 90 }, { n: 24, days: 120 }, { n: 30, days: 150 }];
    function pdRows() { const st = (T.lastAll && T.lastAll.data && T.lastAll.data.settings) || [], r = st.find(x => x && x._id === 'passdays'), out = [], seen = {};
      ((r && Array.isArray(r.rows)) ? r.rows : []).forEach(x => { const n = Math.round(+(x && x.n)), d = Math.round(+(x && x.days)); if (n >= 1 && n <= 1000 && d >= 1 && d <= 1000 && !seen[n]) { seen[n] = 1; out.push({ n, days: d }); } });
      return out.length ? out.sort((a, b) => a.n - b.n) : PD_DEF; }
    function pdDaysM(n) { n = +n; const R = pdRows(), eq = R.find(x => x.n === n); if (eq) return eq.days; const lo = R.filter(x => x.n < n); return (lo.length ? lo[lo.length - 1] : R[0]).days; }
    function pdBtns() { const R = pdRows(), ds = [...new Set(R.map(x => x.days))].sort((a, b) => a - b);
      return '<div class="line pdLine">' + ds.map(d => '<button type=button class="mini pdB" data-d=' + d + ' onclick="passDays(this,' + d + ')" title="' + R.filter(x => x.days === d).map(x => x.n + '회').join('·') + ' 기준">' + d + '일</button>').join('') + '</div>'; }
    function pdNow(f) { const after = !f.elements.days.disabled; if (after) return +f.elements.days.value; const s0 = f.elements.start.value, e0 = f.elements.end.value; return s0 && e0 ? Math.round((new Date(e0) - new Date(s0)) / 864e5) + 1 : 0; }
    function pdMark(f) { const n = pdNow(f); f.querySelectorAll('.pdB').forEach(b => b.classList.toggle('hot', +b.dataset.d === n)); }
    function pdSet(f, n) { f.elements.days.value = n; if (f.elements.start.value) f.elements.end.value = add(f.elements.start.value, n - 1); pdMark(f); }
    function pdInput(f, t) { if (!t || !t.name) return; if (t.name === 'regular') { if (!f.dataset.durLock && +t.value >= 1) pdSet(f, pdDaysM(t.value)); }
      else if (t.name === 'days' || t.name === 'end') { f.dataset.durLock = 1; pdMark(f); } else if (t.name === 'start') { const n = +f.elements.days.value; if (n >= 1 && t.value) f.elements.end.value = add(t.value, n - 1); pdMark(f); } }
    W.passDays = (b, n) => { const f = b.closest('form'); f.dataset.durLock = 1; pdSet(f, n); };
    W.passTypeChange = form => {
      const mig = form.elements.type.value === 'migrate', fs = form.querySelector('[name=mig]');
      fs.hidden = fs.disabled = !mig; paySum(form);
      const after = !mig && (form.querySelector('[name=startMode]:checked') || {}).value === 'after', mb = form.querySelector('[name=modeBox]');
      if (mb) mb.hidden = mb.disabled = mig;
      const ab = form.querySelector('#afterBox'), db = form.querySelector('#dateBox');
      if (ab) { ab.hidden = !after; ab.style.display = after ? '' : 'none'; ab.querySelectorAll('input').forEach(x => { x.disabled = !after; }); }
      const dd = form.querySelector('#dateDur'); if (dd) dd.style.display = after ? 'none' : ''; pdMark(form);
      if (db) { db.hidden = after; db.style.display = after ? 'none' : ''; db.querySelectorAll('input').forEach(x => { x.disabled = after; }); if (!mig) { form.elements.start.max = add(D, 366); } else form.elements.start.max = D; }
      $('#passTypeNote').textContent = mig ? '기존에 결제한 수강권을 옮겨요. 매출에 넣지 않아요.' + (admin ? '' : ' 등록하면 대표에게 바로 알림이 가요.') : '결제일 기준으로 매출에 반영되고, 시작일부터 수업일지로 자동 차감돼요.' + (admin ? '' : ' 등록하면 대표에게 바로 알림이 가요.');
      if (!mig) return;
      const i = +form.dataset.i, r = +form.elements.regular.value, s2 = +form.elements.service.value, lr = form.elements.leftRegular.value, ls = form.elements.leftService.value, from = form.elements.from.value, end = form.elements.end.value;
      if (lr === '') { $('#migUsed').textContent = ''; return; }
      const logs = data[i].l.filter(o => o.d >= from && o.d <= end && debit(o)), sv = logs.filter(o => o.kind === '서비스').length;   // 기준일부터 이미 쓴 일지 = 차감 예정 (한 번만)
      $('#migUsed').innerHTML = '기존 사용 횟수 · 유료 ' + (r - lr) + '회 · 서비스 ' + (s2 - ls) + '회' + (logs.length ? '<br><b>기준일부터 이미 작성된 수업일지 ' + logs.length + '건이 차감될 예정이에요.</b> 등록 후 잔여 유료 ' + (lr - (logs.length - sv)) + '회 · 서비스 ' + (ls - sv) + '회 (일지마다 한 번만 차감돼요)' : '<br>기준일부터 작성된 수업일지가 없어요.');
    };
    W.registerPass = async (i, form, fromInfo) => {
      const f = Object.fromEntries(new FormData(form)), mig = f.type === 'migrate';
      const ps = checkPays(form, !mig && +f.cost > 0); if (!ps) return;
      const d = { type: mig ? 'migrate' : 'new', regular: +f.regular, service: +f.service, cost: +f.cost, payments: ps, paid: f.paid, start: f.start, end: f.end };
      if (!mig && f.startMode === 'after') { Object.assign(d, { startMode: 'after', days: +f.days, start: '', end: '' }); if (!(d.days >= 1)) return alert('이용기간(일)을 입력해 주세요.'); }
      else if (!mig) { d.startMode = 'date'; if (!f.start || !f.end || f.end < f.start || f.end < D) return alert('시작일과 만료일을 확인해 주세요. (만료일은 오늘 이후)'); }
      if (f.payFlag) d.payFlag = { on: true, memo: String(f.payFlagMemo || '').trim() };
      if (mig) { Object.assign(d, { from: f.from, leftRegular: +f.leftRegular, leftService: +f.leftService }); if (d.leftRegular > d.regular || d.leftService > d.service) return alert('남은 횟수가 최초 횟수보다 많아요.'); if (f.from < f.start || f.from > f.end) return alert('이관 기준일은 이용기간 안이어야 해요.'); }
      T.passTried = cidOf(i);   // [12-22] passAfter: 등록을 눌렀으면 '미등록' 안내를 띄우지 않아요
      try { await teamOp({ op: 'tpass', act: 'add', clientId: cidOf(i), data: d, reqId: T.passReq = T.passReq || newId() }, mig ? '기존 수강권을 이관했어요' : '수강권을 등록했어요'); T.passReq = null; await reload(); fromInfo ? info(i) : sheet.close(); }
      catch (e) { if (e.message !== 'NO_SERVER') T.passReq = null; alert(errMsg(e)); }
    };
    // [12-18] 정산 예외 체크·메모 (등록·결제 수정), 수강권 단가/비율 오버라이드 (결제 수정 안쪽, 대표만)
    const flagRow = p => { const on = !!(p && p.payFlag && p.payFlag.on); return '<label class=flagL style="display:flex;align-items:center;gap:6px"><input type=checkbox name=payFlag style="width:auto"' + (on ? ' checked' : '') + '><b>정산 예외</b><small class=muted>(급여 정산에 확인필요로 보여요, 계산은 그대로)</small></label><input name=payFlagMemo maxlength=100 placeholder="' + (admin ? '예외 사유 (선택)' : '대표에게 남길 사유 (저장 뒤엔 대표만 봐요)') + '" value="' + esc(on ? p.payFlag.memo || '' : '') + '">'; };
    const ovLast = p => { const h = Array.isArray(p && p.payOv) ? p.payOv : [], x = h[h.length - 1]; return x && x.value != null ? x : null; };
    const ovBlock = p => { const x = ovLast(p), open = x || (p.payFlag && p.payFlag.on); return '<details' + (open ? ' open' : '') + '><summary class=muted>정산 예외 · 수강권 단가/비율 (선택)</summary>' + flagRow(p)
      + '<div class=pair><label>이 수강권만 다르게 정산<input name=ovVal type=number min=0 step=any inputmode=decimal placeholder="비우면 기존 계산" value="' + (x ? x.value : '') + '"></label><label>단위<select name=ovKind><option value=pct' + (x && x.kind === 'unit' ? '' : ' selected') + '>비율 (%)</option><option value=unit' + (x && x.kind === 'unit' ? ' selected' : '') + '>회당 기준 (원)</option></select></label></div>'
      + '<small>비율 = 횟수별 규칙 대신 이 비율 · 회당 기준 = 결제금액 ÷ 정규 횟수 대신 이 금액. 확정·지급·마감된 달은 바뀌지 않고 그 다음 미확정 달 수업부터 적용돼요.' + (x ? ' <b>지금: ' + (x.kind === 'pct' ? x.value + '%' : won(x.value)) + ' · ' + esc(x.from) + ' 수업부터</b>' : '') + '</small></details>'; };
    W.payEdit = i => {
      const p = passOn(i) || (passes.get(i) || []).at(-1); if (!admin || !p) return;
      panel('결제금액 수정', '<form onsubmit="event.preventDefault();savePayEdit(' + i + ',this)"><p>' + esc(names[i]) + ' · ' + p.start + ' ~ ' + p.end + (p.type === 'migrate' ? ' · 이관(매출 제외)' : '') + '</p><label>결제금액 (원)<input name=cost type=number min=0 required value="' + p.cost + '"></label>' + payBlock(p.payments) + '<label>결제일<input name=paid type=date required max="' + D + '" value="' + p.paid + '"></label><label>수정 사유<input name=reason required maxlength=200></label>' + ovBlock(p) + '<small>변경 전후 금액과 처리자·시각이 이력에 남아요.</small><button class=btn>저장</button></form>');
      const form = sheet.querySelector('form'); form.addEventListener('input', () => paySum(form)); form.addEventListener('change', () => paySum(form)); paySum(form);
    };
    W.savePayEdit = async (i, form) => {
      const p = passOn(i) || (passes.get(i) || []).at(-1), f = Object.fromEntries(new FormData(form));
      const ps = checkPays(form, p.type === 'new' && +f.cost > 0); if (!ps) return;
      const ovS = String(f.ovVal || '').trim(); if (ovS !== '' && !(+ovS >= 0 && (f.ovKind === 'unit' ? Number.isInteger(+ovS) : +ovS <= 100))) return alert(f.ovKind === 'unit' ? '회당 기준은 0원 이상 정수로 적어 주세요.' : '비율은 0~100% 로 적어 주세요.');
      try { await teamOp({ op: 'tpass', act: 'pay', clientId: cidOf(i), id: p._id, cost: +f.cost, payments: ps, paid: f.paid, reason: f.reason.trim(), payFlag: { on: !!f.payFlag, memo: String(f.payFlagMemo || '').trim() }, payOv: ovS === '' ? null : { kind: f.ovKind === 'unit' ? 'unit' : 'pct', value: +ovS } }, '결제 정보를 수정했어요'); sheet.close(); await reload(); } catch (e) { alert(errMsg(e)); }
    };
    const origPassHold = W.passHold;
    W.passHold = i => {
      if (!canPass(i, 'hold')) return;
      const p = passOn(i); if (!p) return;
      if (passHeld(p)) { if (confirm('오늘부터 홀딩을 해제할까요? 사용하지 않은 홀딩 일수만큼 만료일이 앞당겨져요.')) teamOp({ op: 'tpass', act: 'unhold', clientId: cidOf(i), id: p._id }, '홀딩을 해제했어요').then(reload, e => alert(errMsg(e))); return; }
      origPassHold(i);
    };
    passUi();
    W.applyPassHold = async (i, date, reason) => {
      const p = passOn(i); if (!p || date < D || !String(reason || '').trim()) return alert('기간과 홀딩 사유를 확인해 주세요.');
      try { await teamOp({ op: 'tpass', act: 'hold', clientId: cidOf(i), id: p._id, until: date, reason: reason.trim() }, '홀딩을 적용했어요'); sheet.close(); await reload(); } catch (e) { alert(errMsg(e)); }
    };
    // 대표 알림: 강사가 등록한 수강권 등은 새 알림, 확인하면 서버에 표시
    W.unreadManagerNotices = () => admin ? managerNotices.filter(n => !n.read).length : 0;
    W.readManagerNotice = j => { const n = managerNotices[j]; if (!admin || !n) return; n.read = true; draw(); alertBox(); if (n.id) teamOp({ op: 'tread', ids: [n.id] }).catch(() => {}); };
    // 상담 회원
    W.saveLead = async (form, i) => {
      const f = Object.fromEntries(new FormData(form));
      if (!String(f.body || '').trim() || i < 0 && !String(f.full || '').trim()) return alert('이름과 상담 내용을 확인해 주세요.');
      if (f.date > T.today) return alert(ERR.BAD_LEAD_DATE);   // [12-22] 상담일 = 오늘까지, 앞으로의 날짜는 체험 예약 날짜
      const on = f.stage === '체험 PT 예정', td = on && /^\d{4}-\d{2}-\d{2}$/.test(f.trialDate || '') ? f.trialDate : '';
      const bookT = on && /^\d{2}:\d{2}$/.test(f.time || '') ? f.time : '';
      if (bookT && !td) return alert(ERR.NEED_TRIAL_DATE);
      if (bookT && T.isPast && T.isPast(td, bookT) && !T.pastAsk(1, '등록: 체험 ' + td + ' ' + bookT)) return;   // 지난 시간대도 확인만
      const p = people[i], req = { op: 'tlead', id: p && p.leadId || undefined, name: i < 0 ? f.full.trim() : undefined, entry: { date: f.date, stage: f.stage, body: f.body.trim(), trialDate: td || undefined }, reqId: newId() };
      if (i < 0 && admin && f.coach != null) req.owner = T.codes[Number(f.coach)];
      if (bookT) req.book = { time: bookT, len: 50 };   // [12-22] 상담 저장 + 체험 예약 같이 (겹치면 둘 다 저장 안 함)
      try { await teamOp(req, bookT ? '상담 기록을 저장하고 체험 예약을 잡았어요' : '상담 기록을 저장했어요'); sheet.close(); await reload(); }
      catch (e) { alert(e.message === 'BOOK_CONFLICT' ? '그 시간엔 체험 예약을 잡을 수 없어요 (' + ((e.r && e.r.why) || '다른 일정과 겹쳐요') + '). 상담 기록도 저장하지 않았어요. 시간을 바꿔 주세요.' : errMsg(e)); }
    };
    W.convertForm = i => {
      const p = people[i]; if (!p || !p.prospect) return;
      panel(esc(p.name) + ' · 수강 회원 전환', '<form onsubmit="event.preventDefault();doConvert(' + i + ',this)"><label>담당 강사<select name=coach required>' + crew.map((n, c) => live[c] ? '<option value="' + c + '" ' + (c === p.coach ? 'selected' : '') + '>' + esc(staffCaption(c)) + '</option>' : '').join('') + '</select></label><p>상담 기록은 전환 뒤에도 회원 정보에서 볼 수 있어요. 수강권 등록은 다음 단계에서 연결해요.</p><button class=btn>수강 회원으로 전환</button></form>');
    };
    W.doConvert = async (i, form, force) => {
      const p = people[i], c = Number(new FormData(form).get('coach'));
      try {
        const r = await T.rpc({ op: 'tconvert', id: p.leadId, owner: T.codes[c], force: !!force }).catch(e => e.r || Promise.reject(e));
        if (r && r.error === 'DUP_NAME') { if (confirm('같은 이름의 회원이 ' + r.count + '명 있어요. 다른 사람이 맞으면 새 회원으로 만들까요?')) return W.doConvert(i, form, true); return; }
        toast('수강 회원으로 전환했어요'); sheet.close(); consulting = 0; await reload();
        if (r && r.clientId) passAfter(r.clientId);   // [12-22] 전환하면 같은 수강권 등록 화면을 바로 (등록 권한이 없으면 예전처럼 목록)
      } catch (e) { alert(errMsg(e)); }
    };
  }
  // [12-22 진우님] 회원 추가·상담 전환 뒤 수강권 등록: 그 회원으로 등록 화면을 바로 열고, 등록 없이 닫으면 회원은 그대로 '수강권 미등록'
  function passAfter(cid) {
    const i = T.cIdx ? T.cIdx[cid] : -1;
    if (i == null || i < 0 || !people[i] || !canPass(i, 'new')) return;
    T.passTried = null; window.passForm(i);
    const on = () => { sheet.removeEventListener('close', on); setTimeout(() => { const j = T.cIdx[cid]; if (T.passTried !== cid && j != null && people[j] && !(passes.get(j) || []).length) toast('회원은 저장돼 있어요 · 수강권 미등록 (전체 탭에서 보여요)'); }, 600); };
    sheet.addEventListener('close', on);
  }
  function canPass(i, kind) { if (T.role === 'admin' && admin) return true; if (kind === 'pay' || (kind === 'migrate' && D > '2026-12-31')) return false;   // [12-22 진우님] 이관은 12월까지 담당 강사도, 2027-01-01부터 대표만(서버 같은 날)
  return people[i] && own(i) === me(); }
  const mlgBadge = n => n ? '<span class=warn>미확인 ' + n + '</span>' : '';
  const ymOf = d => String(d).slice(0, 7), cntH = (t, n, w) => '<h2 class=mlgH2>' + t + ' <small>' + n + '</small> ' + mlgBadge(w) + '</h2>';
  T.memoHistory = i => {   // [12-22] 미확인 메모는 고른 달과 상관없이 맨 위(그 자리에서 답장·확인). 고른 달의 메모는 T.condLog (PC 컨디션 탭과 같음)
    const cid = cidOf(i), list = memosOf(cid), wait = list.filter(memoWait);
    if (!list.length) return box('<p class=muted>메모 기록이 없어요.</p>');
    return wait.slice(0, 3).map(T.memoCard).join('') + (wait.length > 3 ? box(MLOG.fold('memonew|' + cid, '미확인 더 보기', wait.length - 3 + '건', '', false, () => wait.slice(3).map(T.memoCard).join(''))) : '') || box('<p class=muted>확인할 메모가 없어요.</p>');
  };
  const memosOf = cid => (T.raw && T.raw.msgs || []).filter(x => x.clientId === cid && (x.text || x.reply)).sort((p, q) => String(q.date).localeCompare(String(p.date))), memoWait = x => !!x.text && !x.read;
  T.condPager = (cid, days, list) => {   // 위에서 고른 달의 회원 메모 + 날짜별 기록
    const ms = memosOf(cid), one = x => '<div class=mlgI><small>' + md(x.date) + ' · 회원</small><p>' + (x.text ? esc(x.text) : '<span class=muted>회원이 메모를 지웠어요</span>') + '</p><p class=muted>' + (x.reply ? '답장 · ' + esc(x.reply) : '확인 완료') + (x.read && T.memoWho(x) ? ' · ' + T.memoWho(x) : '') + '</p></div>';
    return MLOG.pager('cond|' + cid, days.map(ymOf).concat(ms.map(x => ymOf(x.date))), ym => ms.filter(x => memoWait(x) && ymOf(x.date) === ym).length, ym => {
      const a = ms.filter(x => ymOf(x.date) === ym), w = a.filter(memoWait).length, l = days.filter(d => ymOf(d) === ym);
      return (a.length ? box(cntH('회원 메모', a.length + '건', w) + (w ? '<small>미확인 ' + w + '건은 위에 있어요.</small>' : '') + a.filter(x => !memoWait(x)).map(one).join('')) : '') + (l.length ? box(cntH('날짜별 기록', l.length + '일', 0) + list(l)) : '');
    });
  };
  // 추이 그래프 (PC 와 같은 코드 MLOG.chart). 최근 값은 위 '컨디션' 카드에 이미 있어서 그래프 안에는 범례만
  T.condTrend = rows => MLOG.chart('cond', rows, T.today, { cls: 'chartbox', title: '<h2>컨디션 추이</h2>', day: o => o.d, metrics: MLOG.COND.map((m, j) => [...m, o => o['xyz'[j]]]), H: 171, legend: true });
  // parts = 기록이 있는 부위 이름, hist = 고른 부위 기록(확인 전 포함). 그래프는 반영한 기록만, 목록은 아래 흰 카드
  T.painTrend = (parts, hist) => { const log = T.painLog(hist);
    return MLOG.chart('pain', hist.filter(x => x.state === '반영'), T.today, { cls: 'chartbox', title: '<h2>부위별 통증 추이</h2>', day: o => o.d, metrics: [[...MLOG.VAS, o => o.v]], H: 216, regions: parts.map(x => [x, x]), region: part, pickRegion: x => { part = x; draw(); } }) + (log ? box(log) : ''); };
  // 통증 로그(고른 부위): 고른 달만. 회원이 알린 확인 전 통증은 달·부위와 상관없이 위에 고정 ('현재 통증'에 이미 버튼이 있는 것은 빼요)
  T.painLog = hist => {
    const top = latest(), un = m.p.filter(x => x.state === '대기' && !top.includes(x)), n = ym => hist.filter(x => x.state === '대기' && ymOf(x.d) === ym).length;
    return un.map(x => { const j = m.p.indexOf(x); return '<div class=mlgI>' + row(md(x.d) + ' · ' + esc(x.name) + ' ' + x.v + '점', '<span class=warn>미확인</span>') + '<p>' + bt('기록에 반영', 'reflect(' + j + ',1)') + ' ' + bt('확인만', 'reflect(' + j + ',0)') + '</p></div>'; }).join('') +
      MLOG.pager('pain|' + cidOf(u), hist.map(x => ymOf(x.d)), n, ym => { const l = hist.filter(x => ymOf(x.d) === ym); return cntH('기록', l.length + '건', n(ym)) + l.map(x => '<div class=mlgI>' + row(md(x.d) + ' · ' + x.v + '점', x.state === '대기' ? '<span class=warn>미확인</span>' : change('p', m.p.indexOf(x))) + '<small>' + x.by + ' · ' + x.state + '</small>' + (x.note ? '<p>' + esc(x.note) + '</p>' : '') + '</div>').join(''); });
  };
  /* ── 수업 확인 (자필서명 대체) ── */
  // 확인 상태(확인 대기/확인 완료/재확인 필요)와 문의 상태(없음/문의 접수/답변 완료)는 따로예요. 서버 TeamApp lessonStatus_ 참고.
  const LS_CLS = { '확인 대기': 'stage', '확인 완료': 'done', '재확인 필요': 'warn', '문의 접수': 'warn', '답변 완료': 'done' };
  const lsLocal = t => { const d = new Date(t); return isNaN(d) ? '' : new Date(d - d.getTimezoneOffset() * 6e4).toISOString(); };   // 서버 시각(UTC) → 이 기기 시간
  const lsDay = t => { const l = lsLocal(t); return l ? md(l.slice(0, 10)) : ''; }, lsTime = t => lsLocal(t).slice(11, 16);
  const lsChanges = ch => (ch || []).map(c => esc(c.label) + ' ' + esc(c.before || '없음') + ' → ' + esc(c.after || '없음')).join(' · ');
  T.lessonBadge = o => {
    if (!o || !o._id || o.kind === '일반 운동기록') return '';
    const st = T.lessonState[o._id], mine = admin || own(u) === me();
    if (!st) return mine ? '<div class=line>' + bt('회원에게 발행', "lessonPub(['" + o._id + "'])", 'mini hot') + '<small class=grow>발행하면 회원앱에서 수업 내용을 확인해요</small></div>' : '';
    const open = (st.inquiries || []).filter(q => !q.answer).length;
    return '<div class=line><span class="' + (LS_CLS[st.confirm] || 'stage') + '">회원 ' + st.confirm + '</span>' + (st.inquiry !== '없음' ? '<span class="' + (LS_CLS[st.inquiry] || 'stage') + '">' + (st.debitQ ? '차감 ' : '') + st.inquiry + '</span>' : '') +
      '<small class=grow>' + (st.confirm === '확인 완료' ? '최초 ' + lsDay(st.firstAt) + ' 확인' : st.confirm === '재확인 필요' ? lsChanges(st.changes) : '요청 ' + lsDay(st.reqAt)) + '</small>' +
      (mine && st.confirm !== '확인 완료' ? bt('다시 알림', "lessonPub(['" + o._id + "'])", 'mini') : '') + bt(open ? '문의 ' + open + '건 보기' : '확인 기록', "lessonView('" + o._id + "')", 'mini') + '</div>';
  };
  window.lessonPub = async list => {
    try { const r = await teamOp({ op: 'tlesson', act: 'publish', ids: list }, list.length > 1 ? list.length + '건을 회원에게 다시 알렸어요' : '회원에게 알렸어요'); await reload(); return r; } catch (e) { alert(errMsg(e)); }
  };
  window.lessonView = id => {   // 확인 이력·문의·답변 (기록은 지우지 않아요)
    const st = T.lessonState[id]; if (!st) return;
    const i = T.cIdx[st.clientId], mine = admin || own(i) === me();
    panel(esc(names[i] || '') + ' · ' + md(st.date) + ' 수업 확인',
      box(row('수업 확인', '<span class="' + (LS_CLS[st.confirm] || 'stage') + '">' + st.confirm + '</span>') +
        (st.firstAt ? '<small>최초 확인 ' + lsDay(st.firstAt) + ' ' + lsTime(st.firstAt) + '</small>' : '<small>발행 ' + lsDay(st.pubAt) + ' · 요청 ' + lsDay(st.reqAt) + '</small>') +
        (st.confirm === '재확인 필요' ? '<p>바뀐 내용: ' + lsChanges(st.changes) + '</p>' : '') +
        (st.confirms || []).map((c, k) => '<small>' + (k ? '재확인' : '확인') + ' ' + lsDay(c.at) + ' ' + lsTime(c.at) + (c.changes && c.changes.length ? ' · ' + lsChanges(c.changes) : '') + '</small>').join('<br>') +
        ((st.edits || []).length ? '<details><summary>수정 이력 ' + st.edits.length + '건</summary>' + st.edits.slice().reverse().map(e => '<small>' + lsDay(e.at) + ' ' + lsTime(e.at) + ' · ' + esc(e.by || '') + (e.why ? ' · ' + esc(e.why) : '') + ': ' + (e.ch || []).map(c => esc(c.label) + ' ' + esc(c.b || '없음') + ' → ' + esc(c.a || '없음')).join(' · ') + '</small>').join('<br>') + '</details>' : '') +
        (mine && st.confirm !== '확인 완료' ? '<div class=line>' + bt('다시 알림', "lessonPub(['" + id + "']).then(()=>lessonView('" + id + "'))", 'mini') + '</div>' : '')) +
      box(row('문의', '<span class="' + (LS_CLS[st.inquiry] || 'stage') + '">' + st.inquiry + '</span>') +
        ((st.inquiries || []).map(q => '<hr><small>' + lsDay(q.at) + ' · ' + (q.cat === '차감' ? '<b>차감 문의</b>' : '수업 문의') + '</small><p>' + esc(q.text) + '</p>' +
          (q.answer ? '<p class=muted>답변 ' + lsDay(q.answer.at) + ' · ' + esc(q.answer.by) + ' · ' + esc(q.answer.text) + '</p>' :
            mine ? '<textarea aria-label="답변" placeholder="답변을 입력하세요" rows=2 maxlength=500></textarea><button class=btn onclick="lessonAnswer(\'' + id + "','" + q.id + '\',this)">답변 보내기</button>' : '<p class=muted>답변 대기</p>')).join('') || '<p class=muted>문의가 없어요.</p>')) +
      bt('수업일지 보기', 'sheet.close();go(1);openMember(' + i + ');tab(1)', 'btn'));
  };
  window.lessonAnswer = async (id, qid, b) => {
    const t = b.previousElementSibling, v = t.value.trim(); if (!v) return t.focus(); b.disabled = true;
    try { await teamOp({ op: 'tlesson', act: 'answer', id, qid, text: v }, '답변을 보냈어요'); await reload(); lessonView(id); } catch (e) { b.disabled = false; alert(errMsg(e)); }
  };
  // 할 일: 확인이 끝나지 않은 수업 + 답변 안 한 문의. 대표는 모든 회원(차감 문의 포함), 강사는 담당 회원
  T.waitingLessons = () => Object.keys(T.lessonState).map(id => Object.assign({ id }, T.lessonState[id])).filter(x => (x.confirm !== '확인 완료' || x.inquiry === '문의 접수') && (admin || own(T.cIdx[x.clientId]) === me()));
  /* [12-21 진우님] 수업 문의(답변 전)만 관리 항목으로 강조 · 회원 미확인은 참고 정보(자동으로 다시 알리지 않음) · 회원이 확인하면 담당 강사에게 알림
     읽음 시각은 서버에 강사별로 하나(tlesson act 'seen') → PC·모바일 같은 값. 처음엔 최근 7일만 */
  if (!document.getElementById('teamLsq')) document.head.insertAdjacentHTML('beforeend', '<style id=teamLsq>.row.hotRow{background:#fdeceb;color:#a1261b}</style>');
  T.lessonQs = () => T.waitingLessons().filter(x => x.inquiry === '문의 접수').sort((a, b) => (b.debitQ - a.debitQ) || String(a.date).localeCompare(String(b.date)));
  T.lessonUnconf = () => T.waitingLessons().filter(x => x.confirm !== '확인 완료').sort((a, b) => String(b.date).localeCompare(String(a.date)));
  T.lessonNewConf = () => { const since = T.lsSeen || '2026-12-14T15:00:00.000Z'; return Object.keys(T.lessonState).map(id => Object.assign({ id }, T.lessonState[id])).filter(x => x.confirmAt && x.confirmAt > since && own(T.cIdx[x.clientId]) === me()).sort((a, b) => String(b.confirmAt).localeCompare(String(a.confirmAt))); };
  window.lessonSeen = async () => { try { const r = await rpc({ op: 'tlesson', act: 'seen' }); T.lsSeen = r.lsSeen || new Date().toISOString(); toast('읽음으로 표시했어요'); } catch (e) { alert(errMsg(e)); } draw(); };
  const lsQBox = x => { const i = T.cIdx[x.clientId], q = (x.inquiries || []).filter(q => !q.answer).pop(); return box(row(esc(names[i] || '') + ' · ' + md(x.date) + ' 수업' + (x.sub ? ' (대체 · 진행 ' + esc(x.teach) + ')' : ''), '<span class=warn>' + (x.debitQ ? '차감 ' : '') + '문의 접수</span>') + (q ? '<p>' + esc(q.text) + '</p><small>' + lsDay(q.at) + ' ' + lsTime(q.at) + '</small>' : '') + '<div class=line>' + bt('답변하기', "lessonView('" + x.id + "')", 'mini hot') + bt('수업일지 보기', 'sheet.close();go(1);openMember(' + i + ');tab(1)', 'mini') + '</div>'); };
  const lsCBox = x => { const i = T.cIdx[x.clientId]; return '<div class=line><span class=done>확인</span><small class=grow>' + esc(names[i] || '') + ' · ' + md(x.date) + ' 수업' + (x.sub ? '(대체 · 진행 ' + esc(x.teach) + ')' : '') + ' · ' + lsDay(x.confirmAt) + ' ' + lsTime(x.confirmAt) + (x.confirms && x.confirms.length > 1 ? ' 재확인' : '') + '</small></div>'; };
  /* ── 메모·문의 탭 (12-22 진우님) ── PC index.html vInbox 와 같은 기준·같은 서버 값
     문의 = 수업일지에 연결된 수업·차감 문의(답변 전 = 미확인) / 메모 = 회원이 컨디션과 함께 남긴 메모(read 아님 = 미확인, '확인' 또는 '답장'으로 완료).
     배지 = 내 담당 회원 기준(PC 와 같은 숫자), 대표는 '전체 강사'로 바꿔 볼 수 있어요. */
  const INB = { tab: -1, f: [1, 1], all: 0, n: 30, edit: {}, draft: {}, busy: false };
  const inbIn = (cid, all) => { const i = T.cIdx[cid]; return i != null && !!people[i] && !people[i].gone && (!!all || own(i) === me()); };
  T.inbMemos = all => (T.raw && T.raw.msgs || []).filter(x => x.text && inbIn(x.clientId, all)).sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.at || '').localeCompare(String(a.at || '')));
  T.inbAsks = all => { const out = []; Object.keys(T.lessonState).forEach(id => { const st = T.lessonState[id]; if ((st.inquiries || []).length && inbIn(st.clientId, all)) st.inquiries.forEach(q => out.push({ lid: id, st, q })); }); return out.sort((a, b) => String(b.q.at).localeCompare(String(a.q.at))); };
  const openM = all => T.inbMemos(all).filter(x => !x.read), openA = all => T.inbAsks(all).filter(x => !x.q.answer);
  T.inbBadge = () => { const n = openM(0).length + openA(0).length; return n ? '<i class=nbd aria-label="미확인 ' + n + '건">' + (n > 99 ? '99+' : n) + '</i>' : ''; };
  if (!document.getElementById('teamInb')) document.head.insertAdjacentHTML('beforeend', '<style id=teamInb>.inbC .done{background:#e3f1e6;color:#25663a;border-radius:9px;padding:5px 9px;font-size:12px;white-space:nowrap}.inbC details{margin-top:10px}.inbC summary{font-size:13px;font-weight:500;color:#686661}.nbd{position:absolute;top:3px;left:calc(50% + 5px);min-width:18px;height:18px;padding:0 5px;border-radius:9px;background:#e0463a;color:#fff;font-size:11px;line-height:18px;font-style:normal;font-weight:700;text-align:center}.tabs .nb{display:inline-block;min-width:18px;padding:0 5px;margin-left:6px;border-radius:9px;background:#e0463a;color:#fff;font-size:11.5px;line-height:18px}.tabs .nb.zero{background:#dedbd2;color:#686661}.inbF{display:flex;gap:7px;flex-wrap:wrap;margin:0 0 4px}.inbF .on{background:#29292b;color:#ffe17c}.inbA{display:flex;gap:8px;margin-top:4px}.inbA .btn{margin-top:0;padding:13px 8px}.inbA .btn.ok{flex:0 0 34%;background:#f2f0ea;color:#26262a}.inbR{background:#f6f4ee;border-radius:12px;padding:9px 12px}.inbC .line{gap:7px}.inbC .nm{font-weight:700;font-size:16px}.inbC details p{margin:6px 0 0;font-size:13px}</style>');
  const when = t => lsDay(t) + ' ' + lsTime(t), isRep = a => /^답장( 수정)?$/.test(a);
  const memoDone = x => { const l = (x.log || []).filter(e => e.by !== 'member').pop(), rep = l ? isRep(l.act) : !!x.reply; return { rep, label: rep ? '답장 완료' : '확인 완료', who: l ? esc(l.byName || l.by) + ' · ' + when(l.at) : x.reply && x.replyAt ? when(x.replyAt) : '' }; };
  T.memoWho = x => memoDone(x).who;
  const memoHist = x => (x.log || []).length ? '<details><summary>처리 이력 ' + x.log.length + '건</summary>' + x.log.slice().reverse().map(e => '<p><span class=' + (isRep(e.act) ? 'done' : e.by === 'member' ? 'warn' : 'stage') + '>' + esc(e.act) + '</span> ' + when(e.at) + ' · ' + esc(e.byName || e.by) + (e.text ? ' · ' + esc(e.text) : '') + (e.before ? '<br><small>' + (e.by === 'member' ? '바꾸기 전 메모' : '바꾸기 전 답장') + ': ' + esc(e.before) + '</small>' : '') + '</p>').join('') + '</details>' : '';
  const nameB = (cid, n) => { const i = T.cIdx[cid]; return '<button type=button class=nm onclick="go(1);openMember(' + i + ');tab(' + n + ')">' + esc(names[i] || '') + '</button>' + (INB.all ? '<small>' + esc(crew[own(i)] || '') + '</small>' : ''); };
  const area = (key, val, ph) => '<textarea data-inb="' + esc(key) + '" aria-label="' + ph + '" placeholder="' + ph + '을 입력하세요" rows=2 maxlength=500>' + esc(INB.draft[key] !== undefined ? INB.draft[key] : val) + '</textarea>';
  const mCard = (x, here) => {   // here = 회원 상세 안 (이름 줄 생략)
    const d = x.read ? memoDone(x) : null, w = !x.read || INB.edit[x._id], at = ' data-id="' + esc(x._id) + '" data-at="' + esc(x.at || '') + '" data-was="' + esc(x.replyAt || '') + '"';
    return '<section class="box pad inbC" data-memo="' + esc(x._id) + '"><div class=line>' + (here ? '<b>' + md(x.date) + ' · 회원 메모</b><span class=grow></span>' : nameB(x.clientId, 0) + '<small class=grow>' + md(x.date) + '</small>') + (d ? '<span class=' + (d.rep ? 'done' : 'stage') + '>' + d.label + '</span>' : '<span class=warn>' + (x.reply ? '메모 바뀜 · 다시 확인' : '미확인') + '</span>') + '</div>' +
      (d && d.who ? '<small>' + d.who + '</small>' : '') + '<p>' + esc(x.text) + '</p>' + (x.reply && !(w && x.read) ? '<p class=inbR><small>보낸 답장' + (x.replyAt ? ' · ' + when(x.replyAt) : '') + '</small><br>' + esc(x.reply) + '</p>' : '') +
      (w ? area(x._id, x.reply || '', '답장') + '<div class=inbA><button type=button class=btn' + at + ' onclick="memoReply(this)">' + (x.reply ? '답장 고쳐 보내기' : '답장 보내기') + '</button>' + (x.read ? '' : '<button type=button class="btn ok"' + at + ' onclick="memoOk(this)">확인</button>') + '</div>' : '') +
      (x.read ? '<div class=line>' + '<button type=button class=mini data-id="' + esc(x._id) + '" onclick="memoEdit(this.dataset.id)">' + (w ? '닫기' : x.reply ? '답장 고치기' : '답장 쓰기') + '</button></div>' : '') + memoHist(x) + '</section>';
  };
  T.memoCard = x => mCard(x, 1);
  const aCard = x => '<section class="box pad inbC" data-ask="' + esc(x.q.id) + '"><div class=line>' + nameB(x.st.clientId, 1) + '<small class=grow>' + md(x.st.date) + ' 수업' + (x.st.sub ? ' (대체 · 진행 ' + esc(x.st.teach) + ')' : '') + '</small>' + (x.q.answer ? '<span class=done>답변 완료</span>' : '<span class=warn>미확인</span>') + '</div><p><span class=' + (x.q.cat === '차감' ? 'warn' : 'stage') + '>' + (x.q.cat === '차감' ? '차감 문의' : '수업 문의') + '</span> ' + esc(x.q.text) + '</p><small>' + when(x.q.at) + '</small>' +
    (x.q.answer ? '<p class=inbR><small>보낸 답변 · ' + esc(x.q.answer.by || '') + ' · ' + when(x.q.answer.at) + '</small><br>' + esc(x.q.answer.text) + '</p>' : area(x.q.id, '', '답변') + '<button type=button class=btn data-id="' + esc(x.lid) + '" data-q="' + esc(x.q.id) + '" onclick="askAnswer(this)">답변 보내기</button>') +
    '<div class=line>' + bt('확인 기록 보기', "lessonView('" + x.lid + "')", 'mini') + '</div></section>';
  T.inboxPage = () => {
    if (INB.tab < 0) INB.tab = openA(INB.all).length || !openM(INB.all).length ? 0 : 1;
    const ask = INB.tab === 0, L = ask ? T.inbAsks(INB.all) : T.inbMemos(INB.all), done = x => ask ? !!x.q.answer : !!x.read, op = L.filter(x => !done(x)), f = INB.f[INB.tab], rows = f === 1 ? op : f === 2 ? L.filter(done) : L;
    const nb = n => '<span class="nb' + (n ? '' : ' zero') + '">' + n + '</span>', nc = ask ? T.lessonNewConf() : [];
    return '<h1 class=line><span class=grow>메모·문의</span>' + (admin ? bt(INB.all ? '전체 강사' : '내 담당', 'inbScope()', 'mini') : '') + '</h1>' +
      tabs(['문의' + nb(openA(INB.all).length), '메모' + nb(openM(INB.all).length)], INB.tab, 'inbTab') +
      '<div class=inbF>' + [['전체', L.length], ['미확인', op.length], ['완료', L.length - op.length]].map(([l, n], k) => '<button type=button class="mini' + (f === k ? ' on' : '') + '" aria-pressed=' + (f === k) + ' onclick="inbFilter(' + k + ')">' + l + ' ' + n + '</button>').join('') + (!ask && f === 1 && op.length > 1 ? bt('모두 확인', 'memoOkAll()', 'mini') : '') + '</div>' +
      (rows.slice(0, INB.n).map(x => ask ? aCard(x) : mCard(x)).join('') || box('<p class=muted>' + (f === 1 ? (ask ? '답변을 기다리는 문의가 없어요.' : '확인할 메모가 없어요.') : ask ? '문의가 없어요.' : '메모가 없어요.') + '</p>')) + (rows.length > INB.n ? bt('더 보기 (' + (rows.length - INB.n) + '건)', 'inbMore()', 'btn') : '') +
      (nc.length ? '<h2>회원 수업 확인 ' + nc.length + '건 (참고)</h2>' + box(nc.map(lsCBox).join('') + bt('모두 읽음', 'lessonSeen()', 'mini')) : '');
  };
  window.inbTab = n => { INB.tab = n; INB.n = 30; draw(); };
  window.inbFilter = k => { INB.f[INB.tab] = k; INB.n = 30; draw(); };
  window.inbScope = () => { INB.all = INB.all ? 0 : 1; INB.n = 30; draw(); };
  window.inbMore = () => { INB.n += 30; draw(); };
  window.memoEdit = id => { if (INB.edit[id]) { delete INB.edit[id]; delete INB.draft[id]; } else INB.edit[id] = 1; draw(); };
  document.addEventListener('input', e => { const k = e.target && e.target.dataset && e.target.dataset.inb; if (k) INB.draft[k] = e.target.value; });   // 화면이 새로 그려져도 쓰던 답장 유지
  const IERR = { CHANGED: '그 사이 메모나 답장이 바뀌었어요. 바뀐 내용을 보고 다시 눌러 주세요.', ANSWERED: '이미 답변한 문의예요.', NOT_FOUND: '찾을 수 없는 메모예요.', FORBIDDEN: '담당 회원만 처리할 수 있어요.', TOO_LONG: '500자까지 쓸 수 있어요.' };
  async function inbSave(req, msg, key) {
    if (INB.busy) return; INB.busy = true;
    try { const r = await teamOp(req); if (key) { delete INB.draft[key]; delete INB.edit[key]; } await reload(); toast(typeof msg === 'function' ? msg(r) : msg); }
    catch (e) { if (e.message !== 'BAD_PASS') { if (IERR[e.message]) await reload(); alert(IERR[e.message] || errMsg(e)); } }
    finally { INB.busy = false; }
  }
  const taOf = b => b.closest('section').querySelector('textarea');
  window.memoOk = b => inbSave({ op: 'tmemo', act: 'confirm', id: b.dataset.id, at: b.dataset.at }, '확인했어요', b.dataset.id);
  window.memoReply = b => { const t = taOf(b), v = t.value.trim(); if (!v) return t.focus(); return inbSave({ op: 'tmemo', act: 'reply', id: b.dataset.id, at: b.dataset.at, was: b.dataset.was, text: v }, '답장을 보냈어요', b.dataset.id); };
  window.memoOkAll = () => { const l = openM(INB.all).slice(0, 100); if (l.length && confirm('미확인 메모 ' + l.length + '건을 답장 없이 모두 확인할까요?')) return inbSave({ op: 'tmemo', act: 'confirm', items: l.map(x => ({ id: x._id, at: x.at || '' })) }, r => r.n + '건을 확인했어요' + (r.skipped ? ' · ' + r.skipped + '건은 바뀌어서 남겼어요' : '')); };
  window.askAnswer = b => { const t = taOf(b), v = t.value.trim(); if (!v) return t.focus(); return inbSave({ op: 'tlesson', act: 'answer', id: b.dataset.id, qid: b.dataset.q, text: v }, '답변을 보냈어요', b.dataset.q); };
  /* PC 등 다른 기기에서 처리한 것 반영: 메모·문의 탭은 20초(PC 와 같음), 홈은 60초마다 바뀐 것만 확인해요.
     입력 중·팝업·다른 화면(작성 중일 수 있음)·앱을 내려 둔 동안은 확인하지 않아요 */
  let inbAt = Date.now();
  T.inbPoll = async () => {
    if (!T.pass || !T.lastAll || document.hidden || T.busy || T.inflight || stack.length || (page !== 3 && page !== 0) || (sheet && sheet.open)) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName) || Date.now() - inbAt < (page === 3 ? 19000 : 59000)) return;
    inbAt = Date.now(); const v0 = JSON.stringify(T.vers), pg = page;
    try {
      const r = await fetchAll(); if (!r || JSON.stringify(T.vers) === v0) return;
      apply(r[0], r[1]);
      if (page === pg && !stack.length && !T.busy && !(sheet && sheet.open) && !/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName)) draw();
    } catch (e) { if (e.message === 'BAD_PASS') logout(true); }
  };
  setInterval(() => T.inbPoll(), 5000);
  window.lessonInbox = () => {
    const qs = T.lessonQs(), nc = T.lessonNewConf(), un = T.lessonUnconf();
    panel('수업 문의·회원 확인',
      '<h2>수업 문의 ' + qs.length + '건</h2>' + (qs.map(lsQBox).join('') || '<p class=muted>답변을 기다리는 문의가 없어요.</p>') +
      (nc.length ? '<h2>회원 수업 확인 ' + nc.length + '건</h2>' + box(nc.map(lsCBox).join('') + bt('모두 읽음', 'lessonSeen().then(lessonInbox)', 'mini')) : '') +
      '<details><summary>회원 미확인 수업 ' + un.length + '건 (참고)</summary><p class=muted>참고용이에요. 회원 확인은 수강권 차감·급여 정산에 영향을 주지 않고, 자동으로 다시 알리지 않아요.</p>' +
      (un.map(x => { const i = T.cIdx[x.clientId]; return box(row(esc(names[i] || '') + ' · ' + md(x.date), '<span class="' + (LS_CLS[x.confirm] || 'stage') + '">' + x.confirm + '</span>') + (x.confirm === '재확인 필요' ? '<small>' + lsChanges(x.changes) + '</small>' : '<small>요청 ' + lsDay(x.reqAt) + '</small>') + '<div class=line>' + bt('확인 기록', "lessonView('" + x.id + "')", 'mini') + bt('다시 알림', "lessonPub(['" + x.id + "']).then(lessonInbox)", 'mini') + '</div>'); }).join('') || '<p class=muted>없어요.</p>') + '</details>');
  };
  T.newSelfPain = () => ids.filter(i => own(i) === me() && data[i].p.some(x => x.state === '대기'));
  window.newSelfPain = T.newSelfPain;

  /* ── 1차 검수: 수면·식단은 컨디션에서, 수업일지는 임시저장 / 수업 완료 및 전송 ── */
  /* ── 수강권 여러 장 (서버 TeamApp passPlan_ 계산 그대로): 현재 이용 중·다음 이용 예정·전체 잔여·종료된 수강권, 수강권별 이용내역·홀딩·중단·환불 ── */
  function passUi() {
    const W = window;
    const LIVE = ['이용 중', '홀딩 중'];
    const listOf = i => passes.get(i) || [];
    const liveOf = i => listOf(i).filter(p => LIVE.includes(p.state)).sort((a, b) => String(a.end).localeCompare(String(b.end)));
    const upOf = i => listOf(i).filter(p => p.state === '예정');
    const endedOf = i => listOf(i).filter(p => !LIVE.includes(p.state) && p.state !== '예정').reverse();
    const byId = (i, id) => listOf(i).find(p => p._id === id);
    const planOf = i => (T.passPlan || {})[cidOf(i)] || { next: {}, alert: null, miss: {} };
    const excOn = p => !!(p && p.payFlag && p.payFlag.on), excPill = p => excOn(p) ? ' <em class="pill exc">정산 예외</em>' : '';   // [12-24 진우님] 강사에겐 칩만 (사유·단가/비율은 서버가 안 보내요), 대표는 아래 사유 줄
    const pname = p => 'PT ' + p.regular + '회' + (p.service ? ' + 서비스 ' + p.service + '회' : '');
    const period = p => p.mode === 'after' && !p.start ? '소진 후 자동 시작 · 이용기간 ' + p.days + '일' : (p.start > D ? md(p.start) + ' 시작 · ' : '') + p.start + ' ~ ' + p.end;
    const q = s => "'" + s + "'";
    W.passOn = (i, date = D) => date === D ? liveOf(i)[0] : listOf(i).find(p => p.start && p.start <= date && date <= p.end && (!p.stop || date <= p.stop.date));
    W.lastPass = i => liveOf(i)[0] || upOf(i)[0] || listOf(i).slice().sort((a, b) => String(a.end).localeCompare(String(b.end))).at(-1);
    // 종료 회원 = 이용 중·예정 수강권이 하나도 없음 (수강권이 모두 끝났거나, 수강권 없이 수동 종료 clients.closed) — PC memberState 와 같은 규칙 (12-18)
    W.retired = i => { const l = listOf(i); return (l.length > 0 || !!(people[i] && people[i].closed)) && !l.some(p => LIVE.includes(p.state) || p.state === '예정'); };
    W.passStatus = (p, left) => p.state || (p.stop ? '중단' : left <= 0 ? '소진' : '이용 중');
    const totalLeft = i => liveOf(i).concat(upOf(i)).reduce((a, p) => a + (p.usage ? p.usage.left : 0), 0);
    W.passTag = (i, compact) => {
      const cur = liveOf(i)[0] || upOf(i)[0], last = W.lastPass(i);
      if (!last) return people[i] && people[i].closed ? '<span class="balanceTag warn">종료 · 수강권 없음</span>' : '<span class=balanceTag>수강권 미등록</span>';
      if (W.retired(i)) return '<span class="balanceTag warn">' + esc(last.state || '종료') + ' · ' + md((last.stop && last.stop.date) || last.end || D) + '</span>';
      const al = planOf(i).alert, up = upOf(i).filter(p => p !== cur).reduce((a, p) => a + p.usage.left, 0), left = cur.usage ? cur.usage.left : 0;
      const end = cur.end ? md(cur.end) + ' 만료' : '소진 후 시작';
      if (compact) return '<span class="balanceTag ' + (al ? 'warn' : '') + '"><span class=rosterRemaining>' + (cur.state === '홀딩 중' ? '홀딩 · ' : '') + '잔여 ' + left + '회' + (up ? ' +예정 ' + up + '회' : '') + '</span><span class=rosterExpiry>' + end + '</span></span>';
      return '<span class="balanceTag ' + (al ? 'warn' : '') + '">' + (cur.state === '홀딩 중' ? '홀딩 중 · ' : '') + '잔여 ' + left + '회' + (up ? ' · 예정 ' + up + '회' : '') + ' · ' + end + '</span>';
    };
    const ALERT = { today: () => '오늘 수강권이 끝나요', soon: a => a.days + '일 뒤 수강권이 끝나요', left: a => '수강권이 ' + a.left + '회 남았어요' };
    W.passAlertMembers = index => staffIds().filter(i => { const a = planOf(i).alert, p = W.passOn(i); return [a && a.kind === 'left', a && (a.kind === 'soon' || a.kind === 'today'), p && passHeld(p) && p.hold[1] <= add(D, 7)][index]; });
    const payBox = p => { const pays = p.payments && p.payments.length ? p.payments.map(x => '<small><span>' + esc(x.method) + '</span> <span class=num>' + won(x.amount) + '</span></small>').join('') : '<small>' + esc(p.method || '수단 미기록') + '</small>'; return '<div class="line payRow"><b class=grow>결제금액</b><div class=payAmt><strong class=num>' + won(p.cost) + '</strong>' + (p.payments && p.payments.length > 1 ? pays : pays.replace(/ <span class=num>[^<]*<\/span>/, '')) + '</div></div>'; };
    function card(i, p, label, open) {
      const b = p.usage || { left: 0, used: 0, leftRegular: 0, leftService: 0 }, total = p.regular + p.service, mine = admin || own(i) === me(), cur = p === W.passOn(i);
      const acts = bt('이용내역', 'passHistory(' + i + ',' + q(p._id) + ')') + (cur && canPass(i, 'hold') ? bt(passHeld(p) ? '홀딩 해제' : '홀딩', 'passHold(' + i + ')') : '') + (admin ? bt('결제금액 수정', 'payEdit(' + i + ',' + q(p._id) + ')') : '') + bt('변경 이력', 'passLog(' + i + ',' + q(p._id) + ')') + (mine && !p.stop ? bt('중단 · 환불', 'stopForm(' + i + ',' + q(p._id) + ')') : '') + (admin && !(p.stop && (p.stop.status === '대기' || p.stop.status === '완료')) ? bt('삭제', 'passDel(' + i + ',' + q(p._id) + ')') : '');
      return '<details class="passCard pc_' + (p.state === '예정' ? 'up' : 'live') + '"' + (open ? ' open' : '') + '><summary>' + row(esc(pname(p)), '<span class=stage>' + esc(label) + (p.state === '홀딩 중' ? ' · 홀딩' : '') + ' ▾</span>').replace(esc(pname(p)), esc(pname(p)) + excPill(p)) +
        '<div class="line balance"><span class=grow>잔여 <strong>' + b.left + '</strong>회</span><span>사용 ' + b.used + ' / 총 ' + total + '회</span></div><div class=passTrack><i style="width:' + (total ? 100 * b.left / total : 0) + '%"></i></div>' +
        '<small>' + esc(period(p)) + ' · 유료 잔여 ' + b.leftRegular + '회 · 서비스 잔여 ' + b.leftService + '회' + (p.type === 'migrate' ? ' · 기존 수강권 이관 (기준일 ' + p.from + ', 매출 제외)' : '') + '</small></summary>' +
        '<div class=passBody>' + (admin && excOn(p) ? '<p class=keep>정산 예외 사유 · ' + (esc(p.payFlag.memo || '') || '적지 않음') + '</p>' : '') + row('결제일', p.paid + (p.state === '예정' ? ' (결제일 매출 반영)' : '')) + payBox(p) + row('시작 방식', p.mode === 'after' ? '소진 후 자동 시작' : '지정한 날짜부터') + row('담당', esc(p.coachName || '')) + row('홀딩 기간', p.hold ? p.hold.join(' ~ ') : '없음') + (p.holdReason ? '<p class=keep>홀딩 사유 · ' + esc(p.holdReason) + '</p>' : '') +
        '<div class="line passActions">' + acts + '</div></div></details>';
    }
    W.passCard = (i, fromInfo) => {
      const reg = canPass(i, 'new') ? bt('＋ 새 수강권', 'passForm(' + i + (fromInfo ? ',true' : '') + ')', 'mini hot') : '';
      const list = listOf(i); if (!list.length) return box(row('수강권 미등록', reg));
      const live = liveOf(i), up = upOf(i), ended = endedOf(i), pl = planOf(i), nx = pl.next || {}, al = pl.alert;
      const nextP = nx.regular && byId(i, nx.regular), svcP = nx.service && byId(i, nx.service);
      const note = nx.block === 'hold' ? '홀딩 중이라 오늘은 차감 수업을 저장할 수 없어요. 홀딩을 해제한 뒤 기록해 주세요.' : nx.block === 'refund' ? '환불 처리 대기 중이에요. 대표가 환불을 완료하면 다음 수강권에서 차감돼요. 그 전 수업은 차감 대기로 저장돼요.' :
        nx.suggestService && svcP ? '유료 횟수를 모두 사용했어요. 다음 수업은 서비스 수업으로 골라 드려요 (서비스 잔여 ' + svcP.usage.leftService + '회, 바꿀 수 있어요).' : nextP && (live.length + up.length > 1) ? '다음 정규 수업은 ' + pname(nextP) + (nextP.state === '예정' ? ' (이 수업부터 시작)' : '') + '에서 차감돼요.' : !nextP && !svcP ? '차감할 수 있는 수강권이 없어요.' : '';
      const wait = list.filter(p => p.stop && p.stop.status === '대기').length;
      return '<section class="box passBox"><div class="line passHead"><b class=grow>수강권</b><span>전체 잔여 <strong>' + totalLeft(i) + '</strong>회</span>' + reg + '</div>' +
        (al ? '<p class="passAlert warn">' + esc(ALERT[al.kind](al)) + '</p>' : '') + (note ? '<p class=passNext>' + esc(note) + '</p>' : '') +
        live.map((p, k) => card(i, p, k ? '이용 중' : '현재 이용 중', false)).join('') + up.map((p, k) => card(i, p, '이용 예정' + (up.length > 1 ? ' ' + (k + 1) : ''), false)).join('') +
        (wait ? '<p class=passNext>환불 대기 ' + wait + '건 · 대표 처리 전이에요</p>' : '') +
        (ended.length ? bt('종료된 수강권 ' + ended.length + '건 〉', 'passEnded(' + i + ')', 'row') : '') + '</section>';
    };
    const origInfo = W.info;
    W.info = (i, ...rest) => {   // 회원 정보: 수강권 한 줄 요약 대신 수강권별 카드 (현재·예정·전체 잔여·종료)
      origInfo(i, ...rest);
      const tag = sheet.querySelector('.balanceTag'), boxEl = tag && tag.closest('section.box');
      if (boxEl && people[i] && !people[i].prospect) boxEl.outerHTML = W.passCard(i, true);
    };
    W.passEnded = i => {
      const list = endedOf(i);
      panel('종료된 수강권', list.map(p => { const b = p.usage || {}, st = p.stop; return box(row(esc(pname(p)), '<span class=stage>' + esc(p.state) + (st && st.status === '대기' ? ' · 환불 대기' : '') + '</span>') + '<p>' + esc(period(p)) + '</p><p>사용 ' + b.used + '회 · 남은 ' + b.left + '회' + (p.state === '만료' && b.left > 0 ? ' (기간 만료로 소멸)' : '') + '</p>' +
        (st ? '<small>' + st.date + ' 중단 · ' + esc(st.reason || '') + (st.amount ? ' · 환불 요청 ' + won(st.amount) : '') + (st.status === '완료' ? ' · 실제 환불 ' + esc(st.method || '') + ' ' + won(st.actual) + ' (' + st.completed + ')' : '') + '</small>' : '') +
        '<div class=line>' + bt('이용내역', 'passHistory(' + i + ',' + q(p._id) + ')') + bt('변경 이력', 'passLog(' + i + ',' + q(p._id) + ')') + (admin && st && st.status !== '완료' ? (st.status === '대기' ? bt('환불 완료 기록', 'refundInbox()', 'mini hot') : '') + bt('중단 취소', 'unstopPass(' + q(p._id) + ',' + i + ')') : '') + (admin && !(st && (st.status === '대기' || st.status === '완료')) ? bt('삭제', 'passDel(' + i + ',' + q(p._id) + ')') : '') + '</div>'); }).join('') || '<p>종료된 수강권이 없어요.</p>');
    };
    W.passHistory = (i, id) => {
      const list = id ? [byId(i, id)].filter(Boolean) : listOf(i).slice().reverse();
      const pend = planOf(i).chk || [], unl = data[i].l.filter(l => l.unlinked);
      panel('수강권 이용내역', list.map(p => {
        const b = p.usage || { ids: [] }, ids = b.ids || [];
        const recs = data[i].l.filter(l => ids.includes(l._id)).sort((x, y) => y.d.localeCompare(x.d));
        const rows = recs.map(l => '<tr><td><time datetime="' + l.d + '">' + md(l.d) + '</time></td><td>' + esc(l.kind) + '</td><td>' + esc(l.status || '진행') + '</td><td><span class=debited>' + (l.kind === '서비스' ? '서비스 1회' : '유료 1회') + '</span></td></tr>').join('');
        return '<section class="box pad historyPeriod"><b>' + esc(pname(p)) + ' · ' + esc(p.state) + '</b>' + excPill(p) + '<p>' + esc(period(p)) + '</p><p>결제 ' + p.paid + ' · ' + esc(p.method || '수단 미기록') + ' · ' + won(p.cost) + '</p><p>사용 ' + b.used + '회' + ((p.used0 && (p.used0.regular + p.used0.service)) ? ' (이관 전 ' + (p.used0.regular + p.used0.service) + '회 포함)' : '') + ' · 잔여 ' + b.left + '회 (유료 ' + b.leftRegular + ' · 서비스 ' + b.leftService + ')</p>' +
          (rows ? '<table class=historyTable aria-label="수강권 차감내역"><thead><tr><th scope=col>날짜</th><th scope=col>수업 유형</th><th scope=col>상태</th><th scope=col>차감</th></tr></thead><tbody>' + rows + '</tbody></table>' : '<p>차감된 수업이 없어요.</p>') + '</section>';
      }).join('') + (pend.length ? box('<b>수강권 확인이 필요한 수업</b>' + pend.map(l => '<p>' + md(l.date) + ' · ' + esc(l.kind) + ' · ' + (l.debit ? '차감 대기' : '미차감') + '<br><small>' + esc(l.why) + '</small></p>').join('') + '<small>차감 대기 수업은 이용기간이 맞는 수강권이 생기면 자동으로 차감돼요. 직접 연결은 대표가 PC 수강권 화면에서 해요.</small>') : '') + (unl.length ? box('<b>미연결 수업 ' + unl.length + '건</b>' + unl.map(l => '<p>' + md(l.d) + ' · ' + esc(l.kind) + ' · 미연결</p>').join('') + '<small>삭제한 수강권에서 차감됐던 수업이에요. 다른 수강권에서 자동으로 차감하지 않아요. 급여는 급여 정산의 수기 조정으로 맞춰 주세요.</small>') : '') || '<p>등록된 수강권이 없어요.</p>');
    };
    const origLog = W.passLog;
    W.passLog = (i, id) => { if (!id) return origLog(i); const saved = passes.get(i); passes.set(i, [byId(i, id)].filter(Boolean)); try { origLog(i); } finally { passes.set(i, saved); } };
    const origPay = W.payEdit, origSavePay = W.savePayEdit;
    const withPass = (i, id, fn) => { if (!id) return fn(); const saved = passes.get(i), p = byId(i, id); if (!p) return; const was = W.passOn; W.passOn = () => p; try { return fn(); } finally { W.passOn = was; passes.set(i, saved); } };
    W.payEdit = (i, id) => { withPass(i, id, () => origPay(i)); const f = sheet.querySelector('form'); if (f && id) { f.dataset.pid = id; f.setAttribute('onsubmit', 'event.preventDefault();savePayEdit(' + i + ',this)'); } };
    W.savePayEdit = async (i, form) => { const id = form.dataset.pid, p = id ? byId(i, id) : null; if (!p) return origSavePay(i, form); const was = W.passOn; W.passOn = () => p; const pr = origSavePay(i, form); W.passOn = was; return pr; };
    const origStop = W.stopForm, origReq = W.requestRefund;
    W.stopForm = (i, id) => { const p = id ? byId(i, id) : W.passOn(i); if (!p) return; const was = W.passOn; W.passOn = () => p; try { origStop(i); } finally { W.passOn = was; } const f = sheet.querySelector('form'); if (f) { f.dataset.pid = p._id; const d = f.elements.date; if (d) d.min = p.start || p.paid || ''; } };
    W.requestRefund = async (i, form) => { const p = byId(i, form.dataset.pid) || W.passOn(i); const was = W.passOn; W.passOn = () => p; const pr = origReq(i, form); W.passOn = was; return pr; };
    W.stopActions = i => {   // 회원 정보: 처리 중인 중단·환불만 (새 중단 요청은 수강권 카드에서 수강권별로)
      const list = listOf(i).filter(p => p.stop && p.stop.status !== '완료'); if (!list.length) return '';
      return list.map(p => { const st = p.stop; return box(row('수강 중단 · ' + esc(pname(p)), '<span class=stage>' + (st.status === '대기' ? '환불 대기 · 대표 확인' : '수강 중단') + '</span>') + '<p>' + esc(st.reason) + '</p><small>' + st.date + ' 중단' + (st.amount ? ' · 환불 요청 ' + won(st.amount) : '') + '</small>' + (admin ? '<div class=line>' + (st.status === '대기' ? bt('환불 완료 기록', 'refundInbox()', 'mini hot') : '') + bt('중단 취소', 'unstopPass(' + q(p._id) + ',' + i + ')') + '</div>' : '')); }).join('');
    };
    // 수업일지: 이 수업이 어느 수강권에서 차감되는지 (서버 배정 기준), 유료 소진 + 서비스만 남으면 서비스 수업 먼저
    W.passChange = log => {
      if (!log.use) return { message: '차감 여부를 선택해 주세요.' };
      if (log.use !== '차감') return { message: '미차감 · 수강권 잔여는 그대로예요' };
      const old = m.l[idx], raw = old && old.raw;
      if (raw && raw.passId && raw.date === log.d && raw.kind === log.kind && (raw.use || '차감') === '차감') { const p = byId(u, raw.passId); return { message: '이미 ' + (p ? pname(p) : '수강권') + '에서 차감된 수업이에요 (그대로 유지)' }; }
      const nx = planOf(u).next || {}, held = listOf(u).find(p => LIVE.includes(p.state) && passHeld(p, log.d));
      if (held) return { error: '홀딩 기간이에요. 홀딩을 해제한 뒤 차감 수업을 기록해 주세요.' };
      const id = log.kind === '서비스' ? nx.service : nx.regular, p = id && byId(u, id);
      if (!p) return { message: nx.block === 'refund' ? '환불 처리 대기 중이라 지금은 차감 대기로 저장돼요. 대표가 환불을 완료하면 다음 수강권에서 차감돼요.' : '차감할 수강권이 없어요. 저장하면 차감 대기로 남고, 수강권을 등록하면 자동으로 차감돼요.' };
      const L = log.kind === '서비스' ? p.usage.leftService : p.usage.leftRegular;
      return { message: pname(p) + (p.state === '예정' ? ' (이 수업부터 시작)' : '') + '에서 ' + (log.kind === '서비스' ? '서비스' : '유료') + ' 1회 차감 · 잔여 ' + L + ' → ' + (L - 1) + '회' + (log.d !== D ? ' (오늘 기준 안내, 저장할 때 날짜에 맞춰 서버가 정해요)' : '') };
    };
    T.afterLessonStart = () => {
      const nx = planOf(u).next || {}, f = document.querySelector('main form'); if (!f || !f.elements.kind || !nx.suggestService) return;
      f.elements.kind.value = '서비스'; W.syncLesson(f); f.dispatchEvent(new Event('change'));
      const est = f.querySelector('#passEstimate'); if (est) est.insertAdjacentHTML('afterend', '<p class=muted id=svcPick><small>유료 횟수를 모두 사용해서 서비스 수업으로 골랐어요. 정규 수업이면 수업 유형을 바꿔 주세요.</small></p>');
    };
  }

  function lessonUi() {
    const W = window;
    if (!document.getElementById('teamFix1')) document.head.insertAdjacentHTML('beforeend', '<style id=teamFix1>' +
      '.appLine{display:flex;align-items:center;justify-content:space-between;width:100%;margin-top:13px;padding:12px 0 0;border-top:1px solid #ffffff22;color:#fff;font-weight:650;font-size:14px}.appLine b{font-size:13px;color:#ffe078;font-weight:650}.appLine b::after{content:" ›";color:#aaa}.appLine b.warn{color:#ffb36b}.appLine b.stop{color:#ff8a7a}.stage.warn{background:#fff0dd;color:#aa530c}.stage.stop{background:#ffebee;color:#b52e3c}.appAdmin{margin:12px 0;padding:12px 14px;border:1px solid #eee7d6;border-radius:16px;background:#fff}.appAdmin form{margin-top:10px!important}' +
      '.payRow{align-items:flex-start}.payAmt{display:flex;flex-direction:column;align-items:flex-end;text-align:right;gap:2px;min-width:0}.payAmt strong{font-size:16px;font-weight:800;white-space:nowrap}.payAmt small{color:#8a877f;font-size:12.5px;white-space:nowrap;display:flex;gap:6px;justify-content:flex-end}.payAmt .num,.payRow .num{white-space:nowrap;font-variant-numeric:tabular-nums}' +
      '.lessonBar{display:flex;gap:8px;margin-top:14px;align-items:stretch}.lessonBar button{margin:0;border-radius:15px;font-weight:800;padding:15px 12px;font-size:15px}.lessonBar .draftBtn{flex:0 0 auto;background:#fff;color:#3a3a3d;border:1px solid #d9d5c8;font-weight:700}.lessonBar .doneBtn{flex:1;background:#ffe17a;color:#232326}.lessonBar .plainBtn{flex:1;background:#272729;color:#ffe582}' +
      '.lessonBar[data-plain="1"] .draftBtn,.lessonBar[data-plain="1"] .doneBtn,.lessonBar[data-plain="0"] .plainBtn{display:none}' +
      '.condDay summary{flex-direction:column;align-items:flex-start;justify-content:center;gap:2px;list-style:none;padding:6px 0}.condDay summary::-webkit-details-marker{display:none}.condDay summary::before{display:none}.condDay summary span::before{content:"＋ "}.condDay[open] summary span::before{content:"− "}.condDay summary small{color:#8a877f;font-weight:600;padding-left:18px}.condDay+.condDay{border-top:1px solid #eeece6}.condDay dl{display:grid;grid-template-columns:auto 1fr;gap:6px 12px;margin:6px 0 10px;font-size:14px}.condDay dt{color:#8a877f}.condDay dd{margin:0;text-align:right;overflow-wrap:anywhere}' +
      '.condDay summary small{display:inline-block}.mlgM+.mlgM{border-top:1px solid #eeece6}.mlgH{display:flex;align-items:center;gap:8px;width:100%;min-height:48px;text-align:left}.mlgH b{font-size:15px;font-weight:650}.mlgN{color:#8a877f;font-size:13px}.mlgH::after{content:"";width:7px;height:7px;margin:0 5px 4px auto;border:solid #8a877f;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}.mlgH[aria-expanded=true]::after{transform:rotate(-135deg);margin-bottom:-4px}.mlgB{padding-bottom:8px}.mlgB[hidden]{display:none}.mlgB>.box{border:0!important;box-shadow:none!important;padding:10px 0!important;margin:0!important}.mlgI{padding:9px 0}.mlgI+.mlgI{border-top:1px solid #f3f1ea}.mlgI p{margin:4px 0 0}.mlgW{color:#aa530c;font-size:12px;font-weight:600}.chartbox.mlgDark{padding:14px 16px 12px}.mlgDark .mlgT{gap:10px;margin-bottom:10px}.mlgDark .mlgPart{margin-bottom:8px}.mlgDark .mlgKey{margin:0 0 -8px}.mlgDark .mlgT h2{font-size:17px}.mlgDark .mlgR{display:flex;width:100%;border-radius:12px}.mlgDark .mlgR button{flex:1 1 auto;min-height:36px;padding:0 4px;border-radius:9px}.mlgP{display:flex;align-items:center;justify-content:center;gap:4px;margin:14px 0 4px}.mlgP button{width:46px;height:46px;font-size:27px;line-height:1;border-radius:50%}.mlgP button:disabled{opacity:.22}.mlgP label{position:relative;min-width:150px;margin:0;text-align:center;font-size:18px}.mlgP label b{font-weight:700}.mlgP select{position:absolute;inset:0;width:100%;height:100%;margin:0;opacity:0}.mlgH2{margin:0 0 4px;font-size:17px}.mlgH2 small{font-size:13px;font-weight:500}.mlgH2 .warn{font-size:13px;font-weight:500}' +
      '.dietPick{display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 2px}.dietPick label{flex:1 1 30%;margin:0}.dietPick input{position:absolute;opacity:0}.dietPick span{display:block;text-align:center;padding:10px 6px;border:1px solid #d9d5c8;border-radius:12px;background:#fff;font-size:13px;font-weight:650}.dietPick input:checked+span{background:#272729;color:#ffe582;border-color:#272729}' +
      '.passBox{padding:14px}.passHead{gap:8px;align-items:center;margin-bottom:8px}.passHead strong{font-size:20px}.passAlert{margin:4px 0 8px;padding:8px 10px;border-radius:10px;background:#fff1be;color:#503b10;font-weight:750;font-size:13.5px}.passNext{margin:4px 0 8px;font-size:13px;color:#5f5c55}.passBox .passCard{margin-top:8px}.passBox .pc_up{outline:2px dashed #e8cf6a;outline-offset:-2px;background:#3a3a3d}' +
      '#busyPill{position:fixed;left:50%;top:calc(env(safe-area-inset-top,0px) + 10px);transform:translate(-50%,-16px);opacity:0;pointer-events:none;z-index:99;background:#272729;color:#ffe582;font-size:13px;font-weight:750;padding:8px 14px;border-radius:99px;box-shadow:0 6px 18px rgba(0,0,0,.18);transition:opacity .15s,transform .15s}#busyPill.on{opacity:1;transform:translate(-50%,0)}#busyPill::before{content:"";display:inline-block;width:10px;height:10px;margin-right:7px;border:2px solid #ffe582;border-right-color:transparent;border-radius:50%;vertical-align:-1px;animation:bspin .7s linear infinite}@keyframes bspin{to{transform:rotate(360deg)}}' +
      '.draftCard{border:1px dashed #d9c77a;background:#fffbea}.draftTag{display:inline-block;padding:2px 8px;border-radius:99px;background:#ffe17a;color:#232326;font-size:12px;font-weight:800}</style>');
    const DIETS = Object.keys(DIET);
    const origFields = W.fields, origSave = W.saveForm, origSync = W.syncLesson;
    W.fields = z => {
      let h = origFields(z);
      const tail = '<button class=btn>저장</button></form>';
      if (z === 'c') {   // 컨디션 + 수면 시간·식단 관리·식단 메모 (회원 메모는 회원이 쓴 그대로 보여 줘요)
        const o = m.c[idx] || {}, d = o.d || day, msg = (T.raw.msgs || []).find(x => x.clientId === cidOf(u) && x.date === d);
        const extra = '<label>수면 시간 (시간)<input name=sleepH type=number inputmode=decimal min=0 max=24 step=0.5 placeholder="예: 7" value="' + esc(o.sleepH ?? '') + '"></label>' +
          '<div><b>식단 관리</b><div class=dietPick>' + ['', ...DIETS].map(k => '<label><input type=radio name=diet value="' + k + '"' + ((o.diet || '') === k ? ' checked' : '') + '><span>' + (k ? DIET[k] : '선택 안 함') + '</span></label>').join('') + '</div></div>' +
          '<label>식단 메모<textarea name=dietMemo maxlength=300 placeholder="예: 저녁 야식, 단백질 챙김">' + esc(o.dietMemo || '') + '</textarea></label>' +
          (msg && msg.text ? '<p class=muted><small>회원 메모</small><br>' + esc(msg.text) + '</p>' : '') +
          '<p class=muted><small>회원이 직접 보내지 못한 날은 강사가 대신 입력·수정할 수 있어요. 수강권 차감·급여와는 상관없어요.</small></p>';
        return h.replace(tail, extra + tail);
      }
      if (z === 'a') { T.exPicked = null; T.exF = { tab: 'all', part: '', lv: '' }; }
      if (z === 'a') {   // [12-18] 과제 이름: 운동 라이브러리 검색·선택(화면 안 목록) → 운동명·하는 방법·영상·느낌·중단 기준 자동 입력. 직접 입력도 그대로
        h = h.replace(/<datalist id=lib>[\s\S]*?<\/datalist>/, '')
          .replace(/(<input name="name" type="text" value="[^"]*" required) list=lib>/, '$1 placeholder="운동 이름 검색 또는 직접 입력" autocomplete=off autocorrect=off spellcheck=false enterkeyhint=done role=combobox aria-autocomplete=list aria-expanded=false aria-controls=exLib onfocus="TEAM.exFocus(this)" oninput="TEAM.exShow(this)" onkeydown="if(event.key===\'Enter\'){event.preventDefault();TEAM.exHide();this.blur()}">')
          .replace(/(<input name="name"[^>]*>)<\/label>/, '$1</label><div id=exLib class=exLib role=listbox aria-label="운동 라이브러리" hidden></div><small id=exLibNote class=exLibNote aria-live=polite>라이브러리에서 고르면 하는 방법·영상 링크·느낌·중단 기준을 함께 불러와요.</small>')
          .replace('<label>하는 방법<textarea name="note">', '<label>하는 방법 <small class=muted>(한 줄에 한 단계)</small><textarea name="note" rows=4>');
        return h;
      }
      if (z === 'l') {   // 수업일지: 수면·식단 입력 없음. 하단 버튼 = 임시저장 / 수업 완료 및 전송 (일반 운동기록은 기록 저장)
        const o = m.l[idx] || {}, done = !!(o.raw && o.raw.kind), plain = (o.kind || '정규 PT') === '일반 운동기록';
        h = h.replace(/<details><summary>이전 코치 입력 기록<\/summary>[\s\S]*?<\/details>/, '');
        const bar = '<div class=lessonBar data-plain="' + (plain ? 1 : 0) + '">' + (done ? '' : '<button class=draftBtn name=mode value=draft>임시저장</button>') +
          '<button class=doneBtn name=mode value=done>' + (done ? '수정 완료 및 전송' : '수업 완료 및 전송') + '</button><button class=plainBtn name=mode value=plain>기록 저장</button></div>' +
          (T.draftId ? '<p class=muted><small><span class=draftTag>임시저장</span> 이어서 작성 중이에요. 회원앱에는 아직 보이지 않아요.</small></p>' : done ? '' : '<p class=muted><small>수업 완료 및 전송을 누르면 수강권 차감·급여·수업 횟수에 반영되고 회원앱에 자동으로 보내져요.</small></p>');
        const tsel = admin && !plain ? '<label>실제 진행 강사 <small class=muted>(대체 수업일 때만 바꿔 주세요)</small><select name=teacher><option value="">자동 · 예약 강사 (예약 없으면 작성자)</option>' + T.codes.map((code, c) => crew[c] ? '<option value="' + esc(code) + '"' + ((o.raw && o.raw.teacher) === code ? ' selected' : '') + '>' + esc(crew[c]) + '</option>' : '').join('') + '</select></label>' : '';
        return h.replace(tail, tsel + bar + '</form>');
      }
      return h;
    };
    W.saveForm = e => { if (T.saving) { e.preventDefault(); return; } if (edit === 'l') T.lessonMode = (e.submitter && e.submitter.value) || 'done'; e.target.querySelectorAll('button').forEach(b => { b.disabled = true; }); if (e.submitter) e.submitter.textContent = '저장하는 중…'; T.saving = true; setTimeout(() => { T.saving = false; }, 1500); return origSave(e); };   // 저장 중 표시 · 중복 클릭 막기
    W.syncLesson = f => { origSync(f); const bar = f.querySelector('.lessonBar'); if (bar) bar.dataset.plain = f.elements.kind.value === '일반 운동기록' ? 1 : 0; };
    // 컨디션 탭: 위에서 고른 달만 보여 주고, 날짜를 펼치면 수면 시간·식단·회원 메모까지
    T.condLog = () => {
      const cid = cidOf(u), msgs = {}; (T.raw.msgs || []).forEach(x => { if (x.clientId === cid) msgs[x.date] = x; });
      const legacy = {}; m.l.forEach(x => { if (x.hours != null || x.sleep || x.diet || x.food) legacy[x.d] = x; });
      const days = [...new Set(m.c.map(x => x.d).concat(Object.keys(legacy)))].sort((p, q) => q.localeCompare(p));
      const dd = (l, v) => v === '' || v == null ? '' : '<dt>' + l + '</dt><dd>' + v + '</dd>';
      const jOf = {}; m.c.forEach((x, j) => { if (jOf[x.d] == null) jOf[x.d] = j; });
      const wait = d => !!(msgs[d] && msgs[d].text && !msgs[d].read);
      const list = l => l.map(d => {
        const j = jOf[d] == null ? -1 : jOf[d], c = m.c[j], g = legacy[d], ms = msgs[d];
        return '<details class=condDay><summary><span>' + md(d) + (c ? ' · ' + esc(c.by) : ' · 예전 수업일지') + (wait(d) ? ' <b class=mlgW>메모 미확인</b>' : '') + '</span><small>' + (c ? '수면 ' + c.x + ' · 피로 ' + c.y + ' · 스트레스 ' + c.z : '') + (c && c.sleepH !== '' ? ' · ' + c.sleepH + '시간' : '') + '</small></summary><dl>' +
          (c ? dd('수면 시간', c.sleepH !== '' ? c.sleepH + '시간' : '–') + dd('수면의 질', c.x) + dd('근육 피로도', c.y) + dd('스트레스', c.z) + dd('식단 관리', c.diet ? esc(DIET[c.diet]) : '–') + dd('식단 메모', esc(c.dietMemo)) : '') +
          dd('회원 메모', ms && ms.text ? esc(ms.text) : '') +
          (g ? dd('예전 수업일지 수면·식단', [g.hours != null ? g.hours + '시간' : '', g.sleep, g.diet, g.food].filter(Boolean).map(esc).join(' · ')) : '') + '</dl>' +
          (j >= 0 ? change('c', j) : bt('이 날짜 컨디션 입력', "start('c');datePick('" + d + "')")) + '</details>';
      }).join('');
      return T.condPager(cid, days, list);
    };
    // 수업일지 탭: 임시저장 목록(이어서 작성·삭제) + 수업 카드에서 수면·식단 접힘 제거 (컨디션 탭에서 봐요)
    const origLogs = W.logs;
    W.logs = () => {
      let h = origLogs().replace(/<details><summary>(이전 수면 · 식단 기록|회원이 보낸 수면 · 식단)<\/summary>[\s\S]*?<\/details>/g, '');
      if (edit) return h;
      const ds = T.drafts.filter(d => d.clientId === cidOf(u)).sort((p, q) => q.date.localeCompare(p.date));
      if (!ds.length) return h;
      const cards = ds.map(d => '<section class="box pad draftCard">' + row('<span class=draftTag>임시저장</span> ' + md(d.date) + ' · ' + esc(d.rec.status === '당일 취소·노쇼' ? '당일 취소 (노쇼)' : d.rec.kind || ''), bt('이어서 작성', "lessonDraftOpen('" + d._id + "')", 'mini hot') + bt('삭제', "lessonDraftDel('" + d._id + "')")) +
        '<p>' + esc(d.rec.ex || '') + '</p><small>' + esc(d.byName || '') + ' · ' + esc(String(d.at || '').slice(0, 10)) + ' 저장 · 회원앱 미공개 · 차감·급여 미반영</small></section>').join('');
      const mark = title('누적 기록');
      return h.includes(mark) ? h.replace(mark, title('임시저장 ' + ds.length + '건') + cards + mark) : cards + h;
    };
    W.lessonDraftOpen = id => {
      const d = T.drafts.find(x => x._id === id); if (!d) return;
      W.start('l'); idx = -1; day = d.date; T.draftId = id; W.show();
      const f = document.querySelector('main form'); if (!f) return; const a = f.elements, r = d.rec, put = (k, v) => { if (a[k] != null && v != null) a[k].value = v; };
      put('d', r.date); put('status', r.status || '진행'); put('kind', r.kind || '정규 PT'); W.syncLesson(f);
      put('use', r.use); put('salary', r.salary); put('reason', r.reason); put('name', r.ex); put('sets', r.sets); put('rpe', r.rpe); put('min', r.mins); put('vas', r.vas); put('area', r.painNote); put('comment', r.coachMemo);
    };
    // ＋ 일지 기록은 항상 새 기록으로 열어요 (오늘 기록이 있으면 저장할 때 '같은 날짜' 안내 · 덮어쓰지 않음)
    const origStart = W.start;
    W.start = (z, j = -1) => { origStart(z, j); if (z === 'l' && j < 0 && idx >= 0) { idx = -1; T.reqId = ''; W.show(); } else if (z === 'l') T.reqId = ''; if (z === 'l' && j < 0 && T.afterLessonStart) T.afterLessonStart(); };
    W.passOn = (i, date = D) => passes.get(i)?.find(p => p.start <= date && date <= p.end && (!p.stop || date <= p.stop.date));
    /* 수강 중단 · 환불 (서버 TeamApp tpass stop/refund/unstop) — 담당 강사·대표 요청, 실제 환불 완료는 대표 */
    W.stopActions = i => {
      const p = lastPass(i); if (!p) return '';
      const mine = admin || own(i) === me();
      if (p.stop) {
        const st = p.stop, tag = st.status === '완료' ? '환불 완료' : st.status === '대기' ? '환불 대기 · 대표 확인' : '수강 중단';
        return box(row('수강 중단', '<span class=stage>' + tag + '</span>') + '<p>' + esc(st.reason) + '</p><small>' + st.date + ' 중단' + (st.amount ? ' · 환불 요청 ' + won(st.amount) : '') + (st.status === '완료' ? ' · 실제 환불 ' + esc(st.method || '') + ' ' + won(st.actual) + ' (' + st.completed + ')' : '') + '</small>' +
          (admin && st.status !== '완료' ? '<div class=line>' + (st.status === '대기' ? bt('환불 완료 기록', 'refundInbox()', 'mini hot') : '') + bt('중단 취소', "unstopPass('" + st.passId + "'," + i + ')') + '</div>' : ''));
      }
      if (!passOn(i) || !mine) return '';
      return box(row('수강권 관리', bt('중단 · 환불 요청', 'stopForm(' + i + ')')));
    };
    W.stopForm = i => {
      const p = passOn(i); if (!p || (!admin && own(i) !== me())) return;
      panel('수강 중단 · 환불 요청', '<form onsubmit="event.preventDefault();requestRefund(' + i + ',this)"><p>' + esc(names[i]) + ' · ' + (p.type === 'migrate' ? '이관 수강권 · ' : '') + '결제 ' + won(p.cost) + '</p><label>중단일<input type=date name=date value="' + D + '" min="' + p.start + '" max="' + D + '" required></label><label>중단 사유<textarea name=reason required maxlength=200></textarea></label><label>환불 요청액 (원) · 환불 없이 중단이면 0<input type=number name=amount min=0 max="' + p.cost + '" step=1 value=0 required></label><p class=muted><small>중단일까지의 수업만 차감되고, 그 뒤로는 차감되지 않아요. 환불 요청액이 있으면 대표 알림에 환불 요청으로 남아요. 실제 환불 완료는 대표가 기록해요.</small></p><button class=btn>중단하고 대표에게 전달</button></form>');
    };
    W.requestRefund = async (i, form) => {
      const p = passOn(i), f = Object.fromEntries(new FormData(form)), amount = Number(f.amount);
      if (!p || !String(f.reason || '').trim() || !Number.isSafeInteger(amount) || amount < 0 || amount > p.cost) return alert('중단 사유와 환불 요청액을 확인해 주세요.');
      if (!confirm(amount > 0 ? '수강권을 중단하고 환불 요청 ' + won(amount) + '을 대표에게 전달할까요?' : '환불 없이 수강권을 중단할까요?')) return;
      try { await teamOp({ op: 'tpass', act: 'stop', clientId: cidOf(i), id: p._id, date: f.date, reason: f.reason, amount }, amount > 0 ? '수강권을 중단하고 대표에게 환불 요청을 남겼어요' : '수강권을 중단했어요'); sheet.close(); await reload(); info(i); }
      catch (e) { alert(errMsg(e)); }
    };
    /* [12-18] 잘못 입력한 수강권 삭제 (대표만, 서버도 대표만). 사유 필수 → 차감된 수업이 있으면 건수·내역을 보여 주고 한 번 더 눌러야 지워요 */
    W.passDel = (i, id, srv) => {
      const p = (passes.get(i) || []).find(x => x._id === id); if (!p || !admin) return;
      const pname = x => 'PT ' + x.regular + '회' + (x.service ? ' + 서비스 ' + x.service + '회' : ''), period = x => x.start ? x.start + ' ~ ' + x.end : '소진 후 자동 시작 · 이용기간 ' + x.days + '일';
      const ls = srv ? srv.lessons : [], locked = srv && (srv.error === 'PAY_LOCKED' || srv.error === 'HAS_LESSONS_BLOCKED');
      const warn = locked ? '<p class="passAlert warn">급여 정산이 확정·지급·마감된 달(' + esc(srv.months.join(', ')) + ')의 수업이 연결돼 있어 삭제할 수 없어요. 급여 정산에서 확정을 취소한 뒤 다시 시도해 주세요.</p>'
        : srv && srv.error === 'HAS_LESSONS_BLOCKED' ? '<p class="passAlert warn">차감된 수업이 있는 수강권은 삭제하지 않도록 설정돼 있어요 (' + ls.length + '건).</p>'
        : ls.length ? '<p class="passAlert warn">이 수강권에서 차감된 수업 ' + ls.length + '건이 있어요. ' + (srv.policy === 'reassign' ? '삭제하면 연결을 풀고 남은 수강권에 다시 차감해요(없으면 차감 대기).' : "삭제하면 연결만 풀리고 '미연결'로 표시돼요. 다른 수강권에서 자동으로 다시 차감하지 않아요. 급여는 급여 정산의 수기 조정으로 맞춰 주세요.") + ' 수업 기록은 지우지 않아요.</p>' + ls.map(l => '<small>' + esc(l.date) + ' · ' + esc(l.kind) + (l.status && l.status !== '진행' ? ' · ' + esc(l.status) : '') + ' · ' + esc(l.from) + ' 1회</small>').join('<br>') : '';
      panel('수강권 삭제', box('<b>' + esc(pname(p)) + '</b><p>' + esc(period(p)) + '</p><small>결제 ' + esc(p.paid || '') + ' ' + won(p.cost) + (p.type === 'migrate' ? ' · 이관(매출 제외)' : ' · 삭제하면 그 달 매출에서 빠져요') + '</small>') + warn +
        (locked ? '' : '<form id=passDelForm onsubmit="event.preventDefault();passDelGo(' + i + ',&quot;' + esc(id) + '&quot;,this)"><label>삭제 사유 (필수)<input name=reason maxlength=200 required minlength=2 placeholder="예: 횟수 잘못 입력, 중복 등록" value="' + esc(srv && srv.reason || '') + '"></label><small>원래 내용·사유·삭제자·시각은 대표 알림의 삭제 이력에 남아요.</small><button class=btn>' + (ls.length ? '연결 수업 ' + ls.length + '건 ' + (srv.policy === 'reassign' ? '다시 배정하고' : '미연결로 두고') + ' 삭제' : '삭제') + '</button></form>'));
      const f = $('#passDelForm'); if (f && srv && srv.error === 'HAS_LESSONS') f.dataset.confirm = String(ls.length);
    };
    W.passDelGo = async (i, id, f) => {
      const reason = String(f.elements.reason.value || '').trim(); if (reason.length < 2) { alert(ERR.NEED_REASON); return; }
      const req = { op: 'tpass', act: 'del', clientId: cidOf(i), id, reason }; if (f.dataset.confirm) req.confirm = Number(f.dataset.confirm);
      try { const r = await teamOp(req, ''); sheet.close(); await reload(); info(i); toast('수강권을 삭제했어요' + (r.lessons && r.lessons.length ? ' · 수업 ' + r.lessons.length + '건 ' + (r.policy === 'reassign' ? '다시 배정' : '미연결') : '')); }
      catch (e) { if (e.r && ['HAS_LESSONS', 'PAY_LOCKED', 'HAS_LESSONS_BLOCKED'].includes(e.message)) W.passDel(i, id, { error: e.message, policy: e.r.policy || '', lessons: e.r.lessons || [], months: e.r.months || [], reason }); else alert(errMsg(e)); }
    };
    W.unstopPass = async (id, i) => {
      const p = (passes.get(i) || []).find(x => x._id === id); if (!p || !confirm('수강 중단을 취소할까요? 중단 기록은 이력에 남아요.')) return;
      try { await teamOp({ op: 'tpass', act: 'unstop', clientId: cidOf(i), id }, '중단을 취소했어요'); sheet.close(); await reload(); info(i); } catch (e) { alert(errMsg(e)); }
    };
    W.refundInbox = () => {
      if (!admin) return;
      const list = refunds.filter(r => r.status === '대기').concat(refunds.filter(r => r.status === '완료').slice(-10));
      panel('환불 요청', list.map(r => box(row(esc(names[r.i]), '<span class=stage>' + (r.status === '대기' ? '대기' : '완료') + '</span>') + '<p>요청 ' + won(r.amount) + ' · ' + r.date + ' 중단</p><p class=keep>' + esc(r.reason) + '</p><small>담당 강사 ' + esc(r.coachName) + '</small>' +
        (r.status === '대기' ? '<form onsubmit="event.preventDefault();finishRefund(\'' + r.passId + '\',' + r.i + ',this)"><label>실제 환불액 (원)<input type=number min=0 step=1 max="' + lastRefundLimit(r) + '" name=amount value="' + r.amount + '" required></label><label>실제 환불일<input type=date name=refundedOn min="' + r.saleDate + '" max="' + D + '" value="' + D + '" required></label><fieldset class=payChoices><legend>환불 수단</legend>' + T.methods.map((name, j) => '<label><input type=radio name=method value="' + name + '"' + (j ? '' : ' required') + '><span>' + name + '</span></label>').join('') + '</fieldset><button class=btn>실제 환불 완료 기록</button></form>' : '<p>실제 환불 ' + esc(r.method || '') + ' ' + won(r.actual) + ' · ' + r.completed + '</p>'))).join('') || empty);
    };
    W.lastRefundLimit = r => ((passes.get(r.i) || []).find(p => p._id === r.passId) || {}).cost || 0;
    W.finishRefund = async (id, i, form) => {
      const v = Object.fromEntries(new FormData(form)), amount = Number(v.amount);
      if (!v.method || !Number.isSafeInteger(amount) || amount < 0) return alert('환불액과 환불 수단을 확인해 주세요.');
      if (!confirm('별도로 처리한 환불 ' + won(amount) + '(' + v.method + ')을 완료로 기록할까요? 매출현황에 ' + v.refundedOn + ' 환불로 반영돼요.')) return;
      try { await teamOp({ op: 'tpass', act: 'refund', clientId: cidOf(i), id, actual: amount, refundedOn: v.refundedOn, method: v.method }, '환불 완료를 기록했어요'); await reload(); W.refundInbox(); } catch (e) { alert(errMsg(e)); }
    };
    /* 매출현황: 대표만, 열 때마다 대표 비밀번호를 다시 확인 (서버 tsales) */
    let salesKey = '', salesM = T.today.slice(0, 7);
    W.salesTab = () => {
      if (!admin) return;
      if (salesKey) return W.salesPanel();
      panel('대표 전용 매출현황', '<form onsubmit="event.preventDefault();unlockSales(this)"><label>대표 비밀번호 다시 입력<input name=pin type=password autocomplete=current-password required></label><p id=pinError role=alert></p><button class=btn>열기</button></form>');
    };
    W.unlockSales = async form => {
      const pin = new FormData(form).get('pin');
      try { T.sales = await rpc({ op: 'tsales', month: salesM, _pass: pin }); salesKey = pin; W.salesPanel(true); }
      catch (e) { const el = $('#pinError'); if (el) el.textContent = e.message === 'BAD_PASS' || e.message === 'FORBIDDEN' ? '비밀번호를 확인해 주세요.' : errMsg(e); }
    };
    W.salesPanel = async fresh => {
      if (!admin || !salesKey) return;
      if (!fresh) { try { T.sales = await rpc({ op: 'tsales', month: salesM, _pass: salesKey }); } catch (e) { salesKey = ''; return W.salesTab(); } }
      const S = T.sales, by = S.byMethod || {};
      panel('대표 전용 매출현황', '<label>조회 월<input type=month value="' + salesM + '" onchange="if(this.value){setSalesMonth(this.value)}"></label>' +
        box(row('결제 합계', won(S.gross)) + Object.keys(by).map(k => row(k, '<span class=num>' + won(by[k].paid) + (by[k].refund ? ' · 환불 −' + won(by[k].refund) : '') + '</span>')).join('') + row('완료된 환불', '−' + won(S.returned)) + row('환불 반영 매출', '<b>' + won(S.net) + '</b>') + '<small>신규 결제는 결제일, 환불은 실제 환불일 기준이에요. 기존 수강권 이관은 결제에 넣지 않아요.</small>') +
        (S.pending.length ? title('환불 대기 · ' + S.pending.length + '건') + table(['중단일', '회원 / 강사', '요청액'], S.pending.map(x => [md(x.date), esc(x.member) + '<small class=salesCoach>' + esc(x.coach) + '</small>', won(x.amount)])) + bt('환불 처리', 'refundInbox()', 'btn') : '') +
        title('결제 · ' + S.payments.length + '건') + (S.payments.length ? table(['결제일', '회원 / 강사', '결제수단', '금액'], S.payments.map(x => [md(x.date), esc(x.member) + '<small class=salesCoach>' + esc(x.coach) + '</small>', x.methods.map(y => esc(y.method) + (x.methods.length > 1 ? ' ' + won(y.amount) : '')).join('<br>'), won(x.amount)])) : empty) +
        title('완료 환불 · ' + S.refunds.length + '건') + (S.refunds.length ? table(['환불일', '회원 / 강사', '수단', '환불액'], S.refunds.map(x => [md(x.date), esc(x.member) + (x.migrate ? ' (이관)' : '') + '<small class=salesCoach>' + esc(x.coach) + '</small>', esc(x.method), won(x.amount)])) : empty) +
        bt('잠그기', "lockSales()", 'btn'));
    };
    W.setSalesMonth = v => { salesM = v; W.salesPanel(); };
    W.lockSales = () => { salesKey = ''; T.sales = null; sheet.close(); };
    W.lessonDraftDel = async id => {
      const d = T.drafts.find(x => x._id === id); if (!d || !confirm('임시저장한 일지를 지울까요?')) return;
      try { await teamOp({ op: 'tlesson', act: 'undraft', clientId: d.clientId, id }, '임시저장을 지웠어요'); } catch (e) { alert(errMsg(e)); }
      reload();
    };
  }

  /* ── [12-18 진우님] 아이폰 상단 상태바 색 = 지금 화면 배경색 (팝업이 열리면 같이 어둡게, 홈 화면 앱 포함) ──
     Safari 26 은 theme-color 대신 body 배경·맨 위 고정 요소 색으로 상태바를 칠하고, 예전 iOS·홈 화면 앱은 theme-color 를 써요 → 둘 다 맞춰요 */
  const SB = { top: '#fcf9ef', white: '#ffffff', dim: [17, 17, 17, 0x77 / 255] };   // dim = v37 dialog::backdrop #1117
  const hex2 = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
  const blend = (h, d) => '#' + hex2(h).map(c => Math.round(c * (1 - d[3]) + d[0] * d[3]).toString(16).padStart(2, '0')).join('');
  let sbLast = '';
  function syncTop() {
    const app = document.getElementById('app'), exam = document.getElementById('examOverlay');
    let c = exam ? SB.white : app && app.classList.contains('white') ? SB.white : SB.top;
    if (!exam && document.querySelector('dialog[open]')) c = blend(c, SB.dim);
    const host = (!exam && document.querySelector('dialog[open]')) || document.body, cur = document.getElementById('sbar');
    if (c === sbLast && cur && cur.parentNode === host) return; sbLast = c;
    let m = document.querySelector('meta[name=theme-color]'); if (!m) { m = document.createElement('meta'); m.name = 'theme-color'; document.head.appendChild(m); }
    m.setAttribute('content', c);
    document.documentElement.style.backgroundColor = c; document.body.style.backgroundColor = c;
    const old = document.getElementById('sbar'), el = document.createElement('div');   // 새 요소로 바꿔 끼워야 Safari 가 색을 다시 읽어요
    el.id = 'sbar'; el.setAttribute('aria-hidden', 'true'); el.style.backgroundColor = c;
    const dlg = !exam && document.querySelector('dialog[open]');   // 팝업이 열려 있으면 팝업 안(맨 위 층)에 넣어서 배경 어둡게 한 것과 겹쳐 두 번 어두워지지 않게
    if (old) old.remove();
    (dlg || document.body).appendChild(el);
  }
  T.syncTop = syncTop;
  let sbT = 0; const sbKick = () => { cancelAnimationFrame(sbT); sbT = requestAnimationFrame(syncTop); };
  new MutationObserver(sbKick).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'class'] });
  document.addEventListener('close', sbKick, true);

  /* ── [12-18 진우님] 모바일 입력칸·팝업 공통 모양 + 검사 결과·운동 라이브러리 선택 화면 ── */
  document.head.insertAdjacentHTML('beforeend', '<style id=teamFix3>' +
    'html,body{background:' + SB.top + '}' +
    '#sbar{position:fixed;left:0;right:0;top:0;width:100vw;height:env(safe-area-inset-top,0px);z-index:9998;pointer-events:none;margin:0;padding:0}' +   // 상태바 아래(가려진 영역)만 칠해요. 홈 화면 앱처럼 그 영역이 없으면 높이 0

    // 입력칸: 높이·모서리·여백 통일. iOS 날짜·시간 칸이 칸 밖으로 넘치거나 높이가 달라지는 것 막기
    '#app :is(input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),select),#sheet :is(input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]),select){box-sizing:border-box;height:48px;min-height:48px;margin:6px 0 0;padding:12px;border:1px solid #dfddd6;border-radius:12px;font-size:16px;line-height:22px;width:100%;max-width:100%;min-width:0;background-color:#fff}' +   // 높이 48 = 위아래 12 + 글줄 22 + 테두리 → 날짜·시간 칸도 글자가 가운데

    '#app .search input,#app .search input:not([type=checkbox]),#app input.mono{height:auto!important;min-height:0!important;line-height:inherit!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;background:none!important}' +
    '#app .cal input[type=date]{text-align:center;font-size:15px}#app .cal input::-webkit-date-and-time-value{text-align:center}#app .cal input[type=date]{margin:0}' +
    // [12-18 진우님] 회원관리: 검색 ↔ 월 16 · 월 ↔ 상태 필터 20 · 상태 필터 ↔ 회원 목록 16
    '#app .search+.monthbar{margin:16px 0 0}#app .monthbar+#results>.memberPassTotals{margin:20px 0 16px}#app .monthbar+#results>.memberPassTotals+.roster{margin-top:0}' +
    'input:is([type=date],[type=time],[type=datetime-local],[type=month],[type=week]){-webkit-appearance:none;appearance:none;display:block;text-align:left;min-inline-size:0}' +
    'input::-webkit-date-and-time-value{text-align:left;margin:0;padding:0;min-height:22px;line-height:22px}' +
    'input::-webkit-datetime-edit{padding:0;margin:0;line-height:22px}input::-webkit-datetime-edit-fields-wrapper{padding:0}' +
    'select{-webkit-appearance:none;appearance:none;padding-right:34px!important;background-image:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%278%27 viewBox=%270 0 12 8%27%3E%3Cpath d=%27M1 1.5l5 5 5-5%27 fill=%27none%27 stroke=%27%23777%27 stroke-width=%271.6%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 13px center;background-size:12px 8px}' +
    '#app textarea,#sheet textarea{box-sizing:border-box;width:100%;max-width:100%;min-width:0;margin:6px 0 0;padding:12px;border:1px solid #dfddd6;border-radius:12px;font-size:16px;line-height:1.55;min-height:96px}' +
    '#sheet{box-sizing:border-box;padding:20px 18px;overflow-x:hidden}#sheet form>*,#sheet .pair>*{min-width:0}' +
    '#sheet label,#app form label{margin:12px 0 0}' +
    '#app .pair,#sheet .pair,.pair{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);column-gap:10px!important;row-gap:0!important;align-items:end}.pair>*{min-width:0}#sheet .pair label,.pair label{margin:12px 0 0}' +
    '.pair input,.pair select{width:100%}' +
    '.pick label,.dietPick label{position:relative}.pick input,.dietPick input{left:0;top:0;width:1px;height:1px;margin:0}' +   // 숨긴 선택 단추가 팝업 오른쪽 밖으로 나가 가로로 밀리던 것
    // 검사 결과
    '.exRow{display:flex;align-items:center;gap:8px}.exRow .grow{min-width:0;line-height:1.45}.exRow .mini{flex:none;width:auto;min-width:52px;min-height:38px;margin:0;padding:7px 12px}.exRow .exResBtn{background:#2a292c;border-color:#2a292c;color:#fff}' +
    '.exSt{font-size:12px;color:#77736a}.exSt-ok{color:#3c7a4e}.exSt-stale{color:#b8620c;font-weight:700}' +
    '.exBack{display:inline-block;width:auto!important;margin:0 0 10px;padding:8px 14px}.exHead{margin:0 4px 10px;align-items:baseline}.exHead b{font-size:17px}.exHead small{color:#77736a}' +
    '.exPub .line{align-items:baseline;gap:8px}.exPub .line small{text-align:right}.exPub .btn{margin-top:10px}.exEdit{margin:0}' +
    '.exWho{margin:8px 5px 2px;font-size:11.5px;line-height:1.6;color:#d9d4c4}.exNote{font-size:12px;line-height:1.6;margin:10px 4px 4px}.exSmall{font-size:11.5px;line-height:1.6;margin-top:8px}' +
    '.exH{font-size:15px;margin:0 0 6px}.exSec{margin:22px 4px 10px;font-size:16px}' +
    '.memberAssessment .radar-values{width:100%;border-collapse:collapse;table-layout:fixed;font-size:12px;text-align:center}.memberAssessment .radar-values th,.memberAssessment .radar-values td{padding:7px 2px;border-top:1px solid #eeebe1}.memberAssessment .radar-values th:first-child{width:38%;text-align:left}.memberAssessment .radar-values td:last-child{color:#896215;font-weight:720}.memberAssessment .radar-values small{font-weight:400;color:#8a857a}' +
    '.cardio-change{margin:6px 0 0;font-size:12px;color:#e6dfcd}' +
    '.cardio-zone-list{display:grid;gap:5px;margin-top:8px}.cardio-zone{border:1px solid #eee7d7;border-radius:10px;background:#fcfaf4}' +
    '.cardio-zone summary,.cardio-peer summary{padding:8px;min-height:44px;display:flex;align-items:center;justify-content:space-between;gap:7px;cursor:pointer;list-style:none;font-size:13px;font-weight:680}.cardio-zone summary::-webkit-details-marker,.cardio-peer summary::-webkit-details-marker{display:none}' +
    '.cardio-zone summary::after,.cardio-peer summary::after{content:"+";color:#786b50}.cardio-zone[open] summary::after,.cardio-peer[open] summary::after{content:"−"}' +
    '.cardio-zone dl{margin:0;display:grid;grid-template-columns:1fr 1fr;gap:6px;padding:0 8px 8px}.cardio-zone dl div{display:grid;gap:3px;padding:6px;border-radius:7px;background:#f3eee2;overflow-wrap:anywhere}.cardio-zone dt{color:#6a6050;font-size:11px}.cardio-zone dd{color:#2f2b22;margin:0;font-size:12px;font-weight:650}' +
    '.cardio-goal{background:#fff3c3!important;border-color:#eee0a8!important}.cardio-goal strong{display:block;margin:4px 0;font-size:21px;color:#31291a}' +
    '.cardio-peer summary{padding:0;min-height:32px}.cardio-peer-value{margin:4px 0;font-size:17px;color:#52421f;font-weight:740}.cardio-peer-track{height:7px;margin:8px 0 3px;border-radius:99px;position:relative;background:#efebe1}.cardio-peer-track::before{position:absolute;inset:0 auto 0 0;width:var(--peer-position);border-radius:99px;background:#e7ba38;content:""}.cardio-peer-track::after{position:absolute;top:-2px;left:var(--peer-position);width:2px;height:11px;background:#5d4817;content:""}.cardio-peer-axis{display:flex;justify-content:space-between;color:#696256;font-size:10px}' +
    '.tabs.memberAssessmentTabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));overflow:visible}.memberAssessmentTabs button{white-space:nowrap;padding-inline:2px;min-width:0;font-size:14px;letter-spacing:-.04em}' +
    // 운동 라이브러리 고르기 (목록은 입력칸 바로 아래 화면 안에, 키보드에 가리지 않게)
    '.exLib{margin:6px 0 0;border:1px solid #e1ddd0;border-radius:14px;background:#fff;overflow:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;max-height:min(46vh,320px)}.exLib[hidden]{display:none}' +
    '.exLib button{display:block;width:100%;text-align:left;padding:11px 14px;border:0;border-top:1px solid #f0ede5;background:none;color:#232326;font-size:15px;line-height:1.35}.exLib button:first-child{border-top:0}.exLib button small{display:block;font-size:12px;color:#86827a;margin-top:2px}.exLib button:active,.exLib button:focus-visible{background:#fff6d5}' +
    '.exLibF{position:sticky;top:0;z-index:1;display:flex;gap:4px;align-items:center;padding:6px 8px;background:#fbfaf6;border-bottom:1px solid #eeeae0;flex-wrap:wrap}.exLib .exLibF button{display:inline-block;width:auto;padding:6px 10px;border:0;border-radius:999px;font-size:13px;font-weight:650;color:#4f4c46;background:none}.exLib .exLibF button[aria-pressed=true]{background:#ffdb62;color:#212124}' +
    '#exLib .exLibF select{min-height:34px!important;height:34px!important;padding:0 8px!important;font-size:13px!important;border-radius:10px!important;border:1px solid #dcd9d2;background-color:#fff;flex:1 1 30%;min-width:0;width:auto!important;margin:0!important}.exStar{font-style:normal;color:#f6b900;margin-right:4px}' +
    '.lvb{display:inline-block;margin-left:6px;padding:0 7px;border-radius:999px;font-size:11px;font-style:normal;font-weight:700;line-height:1.7;vertical-align:1px}.lvb.lv1{background:#e3f3e8;color:#2f6b45}.lvb.lv2{background:#e3eefb;color:#2f5687}.lvb.lv3{background:#fdebd9;color:#8f5418}.lvb.lv4{background:#eee6f8;color:#5e3f8a}' +
    '.exLib .exLibEmpty{padding:12px 14px;font-size:13px;color:#77736a;line-height:1.5}.exLibNote{display:block;margin:6px 2px 0;font-size:12.5px;line-height:1.55;color:#6e6a60}' +
    '</style>');
  syncTop();

  /* ── [12-18 진우님] 과제: 운동 라이브러리 검색·선택 → 운동명·하는 방법·영상 링크·느낌·중단 기준(+권장 횟수) 자동 입력 ──
     PC 운동 라이브러리와 같은 목록(PC 기본 예시 운동 + 센터에서 직접 추가한 운동, 예시 운동에 붙인 영상 포함).
     불러온 내용은 이 과제에만 복사돼요. 과제에서 고쳐도 라이브러리 원본은 바뀌지 않아요. 직접 입력도 그대로 돼요. */
  const exNorm = t => String(t || '').toLowerCase().replace(/\s+/g, '');
  /* [12-21] 운동사전 개편과 같은 규칙: 삭제(hidden)·강사별 즐겨찾기/최근 사용(pref)·기본 운동을 고친 문서(baseOf) · 영문명·부위·유형·난이도 */
  const LV_CLS = { '기초': 'lv1', '초급': 'lv2', '중급': 'lv3', '고급': 'lv4' };
  T.exSid = e => e.baseOf ? 'b:' + e.baseOf : e._b ? 'b:' + (e.muscle || '') + '|' + e.name : 'o:' + e._id;
  T.exPref = () => { const p = ((T.raw && T.raw.exercises) || []).find(e => e && e._id === 'pref_' + T.slot) || {}; return { fav: Array.isArray(p.fav) ? p.fav : [], recent: Array.isArray(p.recent) ? p.recent : [] }; };
  T.exLibrary = () => {
    const docs = ((T.raw && T.raw.exercises) || []).filter(e => e && !e.pref), vids = {}, key = e => (e.muscle || '') + '|' + e.name, PO = window.TEAM_EXPART || {};
    docs.filter(e => e.vidFor).forEach(e => { vids[e.vidFor] = e; });
    const base = (window.TEAM_EXLIB || []).map(e => Object.assign(typeof e === 'string' ? { name: e } : Object.assign({}, e), { _b: true }));
    const mine = docs.filter(e => !e.vidFor && e.name).map(e => { const o = Object.assign({}, e), b = base.find(x => x.name === e.name); if (!o.dose && b && b.dose) { o.dose = b.dose; o.dsets = o.dsets || b.dsets; } if (o.en === undefined && b && b.en) o.en = b.en; o.part = o.part || PO[o.muscle] || '기타'; o.kind = o.kind || (b && b.kind) || '근력·안정화'; return o; }), own = new Set();
    mine.forEach(e => { own.add(key(e)); if (e.baseOf) own.add(e.baseOf); });
    return base.filter(e => !own.has(key(e))).concat(mine).filter(e => !e.hidden).map(e => { const v = vids[key(e)] || (e.baseOf && vids[e.baseOf]); return e.video || !v ? e : Object.assign({}, e, { video: v.video || '' }); })
      .sort((p, q) => String(p.name).localeCompare(String(q.name), 'ko'));
  };
  const lvB = e => LV_CLS[e.lv] ? '<i class="lvb ' + LV_CLS[e.lv] + '">' + esc(e.lv) + '</i>' : '';
  T.exShow = inp => {
    const box = document.getElementById('exLib'); if (!box) return;
    const F = T.exF || (T.exF = { tab: 'all', part: '', lv: '' }), pf = T.exPref();
    const q = exNorm(inp.value), all = T.exLib = T.exLibrary();
    let list = F.tab === 'fav' ? all.filter(e => pf.fav.includes(T.exSid(e))) : F.tab === 'recent' ? pf.recent.map(s => all.find(e => T.exSid(e) === s)).filter(Boolean) : all;
    const hit = list.filter(e => (!F.part || e.part === F.part) && (!F.lv || e.lv === F.lv) && (!q || [e.name, e.en, e.muscle, e.where, e.kw].some(x => exNorm(x).includes(q))));
    const parts = ['목·눈', '등·어깨', '허리·코어', '엉덩이·고관절', '허벅지·무릎', '종아리·발', '기타'].filter(p => all.some(e => e.part === p));
    const tb = (k, t) => '<button type=button data-exTab="' + k + '" aria-pressed="' + (F.tab === k) + '">' + t + '</button>';
    const bar = '<div class=exLibF>' + tb('all', '전체') + tb('fav', '즐겨찾기') + tb('recent', '최근 사용') +
      '<select data-exF=part aria-label="부위"><option value="">부위</option>' + parts.map(p => '<option' + (F.part === p ? ' selected' : '') + '>' + esc(p) + '</option>').join('') + '</select>' +
      '<select data-exF=lv aria-label="난이도"><option value="">난이도</option>' + Object.keys(LV_CLS).map(p => '<option' + (F.lv === p ? ' selected' : '') + '>' + p + '</option>').join('') + '</select></div>';
    box.innerHTML = bar + (hit.length ? hit.map(e => '<button type=button role=option data-ex="' + esc(T.exSid(e)) + '">' + (pf.fav.includes(T.exSid(e)) ? '<em class=exStar>★</em>' : '') + esc(e.name) + lvB(e) + (e.where || e.muscle ? '<small>' + esc([e.part, e.muscle, e.where].filter(Boolean).join(' · ')) + '</small>' : '') + '</button>').join('')
      : '<div class=exLibEmpty>' + (F.tab === 'fav' && !pf.fav.length ? '즐겨찾기한 운동이 없어요. PC 운동사전에서 ☆ 를 눌러 모아요.' : F.tab === 'recent' && !pf.recent.length ? '과제에서 운동사전으로 불러온 운동이 여기 모여요.' : '운동사전에 없는 운동이에요. 이름을 그대로 쓰면 직접 입력한 과제로 저장돼요.') + '</div>');
    box.hidden = false;
    inp.setAttribute('aria-expanded', 'true');
  };
  T.exHide = () => { const box = document.getElementById('exLib'); if (box) box.hidden = true; const i = document.querySelector('#taskForm input[name=name],form input[name=name][aria-controls=exLib]'); if (i) i.setAttribute('aria-expanded', 'false'); };
  T.exFocus = inp => {   // 입력칸을 화면 위쪽으로 올려서, 키보드가 올라와도 아래 목록이 보이게
    T.exShow(inp); const bx = document.getElementById('exLib'); if (bx) bx.scrollTop = 0;
    setTimeout(() => { try { inp.scrollIntoView({ block: 'start', behavior: 'smooth' }); } catch (e) { inp.scrollIntoView(true); } T.exFit(); }, 280);
  };
  T.exFit = () => {   // 키보드가 차지한 만큼 목록 높이를 줄여요 (visualViewport)
    const box = document.getElementById('exLib'); if (!box || box.hidden) return;
    const vv = window.visualViewport, h = vv ? vv.height + vv.offsetTop : innerHeight, top = box.getBoundingClientRect().top;
    box.style.maxHeight = Math.max(150, Math.min(320, Math.floor(h - top - 12))) + 'px';
  };
  if (window.visualViewport) { visualViewport.addEventListener('resize', () => T.exFit()); visualViewport.addEventListener('scroll', () => T.exFit()); }
  T.exApply = (f, e) => {
    const auto = f._exAuto || {}, put = (name, v) => {
      const el = f.elements[name]; if (!el) return false; v = String(v || '');
      if (el.value.trim() && el.value !== (auto[name] || '')) return el.value !== v;   // 직접 고친 칸은 그대로 둬요
      el.value = v; auto[name] = v; return false;
    };
    f.elements.name.value = e.name;
    const kept = [put('note', String(e.how || '').split(' / ').map(x => x.trim()).filter(Boolean).join('\n')), put('video', e.video || ''), put('feel', e.feel || ''), put('stop', e.stop || '')].some(Boolean);
    if (f.elements.reps && !f.elements.reps.value.trim() && e.dose) { f.elements.reps.value = e.dose; auto.reps = e.dose; }
    if (f.elements.sets && e.dsets && (!f.elements.sets.value || f.elements.sets.value === String(auto.sets || '') || (!f._exTouchedSets && f.elements.sets.value === '2'))) { f.elements.sets.value = e.dsets; auto.sets = String(e.dsets); }
    f._exAuto = auto; T.exPicked = T.exSid(e);
    const n = document.getElementById('exLibNote');
    if (n) n.textContent = '‘' + e.name + '’ 내용을 불러왔어요. 이 과제에서 고쳐도 운동 라이브러리 원본은 바뀌지 않아요.' + (kept ? ' 직접 고친 칸은 그대로 두었어요.' : '') + (e.video ? '' : ' (영상 링크 없음)');
    T.exHide();
  };
  document.addEventListener('click', ev => {
    const b = ev.target.closest && ev.target.closest('#exLib button[data-ex]');
    if (b) { const e = (T.exLib || T.exLibrary()).find(x => T.exSid(x) === b.dataset.ex); const f = b.closest('form'); if (e && f) T.exApply(f, e); return; }
    const tbn = ev.target.closest && ev.target.closest('#exLib button[data-exTab]');   // [12-21] 전체·즐겨찾기·최근 사용
    if (tbn) { T.exF.tab = tbn.dataset.extab; const i = document.querySelector('input[aria-controls=exLib]'); if (i) { T.exShow(i); document.getElementById('exLib').scrollTop = 0; } return; }
    if (!(ev.target.closest && ev.target.closest('#exLib,input[aria-controls=exLib]'))) T.exHide();
  });
  document.addEventListener('focusin', ev => { if (ev.target && ev.target.closest && !ev.target.closest('#exLib') && ev.target.getAttribute('aria-controls') !== 'exLib') T.exHide(); });
  document.addEventListener('change', ev => { const t = ev.target; if (t && t.dataset && t.dataset.exf && T.exF) { T.exF[t.dataset.exf] = t.value; const i = document.querySelector('input[aria-controls=exLib]'); if (i) { T.exShow(i); document.getElementById('exLib').scrollTop = 0; } } });
  document.addEventListener('input', ev => { if (ev.target && ev.target.name === 'sets' && ev.target.form) ev.target.form._exTouchedSets = true; });

  /* ── 시작 ── */
  // 앱으로 돌아왔을 때: 휴대폰이 깨어난 직전에는 네트워크가 아직 안 붙어 실패하기 쉬워서 1.5초 뒤에, 30초 이상 떠나 있었고 진행 중인 요청이 없을 때만 다시 받아요
  let hiddenAt = 0, visT = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') { hiddenAt = Date.now(); clearTimeout(visT); return; }
    if (!started || !T.pass || Date.now() - hiddenAt < 30000) return;
    clearTimeout(visT); visT = setTimeout(() => { if (document.visibilityState === 'visible' && !T.busy && !T.inflight) reload(); }, 1500);
  });
  let saved = ''; try { saved = localStorage.getItem(PASS_KEY) || ''; } catch (e) { /* 무시 */ }
  if (!API) loginView('서버 주소가 설정되지 않았어요 (config.js).');
  else if (saved) enter(saved, true); else { let m = ''; try { m = sessionStorage.getItem('teamLoginMsg') || ''; sessionStorage.removeItem('teamLoginMsg'); } catch (e) { /* 무시 */ } loginView(m); }
})();
