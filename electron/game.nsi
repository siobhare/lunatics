; Один файл Лунатики2.exe: при первом запуске распаковывается, потом стартует сразу
Unicode true
!define VERSION "2.0.0"
!define DIR "$LOCALAPPDATA\Lunatiki2\${VERSION}"
Name "Лунатики2"
OutFile "${OUT}"
Icon "${SRC}\icon.ico"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
ShowInstDetails nevershow
AutoCloseWindow true
Caption "Лунатики2"
SubCaption 3 ": первый запуск, распаковка"
VIProductVersion "2.0.0.0"
VIAddVersionKey "ProductName" "Лунатики2"
VIAddVersionKey "FileDescription" "Лунатики2"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "© 2026 siobhare"
Page instfiles

Function .onInit
  IfFileExists "${DIR}\ready-${STAMP}" 0 unpack
  Exec '"${DIR}\Лунатики2.exe"'
  Quit
unpack:
FunctionEnd

Section
  SetOutPath "${DIR}"
  File /r "${SRC}\app\*.*"
  FileOpen $0 "${DIR}\ready-${STAMP}" w
  FileClose $0
  Exec '"${DIR}\Лунатики2.exe"'
SectionEnd
