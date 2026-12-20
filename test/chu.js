// 추경 증감(+/-)·산출기초 고정 시험(가짜 예시 자료만 써요): xvfb-run node test/chu.js
const { _electron: electron } = require('playwright');
const path = require('path');
const fs = require('fs');
const ExcelJS = require('exceljs');

async function fakeCard(file) {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('카드');
  const S = (n, t) => ' '.repeat(n) + t;
  [
    ['2026 사업관리카드(예산) 예시'], [],
    ['세부사업/세부항목/원가통계비목', '산출내역', '예산현액', '원인행위금액'],
    [S(4, '교과활동지원'), '', 3000000, 2500000], [S(7, '교수학습지원'), '', 3000000, 2500000],
    [S(10, '교육운영비'), '수업 물품 구입', 2000000, 1650000], [S(10, '교육운영비'), '인쇄·복사용품 구입', 1000000, 1000000],
  ].forEach((r) => ws.addRow(r));
  await wb.xlsx.writeFile(file);
}

(async () => {
  const out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
  const card = path.join(out, 'sample-chu.xlsx'); await fakeCard(card);
  const app = await electron.launch({ executablePath: require(path.join(__dirname, '..', 'node_modules', 'electron')), args: [path.join(__dirname, '..'), '--no-sandbox'], env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' } });
  const p = await app.firstWindow();
  await p.setViewportSize({ width: 1280, height: 800 }).catch(() => {});
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  await p.waitForSelector('#tabs'); await p.waitForTimeout(300);
  if (await p.locator('.gmodal').isVisible().catch(() => false)) await p.keyboard.press('Escape');
  await p.click('#tabs button[data-mode=chu]');
  if (await p.locator('[data-act=reset]:not([disabled])').count()) await p.click('[data-act=reset]');
  await p.setInputFiles('#filePick', card); await p.waitForSelector('table.form.chu');
  await p.click('.seg button[data-v=all]');
  const row = (i) => p.locator('table.chu tbody tr').nth(i);
  const val = (i, k) => row(i).locator(`[data-k=${k}]`).inputValue();
  const check = (c, m) => { if (!c) throw new Error(m); console.log('ok:', m); };

  // 1) 증감 칸에 +를 쓰면 늘어나요: 2,000,000 + 300,000
  await row(0).locator('[data-k=plus]').fill('+300000'); await row(0).locator('[data-k=plus]').press('Tab');
  check(await val(0, 'A') === '2,300,000' && await val(0, 'plus') === '+300,000', `+증감 → A ${await val(0, 'A')}, 증감 ${await val(0, 'plus')}`);
  // 2) -를 쓰면 줄어요
  await row(0).locator('[data-k=plus]').fill('-500000'); await row(0).locator('[data-k=plus]').press('Tab');
  check(await val(0, 'A') === '1,500,000' && await val(0, 'plus') === '-500,000', `-증감 → A ${await val(0, 'A')}, 증감 ${await val(0, 'plus')}`);
  // 3) 쓰는 동안 부호와 쉼표가 같이 보여요
  await row(0).locator('[data-k=plus]').click(); await row(0).locator('[data-k=plus]').fill('');
  await row(0).locator('[data-k=plus]').pressSequentially('+12345');
  check(await val(0, 'plus') === '+12,345', `쓰는 동안 ${await val(0, 'plus')}`);
  await row(0).locator('[data-k=plus]').fill('△20000'); await row(0).locator('[data-k=plus]').press('Tab');
  check(await val(0, 'A') === '1,980,000', `△는 감액 → A ${await val(0, 'A')}`);

  // 4) 산출기초 고정: 단가 고정 + 인원 넣고 증감 바꾸면 횟수가 맞춰져요
  await row(1).locator('[data-fix=price]').check();
  await row(1).locator('[data-k=price]').fill('50000'); await row(1).locator('[data-k=price]').press('Tab');
  await row(1).locator('[data-k=people]').fill('10'); await row(1).locator('[data-k=people]').press('Tab');
  await row(1).locator('[data-k=plus]').fill('+500000'); await row(1).locator('[data-k=plus]').press('Tab');
  const r1 = { A: await val(1, 'A'), price: await val(1, 'price'), people: await val(1, 'people'), times: await val(1, 'times'), basis: await val(1, 'basis') };
  console.log('row1', JSON.stringify(r1));
  check(r1.A === '1,500,000' && r1.price === '50,000' && r1.times === '3', '단가 고정 → 횟수가 계산돼요');
  // 5) 추경요구액 고정: 인원을 바꿔도 A는 그대로, 단가가 바뀌어요(단가 고정 풀고)
  await row(1).locator('[data-fix=price]').uncheck(); await row(1).locator('[data-fix=amount]').check();
  await row(1).locator('[data-k=people]').fill('5'); await row(1).locator('[data-k=people]').press('Tab');
  const r2 = { A: await val(1, 'A'), price: await val(1, 'price'), times: await val(1, 'times') };
  console.log('row1b', JSON.stringify(r2));
  check(r2.A === '1,500,000' && r2.price === '100,000', '추경요구액 고정 → 단가가 계산돼요');
  check(await row(1).locator('[data-k=A]').evaluate((e) => !e.readOnly), '추경요구액 칸은 직접 고칠 수 있어요');
  await p.screenshot({ path: path.join(out, 'chu-fix.png') });
  console.log('errors:', JSON.stringify(errs.filter((e) => !/example\.com/.test(e))));
  await app.close();
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
