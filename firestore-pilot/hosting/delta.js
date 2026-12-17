/* [Firestore 시험] 저장 응답 줄이기: 저장할 때 '바뀐 회원 것만' 받아서, 화면이 가진 데이터에 끼워 예전과 같은 모양으로 되돌려요.
   TEAM 화면 코드(team.js)는 고치지 않아요. 서버가 조건이 안 맞으면(그 사이 다른 사람이 저장 등) 예전처럼 전체를 보내요. */
(function (root) {
  function expand(sy, T) {
    var d = sy.delta, mem = {}, A = T.lastAll, M = T.lastTm;
    d.members.forEach(function (c) { mem[c] = true; });
    Object.keys(d.cols || {}).forEach(function (col) {
      var mode = d.cols[col], base = (A.data && A.data[col]) || [], add = sy.all.data[col] || [];
      if (mode === 'member') sy.all.data[col] = base.filter(function (r) { return !mem[r.clientId]; }).concat(add);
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
  var of = root.fetch;
  root.fetch = async function (url, opt) {
    var T = root.TEAM, body = null;
    if (opt && typeof opt.body === 'string' && String(url) === String(root.TEAM_API)) { try { body = JSON.parse(opt.body); } catch (e) { body = null; } }
    var use = !!(body && body.vers && T && T.lastAll && T.lastTm && T.vers && JSON.stringify(body.vers) === JSON.stringify(T.vers));
    if (use) { body.delta = 1; opt = Object.assign({}, opt, { body: JSON.stringify(body) }); }
    var res = await of.call(this, url, opt);
    if (!use) return res;
    var txt = await res.text(), r;
    try { r = JSON.parse(txt); } catch (e) { return new Response(txt, { status: res.status }); }
    if (r && r.sync && r.sync.delta) { try { expand(r.sync, T); } catch (e) { console.warn('[delta] 합치기 실패 → 다음 조회에서 받아요', e); delete r.sync; } }
    return new Response(JSON.stringify(r), { status: res.status, headers: { 'Content-Type': 'application/json' } });
  };
})(typeof window !== 'undefined' ? window : globalThis);
