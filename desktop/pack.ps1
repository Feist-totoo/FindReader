param([switch]$StageOnly,[string]$Runtime,[string]$MakeNSIS)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
$dest = Join-Path $PSScriptRoot 'build/FindReader'
if (!(Test-Path "$dest/FindReader.exe")) {
    if (!$Runtime) { $Runtime = (Get-ChildItem "$env:LOCALAPPDATA/electron/Cache" -Recurse -Filter 'electron-v45.7.0-win32-x64.zip' | Select-Object -First 1).FullName }
    if (!$Runtime) { throw "Specify -Runtime path to electron-v45.7.0-win32-x64.zip" }
    New-Item -ItemType Directory -Force $dest | Out-Null
    tar.exe -xf $Runtime -C $dest
    if ($LASTEXITCODE) { throw "Runtime extraction failed" }
    Rename-Item -LiteralPath "$dest/electron.exe" -NewName FindReader.exe
}
$app="$dest/resources/app"
New-Item -ItemType Directory -Force $app,"$app/vendor" | Out-Null
Copy-Item ../app/src/main/assets/atlas/* $app -Force
New-Item -ItemType Directory -Force "$app/documents" | Out-Null
Copy-Item ../app/src/main/assets/documents/convert.js,../app/src/main/assets/documents/NOTICES.txt "$app/documents" -Force
Copy-Item main.cjs,documents.js,bridge.js,desktop.js,desktop.css,stream.js,package.json $app -Force
Copy-Item ../app/src/main/res/mipmap-xxxhdpi/ic_launcher_legacy.png "$app/icon.png" -Force
$src='../firefox-reader/src'
foreach ($name in 'library-store.js','importer.js','client.js','reader.js','illustrations.js','reader.html','reader.css','reader-core.js','native-ui.css','native-themes.js','reading-tools.js','bookmarks.js','continuation.js','catalogue-view.js','icons','vendor') {
    Copy-Item "$src/$name" $app -Recurse -Force
}
$policy='<meta http-equiv="Content-Security-Policy" content="default-src ''self''; object-src ''none''; frame-src ''none''; base-uri ''none''; style-src ''self'' ''unsafe-inline''; img-src ''self'' data: blob:; font-src ''self'' data: blob:">'
$reader=(Get-Content "$app/reader.html" -Raw -Encoding utf8).Replace('<head>',"<head>$policy").Replace('<script src="client.js">','<script src="bridge.js"></script><script src="client.js">')
Add-Content "$app/reader.css" -Encoding utf8 -Value 'body[data-mode="scroll"] main{max-width:880px;margin-inline:auto;padding-top:32px} body[data-mode="scroll"] .chapter{padding-bottom:16px} #settings, #menu{max-width:100%}'
$reader | Set-Content "$app/reader.html" -Encoding utf8
$index=(Get-Content "$app/index.html" -Raw -Encoding utf8).Replace('<head>',"<head>$policy").Replace('</head>','<link href="desktop.css" rel="stylesheet"></head>')
$index=$index.Replace('</body>',(Get-Content desktop.html -Raw -Encoding utf8)+'</body>')
$index | Set-Content "$app/index.html" -Encoding utf8
if (!$StageOnly) {
    New-Item -ItemType Directory -Force ../dist | Out-Null
    $version = (Get-Content package.json -Raw | ConvertFrom-Json).version
    tar.exe -a -cf "../dist/FindReader-$version-Windows-x64.zip" -C build FindReader
    if ($LASTEXITCODE) { throw 'Zip failed' }
    if (!$MakeNSIS) {
        $MakeNSIS = (Get-Command makensis.exe -ErrorAction SilentlyContinue).Source
        if (!$MakeNSIS) {
            $MakeNSIS = (Get-ChildItem "$env:LOCALAPPDATA/electron-builder/Cache/nsis/nsis-*/makensis.exe" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -First 1).FullName
        }
    }
    if (!$MakeNSIS) { throw 'Specify -MakeNSIS path to NSIS 3 makensis.exe for the self-contained Windows EXE.' }
    & $MakeNSIS /V2 /INPUTCHARSET UTF8 "/DPRODUCT_VERSION=$version" portable.nsi
    if ($LASTEXITCODE) { throw 'Portable EXE failed' }
}

} finally { Pop-Location }
