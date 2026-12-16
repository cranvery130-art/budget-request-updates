// 작년도 파일 비교 화면 시험(가짜 예시 자료만 써요): xvfb-run node test/lastyear.js
const { _electron: electron } = require('playwright');
const path = require('path');
const fs = require('fs');
const ExcelJS = require('exceljs');
const C = require('../renderer/core.js');

async function fakeCard(file) {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('카드');
  const S = (n, t) => ' '.repeat(n) + t;
  [
    ['2026 사업관리카드(예산) 예시'], [],
    ['세부사업/세부항목/원가통계비목', '산출내역', '예산현액', '원인행위금액'],
    [S(4, '교과활동지원'), '', 3000000, 2500000], [S(7, '교수학습지원'), '', 3000000, 2500000],
    [S(10, '교육운영비'), '수업 물품 구입', 2000000, 1650000], [S(10, '교육운영비'), '인쇄·복사용품 구입', 1000000, 850000],
    [S(4, '체험활동'), '', 4400000, 3240000], [S(7, '현장체험학습'), '', 4400000, 3240000],
    [S(10, '교육운영비'), '차량 임차', 3000000, 3000000], [S(10, '교육운영비'), '여행자 보험', 200000, 120000], [S(10, '여비'), '출장 여비', 1200000, 120000],
    [S(4, '진로교육'), '', 900000, 0], [S(7, '진로체험'), '', 900000, 0], [S(10, '교육운영비'), '진로체험 버스 임차', 900000, 0],
  ].forEach((r) => ws.addRow(r));
  await wb.xlsx.writeFile(file);
}
async function fakeLastReq(file) {
  const rows = [
    { sub: '교과활동지원', item: '교수학습지원', cost: '교육운영비', name: '수업 물품 구입', price: 300000, people: 3, peopleUnit: '명', times: 2, timesUnit: '회' },
    { sub: '교과활동지원', item: '교수학습지원', cost: '교육운영비', name: '인쇄·복사용품 구입', price: 50000, people: 20, peopleUnit: '종', times: 1, timesUnit: '회' },
    { sub: '교과활동지원', item: '교수학습지원', cost: '교육운영비', name: '학급 문고 구입', price: 15000, people: 40, peopleUnit: '권', times: 1, timesUnit: '회' },
    { sub: '체험활동', item: '현장체험학습', cost: '교육운영비', name: '차량 임차', price: 500000, people: 6, peopleUnit: '대', times: 1, timesUnit: '회' },
    { sub: '체험활동', item: '현장체험학습', cost: '교육운영비', name: '여행자 보험', price: 10000, people: 20, peopleUnit: '명', times: 1, timesUnit: '회' },
  ].map((r) => ({ ...r, policy: '', unit: '', amount: C.product(r), formulaAuto: true }));
  const wb = C.buildBon(ExcelJS, { meta: { title: '2026학년도 본예산 편성 요구서(예시)' }, rows });
  C.addResume(wb, 'bon', { meta: { owner: '홍길동' }, rows, savedAt: '2025-12-15T00:00:00Z' });
  await wb.xlsx.writeFile(file);
}

(async () => {
  const out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
  const card = path.join(out, 'sample-card.xlsx'), last = path.join(out, 'sample-last.xlsx');
  await fakeCard(card); await fakeLastReq(last);
  const app = await electron.launch({ executablePath: require(path.join(__dirname, '..', 'node_modules', 'electron')), args: [path.join(__dirname, '..'), '--no-sandbox'], env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' } });
  await app.evaluate(({ dialog, shell }, out) => {
    dialog.showSaveDialog = async (_w, o) => ({ canceled: false, filePath: out + '/last_' + o.defaultPath.split(/[\\/]/).pop() });
    shell.showItemInFolder = () => {};
  }, out);
  const p = await app.firstWindow();
  await p.setViewportSize({ width: 1280, height: 800 }).catch(() => {});
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  await p.waitForSelector('#tabs'); await p.waitForTimeout(300);
  if (await p.locator('.gmodal').isVisible().catch(() => false)) await p.keyboard.press('Escape');
  await p.click('#tabs button[data-mode=bon]');
  if (await p.locator('[data-act=reset]:not([disabled])').count()) await p.click('[data-act=reset]');
  // 작년도 파일 칸은 카드 넣기 전에도 보여요
  await p.waitForSelector('.lastbar'); console.log('lastbar before card:', await p.locator('.lastbar [data-act=pickLast]').count());
  await p.setInputFiles('#filePick', card); await p.waitForSelector('table.form.bon');
  await p.setInputFiles('#lastPick', last); await p.waitForSelector('.lastbar.on');
  const stat = await p.evaluate(() => ({ fresh: document.querySelectorAll('tr.is-new').length, gone: document.querySelectorAll('tr[data-gone]').length,
    lastHints: [...document.querySelectorAll('.hint.last')].map((e) => e.textContent), formulas: [...document.querySelectorAll('table.bon [data-k=formula]')].map((e) => e.value) }));
  console.log('stat', JSON.stringify(stat));
  if (stat.fresh !== 2 || stat.gone !== 1) throw new Error('새 항목 2개·작년에만 1개여야 해요');
  if (!stat.formulas[0].includes('×3명×2회')) throw new Error('작년 인원·횟수가 채워지지 않았어요');
  await p.screenshot({ path: path.join(out, 'lastyear-1.png') });
  // 위 사업담당자를 적으면 표의 사업담당자 칸에 바로 들어가요(따로 적은 칸은 그대로)
  await p.fill('table.bon tbody tr[data-id]:nth-child(2) [data-k=owner]', '김철수');
  await p.fill('[data-m=owner]', '홍길동');
  const owners = await p.evaluate(() => [...document.querySelectorAll('table.bon [data-k=owner]')].map((e) => e.value).join(','));
  console.log('owners →', owners);
  if (!/^홍길동,김철수,홍길동/.test(owners)) throw new Error('사업담당자가 표에 바로 들어가지 않았어요');
  await p.fill('[data-m=owner]', '');
  // 금액 칸은 쓰는 동안 쉼표가 바로 붙어요
  const pr = 'table.bon tbody tr[data-id]:nth-child(6) [data-k=price]';
  await p.click(pr); await p.locator(pr).pressSequentially('1234567');
  const typing = await p.inputValue(pr); console.log('typing price →', typing);
  if (typing !== '1,234,567') throw new Error('쓰는 동안 쉼표가 붙지 않았어요');
  await p.keyboard.press('Backspace'); await p.keyboard.press('Backspace'); console.log('after 2 backspace →', await p.inputValue(pr));
  await p.locator(pr).screenshot({ path: path.join(out, 'lastyear-comma.png') });
  await p.fill(pr, ''); await p.press(pr, 'Enter');
  // 산출식 [+]: 곱하기 칸 더하기
  const r6 = 'table.bon tbody tr[data-id]:nth-child(6)';
  await p.fill(`${r6} [data-k=price]`, '10000'); await p.press(`${r6} [data-k=price]`, 'Enter');
  await p.fill(`${r6} [data-k=people]`, '2'); await p.press(`${r6} [data-k=people]`, 'Enter');
  await p.click(`${r6} [data-act=addFactor]`); await p.waitForTimeout(100);
  await p.fill(`${r6} [data-x="0"]`, '12'); await p.press(`${r6} [data-x="0"]`, 'Enter'); await p.waitForTimeout(150);
  const fx = await p.evaluate((s) => [document.querySelector(`${s} [data-k=formula]`).value, document.querySelector(`${s} [data-k=target]`).value], r6);
  console.log('extra factor →', fx.join(' | '));
  if (fx[0] !== '10,000원×2명×12월=240,000원' || fx[1] !== '240,000') throw new Error('곱하기 칸이 계산에 안 들어갔어요');
  await p.locator(r6).screenshot({ path: path.join(out, 'lastyear-extra.png') });
  await p.click(`${r6} [data-act=delFactor]`); await p.waitForTimeout(100);
  console.log('after remove →', await p.inputValue(`${r6} [data-k=formula]`));
  // 고정 체크: 요구금액 고정 → 인원을 바꾸면 단가가 다시 계산되고 금액은 그대로
  const row1 = 'table.bon tbody tr[data-id]:nth-child(2)';
  await p.check(`${row1} [data-fix=amount]`);
  await p.fill(`${row1} [data-k=people]`, '40'); await p.press(`${row1} [data-k=people]`, 'Enter'); await p.waitForTimeout(150);
  const f1 = await p.evaluate((s) => ['target', 'price', 'people', 'times'].map((k) => document.querySelector(`${s} [data-k=${k}]`).value).join(' / '), row1);
  console.log('fix amount, people 40 →', f1);
  if (!/^1,000,000 \/ 25,000 \/ 40 \/ 1$/.test(f1)) throw new Error('요구금액 고정이 안 지켜졌어요');
  await p.check(`${row1} [data-fix=price]`);
  await p.fill(`${row1} [data-k=people]`, '20'); await p.press(`${row1} [data-k=people]`, 'Enter'); await p.waitForTimeout(150);
  const f2 = await p.evaluate((s) => ['target', 'price', 'people', 'times'].map((k) => document.querySelector(`${s} [data-k=${k}]`).value).join(' / '), row1);
  console.log('fix amount+price, people 20 →', f2);
  if (!/^1,000,000 \/ 25,000 \/ 20 \/ 2$/.test(f2)) throw new Error('횟수가 계산되지 않았어요');
  await p.locator(row1).screenshot({ path: path.join(out, 'lastyear-0-fix.png') });
  await p.click('[data-act=toggleNote]'); await p.waitForTimeout(250);
  await p.screenshot({ path: path.join(out, 'lastyear-2-note.png') });
  await p.click('[data-act=toggleNote]');
  await p.locator('.gonebox').scrollIntoViewIfNeeded(); await p.screenshot({ path: path.join(out, 'lastyear-3-gone.png') });
  await p.click('tr[data-gone] [data-act=revive]'); await p.waitForTimeout(200);
  console.log('after revive gone', await p.locator('tr[data-gone]').count(), 'revived rows', await p.locator('tr.is-revived').count());
  await p.click('[data-act=export]'); await p.waitForTimeout(1500);
  const saved = fs.readdirSync(out).find((f) => /^last_.*\.xlsx$/.test(f));
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(path.join(out, saved));
  const rs = C.readResume(wb); const ws = wb.worksheets[0];
  const names = []; for (let r = 6; r <= ws.rowCount; r++) names.push(ws.getCell(r, 6).value);
  console.log('exported rows', names.filter(Boolean).join(', '), '| resume has last', !!rs.data.last, 'gone', rs.data.gone.length);
  // 줄을 지워도 보던 자리에 머물러요
  await p.evaluate(() => { document.querySelector('.sheet').scrollTop = 200; document.querySelector('#main').scrollTop = 300; });
  const pos0 = await p.evaluate(() => [document.querySelector('#main').scrollTop, document.querySelector('.sheet').scrollTop]);
  await p.click('table.bon tbody tr[data-id]:nth-child(5) [data-act=del]'); await p.waitForTimeout(150);
  const pos1 = await p.evaluate(() => [document.querySelector('#main').scrollTop, document.querySelector('.sheet').scrollTop]);
  console.log('scroll before/after delete', pos0.join(','), '→', pos1.join(','));
  if (pos1[0] === 0 && pos0[0] > 0) throw new Error('삭제 뒤 맨 위로 올라갔어요');
  // 여러 줄 고르기·한꺼번에 지우기: 줄 빈 곳 클릭 + Shift 클릭
  const before = await p.locator('table.bon tbody tr[data-id]').count();
  await p.click('table.bon tbody tr[data-id]:nth-child(1) td.pick');
  await p.click('table.bon tbody tr[data-id]:nth-child(3) td.num', { position: { x: 4, y: 4 }, modifiers: ['Shift'] });
  console.log('selected', await p.locator('tr.sel').count(), await p.textContent('.seln'));
  await p.screenshot({ path: path.join(out, 'lastyear-4-select.png') });
  await p.click('[data-act=delSel]'); await p.waitForTimeout(200);
  console.log('rows', before, '->', await p.locator('table.bon tbody tr[data-id]').count(), '| gone back', await p.locator('tr[data-gone]').count());
  await p.click('[data-act=clearLast]'); await p.waitForTimeout(200);
  console.log('after clear: new tags', await p.locator('tr.is-new').count(), 'lastbar on', await p.locator('.lastbar.on').count());
  console.log('errors:', errs);
  await app.close();
})().catch((e) => { console.error(e); process.exit(1); });
