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
  // 작년도 비교
  assert.deepStrictEqual(C.parseFormula('25,000원×2명×12월=600,000원'), { price: 25000, people: 2, peopleUnit: '명', times: 12, timesUnit: '월' });
  assert.deepStrictEqual(C.parseFormula('9,000원×30명=270,000원'), { price: 9000, people: 30, peopleUnit: '명', times: '', timesUnit: '회' });
  assert.strictEqual(C.parseFormula('9,000원×30명=999원'), null);
  assert.strictEqual(C.parseFormula('사업취소'), null);
  const cur = [{ sub: '체험활동', item: '현장체험학습', cost: '교육운영비', name: '차량 임차' }, { sub: '체험활동', item: '현장체험학습', cost: '교육운영비', name: '여행자 보험' },
    { sub: '교과활동지원', item: '교수학습지원', cost: '교육운영비', name: '수업 물품 구입(2027)' }, { sub: '새사업', item: '새항목', cost: '교육운영비', name: '새 물품' }];
  const last = [{ sub: '교과활동지원', item: '교수학습지원', cost: '교육운영비', name: '수업 물품 구입' }, { sub: '체험활동', item: '현장체험학습', cost: '교육운영비', name: '차량임차' },
    { sub: '체험활동', item: '현장체험학습', cost: '여비', name: '출장 여비' }];
  const cmp = C.compareYears(cur, last);
  assert.deepStrictEqual(cmp.match, [1, -1, 0, -1]); assert.deepStrictEqual(cmp.gone, [2]);
  const sheet = [['제목'], [], ['정책사업', '단위사업', '세부사업명', '세부항목명', '원가통계비목명', '산출내역', '산출식', '요구금액', '사업담당자'],
    ['', '', '체험활동', '현장체험학습', '교육운영비', '차량 임차', '500,000원×6대=3,000,000원', 3000000, '홍길동'],
    ['', '', '', '', '교육운영비', '여행자 보험', '', 200000, ''], ['합   계', '', '', '', '', '', '', 3200000, '']];
  const req = C.parseRequestSheet(sheet);
  assert.strictEqual(req.length, 2); assert.strictEqual(req[1].sub, '체험활동'); assert.strictEqual(req[0].people, 6); assert.strictEqual(req[0].price, 500000);
  assert.strictEqual(C.readLastYear(sheet).kind, 'req');
  assert.throws(() => C.readLastYear({ resume: { mode: 'chu', data: { rows: [] } } }), /추가경정/);
  assert.throws(() => C.readLastYear([['아무것도'], ['없음']]), /읽지 못했어요/);
  // [+] 곱하기 칸
  assert.strictEqual(C.basisText({ price: 25000, people: 2, extra: [{ n: 12, u: '월' }], times: 2 }), '25,000원×2명×12월×2회=1,200,000원');
  assert.strictEqual(C.product({ price: 1000, people: 2, extra: [{ n: 3, u: '일' }, { n: '', u: '월' }] }), 6000);
  assert.deepStrictEqual(C.parseFormula('25,000원×2명×12월×2회=1,200,000원').extra, [{ n: 12, u: '월' }]);
  let y = C.bonRecalc({ amount: 1200000, price: '', people: 2, times: 2, extra: [{ n: 12, u: '월' }] }, 'extra'); assert.strictEqual(y.price, 25000);
  y = C.bonRecalc({ amount: 1200000, price: 25000, people: 2, times: '', extra: [{ n: 12, u: '월' }], fix: { amount: true, price: true } }, 'extra'); assert.strictEqual(y.times, 2);
  // 고정 칸 자동 계산
  const R = (o) => C.bonRecalc({ amount: 0, price: '', people: '', times: '', ...o.r }, o.k);
  let x = R({ r: { amount: 1000000, people: 3, times: 1 }, k: 'amount' }); assert.strictEqual(x.price, 333334); assert.strictEqual(x.amount, 1000002);
  x = R({ r: { amount: 1000000, people: 4, times: 1, fix: { amount: true } }, k: 'people' }); assert.strictEqual(x.price, 250000); assert.strictEqual(x.amount, 1000000);
  x = R({ r: { amount: 1000000, price: 250000, people: 2, times: 1, lock: 'price', fix: { price: true } }, k: 'people' }); assert.strictEqual(x.amount, 500000); assert.strictEqual(x.price, 250000);
  x = R({ r: { amount: 1000000, price: 250000, people: 2, times: 1, fix: { price: true, amount: true } }, k: 'people' }); assert.strictEqual(x.times, 2); assert.strictEqual(x.amount, 1000000);
  x = R({ r: { amount: 1000000, price: 300000, people: 1, times: 1, fix: { price: true, amount: true } }, k: 'people' }); assert.strictEqual(x.times, 4); assert.strictEqual(x.amount, 1000000); assert.ok(/달라요/.test(x.adjNote));
  x = R({ r: { amount: 1200000, price: 300000, people: 2, times: 1, fix: { amount: true, people: true } }, k: 'price' }); assert.strictEqual(x.times, 2); assert.strictEqual(x.amount, 1200000);
  x = R({ r: { amount: 900000, price: 300000, people: 2, times: 2, fix: { amount: true, price: true, people: true, times: true } }, k: 'amount' }); assert.ok(/1,200,000원이 요구금액과 달라요/.test(x.adjNote));
  x = R({ r: { amount: 500000, people: '', times: '' }, k: 'amount' }); assert.strictEqual(x.price, '');
  // 성립전예산: 세입·세출 합계, 재원별 요건, 엑셀·이어서 하기
  {
    const sd = { meta: { title: '2027학년도 학교회계 성립전예산 편성 요구서', fund: '목적사업비전입금', biz: '=학생 체육 지원', amount: 2850000, docNo: '체육건강과-1234', docDate: '2027. 4. 3.', person: '체육부 홍길동', due: '2027. 12. 10.' },
      checks: { purpose: true, full: true, council: true },
      rows: [{ sub: '학생체육활동지원', item: '스포츠클럽운영', cost: '일반수용비', name: '용품 구입', price: 25000, people: 40, peopleUnit: '개', times: 1, timesUnit: '회', amount: 1000000, owner: '홍길동' },
        { sub: '학생체육활동지원', item: '스포츠클럽운영', cost: '임차료', name: '차량 임차', price: 450000, people: 1, peopleUnit: '대', times: 3, timesUnit: '회', amount: 1350000, owner: '홍길동' },
        { sub: '학생체육활동지원', item: '대회참가', cost: '급량비', name: '급식', price: 10000, people: 25, peopleUnit: '명', times: 2, timesUnit: '회', amount: 500000, owner: '홍길동' }] };
    assert.deepStrictEqual(C.sungTotals(sd), { inc: 2850000, out: 2850000, diff: 0 });
    assert.deepStrictEqual(C.sungNeed('목적사업비전입금'), ['purpose', 'full']);
    assert.deepStrictEqual(C.sungNeed('수익자부담경비'), ['council']);
    const sw = C.buildSung(ExcelJS, sd); C.addResume(sw, 'sung', sd);
    const sb = new ExcelJS.Workbook(); await sb.xlsx.load(await sw.xlsx.writeBuffer());
    const ws = sb.worksheets[0]; const cells = []; ws.eachRow((row) => row.eachCell((c) => cells.push(c.value)));
    const flat = cells.map((v) => (v && typeof v === 'object' ? (v.result != null ? String(v.result) : '') : String(v)));
    assert.ok(flat.includes("'=학생 체육 지원"), '수식처럼 보이는 글자는 막아요');
    assert.ok(flat.includes('2850000') && flat.includes('일치'), '세입·세출 일치');
    assert.ok(flat.some((t) => t.includes('☑ 용도가 지정된')) && !flat.some((t) => t.includes('징수한도액')), '재원에 맞는 요건만 적어요');
    assert.ok(flat.some((t) => t.includes('차기 추가경정예산에 반드시 반영')));
    const rr = C.readResume(sb); assert.strictEqual(rr.mode, 'sung'); assert.strictEqual(rr.data.rows.length, 3);
    assert.throws(() => C.readLastYear({ resume: rr }), /성립전예산 요구서예요/);
  }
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
    assert.strictEqual(C.readLastYear({ resume: rs }).kind, 'req'); assert.strictEqual(C.readLastYear({ resume: rs }).items.length, 3);
    const lc = C.readLastYear(X.readXls(fs.readFileSync(card)).rows); assert.strictEqual(lc.kind, 'card'); assert.strictEqual(lc.items.length, items.length);
    const self = C.compareYears(items, lc.items); assert.ok(self.match.every((j) => j >= 0)); assert.strictEqual(self.gone.length, 0);
    // 아주 긴 작업도 여러 칸으로 나눠 저장·복원
    const big = new ExcelJS.Workbook(); big.addWorksheet('a');
    C.addResume(big, 'chu', { rows: Array.from({ length: 2000 }, (_, i) => ({ name: '항목' + i, note: 'x'.repeat(50) })) });
    const bg = new ExcelJS.Workbook(); await bg.xlsx.load(await big.xlsx.writeBuffer());
    assert.strictEqual(C.readResume(bg).data.rows.length, 2000);
  }
  console.log('통과');
})().catch((e) => { console.error(e); process.exit(1); });
