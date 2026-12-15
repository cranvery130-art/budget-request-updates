// 실제 데스크톱 앱(일렉트론)에서 카드 끌어다 놓기·내보내기·작업 저장·외부 차단 확인: xvfb-run node test/electron.js <카드.xls>
const { _electron: electron } = require('playwright');
const path = require('path');
const fs = require('fs');
(async () => {
  const out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
  const card = process.argv[2];
  const app = await electron.launch({ executablePath: require(path.join(__dirname, '..', 'node_modules', 'electron')), args: [path.join(__dirname, '..'), '--no-sandbox'], env: { ...process.env, ELECTRON_DISABLE_SECURITY_WARNINGS: '1' } });
  await app.evaluate(({ dialog, shell }, out) => {
    let n = 0;
    dialog.showSaveDialog = async (_w, o) => ({ canceled: false, filePath: out + '/saved_' + (++n) + '_' + path.basename(o.defaultPath) });
    shell.showItemInFolder = () => {};
    function path() {} path.basename = (p) => p.split(/[\\/]/).pop();
  }, out);
  const p = await app.firstWindow();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  p.on('dialog', (d) => d.accept());
  await p.waitForSelector('#tabs'); await p.waitForTimeout(300); if (await p.locator('.gmodal').isVisible().catch(() => false)) { console.log('guide shown on first run'); await p.keyboard.press('Escape'); } await p.click('#tabs button[data-mode=chu]');
  console.log('version', await p.evaluate(() => window.api.version()));
  // 끌어다 놓기 흉내: DataTransfer에 파일을 넣어 drop 이벤트를 보내요
  const b64 = fs.readFileSync(card).toString('base64');
  await p.evaluate(async (b64) => {
    const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const dt = new DataTransfer(); dt.items.add(new File([bin], '사업관리카드예산.xls'));
    window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
  }, b64);
  await p.waitForSelector('table.form.chu');
  await p.fill('[data-m=dept]', '시험부');
  await p.click('[data-act=export]'); await p.waitForTimeout(1500);
  await p.click('#tabs button[data-mode=bon]');
  await p.setInputFiles('#filePick', card);
  await p.waitForSelector('table.form.bon');
  await p.click('[data-act=export]'); await p.waitForTimeout(1500);
  await p.screenshot({ path: path.join(out, 'electron-bon.png') });
  // 이어서 하기: 내보낸 추경 파일을 다시 넣으면 추경 탭으로 열려요
  const chuFile = fs.readdirSync(out).find((f) => /^saved_1_.*\.xlsx$/.test(f));
  fs.copyFileSync(path.join(out, chuFile), path.join(out, 'resume-chu.xlsx'));
  await p.setInputFiles('#filePick', path.join(out, 'resume-chu.xlsx'));
  await p.waitForSelector('table.form.chu');
  console.log('resumed:', (await p.textContent('.loaded')).replace(/\s+/g, ' ').trim().slice(0, 90), '| dept', await p.inputValue('[data-m=dept]'));
  await p.click('#guideBtn'); await p.waitForSelector('.gmodal'); await p.screenshot({ path: path.join(out, 'electron-guide.png') }); await p.keyboard.press('Escape');
  const blocked = await p.evaluate(() => new Promise((r) => { const i = new Image(); i.onload = () => r('loaded'); i.onerror = () => r('blocked'); i.src = 'https://example.com/x.png'; }));
  console.log('external request:', blocked);
  console.log('window.require:', await p.evaluate(() => typeof window.require), 'process:', await p.evaluate(() => typeof window.process));
  await p.waitForTimeout(800);
  const draft = path.join(await app.evaluate(({ app }) => app.getPath('userData')), '작업', 'draft.json');
  console.log('draft saved:', fs.existsSync(draft), draft);
  console.log('saved files:', fs.readdirSync(out).filter((f) => f.endsWith('.xlsx')));
  console.log('errors:', errs);
  await app.close();
})().catch((e) => { console.error(e); process.exit(1); });
