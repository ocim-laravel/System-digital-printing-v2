# Start XAMPP (MySQL + Apache) tanpa Control Panel.
# Portabel: lokasi XAMPP dideteksi (env XAMPP_DIR -> php di PATH -> lokasi umum).
$ErrorActionPreference = 'Stop'

function Test-PortBusy([int]$Port) {
  return [bool](Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
}

function Resolve-XamppDir {
  $candidates = @()
  if ($env:XAMPP_DIR) { $candidates += $env:XAMPP_DIR }
  $php = Get-Command php -ErrorAction SilentlyContinue
  if ($php -and $php.Source) { $candidates += (Split-Path (Split-Path $php.Source -Parent) -Parent) }
  $candidates += @("$env:SystemDrive\xampp", 'C:\xampp', 'D:\xampp')
  foreach ($dir in $candidates) {
    if (-not $dir) { continue }
    if ((Test-Path (Join-Path $dir 'mysql\bin\mysqld.exe')) -and (Test-Path (Join-Path $dir 'apache\bin\httpd.exe'))) {
      return $dir
    }
  }
  throw 'XAMPP tidak ditemukan. Set variabel XAMPP_DIR ke folder instalasi XAMPP.'
}

$XamppDir = Resolve-XamppDir
$mysqlExe = Join-Path $XamppDir 'mysql\bin\mysqld.exe'
$myIni = Join-Path $XamppDir 'mysql\bin\my.ini'
$httpdExe = Join-Path $XamppDir 'apache\bin\httpd.exe'
$apacheDir = Join-Path $XamppDir 'apache'

if (-not (Test-PortBusy 3306)) {
  Start-Process -FilePath $mysqlExe -ArgumentList @("--defaults-file=`"$myIni`"", '--standalone') -WindowStyle Hidden
  for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Milliseconds 500
    if (Test-PortBusy 3306) { break }
  }
}

if (-not (Test-PortBusy 80)) {
  Start-Process -FilePath $httpdExe -ArgumentList @('-d', "`"$apacheDir`"") -WindowStyle Hidden
}

Start-Sleep -Seconds 2
$mysql = if (Test-PortBusy 3306) { 'MySQL: OK (3306)' } else { 'MySQL: GAGAL' }
$apache = if (Test-PortBusy 80) { 'Apache: OK (80)' } else { 'Apache: GAGAL' }
Write-Output "$mysql | $apache"
