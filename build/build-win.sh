#!/usr/bin/env bash
# 윈도우용 파일 만들기 (리눅스에서도 wine 없이 돼요): 바로 실행판(Portable .exe) + 설치 파일(Setup .exe)
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION=$(node -p "require('./package.json').version")
npx electron-builder --win portable --x64
NSIS=$(ls -d ~/.cache/electron-builder/nsis/nsis-3* | head -1)
if [ -x "$NSIS/linux/makensis" ]; then MAKENSIS="$NSIS/linux/makensis"; else MAKENSIS=makensis; fi
(cd build && NSISDIR="$NSIS" "$MAKENSIS" -V2 -INPUTCHARSET UTF8 -DVERSION="$VERSION" installer.nsi)
(cd dist && sha256sum "BudgetRequest-Setup-$VERSION.exe" "BudgetRequest-Portable-$VERSION.exe" > SHA256SUMS.txt && cat SHA256SUMS.txt)
