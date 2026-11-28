# Uruchamia serwer deweloperski (http://localhost:5180) z Node z folderu GeoZRID (.tools).
# Uzycie:  & .\scripts\dev.ps1            -> tryb deweloperski
#          & .\scripts\dev.ps1 -Preview   -> zbudowana wersja (z service workerem), port 5181
param([switch]$Preview)
$root = Split-Path -Parent $PSScriptRoot
$node = Resolve-Path (Join-Path $root '..\planowanie*\.tools\node\node.exe') | Select-Object -First 1
Set-Location $root
if ($Preview) {
  & $node.Path node_modules/vite/bin/vite.js build
  & $node.Path node_modules/vite/bin/vite.js preview --port 5181 --strictPort --host
} else {
  & $node.Path node_modules/vite/bin/vite.js --port 5180 --strictPort --host
}
