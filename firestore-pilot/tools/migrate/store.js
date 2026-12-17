'use strict';
// Firestore 센터 → 탭별 문서 (검증·백업 공통)
const path = require('path');
const F = path.join(__dirname, '..', '..', 'functions');
async function readCenter(db, C) {
  const root = db.collection('centers').doc(C), cols = {};
  const add = (col, id, j) => { (cols[col] = cols[col] || new Map()).set(id, j); };
  for (const sc of await root.listCollections()) {
    if (sc.id.startsWith('g_')) { const s = await sc.get(); s.forEach(d => { const x = d.data(); add(sc.id.slice(2), x.id, x.j); }); }
  }
  const ms = await root.collection('members').listDocuments();
  for (let i = 0; i < ms.length; i += 50) {
    await Promise.all(ms.slice(i, i + 50).map(async m => { const s = await m.collection('recs').get(); s.forEach(d => { const x = d.data(); add(x.col, x.id, x.j); }); }));
  }
  return cols;
}
module.exports = { readCenter, F };
