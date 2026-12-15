// © 2026 양쌤스튜디오 (https://yangssaem.com/) · 만든 곳 표시를 지우지 말아 주세요.
// 예산 요구서 작성 프로그램 - 데스크톱 앱(일렉트론) 메인 프로세스
// 작업 내용은 이 PC의 사용자 폴더(%APPDATA%\예산 요구서 작성 프로그램\작업\draft.json)에만 저장하고, 화면의 인터넷 연결은 모두 막아요.
// 인터넷은 업데이트 확인(깃허브 공개 릴리스)에만 따로 쓰고, 그때도 작업 내용은 보내지 않아요.
// 불러온 사업관리카드 원본 파일은 읽기만 하고 고치지 않아요. 결과는 선생님이 고른 곳에 새 파일로 저장해요.
const { app, BrowserWindow, ipcMain, dialog, session, Menu, shell } = require('electron');
const path = require('path');
const fs = require('fs');

app.setName('예산 요구서 작성 프로그램');
app.setPath('userData', path.join(app.getPath('appData'), '예산 요구서 작성 프로그램'));
const DATA_DIR = path.join(app.getPath('userData'), '작업');
const DATA_FILE = path.join(DATA_DIR, 'draft.json');
const BACKUP_DIR = path.join(DATA_DIR, 'backups');

if (!app.requestSingleInstanceLock()) app.quit();

let win;
function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1000, minHeight: 640,
    title: '예산 요구서 작성 프로그램',
    backgroundColor: '#eef1f5',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  // 파일을 창에 잘못 떨어뜨려도 페이지가 바뀌지 않게 해요
  win.webContents.on('will-navigate', (e) => e.preventDefault());
}
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });

app.whenReady().then(() => {
  // 외부 전송 차단: http/https/ws 요청은 모두 막아요.
  session.defaultSession.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_d, cb) => cb({ cancel: true }));
  session.defaultSession.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: '파일', submenu: [{ role: 'reload', label: '새로 고침' }, { type: 'separator' }, { role: 'quit', label: '끝내기' }] },
    { label: '보기', submenu: [{ role: 'zoomIn', label: '크게' }, { role: 'zoomOut', label: '작게' }, { role: 'resetZoom', label: '원래 크기' }, { type: 'separator' }, { role: 'togglefullscreen', label: '전체 화면' }] },
    { label: '편집', submenu: [{ role: 'undo', label: '실행 취소' }, { role: 'redo', label: '다시 실행' }, { type: 'separator' }, { role: 'cut', label: '잘라내기' }, { role: 'copy', label: '복사' }, { role: 'paste', label: '붙여넣기' }, { role: 'selectAll', label: '모두 선택' }] },
  ]));
  createWindow();
});
app.on('window-all-closed', () => app.quit());

// ------------------------------------------------------------ 작업 저장(자동)
ipcMain.handle('draft:load', () => {
  try { return fs.existsSync(DATA_FILE) ? fs.readFileSync(DATA_FILE, 'utf8') : null; } catch (e) { return null; }
});
ipcMain.handle('draft:save', (_e, text) => {
  if (typeof text !== 'string' || text.length > 20 * 1048576) throw new Error('저장할 내용이 너무 커요.');
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, DATA_FILE); // 쓰는 도중 꺼져도 원래 파일이 깨지지 않게
  try { // 하루에 하나씩 백업, 최근 30개만 남겨요
    fs.mkdirSync(BACKUP_DIR, { recursive: true });
    const d = new Date(), p2 = (n) => String(n).padStart(2, '0');
    fs.writeFileSync(path.join(BACKUP_DIR, `draft-${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}.json`), text, 'utf8');
    const files = fs.readdirSync(BACKUP_DIR).filter((f) => /^draft-\d{8}\.json$/.test(f)).sort();
    for (const f of files.slice(0, Math.max(0, files.length - 30))) fs.unlinkSync(path.join(BACKUP_DIR, f));
  } catch (e) { /* 백업 실패는 무시 */ }
  return true;
});
ipcMain.handle('draft:openFolder', () => { fs.mkdirSync(DATA_DIR, { recursive: true }); return shell.openPath(DATA_DIR); });
ipcMain.handle('app:version', () => app.getVersion());

// ------------------------------------------------------------ 엑셀 저장: 선생님이 대화상자에서 고른 곳에만 써요
ipcMain.handle('file:saveXlsx', async (_e, { name, base64 }) => {
  if (typeof base64 !== 'string' || base64.length > 40 * 1048576) throw new Error('파일이 너무 커요.');
  const safe = path.basename(String(name || '예산요구서.xlsx')).replace(/[\\/:*?"<>|]/g, '_').replace(/^\.+/, '_');
  const r = await dialog.showSaveDialog(win, {
    defaultPath: path.join(app.getPath('documents'), /\.xlsx$/i.test(safe) ? safe : safe + '.xlsx'),
    filters: [{ name: '엑셀 통합 문서', extensions: ['xlsx'] }],
  });
  if (r.canceled || !r.filePath) return null;
  const target = /\.xlsx$/i.test(r.filePath) ? r.filePath : r.filePath + '.xlsx';
  fs.writeFileSync(target, Buffer.from(base64, 'base64'));
  if (!fs.statSync(target).size) throw new Error('빈 파일이 만들어졌어요.');
  lastSaved = target;
  return target;
});
let lastSaved = null;
// 방금 저장한 파일이 있는 폴더만 열어요(화면이 보낸 경로는 쓰지 않아요)
ipcMain.handle('file:showSaved', () => { if (lastSaved && fs.existsSync(lastSaved)) shell.showItemInFolder(lastSaved); return !!lastSaved; });

// ------------------------------------------------------------ 자동 업데이트
// 공개 저장소의 "최신 릴리스"만 확인해요. 작업 내용·학교 정보는 보내지 않고, 버전 번호와 설치 파일만 받아요.
// 받은 설치 파일은 서명(Ed25519)이 맞는 SHA256SUMS.txt와 해시가 같을 때만 실행해요.
const UPDATE_REPO = 'cranvery130-art/budget-request-updates';
// 시험할 때만 가짜 서버를 쓸 수 있어요(설치된 프로그램에서는 환경변수를 무시해요)
const TEST_ENV = app.isPackaged ? {} : process.env;
const UPDATE_URL = TEST_ENV.BUDGET_UPDATE_URL || `https://api.github.com/repos/${UPDATE_REPO}/releases/latest`;
const UPDATE_PAGE = `https://github.com/${UPDATE_REPO}/releases/latest`;
// 릴리스 서명 확인용 공개 열쇠(예산 프로그램 전용 열쇠, 2026-12-15 새로 만듦). 짝이 되는 비밀 열쇠는 깃허브 비밀 금고에만 있어요.
const UPDATE_PUBKEY = TEST_ENV.BUDGET_UPDATE_PUBKEY || `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEARPhkrOYAfH72i0eAXtmKZLTDYUZuwRJRa9Y5weicXzA=
-----END PUBLIC KEY-----`;
// 예비 공개 열쇠: 위 열쇠의 암호를 잊거나 잃었을 때 예비 열쇠로 서명해도 자동 업데이트가 이어지게 해요.
// 짝이 되는 예비 비밀 열쇠(.pem)와 암호는 금고에 넣지 않고 따로(구글 드라이브 등) 보관해요.
const UPDATE_SPARE_PUBKEY = TEST_ENV.BUDGET_UPDATE_SPARE_PUBKEY || `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEASO+TQeZkAld1CcWN8BZkb4/3uOESux1RVr/XcAEcjsM=
-----END PUBLIC KEY-----`;
const UPDATE_KEYS = [UPDATE_PUBKEY, UPDATE_SPARE_PUBKEY].map((k) => String(k || '').trim()).filter((k) => k.startsWith('-----BEGIN PUBLIC KEY-----'));
const UPDATE_HOSTS = ['api.github.com', 'github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com', 'github-releases.githubusercontent.com'];
const SETUP_RE = /^BudgetRequest-Setup-\d+\.\d+\.\d+\.exe$/;
let upSession = null, upInfo = null, upFile = null;

function updaterSession() {
  if (upSession) return upSession;
  upSession = session.fromPartition('budget-updater');
  const testHost = TEST_ENV.BUDGET_UPDATE_URL ? new URL(TEST_ENV.BUDGET_UPDATE_URL).host : null;
  // 업데이트에 필요한 깃허브 주소만 열어요(프로그램 화면은 여전히 인터넷이 막혀 있어요)
  upSession.webRequest.onBeforeRequest((d, cb) => {
    let ok = false;
    try { const u = new URL(d.url); ok = (u.protocol === 'https:' && UPDATE_HOSTS.includes(u.hostname)) || (!!testHost && u.host === testHost); } catch (e) {}
    cb({ cancel: !ok });
  });
  return upSession;
}
function cmpVer(a, b) {
  const pa = String(a).replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0) ? 1 : -1;
  return 0;
}
const UA = { 'User-Agent': 'BudgetRequest-Updater' };

ipcMain.handle('update:check', async () => {
  const cur = app.getVersion();
  try {
    const res = await updaterSession().fetch(UPDATE_URL, { headers: { Accept: 'application/vnd.github+json', ...UA } });
    if (res.status === 404) return { ok: true, current: cur, latest: cur, hasUpdate: false, note: '아직 올라온 업데이트가 없어요.' };
    if (!res.ok) throw new Error('업데이트 서버 응답 ' + res.status);
    const j = await res.json();
    const latest = String(j.tag_name || '').replace(/^v/i, '');
    const assets = Array.isArray(j.assets) ? j.assets : [];
    const setup = assets.find((a) => SETUP_RE.test(a.name));
    const sums = assets.find((a) => a.name === 'SHA256SUMS.txt');
    const sig = assets.find((a) => a.name === 'SHA256SUMS.txt.sig');
    upInfo = /^\d+\.\d+\.\d+$/.test(latest) && setup && sums && sig
      ? { version: latest, notes: String(j.body || '').slice(0, 3000), setupUrl: setup.browser_download_url, sumsUrl: sums.browser_download_url, sigUrl: sig.browser_download_url, name: setup.name, size: setup.size }
      : null;
    return { ok: true, current: cur, latest: latest || cur, hasUpdate: !!upInfo && cmpVer(latest, cur) > 0, notes: upInfo ? upInfo.notes : '', size: upInfo ? upInfo.size : 0, portable: !!process.env.PORTABLE_EXECUTABLE_FILE };
  } catch (e) {
    return { ok: false, current: cur, error: '인터넷에 연결되지 않았거나 업데이트 서버에 닿지 않았어요.' };
  }
});

ipcMain.handle('update:download', async (e) => {
  if (!upInfo) throw new Error('먼저 업데이트를 확인해 주세요.');
  if (!UPDATE_KEYS.length) throw new Error('서명 확인 열쇠가 없어서 자동 업데이트를 할 수 없어요.');
  const ses = updaterSession();
  const sumsBuf = Buffer.from(await (await ses.fetch(upInfo.sumsUrl, { headers: UA })).arrayBuffer());
  const sigB64 = (await (await ses.fetch(upInfo.sigUrl, { headers: UA })).text()).trim();
  let okSig = false;
  const sigBuf = Buffer.from(sigB64, 'base64');
  okSig = UPDATE_KEYS.some((k) => { try { return require('crypto').verify(null, sumsBuf, k, sigBuf); } catch (er) { return false; } });
  if (!okSig) throw new Error('서명이 맞지 않아요. 공식 배포가 아닐 수 있어 설치하지 않았어요.');
  const line = sumsBuf.toString('utf8').split(/\r?\n/).find((l) => l.trim().endsWith(upInfo.name));
  const want = line ? line.trim().split(/\s+/)[0].toLowerCase() : '';
  if (!/^[0-9a-f]{64}$/.test(want)) throw new Error('확인용 파일(SHA256SUMS)에 설치 파일 정보가 없어요.');
  const res = await ses.fetch(upInfo.setupUrl, { headers: UA });
  if (!res.ok || !res.body) throw new Error('설치 파일을 받지 못했어요 (' + res.status + ').');
  const total = Number(res.headers.get('content-length')) || upInfo.size || 0;
  if (total > 400 * 1048576) throw new Error('설치 파일이 너무 커요.');
  const dir = path.join(app.getPath('temp'), 'budget-request-update');
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, path.basename(upInfo.name));
  const hash = require('crypto').createHash('sha256');
  const out = fs.createWriteStream(target);
  const reader = res.body.getReader();
  let got = 0, lastPct = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const buf = Buffer.from(value);
    hash.update(buf); got += buf.length;
    if (got > 400 * 1048576) { out.destroy(); throw new Error('설치 파일이 너무 커요.'); }
    if (!out.write(buf)) await new Promise((r) => out.once('drain', r));
    const pct = total ? Math.min(100, Math.floor((got / total) * 100)) : 0;
    if (pct !== lastPct) { lastPct = pct; try { e.sender.send('update:progress', { got, total, pct }); } catch (er) {} }
  }
  await new Promise((r, j) => out.end((err) => (err ? j(err) : r())));
  if (hash.digest('hex') !== want) { try { fs.unlinkSync(target); } catch (er) {} throw new Error('받은 설치 파일이 확인용 값과 달라요. 설치하지 않았어요.'); }
  upFile = target;
  return { ok: true, version: upInfo.version };
});

// 설치 전에 작업 내용을 한 번 더 백업하고, 설치 파일을 띄운 뒤 프로그램을 닫아요(작업 폴더는 설치 폴더와 따로라 그대로 남아요).
ipcMain.handle('update:install', () => {
  if (!upFile || !fs.existsSync(upFile)) throw new Error('받은 설치 파일이 없어요.');
  let backup = '';
  try {
    if (fs.existsSync(DATA_FILE)) {
      fs.mkdirSync(BACKUP_DIR, { recursive: true });
      backup = path.join(BACKUP_DIR, `update-before-v${upInfo.version}-from-v${app.getVersion()}.json`);
      fs.copyFileSync(DATA_FILE, backup);
    }
  } catch (er) { throw new Error('업데이트 전 작업 백업에 실패해서 멈췄어요: ' + er.message); }
  const { spawn } = require('child_process');
  if (process.platform !== 'win32') { try { fs.chmodSync(upFile, 0o755); } catch (er) {} }
  spawn(upFile, ['/UPDATE'], { detached: true, stdio: 'ignore' }).unref();
  setTimeout(() => app.quit(), 300);
  return { ok: true, backup };
});
ipcMain.handle('update:page', () => { shell.openExternal(UPDATE_PAGE); return true; });
