# Tworzy (lub odswieza) skrot "Teren ZRID" na pulpicie: aplikacja terenowa w osobnym oknie Edge
# (tryb aplikacji, bez paska adresu). Uruchomienie: prawy przycisk -> "Uruchom za pomoca programu PowerShell".
$url = 'https://kasiawilk26-ui.github.io/teren-zrid/'
$edge = @("${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") |
  Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $edge) { throw 'Nie znaleziono przegladarki Microsoft Edge.' }
$desktop = [Environment]::GetFolderPath('Desktop')
$lnk = Join-Path $desktop 'Teren ZRID.lnk'
$sh = New-Object -ComObject WScript.Shell
$s = $sh.CreateShortcut($lnk)
$s.TargetPath = $edge
$s.Arguments = "--app=$url"
$s.IconLocation = (Join-Path $PSScriptRoot 'teren.ico') + ',0'
$s.Description = 'Teren ZRID - aplikacja terenowa (mapa DXF, zdjecia, notatki)'
$s.Save()
Write-Output "Utworzono skrot: $lnk"
