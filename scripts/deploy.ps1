# Publikacja na GitHub Pages: testy, budowa i wypchniecie folderu dist/ na galaz gh-pages.
# Uzycie:  powershell -ExecutionPolicy Bypass -File .\scripts\deploy.ps1
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$node = (Resolve-Path (Join-Path $root '..\planowanie*\.tools\node\node.exe') | Select-Object -First 1).Path
Set-Location $root

& $node node_modules/vitest/vitest.mjs run
if ($LASTEXITCODE -ne 0) { throw 'Testy nie przeszly - publikacja przerwana.' }
& $node node_modules/vite/bin/vite.js build
if ($LASTEXITCODE -ne 0) { throw 'Budowanie nie powiodlo sie.' }

$remote = git remote get-url origin
$rev = git rev-parse --short HEAD
$tmp = Join-Path $env:TEMP ('teren-gh-pages-' + [guid]::NewGuid().ToString('N'))
Copy-Item -Recurse dist $tmp
New-Item -ItemType File (Join-Path $tmp '.nojekyll') | Out-Null
Push-Location $tmp
try {
  git init -q -b gh-pages
  git add -A
  git -c user.name="$(git -C $root config user.name)" -c user.email="$(git -C $root config user.email)" commit -q -m "Publikacja $rev"
  git push -q -f $remote gh-pages
  if ($LASTEXITCODE -ne 0) { throw 'git push nie powiodl sie.' }
} finally {
  Pop-Location
  Remove-Item -Recurse -Force $tmp
}
Write-Host "Opublikowano wersje $rev na galezi gh-pages."
