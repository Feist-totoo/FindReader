Unicode true
RequestExecutionLevel user
Name "FindReader ${PRODUCT_VERSION}"
OutFile "..\dist\FindReader-${PRODUCT_VERSION}-Windows-x64.exe"
Icon "..\art\电子书阅读器Logo_应用图标.ico"
SilentInstall silent
; Extract the bundled runtime on each launch. Favor startup speed over archive size.
SetCompressor /SOLID zlib
!include "FileFunc.nsh"
Section
    InitPluginsDir
    SetOutPath "$PLUGINSDIR\FindReader"
    File /r "build\FindReader\*"
    ${GetParameters} $0
    ExecWait '"$PLUGINSDIR\FindReader\FindReader.exe" $0' $1
    SetErrorLevel $1
SectionEnd
