'use strict';
// 백업·복구용 내보내기: Firestore 센터 → 운영 시트와 같은 형식의 xlsx (탭마다 id · json · updatedAt)
//   이 파일을 기존 운영 시트의 '사본'에 탭별로 붙여넣으면 기존 Apps Script 가 그대로 읽어요 (전환 뒤 새 기록까지 되돌리기)
//   매일 1번 맥에서 실행 권장:  node backup.js --project P [--center bodyoff] [--out ~/bodyoff-backup]
const fs = require('fs');
const path = require('path');
const os = require('os');
const { readCenter, F } = require('./store');
const { initializeApp } = require(path.join(F, 'node_modules', 'firebase-admin', 'lib', 'app'));
const { getFirestore } = require(path.join(F, 'node_modules', 'firebase-admin', 'lib', 'firestore'));
const { COL2TITLE } = require('./lib');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };

async function backup(o) {
  const db = o.db || getFirestore(initializeApp({ projectId: o.project }, 'bak' + Date.now())), C = o.center || 'bodyoff';
  const cols = await readCenter(db, C);
  const ExcelJS = require('exceljs'), wb = new ExcelJS.Workbook(), counts = {};
  Object.keys(cols).sort().forEach(col => {
    const ws = wb.addWorksheet(COL2TITLE[col] || col); ws.addRow(['id', 'json', 'updatedAt']);
    cols[col].forEach((j, id) => ws.addRow([id, j, '']));
    counts[col] = cols[col].size;
  });
  const dir = o.out || path.join(os.homedir(), 'bodyoff-backup'); fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, C + '-' + new Date().toISOString().replace(/[:.]/g, '-') + '.xlsx');
  await wb.xlsx.writeFile(f);
  return { file: f, counts };
}
if (require.main === module) backup({ project: arg('project'), center: arg('center', 'bodyoff'), out: arg('out') }).then(r => { console.log(r); process.exit(0); }).catch(e => { console.error(e.message || e); process.exit(1); });
module.exports = { backup };
