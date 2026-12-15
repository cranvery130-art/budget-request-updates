// 자동 업데이트 시험: 가짜 릴리스 서버로 확인 → 받기 → 서명·해시 검사 → 설치 실행 → 작업 백업을 확인해요.
// BAD=1: 설치 파일이 바뀐 경우, BADSIG=1: 다른 열쇠로 서명한 경우 → 둘 다 설치하지 않아야 해요.
// SPARE=1: 예비 열쇠로 서명한 경우 → 설치해야 해요.
const { _electron: electron } = require('playwright');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
(async () => {
  const out = path.join(__dirname, 'update');
  fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'budget-upd-'));
  const marker = path.join(out, 'installer-ran.txt');
  const BAD = process.env.BAD === '1', BADSIG = process.env.BADSIG === '1', SPARE = process.env.SPARE === '1';
  const setup = Buffer.from(`#!/bin/sh\necho "ran $@" > '${marker}'\n` + '#'.repeat(200000));
  const sum = crypto.createHash('sha256').update(BAD ? Buffer.from('x') : setup).digest('hex');
  const kp = crypto.generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const other = crypto.generateKeyPairSync('ed25519', { publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
  const sumsTxt = `${sum}  BudgetRequest-Setup-9.9.9.exe\n`;
  const sig = crypto.sign(null, Buffer.from(sumsTxt), (BADSIG || SPARE) ? other.privateKey : kp.privateKey).toString('base64');
  let port;
  const srv = http.createServer((req, res) => {
    if (req.url === '/latest') {
      res.setHeader('content-type', 'application/json');
      return res.end(JSON.stringify({ tag_name: 'v9.9.9', body: '- 시험용 새 버전\n- <b>글자</b>는 그대로 보여요', assets: [
        { name: 'BudgetRequest-Setup-9.9.9.exe', size: setup.length, browser_download_url: `http://127.0.0.1:${port}/setup` },
        { name: 'SHA256SUMS.txt', size: 100, browser_download_url: `http://127.0.0.1:${port}/sums` },
        { name: 'SHA256SUMS.txt.sig', size: 100, browser_download_url: `http://127.0.0.1:${port}/sig` }] }));
    }
    if (req.url === '/setup') { res.setHeader('content-length', setup.length); return res.end(setup); }
    if (req.url === '/sums') return res.end(sumsTxt);
    if (req.url === '/sig') return res.end(sig + '\n');
    res.statusCode = 404; res.end();
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); port = srv.address().port;
  const dataDir = path.join(home, '.config', '예산 요구서 작성 프로그램', '작업');
  fs.mkdirSync(dataDir, { recursive: true });
  const before = JSON.stringify({ v: 1, mode: 'chu', chu: { meta: { dept: '시험부' }, rows: [] }, bon: { meta: {}, rows: [] } });
  fs.writeFileSync(path.join(dataDir, 'draft.json'), before);
  const app = await electron.launch({ executablePath: require(path.join(__dirname, '..', 'node_modules', 'electron')), args: [path.join(__dirname, '..'), '--no-sandbox'],
    env: { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), BUDGET_UPDATE_URL: `http://127.0.0.1:${port}/latest`, BUDGET_UPDATE_PUBKEY: kp.publicKey, ...(SPARE ? { BUDGET_UPDATE_SPARE_PUBKEY: other.publicKey } : {}), ELECTRON_DISABLE_SECURITY_WARNINGS: '1' } });
  const p = await app.firstWindow();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.waitForSelector('#tabs'); await p.waitForTimeout(300); await p.keyboard.press('Escape');
  await p.waitForSelector('#updBadge:not([hidden])', { timeout: 8000 });
  console.log('badge:', await p.textContent('#updBadge'));
  const blocked = await p.evaluate(() => new Promise((r) => { const i = new Image(); i.onload = () => r('loaded'); i.onerror = () => r('blocked'); i.src = 'https://example.com/x.png'; }));
  console.log('external request from window:', blocked);
  await p.click('#updBadge'); await p.waitForSelector('[data-u=get]');
  console.log('notes escaped:', await p.evaluate(() => !document.querySelector('#upd .notes b')));
  await p.screenshot({ path: path.join(out, '1_update.png') });
  await p.click('[data-u=get]');
  if (BAD || BADSIG) {
    await p.waitForTimeout(2500);
    console.log('message:', await p.textContent('#updMsg'));
    await app.close();
  } else {
    await p.waitForSelector('[data-u=install]', { timeout: 10000 });
    await p.screenshot({ path: path.join(out, '2_ready.png') });
    const closed = new Promise((r) => app.process().on('exit', r));
    await p.click('[data-u=install]');
    await Promise.race([closed, new Promise((r) => setTimeout(r, 10000))]);
  }
  srv.close();
  await new Promise((r) => setTimeout(r, 800));
  const ran = fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8').trim() : '(실행 안 됨)';
  const bk = fs.existsSync(path.join(dataDir, 'backups')) ? fs.readdirSync(path.join(dataDir, 'backups')).filter((f) => f.startsWith('update-')) : [];
  console.log('installer:', ran);
  console.log('backup:', bk);
  console.log('draft kept:', JSON.parse(fs.readFileSync(path.join(dataDir, 'draft.json'), 'utf8')).chu.meta.dept === '시험부');
  console.log('errors:', errs);
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
