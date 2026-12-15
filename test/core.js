// 핵심 계산·카드 읽기·엑셀 만들기 시험: node test/core.js <사업관리카드.xls>
const assert = require('assert');
const fs = require('fs');
const ExcelJS = require('exceljs');
const X = require('../renderer/xlsread.js');
const C = require('../renderer/core.js');
(async () => {
  assert.deepStrictEqual(C.solve(1000000, 3, 1), { price: 333334, amount: 1000002, adjusted: true });
  assert.deepStrictEqual(C.solve(300000, 20, 2), { price: 7500, amount: 300000, adjusted: false });
  assert.strictEqual(C.basisText({ price: 25000, people: 2, times: 12, timesUnit: '월' }), '25,000원×2명×12월=600,000원');
  assert.strictEqual(C.txt('=1+1'), "'=1+1");
  const card = process.argv[2];
  if (card) {
    const items = C.parseCard(X.readXls(fs.readFileSync(card)).rows);
    assert.ok(items.length > 0);
    const sumB = items.reduce((a, i) => a + i.budget, 0);
    console.log('항목', items.length, '예산현액 합계', sumB);
    const rows = items.map((i, k) => ({ id: k, include: i.budget !== i.committed, sub: i.sub, item: i.item, name: i.name, A: i.committed, B: i.budget, committed: i.committed }));
    const wb = C.buildChu(ExcelJS, { meta: { title: 't' }, rows });
    const buf = await wb.xlsx.writeBuffer();
    const back = new ExcelJS.Workbook(); await back.xlsx.load(buf);
    assert.ok(back.worksheets[0].getCell('A8').value === '세부사업');
    const b = C.buildBon(ExcelJS, { meta: {}, rows: items.map((i) => ({ ...i, amount: i.budget })) });
    C.addResume(b, 'bon', { meta: { owner: '담당' }, rows: items.slice(0, 3), savedAt: '2026-12-14T04:00:00Z' });
    const bb = await b.xlsx.writeBuffer();
    const back2 = new ExcelJS.Workbook(); await back2.xlsx.load(bb);
    const rs = C.readResume(back2);
    assert.strictEqual(rs.mode, 'bon'); assert.strictEqual(rs.data.rows.length, 3); assert.strictEqual(rs.data.savedAt, '2026-12-14T04:00:00Z');
    assert.strictEqual(back2.getWorksheet('_이어하기').state, 'veryHidden');
    // 아주 긴 작업도 여러 칸으로 나눠 저장·복원
    const big = new ExcelJS.Workbook(); big.addWorksheet('a');
    C.addResume(big, 'chu', { rows: Array.from({ length: 2000 }, (_, i) => ({ name: '항목' + i, note: 'x'.repeat(50) })) });
    const bg = new ExcelJS.Workbook(); await bg.xlsx.load(await big.xlsx.writeBuffer());
    assert.strictEqual(C.readResume(bg).data.rows.length, 2000);
  }
  console.log('통과');
})().catch((e) => { console.error(e); process.exit(1); });
