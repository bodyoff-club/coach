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
