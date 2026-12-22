/* MONTHLOG BEGIN — [12-22 진우님] 월별 묶음 목록·추이 그래프 기간 (PC·모바일 같은 코드. 원본 team/shared/monthlog.js, 시험 tools/e2e/cond-month.js 가 세 곳이 같은지 확인해요)
   · 화면에서만 묶어요. 기록을 바꾸거나 지우지 않고 서버 요청도 없어요
   · months: 'YYYY년 MM월' 묶음. 처음엔 기록이 있는 가장 최근 월만 펼침, 접힌 월은 머리글만 그리고 누를 때 내용을 만들어요
   · pick·axis: 최근 14회(횟수 기준, 같은 간격) / 이번 달 / 3개월 / 전체(날짜 간격대로) */
const MLOG = (() => {
  const RANGES = [['14', '최근 14회'], ['m', '이번 달'], ['3m', '3개월'], ['all', '전체']], range = {}, open = {}, body = {}, draw = {};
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
  function axis(days, k) {
    const n = days.length, md = d => d.slice(5).replace('-', '/');
    if (!n) return { pos: [], ticks: [] };
    const t0 = num(days[0]), span = num(days[n - 1]) - t0;
    if (k === '14' || !span) { const pos = days.map((_, i) => n === 1 ? .5 : i / (n - 1)), st = Math.ceil(n / 7); return { pos, ticks: days.map((d, i) => ({ p: pos[i], t: md(d), i })).filter(x => (n - 1 - x.i) % st === 0) }; }
    const pos = days.map(d => (num(d) - t0) / span);
    if (span <= 45) { const out = []; for (let i = n - 1; i >= 0; i--) if (!out.length || out[0].p - pos[i] >= .15) out.unshift({ p: pos[i], t: md(days[i]) }); return { pos, ticks: out }; }
    const ms = []; let y = +days[0].slice(0, 4), m = +days[0].slice(5, 7);
    for (;;) { if (++m > 12) { m = 1; y++; } const p = (num(`${y}-${String(m).padStart(2, '0')}-01`) - t0) / span; if (p > 1) break; ms.push({ p, m, y }); }
    const st = Math.ceil(ms.length / 7), all = ms.filter((_, i) => i % st === 0);
    return { pos, ticks: all.map((x, i) => ({ p: x.p, line: 1, t: !i || x.y !== all[i - 1].y ? `${String(x.y).slice(2)}.${x.m}월` : x.m + '월' })) };
  }
  const isOpen = (key, def) => open[key] === undefined ? def : open[key];
  function fold(key, title, count, badge, def, html) {   // 접힘 한 칸. html = 펼칠 때 부르는 함수
    const on = isOpen(key, def); body[key] = html;
    return `<div class="mlgM"><button type="button" class="mlgH" data-mlg="${at(key)}" aria-expanded="${on}"><b>${title}</b><span class="mlgN">${count}</span>${badge || ''}</button><div class="mlgB"${on ? '' : ' hidden'}>${on ? html() : ''}</div></div>`;
  }
  // rows = 최신순, o = { day, html(rows), badge(rows), unit }
  function months(id, rows, o) {
    const g = new Map(); rows.forEach(r => { const ym = o.day(r).slice(0, 7); if (!g.has(ym)) g.set(ym, []); g.get(ym).push(r); });
    return `<div class="mlg">${[...g.keys()].sort().reverse().map((ym, i) => { const l = g.get(ym); return fold(id + '|' + ym, label(ym), l.length + (o.unit || '건'), o.badge ? o.badge(l) : '', i === 0, () => o.html(l)); }).join('')}</div>`;
  }
  const rangeOf = kind => range[kind] || '14';
  // 추이 그래프 + 기간 고르기. svg(rows, k) = 그래프, rows 는 고른 기간만 오래된 순
  function trend(kind, title, rows, day, today, svg) {
    const inner = () => { const k = rangeOf(kind), l = pick(rows, day, k, today); return `<div class="mlgT">${title}<div class="mlgR" role="group" aria-label="그래프 기간">${RANGES.map(r => `<button type="button" data-mlgr="${r[0]}" aria-pressed="${r[0] === k}">${r[1]}</button>`).join('')}</div></div>${l.length ? svg(l, k) : '<p class="mlgE">이 기간에는 기록이 없어요.</p>'}`; };
    draw[kind] = inner; return `<div class="mlgC" data-mlgc="${at(kind)}">${inner()}</div>`;
  }
  if (typeof document !== 'undefined') document.addEventListener('click', e => {   // 누른 칸만 다시 그려요 (화면 전체를 다시 그리지 않음)
    const h = e.target.closest && e.target.closest('[data-mlg]'), r = e.target.closest && e.target.closest('[data-mlgr]');
    if (h && body[h.dataset.mlg]) { const k = h.dataset.mlg, on = h.getAttribute('aria-expanded') !== 'true', b = h.nextElementSibling; open[k] = on; h.setAttribute('aria-expanded', on); b.hidden = !on; b.innerHTML = on ? body[k]() : ''; }
    if (r) { const c = r.closest('[data-mlgc]'), kind = c.dataset.mlgc; range[kind] = r.dataset.mlgr; c.innerHTML = draw[kind](); const f = c.querySelector('[aria-pressed=true]'); if (f) f.focus({ preventScroll: true }); }
  });
  const reset = () => { [open, body].forEach(o => Object.keys(o).forEach(k => delete o[k])); };   // 회원을 새로 열 때: 최근 월만 펼침으로
  return { RANGES, pick, axis, months, fold, trend, rangeOf, reset, label };
})();
/* MONTHLOG END */
