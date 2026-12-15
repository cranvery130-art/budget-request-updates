// © 2026 양쌤스튜디오 (https://yangssaem.com/) · 만든 곳 표시를 지우지 말아 주세요.
// 깃허브 자동 릴리스에서 SHA256SUMS.txt에 서명해요.
// 비밀 열쇠와 암호는 저장소 비밀 금고(Secrets)의 BUDGET_SIGN_KEY, BUDGET_SIGN_PASS로만 받아요. 화면·기록에 찍지 않아요.
// 서명한 뒤 프로그램에 들어 있는 공개 열쇠(main.js UPDATE_PUBKEY)로 다시 확인해서, 열쇠가 짝이 아니면 멈춰요.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sums = process.argv[2] || path.join(__dirname, '..', 'dist', 'SHA256SUMS.txt');
const pem = (process.env.BUDGET_SIGN_KEY || '').replace(/\\n/g, '\n').trim();
if (!pem) { console.error('비밀 금고에 BUDGET_SIGN_KEY가 없어요.'); process.exit(1); }
// 열쇠 값은 찍지 않고, 어떤 종류의 값이 들어 있는지(첫 줄 이름)만 알려 줘요.
const head = (pem.match(/-----BEGIN ([A-Z ]+)-----/) || [])[1] || '';
if (!head) { console.error('BUDGET_SIGN_KEY에 .pem 파일 내용(-----BEGIN ... 줄부터 -----END ... 줄까지)이 통째로 들어 있지 않아요.'); process.exit(1); }
if (!/PRIVATE KEY/.test(head)) { console.error('BUDGET_SIGN_KEY에 들어 있는 건 "' + head + '"예요. 비밀 열쇠(.pem, ENCRYPTED PRIVATE KEY)를 넣어 주세요.'); process.exit(1); }
if (!/-----END [A-Z ]+-----/.test(pem)) { console.error('BUDGET_SIGN_KEY 끝부분(-----END ... 줄)이 잘렸어요. .pem 내용을 끝까지 넣어 주세요.'); process.exit(1); }
let key;
try { key = crypto.createPrivateKey({ key: pem + '\n', passphrase: process.env.BUDGET_SIGN_PASS || '' }); }
catch (e) {
  const pass = process.env.BUDGET_SIGN_PASS || '';
  console.error('서명 열쇠를 열지 못했어요. 열쇠 종류: ' + head + '.' + (pass ? '' : ' BUDGET_SIGN_PASS가 비어 있어요.') + (pass !== pass.trim() ? ' 암호 앞뒤에 빈칸·줄바꿈이 있어요.' : ''));
  console.error('BUDGET_SIGN_PASS에 열쇠를 만들 때 정한 암호를 정확히 넣었는지 확인해 주세요. (' + (e.code || 'error') + ')');
  process.exit(1);
}
const data = fs.readFileSync(sums);
if (!/^[0-9a-f]{64}\s+\*?BudgetRequest-Setup-[\d.]+\.exe\s*$/i.test(data.toString('utf8').trim())) { console.error('SHA256SUMS.txt 모양이 달라요.'); process.exit(1); }
const sig = crypto.sign(null, data, key);
const src = fs.readFileSync(path.join(__dirname, '..', 'main.js'), 'utf8');
// 프로그램이 믿는 공개 열쇠(기본·예비) 중 하나와 짝이어야 해요.
const pubs = [/UPDATE_PUBKEY = [^`]*`([^`]*)`/, /UPDATE_SPARE_PUBKEY = [^`]*`([^`]*)`/]
  .map((re) => ((src.match(re) || [])[1] || '').trim()).filter((k) => k.startsWith('-----BEGIN PUBLIC KEY-----'));
if (!pubs.length) { console.error('main.js에 공개 열쇠(UPDATE_PUBKEY)가 없어요.'); process.exit(1); }
const which = pubs.findIndex((pub) => crypto.verify(null, data, pub, sig));
if (which < 0) { console.error('비밀 금고의 열쇠가 프로그램의 공개 열쇠(기본·예비)와 짝이 아니에요.'); process.exit(1); }
if (which > 0) console.log('예비 열쇠로 서명했어요. 다음 버전에서 새 예비 열쇠를 넣어 두세요.');
fs.writeFileSync(sums + '.sig', sig.toString('base64') + '\n');
console.log('서명했고, 프로그램의 공개 열쇠로 확인했어요.');
