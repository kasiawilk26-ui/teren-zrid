<#
  Kopiuje zdjęcia z raportu aplikacji „Teren ZRID” do folderów działek.

  Raport:   ZIP z eksportu (teren_….zip), rozpakowany folder eksportu albo zdjecia_….csv z maila.
  Zdjęcia:  folder ze zdjęciami z aparatu (szukane także w podfolderach, np. 100MSDCF, 101MSDCF).
            Zdjęcia zrobione tabletem są brane z ZIP-a / folderu „zdjecia” eksportu.
  Ścieżki:  plik .csv lub .xlsx z kolumnami „Działka” i „Folder” (ścieżka folderu działki).
            Rozpoznaje też kolumny „ID DZIAŁKI” oraz „FolderPath” + „fileName” (jak w bazie protokołów).
            Gdy pliku nie ma, skrypt tworzy wzór sciezki_dzialek.csv z działkami z raportu – wpisz ścieżki i uruchom ponownie.

  Zasady:  tylko KOPIUJE (oryginały zostają), niczego nie nadpisuje – gdy w folderze jest już plik
           o tej nazwie i tym samym rozmiarze, pomija go („już jest”); gdy inny – dopisuje „ (2)”.
           Folderów działek nie zakłada (chyba że -UtworzFoldery). Wynik zapisuje w kopiowanie_zdjec_<data>.csv.

  Uruchomienie bez parametrów (np. dwuklikiem kopiuj-zdjecia-do-dzialek.cmd) – pyta o pliki w okienkach.
  Przykład:
    .\kopiuj-zdjecia-do-dzialek.ps1 -Raport D:\teren_2026-12-05_1530.zip -Zdjecia E:\DCIM -Sciezki D:\sciezki_dzialek.xlsx -Proba
#>
param(
  [string]$Raport,
  [string]$Zdjecia,
  [string]$Sciezki,
  [string]$Podfolder = '',
  [switch]$Proba,
  [switch]$UtworzFoldery,
  [switch]$BezPytania
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem

# ---------- odczyt tabel (CSV / XLSX) ----------

function Read-TextAuto([string]$path) {
  $bytes = [IO.File]::ReadAllBytes($path)
  try { $t = (New-Object Text.UTF8Encoding($false, $true)).GetString($bytes) }
  catch { $t = [Text.Encoding]::GetEncoding(1250).GetString($bytes) }
  return $t.TrimStart([char]0xFEFF)
}

function Read-CsvAuto([string]$path) {
  $t = Read-TextAuto $path
  $first = ($t -split "`r?`n", 2)[0]
  $delim = ';'
  if (($first.Split("`t").Count) -gt ($first.Split(';').Count)) { $delim = "`t" }
  elseif (($first.Split(',').Count) -gt ($first.Split(';').Count)) { $delim = ',' }
  return @($t | ConvertFrom-Csv -Delimiter $delim)
}

function Get-ColIndex([string]$ref) {
  $letters = ($ref -replace '[0-9]', '').ToUpper()
  $n = 0
  foreach ($ch in $letters.ToCharArray()) { $n = $n * 26 + ([int]$ch - 64) }
  return $n - 1
}

function Read-XlsxAuto([string]$path) {
  $z = [IO.Compression.ZipFile]::OpenRead($path)
  try {
    $ss = New-Object 'System.Collections.Generic.List[string]'
    $e = $z.GetEntry('xl/sharedStrings.xml')
    if ($e) {
      $r = New-Object IO.StreamReader($e.Open()); [xml]$x = $r.ReadToEnd(); $r.Close()
      foreach ($si in $x.SelectNodes('//*[local-name()="si"]')) {
        $ss.Add((($si.SelectNodes('.//*[local-name()="t"]') | ForEach-Object { $_.InnerText }) -join ''))
      }
    }
    $sheet = $z.Entries | Where-Object { $_.FullName -like 'xl/worksheets/sheet*.xml' } | Sort-Object FullName | Select-Object -First 1
    if (-not $sheet) { throw "W pliku $path nie ma arkusza." }
    $r = New-Object IO.StreamReader($sheet.Open()); [xml]$x = $r.ReadToEnd(); $r.Close()
    $rows = @()
    foreach ($row in $x.SelectNodes('//*[local-name()="row"]')) {
      $cells = @{}
      $max = -1
      foreach ($c in $row.SelectNodes('*[local-name()="c"]')) {
        $i = Get-ColIndex $c.GetAttribute('r')
        $t = $c.GetAttribute('t')
        if ($t -eq 'inlineStr') { $v = (($c.SelectNodes('.//*[local-name()="t"]') | ForEach-Object { $_.InnerText }) -join '') }
        else {
          $vn = $c.SelectSingleNode('*[local-name()="v"]')
          $v = if ($vn) { $vn.InnerText } else { '' }
          if ($t -eq 's' -and $v -ne '') { $v = $ss[[int]$v] }
        }
        $cells[$i] = $v
        if ($i -gt $max) { $max = $i }
      }
      $arr = @(); for ($i = 0; $i -le $max; $i++) { $arr += [string]$cells[$i] }
      $rows += , $arr
    }
  } finally { $z.Dispose() }
  if ($rows.Count -lt 1) { return @() }
  $head = $rows[0]
  $out = @()
  for ($k = 1; $k -lt $rows.Count; $k++) {
    $o = [ordered]@{}
    for ($i = 0; $i -lt $head.Count; $i++) {
      $h = [string]$head[$i]; if (-not $h) { $h = "kol$i" }
      if (-not $o.Contains($h)) { $o[$h] = if ($i -lt $rows[$k].Count) { $rows[$k][$i] } else { '' } }
    }
    $out += [pscustomobject]$o
  }
  return $out
}

function Read-Table([string]$path) {
  if ($path -match '\.xlsx$|\.xlsm$') { return Read-XlsxAuto $path }
  return Read-CsvAuto $path
}

function Find-Col($obj, [string[]]$patterns) {
  foreach ($p in $patterns) {
    foreach ($n in $obj.PSObject.Properties.Name) { if ($n.Trim() -match $p) { return $n } }
  }
  return $null
}

# ---------- okienka (gdy brak parametrów) ----------

$interaktywnie = -not $Raport
if ($interaktywnie) {
  Add-Type -AssemblyName System.Windows.Forms
  $d = New-Object Windows.Forms.OpenFileDialog
  $d.Title = 'Raport z aplikacji Teren ZRID (ZIP z eksportu, dane.json albo zdjecia_….csv)'
  $d.Filter = 'Raport (*.zip;*.csv;*.json)|*.zip;*.csv;*.json|Wszystkie pliki|*.*'
  if ($d.ShowDialog() -ne 'OK') { Write-Host 'Anulowano.'; exit 1 }
  $Raport = $d.FileName
  $f = New-Object Windows.Forms.FolderBrowserDialog
  $f.Description = 'Folder ze zdjęciami z aparatu (Anuluj = tylko zdjęcia z tabletu z raportu)'
  if ($f.ShowDialog() -eq 'OK') { $Zdjecia = $f.SelectedPath }
  $d2 = New-Object Windows.Forms.OpenFileDialog
  $d2.Title = 'Plik ze ścieżkami folderów działek (Anuluj = utwórz wzór do uzupełnienia)'
  $d2.Filter = 'Ścieżki (*.xlsx;*.csv)|*.xlsx;*.csv|Wszystkie pliki|*.*'
  $d2.InitialDirectory = Split-Path $Raport
  if ($d2.ShowDialog() -eq 'OK') { $Sciezki = $d2.FileName }
}

if (-not (Test-Path -LiteralPath $Raport)) { throw "Nie ma raportu: $Raport" }
$Raport = (Resolve-Path -LiteralPath $Raport).Path
$raportDir = if (Test-Path -LiteralPath $Raport -PathType Container) { $Raport } else { Split-Path $Raport }

# ---------- zdjęcia z raportu: { Dzialka, Nazwa (z aparatu), Plik (z tabletu) } ----------

$zip = $null
$zdj = @()
function Add-FromJson([string]$json) {
  $d = $json | ConvertFrom-Json
  foreach ($p in $d.photos) {
    # zdjęcie może pokazywać kilka działek (parcel + parcels2) – trafia do folderu każdej z nich
    $dz = @([string]$p.parcel) + @($p.parcels2 | ForEach-Object { [string]$_ }) | Where-Object { $_ -and $_.Trim() } | ForEach-Object { $_.Trim() } | Select-Object -Unique
    if (-not $dz) { $dz = @('') }
    foreach ($x in $dz) {
      $script:zdj += [pscustomobject]@{ Dzialka = $x; Aparat = [string]$p.cameraName; Tablet = if ($p.file) { 'zdjecia/' + $p.file } else { '' } }
    }
  }
}
if (Test-Path -LiteralPath $Raport -PathType Container) {
  $j = Join-Path $Raport 'dane.json'
  if (-not (Test-Path -LiteralPath $j)) { throw "W folderze $Raport nie ma pliku dane.json z eksportu." }
  Add-FromJson (Read-TextAuto $j)
} elseif ($Raport -match '\.zip$') {
  $zip = [IO.Compression.ZipFile]::OpenRead($Raport)
  $e = $zip.GetEntry('dane.json')
  if (-not $e) { throw 'W ZIP-ie nie ma dane.json – to nie jest eksport z aplikacji Teren ZRID.' }
  $r = New-Object IO.StreamReader($e.Open(), [Text.Encoding]::UTF8); Add-FromJson ($r.ReadToEnd()); $r.Close()
} elseif ($Raport -match '\.json$') {
  Add-FromJson (Read-TextAuto $Raport)
} else {
  $rows = Read-Table $Raport
  if ($rows.Count) {
    $cD = Find-Col $rows[0] @('^Dzia')
    $cP = Find-Col $rows[0] @('^Plik zdj')
    $cA = Find-Col $rows[0] @('^Plik z aparatu')
    $cS = Find-Col $rows[0] @('^(Ź|Z)ród')
    if (-not $cD -or -not $cP) { throw 'W raporcie CSV brak kolumn „Działka” i „Plik zdjęcia”.' }
    foreach ($row in $rows) {
      $plik = [string]$row.$cP
      $tablet = if ($plik -like 'zdjecia/*') { $plik } else { '' }
      $aparat = if ($tablet) { '' } elseif ($cA -and $row.$cA) { [string]$row.$cA } else { $plik }
      $zdj += [pscustomobject]@{ Dzialka = [string]$row.$cD; Aparat = $aparat; Tablet = $tablet }
    }
  }
}
$zdj = @($zdj | Where-Object { $_.Aparat -or $_.Tablet })
Write-Host "Raport: $($zdj.Count) zdjęć."

# ---------- ścieżki folderów działek ----------

function Norm([string]$s) { return (($s -replace '\s+', '') -replace '\\', '/').ToLowerInvariant() }

$dzialki = @($zdj | Where-Object { $_.Dzialka } | Group-Object Dzialka | Sort-Object Name)
if (-not $Sciezki -or -not (Test-Path -LiteralPath $Sciezki)) {
  $wzor = if ($Sciezki) { $Sciezki } else { Join-Path $raportDir 'sciezki_dzialek.csv' }
  if (Test-Path -LiteralPath $wzor) { throw "Plik $wzor już istnieje – podaj go jako -Sciezki albo usuń." }
  $lines = @('Działka;Liczba zdjęć;Folder') + ($dzialki | ForEach-Object { '"' + ($_.Name -replace '"', '""') + '";' + $_.Count + ';' })
  [IO.File]::WriteAllText($wzor, ($lines -join "`r`n") + "`r`n", (New-Object Text.UTF8Encoding($true)))
  Write-Host "Utworzono wzór: $wzor"
  Write-Host 'Wpisz w kolumnie „Folder” ścieżkę folderu każdej działki (możesz wkleić z bazy), zapisz i uruchom skrypt ponownie, wskazując ten plik.'
  if ($zip) { $zip.Dispose() }
  exit 0
}

$mapRows = Read-Table $Sciezki
if (-not $mapRows.Count) { throw "Plik ścieżek $Sciezki jest pusty." }
$cKey = Find-Col $mapRows[0] @('^ID DZIA', '^Dzia', '^TERYT', '^Nr')
$cDir = Find-Col $mapRows[0] @('^Folder$', '^(Ś|S)cie', '^Folder docel', '^Folder dzia')
$cFP = Find-Col $mapRows[0] @('^FolderPath$')
$cFN = Find-Col $mapRows[0] @('^fileName$')
if (-not $cKey -or (-not $cDir -and -not $cFP)) { throw 'W pliku ścieżek potrzebne są kolumny „Działka” (albo „ID DZIAŁKI”) i „Folder” (albo „FolderPath” + „fileName”).' }

$mapa = @{}
foreach ($m in $mapRows) {
  $k = Norm ([string]$m.$cKey)
  if (-not $k) { continue }
  $dir = if ($cDir) { [string]$m.$cDir } else { '' }
  if (-not $dir -and $cFP) {
    $dir = [string]$m.$cFP
    if ($cFN -and $m.$cFN) { $dir = $dir.TrimEnd('\') + '\' + [string]$m.$cFN }
  }
  $dir = $dir.Trim().Trim('"')
  if ($dir) { $mapa[$k] = $dir }
}

function Find-Folder([string]$dzialka) {
  $k = Norm $dzialka
  if ($mapa.ContainsKey($k)) { return $mapa[$k] }
  # np. w raporcie „10030/1”, w bazie „180202_2_0002.10030/1” – tylko gdy jednoznaczne
  $hit = @($mapa.Keys | Where-Object { $_.EndsWith($k) -and ($_.Length -eq $k.Length -or '_.-'.Contains($_[$_.Length - $k.Length - 1])) })
  if ($hit.Count -eq 1) { return $mapa[$hit[0]] }
  return $null
}

# ---------- pliki z aparatu ----------

$poNazwie = @{}; $poBazie = @{}
if ($Zdjecia) {
  if (-not (Test-Path -LiteralPath $Zdjecia -PathType Container)) { throw "Nie ma folderu zdjęć: $Zdjecia" }
  foreach ($f in Get-ChildItem -LiteralPath $Zdjecia -File -Recurse) {
    $n = $f.Name.ToUpperInvariant(); $b = $f.BaseName.ToUpperInvariant()
    if (-not $poNazwie[$n]) { $poNazwie[$n] = @() }; $poNazwie[$n] += $f
    if (-not $poBazie[$b]) { $poBazie[$b] = @() }; $poBazie[$b] += $f
  }
  Write-Host "Folder zdjęć: $($poNazwie.Count) plików."
}

function Find-CameraFiles([string]$name) {
  $u = $name.Trim().ToUpperInvariant()
  $hit = @()
  if ($poNazwie[$u]) { $hit = $poNazwie[$u] }
  elseif ($poBazie[$u]) { $hit = $poBazie[$u] }
  elseif ($u -match '^\d+$') {
    # sam numer, np. „0042” → DSC_0042.JPG
    $num = [int64]$u
    foreach ($b in $poBazie.Keys) { if ($b -match '(\d+)$' -and [int64]$Matches[1] -eq $num) { $hit += $poBazie[$b] } }
  }
  return @($hit)
}

# ---------- kopiowanie ----------

function Get-SrcHash($src) {
  $sha = [Security.Cryptography.SHA256]::Create()
  $st = if ($src.Zip) { $src.Zip.Open() } else { [IO.File]::OpenRead($src.FullName) }
  try { return ([BitConverter]::ToString($sha.ComputeHash($st)) -replace '-', '') } finally { $st.Dispose() }
}

# Ten sam plik (rozmiar i zawartość) – nie kopiujemy drugi raz.
function Test-Same($src, [string]$dst) {
  if ((Get-Item -LiteralPath $dst).Length -ne [int64]$src.Length) { return $false }
  return (Get-SrcHash $src) -eq (Get-FileHash -LiteralPath $dst -Algorithm SHA256).Hash
}

function Get-FreeName([string]$dir, $src) {
  $name = $src.Name
  $dst = Join-Path $dir $name
  if (-not (Test-Path -LiteralPath $dst)) { return @{ Path = $dst; Jest = $false } }
  if (Test-Same $src $dst) { return @{ Path = $dst; Jest = $true } }
  $b = [IO.Path]::GetFileNameWithoutExtension($name); $x = [IO.Path]::GetExtension($name)
  for ($i = 2; ; $i++) {
    $dst = Join-Path $dir "$b ($i)$x"
    if (-not (Test-Path -LiteralPath $dst)) { return @{ Path = $dst; Jest = $false } }
    if (Test-Same $src $dst) { return @{ Path = $dst; Jest = $true } }
  }
}

$plan = @(); $log = @()
foreach ($z in $zdj) {
  $nazwa = if ($z.Tablet) { $z.Tablet } else { $z.Aparat }
  $wpis = [ordered]@{ 'Działka' = $z.Dzialka; 'Zdjęcie' = $nazwa; 'Plik źródłowy' = ''; 'Folder docelowy' = ''; 'Wynik' = '' }
  if (-not $z.Dzialka) { $wpis.Wynik = 'zdjęcie bez działki'; $log += [pscustomobject]$wpis; continue }
  $dir = Find-Folder $z.Dzialka
  if (-not $dir) { $wpis.Wynik = 'brak ścieżki dla tej działki'; $log += [pscustomobject]$wpis; continue }
  if ($Podfolder) { $dir = Join-Path $dir $Podfolder }
  $wpis.'Folder docelowy' = $dir
  if (-not (Test-Path -LiteralPath $dir -PathType Container)) {
    $parent = if ($Podfolder) { Split-Path $dir } else { $dir }
    if (-not $UtworzFoldery -and -not ($Podfolder -and (Test-Path -LiteralPath $parent -PathType Container))) {
      $wpis.Wynik = 'folder działki nie istnieje'; $log += [pscustomobject]$wpis; continue
    }
  }
  $zrodla = @()
  if ($z.Tablet) {
    if ($zip) {
      $e = $zip.GetEntry($z.Tablet)
      if ($e) { $zrodla += [pscustomobject]@{ Name = $e.Name; Length = $e.Length; Zip = $e; FullName = "$Raport|$($z.Tablet)" } }
    } else {
      $p = Join-Path $raportDir ($z.Tablet -replace '/', '\')
      if (Test-Path -LiteralPath $p) { $zrodla += Get-Item -LiteralPath $p }
    }
    if (-not $zrodla.Count) { $wpis.Wynik = 'brak pliku zdjęcia z tabletu w eksporcie'; $log += [pscustomobject]$wpis; continue }
  } else {
    if (-not $Zdjecia) { $wpis.Wynik = 'nie wskazano folderu zdjęć z aparatu'; $log += [pscustomobject]$wpis; continue }
    $zrodla = Find-CameraFiles $z.Aparat
    if (-not $zrodla.Count) { $wpis.Wynik = 'nie znaleziono pliku w folderze zdjęć'; $log += [pscustomobject]$wpis; continue }
    $katalogi = @($zrodla | ForEach-Object { $_.DirectoryName } | Sort-Object -Unique)
    if ($katalogi.Count -gt 1) {
      $wpis.Wynik = 'kilka plików o tej nazwie: ' + (($zrodla | ForEach-Object { $_.FullName }) -join ' | ')
      $log += [pscustomobject]$wpis; continue
    }
  }
  foreach ($s in $zrodla) {
    $w = [ordered]@{}; foreach ($kk in $wpis.Keys) { $w[$kk] = $wpis[$kk] }
    $w.'Plik źródłowy' = $s.FullName
    $plan += [pscustomobject]@{ Src = $s; Dir = $dir; Wpis = $w }
  }
}

$brak = @($log | Where-Object { $_.Wynik -eq 'brak ścieżki dla tej działki' } | ForEach-Object { $_.'Działka' } | Sort-Object -Unique)
Write-Host "Do skopiowania: $($plan.Count) plików. Problemy: $($log.Count) zdjęć."
if ($brak.Count) { Write-Host ("Działki bez ścieżki: " + ($brak -join ', ')) }

$dalej = $true
if ($Proba) { $dalej = $false; Write-Host 'Tryb próbny – nic nie kopiuję.' }
elseif (-not $BezPytania -and $plan.Count) {
  $odp = Read-Host "Skopiować $($plan.Count) plików do folderów działek? (T/N)"
  $dalej = $odp -match '^[TtYy]'
}

$ok = 0; $jest = 0
foreach ($p in $plan) {
  $w = $p.Wpis
  $cel = Get-FreeName $p.Dir $p.Src
  if ($cel.Jest) { $w.Wynik = 'już jest: ' + $cel.Path; $jest++ }
  elseif (-not $dalej) { $w.Wynik = 'do skopiowania: ' + $cel.Path }
  else {
    try {
      if (-not (Test-Path -LiteralPath $p.Dir)) { New-Item -ItemType Directory -Path $p.Dir | Out-Null }
      if ($p.Src.Zip) { [IO.Compression.ZipFileExtensions]::ExtractToFile($p.Src.Zip, $cel.Path, $false) }
      else { Copy-Item -LiteralPath $p.Src.FullName -Destination $cel.Path }
      $w.Wynik = 'skopiowano: ' + $cel.Path; $ok++
    } catch { $w.Wynik = 'BŁĄD: ' + $_.Exception.Message }
  }
  $log += [pscustomobject]$w
}
if ($zip) { $zip.Dispose() }

$stamp = Get-Date -Format 'yyyy-MM-dd_HHmmss'
$logPath = Join-Path $raportDir "kopiowanie_zdjec_$stamp.csv"
$csv = ($log | ConvertTo-Csv -Delimiter ';' -NoTypeInformation) -join "`r`n"
[IO.File]::WriteAllText($logPath, $csv + "`r`n", (New-Object Text.UTF8Encoding($true)))
Write-Host "Skopiowano: $ok, już były: $jest, problemy: $(@($log | Where-Object { $_.Wynik -notmatch '^(skopiowano|już jest|do skopiowania)' }).Count)."
Write-Host "Szczegóły: $logPath"
