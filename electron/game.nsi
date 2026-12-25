; Один файл для Windows: при первом запуске распаковывается, потом стартует сразу
Unicode true
!define DIR "$LOCALAPPDATA\Lunatiki4\${VERSION}"
Name "Лунатики 4D"
OutFile "${OUT}"
Icon "${SRC}\icon.ico"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
ShowInstDetails nevershow
AutoCloseWindow true
Caption "Лунатики 4D"
SubCaption 3 ": первый запуск, распаковка"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "Лунатики 4D"
VIAddVersionKey "FileDescription" "Лунатики 4D"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "© 2026 siobhare"
Page instfiles

Function .onInit
  IfFileExists "${DIR}\ready-${STAMP}" 0 unpack
  Exec '"${DIR}\Лунатики 4D.exe"'
  Quit
unpack:
FunctionEnd

Section
  SetOutPath "${DIR}"
  File /r "${SRC}\app\*.*"
  FileOpen $0 "${DIR}\ready-${STAMP}" w
  FileClose $0
  Exec '"${DIR}\Лунатики 4D.exe"'
SectionEnd
