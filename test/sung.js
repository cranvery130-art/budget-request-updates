// 성립전예산 모드 시험(가짜 예시 자료만 써요): xvfb-run node test/sung.js
const { _electron: electron } = require('playwright');
const path = require('path');
const fs = require('fs');
const ExcelJS = require('exceljs');

async function fakeCard(file) {
  const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet('카드');
  const S = (n, t) => ' '.repeat(n) + t;
  [
    ['2027 사업관리카드(예산) 예시'], [],
    ['세부사업/세부항목/원가통계비목', '산출내역', '예산현액', '원인행위금액'],
    [S(4, '학생체육활동지원'), '', 1000000, 0], [S(7, '스포츠클럽운영'), '', 1000000, 0],
    [S(10, '일반수용비'), '용품 구입', 1000000, 0], [S(10, '임차료'), '차량 임차', 0, 0],
  ].forEach((r) => ws.addRow(r));
  await wb.xlsx.writeFile(file);
}

(async () => {
  const out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
  fs.readdirSync(out).filter((f) => /^saved_.*성립전/.test(f)).forEach((f) => fs.unlinkSync(path.join(out, f)));
  const card = path.join(out, 'sample-sung.xlsx'); await fakeCard(card);
  const app = await electron.launch({ executablePath: require(path.join(__dirname, '..', 'node_modules', 'electron')), args: [path.join(__dirname, '..'), '--no-sandbox'], env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' } });
  await app.evaluate(({ dialog, shell }, out) => {
    let n = 0;
    dialog.showSaveDialog = async (_w, o) => ({ canceled: false, filePath: out + '/saved_' + (++n) + '_' + String(o.defaultPath).split(/[\\/]/).pop() });
    shell.showItemInFolder = () => {};
  }, out);
  const p = await app.firstWindow();
  await p.setViewportSize({ width: 1440, height: 900 }).catch(() => {});
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  const dialogs = []; p.on('dialog', (d) => { dialogs.push(d.message()); d.accept(); });
  await p.waitForSelector('#tabs'); await p.waitForTimeout(300);
  if (await p.locator('.gmodal').isVisible().catch(() => false)) await p.keyboard.press('Escape');
  const check = (c, m) => { if (!c) throw new Error(m); console.log('ok:', m); };

  // 추경·본예산 탭은 그대로 있어요
  check(await p.locator('#tabs button').count() === 3, '탭 3개(추경·본예산·성립전)');
  await p.click('#tabs button[data-mode=sung]');
  await p.click('[data-act=reset]'); await p.waitForSelector('table.form.sung');
  check(await p.locator('table.sung tbody tr').count() === 1, '처음엔 빈 줄 하나');

  // 카드: 이름 고르기 목록만 채워요
  await p.setInputFiles('#filePick', card); await p.waitForTimeout(400);
  check(await p.locator('#subList option').count() === 1 && await p.locator('#costList option').count() === 2, '카드에서 세부사업·비목 이름 목록');
  check(await p.locator('table.sung tbody tr').count() === 1, '카드를 넣어도 표 줄은 그대로');

  // 세입
  await p.selectOption('[data-m=fund]', '목적사업비전입금');
  await p.fill('[data-m=biz]', '2027. 학생 체육활동 활성화 지원');
  await p.locator('[data-m=amount]').pressSequentially('3000000');
  check(await p.inputValue('[data-m=amount]') === '3,000,000', '교부액 쓰는 동안 쉼표');
  await p.fill('[data-m=docNo]', '체육건강과-1234'); await p.fill('[data-m=docDate]', '2027. 4. 3.');
  await p.fill('[data-m=person]', '체육부 홍길동'); await p.fill('[data-m=due]', '2027. 12. 10.');
  await p.fill('[data-m=owner]', '홍길동');

  const row = (i) => p.locator('table.sung tbody tr').nth(i);
  const setRow = async (i, v) => {
    for (const k of ['sub', 'item', 'cost', 'name']) if (v[k]) await row(i).locator(`[data-k=${k}]`).fill(v[k]);
    for (const k of ['price', 'people', 'times']) { await row(i).locator(`[data-k=${k}]`).fill(String(v[k])); await row(i).locator(`[data-k=${k}]`).press('Tab'); }
  };
  await setRow(0, { sub: '학생체육활동지원', item: '스포츠클럽운영', cost: '일반수용비', name: '스포츠클럽 용품 구입', price: 25000, people: 40, times: 1 });
  await row(0).locator('[data-act=addBelow]').click();
  await setRow(1, { cost: '임차료', name: '대회 참가 차량 임차', price: 450000, people: 1, times: 3 });
  check(await row(1).locator('[data-k=sub]').inputValue() === '학생체육활동지원', '[＋]는 같은 사업으로 줄 추가');
  check(await row(1).locator('[data-k=owner]').inputValue() === '홍길동', '위 사업담당자가 새 줄에 들어가요');
  check(await row(1).locator('[data-k=formula]').inputValue() === '450,000원×1대×3회=1,350,000원' || await row(1).locator('[data-k=formula]').inputValue() === '450,000원×1명×3회=1,350,000원', '산출식 자동');
  const sumText = await p.locator('#sum').innerText();
  check(/2,350,000/.test(sumText) && /650,000/.test(sumText), '합계·남은 금액 ' + sumText.replace(/\s+/g, ' '));

  // 합계가 다르면 내보내지 않아요
  await p.click('[data-act=export]'); await p.waitForTimeout(500);
  check(/모자라요/.test(await p.locator('#toast').innerText()), '세입≠세출이면 막아요');
  // 요건 체크(목적사업비: 용도·전액, 운영위 칸은 꺼져 있어요)
  check(await p.locator('[data-c=council]').isDisabled(), '목적사업비면 운영위 칸은 꺼져요');
  await p.check('[data-c=purpose]'); await p.check('[data-c=full]');
  check(/요건을 갖췄어요/.test(await p.locator('.reqst').innerText()), '요건 갖춤 표시');

  await row(1).locator('[data-act=addBelow]').click();
  await setRow(2, { name: '대회 참가 학생 급식', cost: '급량비', price: 10000, people: 25, times: 2 });
  await row(2).locator('[data-act=addBelow]').click();
  await setRow(3, { name: '참가 학생 보험', cost: '일반수용비', price: 3000, people: 50, times: 1 });
  check(/0 \(일치\)/.test(await p.locator('#sum').innerText()), '세입 = 세출');
  await p.evaluate(() => { document.getElementById('toast').className = ''; }); await p.waitForTimeout(600);
  await p.locator('.sheet').evaluate((e) => { e.scrollTop = 0; });
  await p.locator('#main').evaluate((e) => { e.scrollTop = 0; });
  await p.screenshot({ path: path.join(out, 'sung-pc-1440.png') });
  await p.setViewportSize({ width: 1280, height: 800 }).catch(() => {}); await p.waitForTimeout(200);
  await p.screenshot({ path: path.join(out, 'sung-pc-1280.png') });

  // 내보내기 → 파일 확인 → 이어서 하기
  await p.click('[data-act=export]'); await p.waitForTimeout(1500);
  const saved = fs.readdirSync(out).filter((f) => /^saved_.*성립전/.test(f));
  check(saved.length === 1, '내보낸 파일 ' + saved.join(','));
  const wb = new ExcelJS.Workbook(); await wb.xlsx.readFile(path.join(out, saved[0]));
  const ws = wb.worksheets[0]; const txt = []; ws.eachRow((r) => r.eachCell((c) => { const v = c.value; txt.push(v && typeof v === 'object' ? String(v.result ?? '') : String(v)); }));
  check(txt.includes('일치') && txt.includes('3000000') && txt.some((t) => t.includes('☑ 용도가 지정된')), '엑셀: 세입·세출 일치, 요건 체크');
  check(!!wb.getWorksheet('_이어하기'), '이어서 하기 시트');
  await p.click('#tabs button[data-mode=chu]');
  await p.click('[data-act=reset]').catch(() => {});
  const ascii = path.join(out, 'resume-sung.xlsx'); fs.copyFileSync(path.join(out, saved[0]), ascii); // 한글 이름은 setInputFiles에서 change가 안 일어나요
  await p.setInputFiles('#filePick', ascii); await p.waitForTimeout(800);
  check(await p.locator('#tabs button.on').getAttribute('data-mode') === 'sung' && await p.locator('table.sung tbody tr').count() === 4, '내보낸 파일을 넣으면 성립전 탭으로 이어서 열려요');
  check(await p.inputValue('[data-m=amount]') === '3,000,000' && await p.locator('[data-c=purpose]').isChecked(), '세입·요건도 복원');
  // 수익자부담경비로 바꾸면 운영위 칸만 켜져요
  await p.selectOption('[data-m=fund]', '수익자부담경비');
  check(!(await p.locator('[data-c=council]').isDisabled()) && await p.locator('[data-c=purpose]').isDisabled(), '수익자부담경비 → 운영위 사전 심의 칸');
  await p.click('#guideBtn'); await p.waitForSelector('.gmodal'); await p.screenshot({ path: path.join(out, 'sung-guide.png') }); await p.keyboard.press('Escape');
  console.log('dialogs:', JSON.stringify(dialogs));
  const bad = errs.filter((e) => !/example\.com/.test(e));
  console.log('errors:', JSON.stringify(bad));
  await app.close();
  if (bad.length) process.exit(1);
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
