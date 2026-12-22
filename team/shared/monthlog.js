/* MONTHLOG BEGIN — [12-22 진우님] 월 넘겨 보기·추이 그래프 기간 (PC·모바일 같은 코드. 원본 team/shared/monthlog.js, 시험 tools/e2e/cond-month.js 가 세 곳이 같은지 확인해요)
   · 화면에서만 묶어요. 기록을 바꾸거나 지우지 않고 서버 요청도 없어요
   · pager: 위의 ‹ YYYY년 MM월 › 로 고른 한 달만 그려요. 기록이 있는 달끼리 넘기고, 가운데를 누르면 달을 바로 골라요. 처음엔 가장 최근 달
   · cond: 컨디션 추이 그래프(지표 칩·부드러운 곡선·값 말풍선). 하단 그라데이션은 지표 1개일 때만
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
  // 추이 그래프 + 기간 고르기. svg(rows, k) = 그래프, rows 는 고른 기간만 오래된 순
  function trend(kind, title, rows, day, today, svg) {
    const inner = () => { const k = rangeOf(kind), l = pick(rows, day, k, today); return `<div class="mlgT">${title}<div class="mlgR" role="group" aria-label="그래프 기간">${RANGES.map(r => `<button type="button" data-mlgr="${r[0]}" aria-pressed="${r[0] === k}">${r[1]}</button>`).join('')}</div></div>${l.length ? svg(l, k) : '<p class="mlgE">이 기간에는 기록이 없어요.</p>'}`; };
    draw[kind] = inner; return `<div class="mlgC" data-mlgc="${at(kind)}">${inner()}</div>`;
  }
  /* 컨디션 추이 그래프: 지표 칩으로 켜고 끄고, 누르거나 마우스를 올리면 그날 값. o = { get: {지표: r => 값}, day, W, H, L, R, T, B(여백), grid: [눈금] }
     선이 겹쳐도 보이게 먼저 그리는 선이 굵어요(수면 > 피로 > 스트레스). 값이 같으면 겹친 띠·동심원으로 보여요 */
  const METRICS = [['sleep', '수면의 질', '#38BDF8'], ['fatigue', '근육 피로', '#A855F7'], ['stress', '스트레스', '#F59E0B']], off = {}, plot = {};
  const r1 = v => +v.toFixed(1), WD = '일월화수목금토', dayText = d => `${d.slice(2).replace(/-/g, '.')} (${WD[new Date(num(d) * 864e5).getUTCDay()]})`;
  // 단조 곡선(monotone cubic): 부드럽게 잇되 실제 값보다 높거나 낮게 튀지 않아요
  function slopes(p) {
    const n = p.length, h = [], s = [], m = []; for (let i = 0; i < n - 1; i++) { h[i] = p[i + 1][0] - p[i][0] || .1; s[i] = (p[i + 1][1] - p[i][1]) / h[i]; }
    m[0] = s[0]; m[n - 1] = s[n - 2]; for (let i = 1; i < n - 1; i++) m[i] = s[i - 1] * s[i] <= 0 ? 0 : 3 * (h[i - 1] + h[i]) / ((2 * h[i] + h[i - 1]) / s[i - 1] + (h[i] + 2 * h[i - 1]) / s[i]);
    return [h, m];
  }
  function smooth(p) {
    if (p.length < 2) return p.length ? `M${p[0][0]} ${p[0][1]}` : '';
    const [h, m] = slopes(p); let d = `M${p[0][0]} ${p[0][1]}`; for (let i = 0; i < p.length - 1; i++) d += `C${r1(p[i][0] + h[i] / 3)} ${r1(p[i][1] + m[i] * h[i] / 3)} ${r1(p[i + 1][0] - h[i] / 3)} ${r1(p[i + 1][1] - m[i + 1] * h[i] / 3)} ${p[i + 1][0]} ${p[i + 1][1]}`;
    return d;
  }
  // 하단 그라데이션: 선 바로 아래 g 만큼만 선을 따라 빠르게 옅어져요. 폭 2짜리 세로 띠마다 같은 그라데이션을 걸고 선 아래쪽만 남겨요
  function glow(p, d, c, g, y0) {
    if (p.length < 2) return ''; const [h, m] = slopes(p), end = p[p.length - 1][0]; let i = 0, bars = '';
    for (let x = p[0][0]; x < end; x += 2) { while (i < p.length - 2 && x > p[i + 1][0]) i++; const t = Math.min(1, (x - p[i][0]) / h[i]), u = 1 - t, y = (1 + 2 * t) * u * u * p[i][1] + t * u * u * h[i] * m[i] + t * t * (3 - 2 * t) * p[i + 1][1] - t * t * u * h[i] * m[i + 1]; bars += `<rect x="${r1(x)}" y="${r1(y)}" width="2" height="${g}"/>`; }
    return `<defs><linearGradient id="mlgGrad" x2="0" y2="1"><stop stop-color="${c}"/><stop offset=".45" stop-color="${c}" stop-opacity=".38"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></linearGradient><clipPath id="mlgClip"><path d="${d}L${end} ${y0}L${p[0][0]} ${y0}Z"/></clipPath></defs><g data-area class="mlgGlow" clip-path="url(#mlgClip)" fill="url(#mlgGrad)" stroke="none" shape-rendering="crispEdges">${bars}</g>`;
  }
  function cond(rows, k, o) {
    const { W, H, L, R, T, B } = o, n = rows.length, ax = axis(rows.map(o.day), k), X = p => r1(L + 6 + p * (W - L - R - 12)), Y = v => r1(T + (10 - v) * (H - T - B) / 10);
    const on = METRICS.filter(m => !off[m[0]]), one = on.length === 1, big = n > 45, xs = ax.pos.map(X), y0 = H - B;
    const val = (m, r) => { const v = o.get[m[0]](r); return v == null || v === '' || isNaN(v) ? null : +v; };
    plot.cond = { W, xs, days: rows.map(o.day), on, vals: rows.map(r => on.map(m => val(m, r))), Y, H };
    const width = i => (one ? 2.6 : [4.2, 3, 1.9][i]) * (big ? .7 : 1);
    const line = m => { const i = METRICS.indexOf(m), pts = rows.map((r, j) => { const v = val(m, r); return v === null ? null : [xs[j], Y(v)]; }).filter(Boolean); if (!pts.length) return ''; const d = smooth(pts);
      return (one ? glow(pts, d, m[2], r1((y0 - T) * .28), y0) : '') +
        `<path data-line="${m[0]}" fill="none" stroke="${m[2]}" stroke-width="${r1(width(i))}" stroke-opacity="${one ? 1 : [.75, .9, 1][i]}" stroke-linejoin="round" stroke-linecap="round" d="${d}"/>` + (big && pts.length > 1 ? '' : pts.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${one ? 3.4 : [4.8, 3.5, 2.3][i]}" fill="${m[2]}"/>`).join('')); };
    const grid = o.grid.map(v => `<line class="mlgL" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('');
    const ticks = ax.ticks.map(t => (t.line ? `<line class="mlgL" x1="${X(t.p)}" x2="${X(t.p)}" y1="${T}" y2="${y0}" stroke-dasharray="3 4"/>` : '') + `<text x="${X(t.p)}" y="${H - 8}" text-anchor="middle">${t.t}</text>`).join('');
    const chips = METRICS.map(m => `<button type="button" data-mlgm="${m[0]}" aria-pressed="${!off[m[0]]}" style="--c:${m[2]}"><i></i>${m[1]}</button>`).join('');
    return `<div class="mlgV" data-mlgv="cond" tabindex="0" aria-label="그래프 값 보기. 좌우 화살표로 날짜를 옮겨요"><svg class="plot" viewBox="0 0 ${W} ${H}" role="img" aria-label="컨디션 추이 그래프 · 기록 ${n}회 · ${on.map(m => m[1]).join(', ') || '고른 지표 없음'}">${grid}${ticks}${on.map(line).join('')}<g class="mlgX"></g></svg>${on.length ? '' : '<p class="mlgNo">위에서 볼 지표를 골라 주세요.</p>'}<div class="mlgTip" role="status" hidden></div></div>
      <div class="mlgK" role="group" aria-label="그래프에 볼 지표">${chips}<button type="button" class="mlgAll" data-mlgm=""${on.length === METRICS.length ? ' disabled' : ''}>전체 보기</button></div>`;
  }
  // 말풍선: i 번째 기록의 날짜와 켜진 지표 값. i 가 없으면 숨겨요
  function tip(v, i) {
    const p = plot[v.dataset.mlgv], g = v.querySelector('.mlgX'), t = v.querySelector('.mlgTip'); if (i == null || !p.on.length) { g.innerHTML = ''; t.hidden = true; delete v.dataset.i; return; }
    if (v.dataset.i === String(i)) return; v.dataset.i = i; const x = p.xs[i], svg = v.querySelector('svg'), top = p.Y(10), end = p.Y(0);
    g.innerHTML = `<line class="mlgCur" x1="${x}" x2="${x}" y1="${top}" y2="${end}"/>` + p.on.map((m, j) => p.vals[i][j] === null ? '' : `<circle class="mlgRing" cx="${x}" cy="${p.Y(p.vals[i][j])}" r="${4.5 + 3 * p.vals[i].filter((v, q) => q > j && v === p.vals[i][j]).length}" stroke="${m[2]}"/>`).join('');   // 값이 같으면 링이 겹겹이
    t.innerHTML = `<b>${dayText(p.days[i])}</b>` + p.on.map((m, j) => `<span><i style="background:${m[2]}"></i>${m[1]}<em>${p.vals[i][j] === null ? '기록 없음' : p.vals[i][j]}</em></span>`).join(''); t.hidden = false;
    const s = svg.getBoundingClientRect(), b = v.getBoundingClientRect(), px = s.left - b.left + x * s.width / p.W, k = s.width / p.W, w = t.offsetWidth, h = t.offsetHeight, fit = q => Math.max(0, Math.min(b.width - w, q));
    // 왼쪽·오른쪽 × 위·아래 중 선을 가장 덜 가리는 자리. 같으면 있던 자리 그대로
    const pts = []; p.vals.forEach((r, q) => r.forEach((u, j) => { if (u === null) return; pts.push([p.xs[q] * k, p.Y(u) * k]); const z = p.vals[q + 1] && p.vals[q + 1][j]; if (z != null) pts.push([(p.xs[q] + p.xs[q + 1]) / 2 * k, p.Y((u + z) / 2) * k]); }));
    const spots = [[fit(px + 12), top * k], [fit(px - 12 - w), top * k], [fit(px + 12), end * k - h - 4], [fit(px - 12 - w), end * k - h - 4]].map(([l, y], q) => ({ l, y, q, n: pts.filter(c => c[0] > l - 5 && c[0] < l + w + 5 && c[1] > y - 5 && c[1] < y + h + 5).length + (px > l - 8 && px < l + w + 8 ? 99 : 0) - (v.dataset.q === String(q) ? .5 : 0) }));
    const z = spots.reduce((a, c) => c.n < a.n ? c : a); v.dataset.q = z.q; t.style.left = z.l + 'px'; t.style.top = z.y + 'px';
  }
  if (typeof document !== 'undefined') {
    const over = e => e.target.closest && e.target.closest('[data-mlgv]'), hide = x => document.querySelectorAll('[data-mlgv][data-i]').forEach(v => v !== x && tip(v));
    const at = e => { const v = over(e); hide(v); if (!v) return; const p = plot[v.dataset.mlgv], s = v.querySelector('svg').getBoundingClientRect(), x = (e.clientX - s.left) * p.W / s.width; let i = 0; p.xs.forEach((q, j) => { if (Math.abs(q - x) < Math.abs(p.xs[i] - x)) i = j; }); tip(v, i); };
    document.addEventListener('pointermove', at); document.addEventListener('pointerdown', at);
    document.addEventListener('focusout', e => { const v = over(e); if (v) tip(v); });
    document.addEventListener('keydown', e => { const v = over(e); if (!v) return; const n = plot[v.dataset.mlgv].xs.length, i = v.dataset.i === undefined ? n : +v.dataset.i; if (e.key === 'Escape') tip(v); else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); tip(v, Math.max(0, Math.min(n - 1, i + (e.key === 'ArrowLeft' ? -1 : 1)))); } });
    document.addEventListener('click', e => {
      const b = e.target.closest && e.target.closest('[data-mlgm]'); if (!b) return; const c = b.closest('[data-mlgc]'), m = b.dataset.mlgm;
      if (m) off[m] = !off[m]; else METRICS.forEach(x => { off[x[0]] = false; });
      c.innerHTML = draw[c.dataset.mlgc](); c.querySelector(`[data-mlgm="${m || METRICS[0][0]}"]`).focus({ preventScroll: true });
    });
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
  const reset = () => { [open, body, cur, page, off].forEach(o => Object.keys(o).forEach(k => delete o[k])); };   // 회원을 새로 열 때: 가장 최근 달로, 그래프 지표는 모두 켜기
  return { RANGES, pick, axis, pager, keep, fold, trend, cond, smooth, rangeOf, reset, label };
})();
/* MONTHLOG END */
