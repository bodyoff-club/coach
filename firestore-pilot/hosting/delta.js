/* [Firestore 시험] 저장 응답 줄이기: 저장할 때 '바뀐 회원 것만' 받아서, 화면이 가진 데이터에 끼워 예전과 같은 모양으로 되돌려요.
   TEAM 화면 코드(team.js)는 고치지 않아요. 서버가 조건이 안 맞으면(그 사이 다른 사람이 저장 등) 예전처럼 전체를 보내요. */
(function (root) {
  function expand(sy, T) {
    var d = sy.delta, mem = {}, A = T.lastAll, M = T.lastTm, mOf = function (r) { return String(r.clientId || r._id || ''); };
    d.members.forEach(function (c) { mem[c] = true; });
    Object.keys(d.cols || {}).forEach(function (col) {
      var mode = d.cols[col], base = (A.data && A.data[col]) || [], add = sy.all.data[col] || [];
      if (mode === 'member') sy.all.data[col] = base.filter(function (r) { return !mem[mOf(r)]; }).concat(add);
      else { var gone = {}; (mode.del || []).concat(add.map(function (r) { return r._id; })).forEach(function (id) { gone[id] = true; }); sy.all.data[col] = base.filter(function (r) { return !gone[r._id]; }).concat(add); }
    });
    (d.arrays || []).forEach(function (k) { sy[k] = (M[k] || []).filter(function (r) { return !mem[r.clientId]; }).concat(sy[k] || []); });
    (d.maps || []).forEach(function (k) {
      var out = {}, b = M[k] || {};
      Object.keys(b).forEach(function (id) { var e = b[id]; if (!(k === 'passPlan' ? mem[id] : (e && mem[e.clientId]))) out[id] = e; });
      Object.keys(sy[k] || {}).forEach(function (id) { out[id] = sy[k][id]; });
      sy[k] = out;
    });
    delete sy.delta;
    return sy;
  }
  root.BOG_DELTA_EXPAND = expand;
  if (typeof module !== 'undefined') { module.exports = { expand: expand }; return; }
  var of = root.fetch, seqOf = {};
  /* 목록 요약(lite): 처음·저장 응답은 회원 목록에 필요한 만큼만 받고(기능평가·리포트·처방·오래된 일지는 빼요),
     회원을 열면(openMember·info) 그 회원 전체를 따로 받아 합쳐요. 서버가 요약을 모르면(Apps Script) 예전처럼 전체가 와요. */
  var LITE = false, OPEN = [], BUSY = {}, READ = { tall: 1, tsales: 1, all: 1, ver: 1 };
  function cidAt(i) { try { return (typeof people !== 'undefined' && people[i] && !people[i].prospect && people[i]._id) || ''; } catch (e) { return ''; } }
  function mergeDetail(r, cid, T) {
    var A = T.lastAll, M = T.lastTm, mine = function (x) { return String(x && x.clientId || '') === cid; };
    Object.keys(r.all.data || {}).forEach(function (col) { if (['clients', 'creds', 'exercises', 'settings'].indexOf(col) >= 0) return; A.data[col] = (A.data[col] || []).filter(function (x) { return !mine(x); }).concat((r.all.data[col] || []).filter(mine)); });
    ['passes', 'lessonDrafts'].forEach(function (k) { if (Array.isArray(r[k])) M[k] = (M[k] || []).filter(function (x) { return !mine(x); }).concat(r[k].filter(mine)); });
    if (r.passPlan && r.passPlan[cid]) { M.passPlan = Object.assign({}, M.passPlan || {}); M.passPlan[cid] = r.passPlan[cid]; }
    if (r.lessonState) { var o = {}; Object.keys(M.lessonState || {}).forEach(function (id) { if (!mine(M.lessonState[id])) o[id] = M.lessonState[id]; }); Object.keys(r.lessonState).forEach(function (id) { if (mine(r.lessonState[id])) o[id] = r.lessonState[id]; }); M.lessonState = o; }
  }
  async function want(i) {
    var T = root.TEAM, cid = cidAt(i);
    if (!cid || !LITE || !T || !T.lastAll || OPEN.indexOf(cid) >= 0 || BUSY[cid]) return;
    BUSY[cid] = 1;
    try {
      var res = await of.call(root, root.TEAM_API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ op: 'tall', full: true, detail: 1, clientId: cid, pass: T.pass, as: 'coach' }) });
      var r = JSON.parse(await res.text());
      if (!r || !r.ok || !r.all || !T.lastAll) return;
      mergeDetail(r, cid, T); OPEN.push(cid); while (OPEN.length > 30) OPEN.shift();
      T.pendingSync = Object.assign({}, T.lastTm, { all: T.lastAll, partial: false, vers: T.vers }); T.pendingAt = Date.now();
      if (T.reload) await T.reload();   // team.js 가 받은 데이터로 다시 그려요 (요청 없이)
    } catch (e) { console.warn('[lite] 회원 상세를 받지 못했어요', e); }
    finally { delete BUSY[cid]; }
  }
  function patch() {
    ['openMember', 'info'].forEach(function (n) {
      var f = root[n]; if (typeof f !== 'function' || f.__lite) return;
      var g = function (i) { try { if (typeof i === 'number') want(i); } catch (e) { /* 무시 */ } return f.apply(this, arguments); };
      g.__lite = true; root[n] = g;
    });
  }
  if (root.document) root.document.addEventListener('click', patch, true);   // 화면 코드(v37)가 나중에 실행돼도 누르기 전에 연결해요
  root.BOG_LITE = { open: OPEN, want: want, on: function () { return LITE; } };
  root.fetch = async function (url, opt) {
    var T = root.TEAM, body = null;
    if (opt && typeof opt.body === 'string' && String(url) === String(root.TEAM_API)) { try { body = JSON.parse(opt.body); } catch (e) { body = null; } }
    if (!body) return of.call(this, url, opt);
    // 화면이 가진 데이터(T.lastAll)와 같은 버전이면, 그 뒤 바뀐 회원 것만 달라고 해요
    if (!body.detail && ((body.op === 'tall' && body.full) || !READ[body.op])) { body.lite = 1; body.open = OPEN.slice(-30); }   // 목록 요약 + 열어 본 회원은 전체
    var vk = body.vers && T && T.vers && JSON.stringify(body.vers) === JSON.stringify(T.vers) ? JSON.stringify(T.vers) : '';
    var use = !!(vk && T.lastAll && T.lastTm && seqOf[vk] != null);
    if (use) body.since = seqOf[vk];
    opt = Object.assign({}, opt, { body: JSON.stringify(body) });
    var res = await of.call(this, url, opt);
    var txt = await res.text(), r;
    try { r = JSON.parse(txt); } catch (e) { return new Response(txt, { status: res.status }); }
    var tm = r && (r.sync || (r.all ? r : null));
    if (tm && tm.vers && tm.seq != null) seqOf[JSON.stringify(tm.vers)] = tm.seq;
    if (tm && body.lite) LITE = !!tm.lite;
    patch(); setTimeout(patch, 0);
    if (tm && tm.delta) { try { if (!use) throw new Error('base'); expand(tm, T); } catch (e) { console.warn('[delta] 합치기 실패 → 전체 다시 받기', e); if (r.sync) delete r.sync; else { seqOf = {}; return of.call(this, url, Object.assign({}, opt, { body: JSON.stringify(Object.assign({}, body, { since: undefined, vers: undefined })) })); } } }
    return new Response(JSON.stringify(r), { status: res.status, headers: { 'Content-Type': 'application/json' } });
  };
})(typeof window !== 'undefined' ? window : globalThis);
