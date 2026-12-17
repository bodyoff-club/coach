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
  root.fetch = async function (url, opt) {
    var T = root.TEAM, body = null;
    if (opt && typeof opt.body === 'string' && String(url) === String(root.TEAM_API)) { try { body = JSON.parse(opt.body); } catch (e) { body = null; } }
    if (!body) return of.call(this, url, opt);
    // 화면이 가진 데이터(T.lastAll)와 같은 버전이면, 그 뒤 바뀐 회원 것만 달라고 해요
    var vk = body.vers && T && T.vers && JSON.stringify(body.vers) === JSON.stringify(T.vers) ? JSON.stringify(T.vers) : '';
    var use = !!(vk && T.lastAll && T.lastTm && seqOf[vk] != null);
    if (use) { body.since = seqOf[vk]; opt = Object.assign({}, opt, { body: JSON.stringify(body) }); }
    var res = await of.call(this, url, opt);
    var txt = await res.text(), r;
    try { r = JSON.parse(txt); } catch (e) { return new Response(txt, { status: res.status }); }
    var tm = r && (r.sync || (r.all ? r : null));
    if (tm && tm.vers && tm.seq != null) seqOf[JSON.stringify(tm.vers)] = tm.seq;
    if (tm && tm.delta) { try { if (!use) throw new Error('base'); expand(tm, T); } catch (e) { console.warn('[delta] 합치기 실패 → 전체 다시 받기', e); if (r.sync) delete r.sync; else { seqOf = {}; return of.call(this, url, Object.assign({}, opt, { body: JSON.stringify(Object.assign({}, body, { since: undefined, vers: undefined })) })); } } }
    return new Response(JSON.stringify(r), { status: res.status, headers: { 'Content-Type': 'application/json' } });
  };
})(typeof window !== 'undefined' ? window : globalThis);
