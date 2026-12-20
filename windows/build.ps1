# Run with PowerShell 7 on Windows x64, .NET 4.8 targeting pack and Python/Pillow.
$ErrorActionPreference='Stop'
$env:PYTHONUTF8='1'
Push-Location (Split-Path $PSScriptRoot)
try {
    python build.py
    if ($LASTEXITCODE) { throw 'HTML build failed' }
    $version=python windows/prepare.py
    if ($LASTEXITCODE -or !$version) { throw 'Windows bundle failed' }
    dotnet build windows/Yeflo.csproj -c Release -p:Version=$version -o dist/win
    if ($LASTEXITCODE) { throw 'Windows compilation failed' }
    foreach ($path in 'Yeflo.exe','Microsoft.Web.WebView2.Core.dll','Microsoft.Web.WebView2.WinForms.dll','web/Yeflo.html') {
        if (!(Test-Path "dist/win/$path")) { throw "Missing: $path" }
    }
    if (!(Get-ChildItem dist/win -Recurse -Filter WebView2Loader.dll)) { throw 'Missing WebView2 loader' }
} finally { Pop-Location }
