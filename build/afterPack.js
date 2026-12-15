// © 2026 양쌤스튜디오 (https://yangssaem.com/) · 만든 곳 표시를 지우지 말아 주세요.
// 윈도우 실행 파일(BudgetRequest.exe)에 아이콘과 프로그램 이름을 넣어요. (wine 없이 순수 JS로 처리)
const fs = require('fs');
const path = require('path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
  const ResEdit = require('resedit');
  const exePath = path.join(context.appOutDir, `${context.packager.appInfo.productFilename === '예산 요구서 작성 프로그램' ? 'BudgetRequest' : context.packager.executableName || 'BudgetRequest'}.exe`);
  const file = fs.existsSync(exePath) ? exePath : path.join(context.appOutDir, 'BudgetRequest.exe');
  const exe = ResEdit.NtExecutable.from(fs.readFileSync(file), { ignoreCert: true });
  const res = ResEdit.NtExecutableResource.from(exe);

  const icoFile = path.join(__dirname, 'icon.ico');
  if (fs.existsSync(icoFile)) {
    const ico = ResEdit.Data.IconFile.from(fs.readFileSync(icoFile));
    const groups = ResEdit.Resource.IconGroupEntry.fromEntries(res.entries);
    const id = groups.length ? groups[0].id : 1;
    const lang = groups.length ? groups[0].lang : 1033;
    ResEdit.Resource.IconGroupEntry.replaceIconsForResource(res.entries, id, lang, ico.icons.map((i) => i.data));
  }

  const vers = ResEdit.Resource.VersionInfo.fromEntries(res.entries);
  const v = vers[0] || ResEdit.Resource.VersionInfo.createEmpty();
  const ver = context.packager.appInfo.version.split('.').map(Number);
  v.setFileVersion(ver[0], ver[1], ver[2], 0, 1033);
  v.setProductVersion(ver[0], ver[1], ver[2], 0, 1033);
  const lang = v.getAllLanguagesForStringValues()[0] || { lang: 1033, codepage: 1200 };
  v.setStringValues(lang, {
    FileDescription: '예산 요구서 작성 프로그램',
    ProductName: '예산 요구서 작성 프로그램',
    CompanyName: '양쌤스튜디오',
    LegalCopyright: '© 2026 양쌤스튜디오 (yangssaem.com)',
    InternalName: 'BudgetRequest',
    OriginalFilename: 'BudgetRequest.exe',
  });
  v.outputToResourceEntries(res.entries);
  res.outputResource(exe);
  fs.writeFileSync(file, Buffer.from(exe.generate()));

  // 뒷문 잠그기(일렉트론 퓨즈): 다른 프로그램이 이 exe를 node처럼 돌리거나, 디버거를 붙이거나,
  // NODE_OPTIONS로 코드를 끼워 넣지 못하게 해요.
  const { flipFuses, getCurrentFuseWire, FuseVersion, FuseV1Options } = require('@electron/fuses');
  await flipFuses(file, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
  });
  const wire = await getCurrentFuseWire(file);
  for (const k of [FuseV1Options.RunAsNode, FuseV1Options.EnableNodeOptionsEnvironmentVariable, FuseV1Options.EnableNodeCliInspectArguments]) {
    if (wire[k] !== 48 /* '0' = 꺼짐 */) throw new Error('퓨즈를 끄지 못했어요: ' + FuseV1Options[k]);
  }
  console.log('  • 퓨즈 끔: RunAsNode, NODE_OPTIONS, --inspect');
};
