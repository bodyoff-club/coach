// PC 회원 상세 상태 칩 (12-22 진우님): 주의·관찰·양호·오늘 미입력·기록 없음 칩의 점·글자가 옆 칩과 같은 높이에서 가운데 (세로·가로)
// PROJ=demo-stchip<새 이름> node tools/e2e/server.js hosting/out/team → node tools/e2e/pc-stchip.js   (SHOT=폴더 면 화면 저장)
const { chromium } = require('playwright');
const B = 'http://127.0.0.1:8090', SHOT = process.env.SHOT;
let ok = 0, bad = 0; const T = (n, c, x) => { c ? ok++ : bad++; console.log((c ? 'OK  ' : 'FAIL') + ' ' + n + (x !== undefined ? ' ' + JSON.stringify(x) : '')); };
(async () => {
  const br = await chromium.launch(); const pg = await br.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: SHOT ? 2 : 1 });
  const errs = []; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(B + '/pc/index.html'); await pg.fill('#pw', 'adminPW1'); await pg.click('[data-act=login]');
  await pg.waitForSelector('#listTbl tbody tr.click', { timeout: 20000 }); await pg.waitForTimeout(1500);
  const id = await pg.evaluate(() => visClients()[0]._id);
  await pg.click(`#listTbl tr.click[data-id="${id}"] td.cname b`); await pg.waitForSelector('.pills'); await pg.waitForTimeout(1200);
  // 화면 메모리만 바꿔서 다섯 상태를 만들어요 (저장 안 함)
  const cases = [['주의', { sleep: 5, fatigue: 9, stress: 3 }, 0], ['관찰', { sleep: 6, fatigue: 6, stress: 5 }, 0], ['양호', { sleep: 8, fatigue: 2, stress: 2 }, 0], ['오늘 미입력', { sleep: 8, fatigue: 2, stress: 2 }, -3], ['기록 없음', null, 0]];
  for (const [w, h] of [[1440, 1000], [820, 1180], [390, 844]]) {
    await pg.setViewportSize({ width: w, height: h });
    for (const [name, ck, off] of cases) {
      const r = await pg.evaluate(([id, ck, off]) => {
        D.checkins = D.checkins.filter(x => x.clientId !== id); D.pains = D.pains.filter(x => x.clientId !== id);
        if (ck) D.checkins.push(Object.assign({ _id: 'x1', clientId: id, date: addDays(todayISO(), off) }, ck));
        renderAll();
        const e = document.querySelector('.pills > .chip'), b = e.getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(e); const t = g.getBoundingClientRect();
        const p = [...document.querySelectorAll('.pills > .pill')].filter(x => Math.abs(x.getBoundingClientRect().top - b.top) < 2)[0];
        return { txt: e.textContent, dy: +((t.top + t.bottom - b.top - b.bottom) / 2).toFixed(2), dx: +((t.left + t.right - b.left - b.right) / 2).toFixed(2), h: b.height, ph: p ? p.getBoundingClientRect().height : null };
      }, [id, ck, off]);
      T(`${w} ${name}: 가운데`, r.txt.endsWith(name) && Math.abs(r.dy) <= 1 && Math.abs(r.dx) <= 1 && (r.ph === null || Math.abs(r.h - r.ph) < 1), r);
      if (SHOT && w === 1440) { const b = await pg.locator('.pills').first().boundingBox(); await pg.screenshot({ path: `${SHOT}/${name.replace(' ', '')}.png`, clip: { x: b.x - 10, y: b.y - 60, width: 620, height: b.height + 72 } }); }
    }
  }
  T('화면 오류 없음', !errs.length, errs);
  await br.close(); console.log(`\n${ok} 통과 · ${bad} 실패`); process.exit(bad ? 1 : 0);
})();
