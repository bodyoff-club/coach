'use strict';
// Firestore 센터 → 탭별 문서 (검증·백업 공통)
//   결과: { 탭: Map(id → json) }. 덧붙임(열거되지 않음): __u = { 탭: Map(id → 저장 시각 u) }, __reads = 읽은 문서 수
const path = require('path');
const F = path.join(__dirname, '..', '..', 'functions');
async function readCenter(db, C) {
  const root = db.collection('centers').doc(C), cols = {}, us = {};
  let reads = 0;
  const add = (col, id, j, u) => { (cols[col] = cols[col] || new Map()).set(id, j); (us[col] = us[col] || new Map()).set(id, u || ''); };
  for (const sc of await root.listCollections()) {
    if (sc.id.startsWith('g_')) { const s = await sc.get(); reads += Math.max(1, s.size); s.forEach(d => { const x = d.data(); add(sc.id.slice(2), x.id, x.j, x.u); }); }
  }
  const ms = await root.collection('members').listDocuments(); reads += ms.length;
  for (let i = 0; i < ms.length; i += 50) {
    await Promise.all(ms.slice(i, i + 50).map(async m => { const s = await m.collection('recs').get(); reads += Math.max(1, s.size); s.forEach(d => { const x = d.data(); add(x.col, x.id, x.j, x.u); }); }));
  }
  Object.defineProperty(cols, '__u', { value: us, enumerable: false });
  Object.defineProperty(cols, '__reads', { value: reads, enumerable: false });
  return cols;
}
module.exports = { readCenter, F };
