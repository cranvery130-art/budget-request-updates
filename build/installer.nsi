; 예산 요구서 작성 프로그램 설치 파일 (관리자 권한 없이 내 계정에 설치)
Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define APPNAME "예산 요구서 작성 프로그램"
!define EXENAME "BudgetRequest.exe"
!define REGKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\BudgetRequest"
!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!ifndef SRCDIR
  !define SRCDIR "..\dist\win-unpacked"
!endif
!ifndef OUTFILE
  !define OUTFILE "..\dist\BudgetRequest-Setup-${VERSION}.exe"
!endif

Name "${APPNAME}"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\BudgetRequest"
InstallDirRegKey HKCU "Software\BudgetRequest" "InstallDir"
BrandingText "${APPNAME} ${VERSION}"

!include "MUI2.nsh"
!include "FileFunc.nsh"
Var IsUpdate
!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "${APPNAME} 설치"
!define MUI_WELCOMEPAGE_TEXT "K-에듀파인 사업관리카드(예산) 엑셀로 학교회계 추가경정예산 요구서와 본예산 편성 요구서를 만들어 엑셀로 내보내는 프로그램이에요.$\r$\n$\r$\n관리자 권한 없이 지금 로그인한 계정에 설치돼요. 작업 내용은 이 PC 안에만 저장되고 인터넷으로 보내지 않아요.$\r$\n$\r$\n만든 곳: 양쌤스튜디오 (yangssaem.com)"
!define MUI_FINISHPAGE_RUN "$INSTDIR\${EXENAME}"
!define MUI_FINISHPAGE_RUN_TEXT "지금 실행하기"

!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfUpdate
!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipIfUpdate
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Korean"

VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=${LANG_KOREAN} "ProductName" "${APPNAME}"
VIAddVersionKey /LANG=${LANG_KOREAN} "FileDescription" "${APPNAME} 설치"
VIAddVersionKey /LANG=${LANG_KOREAN} "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=${LANG_KOREAN} "LegalCopyright" "© 2026 양쌤스튜디오 (yangssaem.com)"
VIAddVersionKey /LANG=${LANG_KOREAN} "CompanyName" "양쌤스튜디오"

; v1.3.6까지의 설치 파일은 한글이 깨진 이름(예: ì˜ˆì‚° ...)으로 바로가기를 만들었어요.
; 깨진 이름의 바로가기와 시작 메뉴 폴더만 골라 지워요(이름이 "ì˜ˆì‚°"로 시작하는 것만).
!macro CleanBrokenNamesFn UN
Function ${UN}CleanBrokenNames
  FindFirst $R5 $R6 "$DESKTOP\ì˜ˆì‚°*.lnk"
  lnkloop:
    StrCmp $R6 "" lnkdone
    Delete "$DESKTOP\$R6"
    FindNext $R5 $R6
    Goto lnkloop
  lnkdone:
  FindClose $R5
  FindFirst $R5 $R6 "$SMPROGRAMS\ì˜ˆì‚°*"
  dirloop:
    StrCmp $R6 "" dirdone
    RMDir /r "$SMPROGRAMS\$R6"
    FindNext $R5 $R6
    Goto dirloop
  dirdone:
  FindClose $R5
FunctionEnd
!macroend
!insertmacro CleanBrokenNamesFn ""
!insertmacro CleanBrokenNamesFn "un."

; 프로그램 안에서 "업데이트"로 실행하면(/UPDATE) 설치 창을 띄우지 않고(조용히) 지금 설치된 곳에 덮어쓴 뒤 프로그램을 다시 켜요.
Function .onInit
  StrCpy $IsUpdate "0"
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/UPDATE" $R1
  IfErrors notupdate
    StrCpy $IsUpdate "1"
    SetSilent silent
  notupdate:
FunctionEnd

Function SkipIfUpdate
  StrCmp $IsUpdate "1" 0 +2
    Abort
FunctionEnd

; 설치 폴더 이름은 꼭 BudgetRequest로 끝나야 해요 (지울 때 다른 폴더를 건드리지 않게)
Function .onVerifyInstDir
  StrCpy $0 $INSTDIR "" -13
  StrCmp $0 "BudgetRequest" +2
    Abort
FunctionEnd

Section "Install"
  ; 프로그램이 아직 닫히는 중이면 최대 20초 기다려요 (작업 폴더는 건드리지 않아요).
  StrCpy $R2 0
  waitclose:
    IfFileExists "$INSTDIR\${EXENAME}" 0 closed
    ClearErrors
    FileOpen $R3 "$INSTDIR\${EXENAME}" a
    IfErrors 0 opened
    IntOp $R2 $R2 + 1
    IntCmp $R2 20 0 0 askclose
    DetailPrint "프로그램이 닫히기를 기다려요..."
    Sleep 1000
    Goto waitclose
  askclose:
    MessageBox MB_RETRYCANCEL "예산 요구서 작성 프로그램이 아직 켜져 있어요. 프로그램을 닫고 [다시 시도]를 눌러 주세요." IDRETRY 0 IDCANCEL cancelinst
    StrCpy $R2 0
    Goto waitclose
  cancelinst:
    Abort "설치를 멈췄어요. 작업 내용은 그대로예요."
  opened:
    FileClose $R3
  closed:
  Call CleanBrokenNames
  SetOutPath "$INSTDIR"
  File /r "${SRCDIR}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateDirectory "$SMPROGRAMS\${APPNAME}"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME}.lnk" "$INSTDIR\${EXENAME}"
  CreateShortcut "$SMPROGRAMS\${APPNAME}\${APPNAME} 제거.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\${APPNAME}.lnk" "$INSTDIR\${EXENAME}"
  WriteRegStr HKCU "Software\BudgetRequest" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "DisplayName" "${APPNAME}"
  WriteRegStr HKCU "${REGKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REGKEY}" "DisplayIcon" "$INSTDIR\${EXENAME}"
  WriteRegStr HKCU "${REGKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REGKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${REGKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${REGKEY}" "NoRepair" 1
  ; 업데이트였으면 새 버전을 바로 다시 켜요.
  StrCmp $IsUpdate "1" 0 norestart
    Exec '"$INSTDIR\${EXENAME}"'
  norestart:
SectionEnd

Section "Uninstall"
  ; 프로그램만 지우고, 작업 내용(%APPDATA%\예산 요구서 작성 프로그램)은 남겨 둬요.
  StrCpy $0 $INSTDIR "" -13
  StrCmp $0 "BudgetRequest" 0 +2
    RMDir /r "$INSTDIR"
  Delete "$DESKTOP\${APPNAME}.lnk"
  RMDir /r "$SMPROGRAMS\${APPNAME}"
  Call un.CleanBrokenNames
  DeleteRegKey HKCU "${REGKEY}"
  DeleteRegKey HKCU "Software\BudgetRequest"
  MessageBox MB_OK "프로그램을 지웠어요. 작업 파일은 %APPDATA%\${APPNAME} 폴더에 그대로 남아 있어요. 다시 설치하면 이어서 쓸 수 있어요."
SectionEnd
