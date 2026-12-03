<#
CA milik sendiri untuk gerbang HTTPS OpenOrchestrator ('oo https'), dengan
New-SelfSignedCertificate. Dijalankan di LAPTOP (Windows PowerShell 5.1), bukan
di server orchestrator.

  .\sertifikat.ps1 ca-baru -Rentang 10.114.0.0/16,10.119.0.0/16 [-Dns intra.bank] [-Label "Bank X"] [-Tahun 10]
  .\sertifikat.ps1 server -Nama oo-bjkt -Ip 10.114.40.108[,...] [-Dns oo1.intra.bank,...] [-Hari 730]
  .\sertifikat.ps1 daftar

(Kalau ExecutionPolicy menolak: powershell -ExecutionPolicy Bypass -File .\sertifikat.ps1 ...)

Sekali: 'ca-baru' membuat root CA. root.cer-nya diimpor ke Trusted Root di
tiap PC klien (robot, Studio, peramban) - SEKALI. Sesudah itu setiap server,
yang sekarang maupun yang baru, cukup dibuatkan sertifikat dengan 'server';
klien tidak perlu diubah selama IP/nama server ada di dalam batas root.

Batas root (name constraints): root hanya sah untuk IP di -Rentang dan nama di
bawah -Dns. Kalau kuncinya bocor, ia tidak bisa dipakai memalsukan situs lain.
Tanpa -Dns, root TIDAK sah untuk nama DNS apa pun - menambah nama DNS nanti
berarti root baru (dan impor ulang sekali di klien), jadi tentukan akhiran
domainnya sekarang bila bisa (mis. domain AD kantor).

Kunci privat root tinggal di penyimpanan sertifikat pengguna ini
(Cert:\CurrentUser\My, "OpenOrchestrator Root CA"); cadangannya diekspor ke
root-cadangan.pfx bersandi - pindahkan ke media offline. Berkas lain di
-Folder (bawaan %USERPROFILE%\oo-ca). Sandi diminta tanpa gema.
#>
param(
  [Parameter(Mandatory = $true, Position = 0)][ValidateSet('ca-baru', 'server', 'daftar')][string]$Perintah,
  [string[]]$Rentang,
  [string[]]$Dns,
  [string]$Label,
  [int]$Tahun = 10,
  [string]$Nama,
  [string[]]$Ip,
  [int]$Hari = 730,
  [string]$Folder = (Join-Path $env:USERPROFILE 'oo-ca')
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2

function Fail([string]$message) { Write-Host ""; Write-Host "GAGAL: $message" -ForegroundColor Red; exit 1 }

# -File meneruskan "a,b" sebagai satu teks; dipecah di sini.
function SplitValues([string[]]$value) { @($value | ForEach-Object { $_ -split ',' } | ForEach-Object { $_.Trim() } | Where-Object { $_ }) }
# @(): fungsi yang mengembalikan array kosong menghasilkan $null.
$Rentang = @(SplitValues $Rentang); $Dns = @(SplitValues $Dns); $Ip = @(SplitValues $Ip)

# ------------------------------------------------------------------ IP dan rentang

function TestIpAddress([string]$s) {
  if ($s -notmatch '^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$') { return $false }
  foreach ($o in $Matches[1..4]) { if ([int]$o -gt 255) { return $false } }
  $true
}

function ConvertIpToNumber([string]$s) {
  $b = [System.Net.IPAddress]::Parse($s).GetAddressBytes()
  ([uint32]$b[0] -shl 24) -bor ([uint32]$b[1] -shl 16) -bor ([uint32]$b[2] -shl 8) -bor [uint32]$b[3]
}

# 4294967295 = 0xFFFFFFFF; literal heksa itu dibaca PowerShell sebagai Int32 -1.
function GetMask([int]$prefix) { [uint32](([uint64]4294967295 -shl (32 - $prefix)) -band [uint64]4294967295) }

function ConvertNumberToIp([uint32]$n) { '{0}.{1}.{2}.{3}' -f (($n -shr 24) -band 255), (($n -shr 16) -band 255), (($n -shr 8) -band 255), ($n -band 255) }

function TestRange([string]$r) {
  if ($r -notmatch '^([\d.]+)/(\d{1,2})$') { return $false }
  (TestIpAddress $Matches[1]) -and [int]$Matches[2] -ge 8 -and [int]$Matches[2] -le 32
}

function TestInRange([string]$ip, [string]$r) {
  $network, $prefix = $r -split '/'
  $m = GetMask ([int]$prefix)
  ((ConvertIpToNumber $ip) -band $m) -eq ((ConvertIpToNumber $network) -band $m)
}

function TestDnsName([string]$d) { $d -match '^[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$' }

function TestInDomain([string]$nama, [string]$suffix) { $nama -eq $suffix -or $nama.EndsWith('.' + $suffix) }

# ------------------------------------------------------------------ DER name constraints

# New-SelfSignedCertificate tidak menerima name constraints berbentuk teks,
# jadi ekstensinya disusun sendiri (RFC 5280 4.2.1.10).
function Der([byte]$tag, [byte[]]$content) {
  $l = New-Object System.Collections.Generic.List[byte]
  $l.Add($tag); $n = $content.Length
  if ($n -lt 128) { $l.Add([byte]$n) } elseif ($n -lt 256) { $l.Add(0x81); $l.Add([byte]$n) } else { $l.Add(0x82); $l.Add([byte]($n -shr 8)); $l.Add([byte]($n -band 255)) }
  $l.AddRange($content)
  , $l.ToArray()
}

function NewConstraintExtension([string[]]$rentang, [string[]]$dns) {
  $sub = New-Object System.Collections.Generic.List[byte]
  foreach ($r in $rentang) {
    $network, $prefix = $r -split '/'
    $b = [System.Net.IPAddress]::Parse($network).GetAddressBytes() + [System.Net.IPAddress]::Parse((ConvertNumberToIp (GetMask ([int]$prefix)))).GetAddressBytes()
    $sub.AddRange([byte[]](Der 0x30 (Der 0x87 $b)))          # iPAddress [7]: alamat + masker
  }
  # Tanpa akhiran: hanya "invalid" (tidak pernah ada) - tidak ada nama DNS
  # sungguhan yang bisa diterbitkan root ini.
  $dnsList = if (@($dns).Count) { @($dns) } else { @('invalid') }
  foreach ($d in $dnsList) {
    $sub.AddRange([byte[]](Der 0x30 (Der 0x82 ([Text.Encoding]::ASCII.GetBytes($d)))))   # dNSName [2]
  }
  $nc = Der 0x30 (Der 0xA0 $sub.ToArray())                 # permittedSubtrees [0]
  New-Object System.Security.Cryptography.X509Certificates.X509Extension('2.5.29.30', $nc, $true)
}

# ------------------------------------------------------------------ bantu

# OO_CA_SANDI / OO_PFX_SANDI yang sudah diisi dipakai apa adanya - hanya untuk
# uji otomatis; jangan disimpan di berkas atau riwayat.
function RequestPassword([string]$env, [string]$question, [switch]$Repeat) {
  $content = [Environment]::GetEnvironmentVariable($env)
  if ($content) { return (ConvertTo-SecureString $content -AsPlainText -Force) }
  $s1 = Read-Host -AsSecureString "  $question"
  if ((New-Object System.Net.NetworkCredential('', $s1)).Password.Length -lt 12) { Fail 'Sandi minimal 12 karakter.' }
  if ($Repeat) {
    $s2 = Read-Host -AsSecureString '  Ulangi'
    if ((New-Object System.Net.NetworkCredential('', $s1)).Password -cne (New-Object System.Net.NetworkCredential('', $s2)).Password) { Fail 'Sandi tidak sama.' }
  }
  $s1
}

function GetThumbprint($cert) {
  $h = [System.Security.Cryptography.SHA256]::Create().ComputeHash($cert.RawData)
  ($h | ForEach-Object { $_.ToString('X2') }) -join ':'
}

function AssertOutsideRepository([string]$dir) {
  $d = (Resolve-Path $dir).Path
  while ($d) {
    if (Test-Path (Join-Path $d '.git')) { Fail "Folder '$dir' ada di dalam repo git ($d). Pakai -Folder lain, mis. %USERPROFILE%\oo-ca." }
    $d = Split-Path $d -Parent
  }
}

function San($cert) {
  $e = $cert.Extensions | Where-Object { $_.Oid.Value -eq '2.5.29.17' }
  if ($e) { $e.Format($false) } else { '-' }
}

function WriteCrlf([string]$path, [string[]]$row) {
  [IO.File]::WriteAllText($path, (($row -join "`r`n") + "`r`n"), (New-Object Text.UTF8Encoding($false)))
}

function LoadCertificateAuthority {
  $file = Join-Path $Folder 'ca.json'
  if (-not (Test-Path $file)) { Fail "Belum ada root CA di $Folder. Jalankan 'sertifikat.ps1 ca-baru' dulu." }
  $ca = Get-Content $file -Raw | ConvertFrom-Json
  $root = Get-Item -LiteralPath ("Cert:\CurrentUser\My\" + $ca.Thumbprint) -ErrorAction SilentlyContinue
  if (-not $root -or -not $root.HasPrivateKey) {
    Fail ("Kunci root tidak ada di Cert:\CurrentUser\My pengguna ini. Impor dulu cadangannya:`n" +
      "  Import-PfxCertificate -FilePath <media offline>\root-cadangan.pfx -CertStoreLocation Cert:\CurrentUser\My -Exportable")
  }
  $ca | Add-Member -NotePropertyName Root -NotePropertyValue $root
  $ca
}

# ------------------------------------------------------------------ ca-baru

function NewCertificateAuthority {
  if (-not $Rentang.Count) { Fail '-Rentang wajib, mis. -Rentang 10.114.0.0/16,10.119.0.0/16' }
  foreach ($r in $Rentang) { if (-not (TestRange $r)) { Fail "Rentang tidak sah: '$r' (bentuk a.b.c.d/n, n 8..32)." } }
  foreach ($d in $Dns) { if (-not (TestDnsName $d)) { Fail "Akhiran DNS tidak sah: '$d'." } }

  New-Item -ItemType Directory -Force -Path $Folder | Out-Null
  AssertOutsideRepository $Folder
  if (Test-Path (Join-Path $Folder 'ca.json')) {
    Fail "Sudah ada root CA di $Folder. Tidak ditimpa - root baru berarti semua klien mengimpor ulang."
  }

  Write-Host ""
  Write-Host "Root CA baru"
  Write-Host "  Sandi ini melindungi cadangan kunci root (root-cadangan.pfx)."
  $password = RequestPassword 'OO_CA_SANDI' 'Sandi cadangan root (min. 12 karakter)' -Repeat

  $cn = "OpenOrchestrator Root CA" + $(if ($Label) { " - $Label" } else { '' }) + " ($(Get-Date -Format yyyy-MM-dd))"
  $root = New-SelfSignedCertificate -Type Custom -Subject "CN=$cn, O=OpenOrchestrator" -FriendlyName 'OpenOrchestrator Root CA' `
    -KeyAlgorithm RSA -KeyLength 4096 -HashAlgorithm SHA256 -KeyExportPolicy Exportable `
    -KeyUsage CertSign, CRLSign -NotAfter (Get-Date).AddYears($Tahun) -CertStoreLocation Cert:\CurrentUser\My `
    -TextExtension @('2.5.29.19={critical}{text}ca=1&pathlength=0') -Extension (NewConstraintExtension $Rentang $Dns)

  New-Item -ItemType Directory -Force -Path (Join-Path $Folder 'klien'), (Join-Path $Folder 'server') | Out-Null
  Export-Certificate -Cert $root -FilePath (Join-Path $Folder 'root.cer') -Type CERT | Out-Null
  Copy-Item (Join-Path $Folder 'root.cer') (Join-Path $Folder 'klien\root.cer')
  Export-PfxCertificate -Cert $root -FilePath (Join-Path $Folder 'root-cadangan.pfx') -Password $password `
    -CryptoAlgorithmOption AES256_SHA256 | Out-Null
  [ordered]@{ Thumbprint = $root.Thumbprint; Rentang = $Rentang; Dns = $Dns; Dibuat = (Get-Date -Format s) } |
    ConvertTo-Json | Set-Content (Join-Path $Folder 'ca.json') -Encoding UTF8

  $thumbprint = GetThumbprint $root
  $limit = ($Rentang -join ', ') + $(if ($Dns.Count) { ' dan *.' + ($Dns -join ', *.') } else { '' })
  WriteCrlf (Join-Path $Folder 'klien\pasang-root.cmd') @(
    '@echo off',
    'rem Memasang root CA OpenOrchestrator ke "Trusted Root Certification Authorities"',
    'rem komputer ini (sekali per PC). Jalankan sebagai Administrator.',
    "rem Root ini dibatasi: hanya sah untuk $limit.",
    "rem Sidik jari SHA-256 yang benar: $thumbprint",
    'net session >nul 2>&1 || (echo Jalankan sebagai Administrator. & exit /b 1)',
    'certutil -addstore -f Root "%~dp0root.cer"')

  Write-Host ""
  Write-Host "Selesai."
  Write-Host "  root CA   $cn (berlaku $Tahun tahun)"
  Write-Host "  sidik     SHA-256 $thumbprint"
  Write-Host "  batas     IP $($Rentang -join ', '); DNS $(if ($Dns.Count) { $Dns -join ', ' } else { '(tidak ada)' })"
  Write-Host "  untuk klien: $Folder\klien\ (root.cer + pasang-root.cmd)"
  Write-Host "  cadangan: $Folder\root-cadangan.pfx - PINDAHKAN ke media offline."
  Write-Host ""
  Write-Host "Langkah berikutnya: .\sertifikat.ps1 server -Nama <nama> -Ip <IP server>"
}

# ------------------------------------------------------------------ server

function NewServerCertificate {
  if ($Nama -notmatch '^[A-Za-z0-9][A-Za-z0-9._-]*$') { Fail 'Nama server wajib (huruf/angka/._-), mis. -Nama oo-bjkt' }
  if (-not $Ip.Count -and -not $Dns.Count) { Fail 'Sebutkan -Ip dan/atau -Dns.' }
  $ca = LoadCertificateAuthority
  AssertOutsideRepository $Folder

  # Diperiksa di sini, bukan baru ditolak klien nanti: alamat di luar batas
  # root membuat sertifikatnya ditolak di setiap PC.
  $san = @()
  foreach ($a in $Ip) {
    if (-not (TestIpAddress $a)) { Fail "IP tidak sah: '$a'." }
    if (-not ($ca.Rentang | Where-Object { TestInRange $a $_ })) {
      Fail "IP $a di luar batas root CA ($($ca.Rentang -join ', ')). Klien akan menolaknya; perlu root baru dengan rentang yang mencakupnya."
    }
    $san += "IPAddress=$a"
  }
  foreach ($d in $Dns) {
    if (-not (TestDnsName $d)) { Fail "Nama DNS tidak sah: '$d'." }
    if (-not ($ca.Dns | Where-Object { TestInDomain $d $_ })) {
      Fail "Nama $d di luar batas root CA ($(if ($ca.Dns) { $ca.Dns -join ', ' } else { 'tidak ada akhiran DNS' })). Klien akan menolaknya."
    }
    $san += "DNS=$d"
  }

  $end = (Get-Date).AddDays($Hari)
  if ($end -gt $ca.Root.NotAfter) { $end = $ca.Root.NotAfter.AddDays(-1); Write-Host "  catatan: dipotong sampai sehari sebelum root habis ($end)." }

  Write-Host ""
  Write-Host "Sertifikat server '$Nama'"
  Write-Host "  Sandi .pfx: diketik lagi saat 'oo https' di server. Kirim sandinya lewat jalur lain dari berkasnya."
  $password = RequestPassword 'OO_PFX_SANDI' 'Sandi .pfx (min. 12 karakter)' -Repeat

  $destination = Join-Path $Folder "server\$Nama"
  New-Item -ItemType Directory -Force -Path $destination | Out-Null
  $pfx = Join-Path $destination "$Nama.pfx"
  foreach ($previous in @("$Nama.pfx", "$Nama.cer")) {
    $p = Join-Path $destination $previous
    if (Test-Path $p) { Move-Item -Force $p "$p.lama"; Write-Host "  catatan: $previous lama disimpan sebagai $previous.lama" }
  }

  # CN sengaja bukan nama host (ada spasi): yang dicocokkan klien hanya SAN.
  $srv = New-SelfSignedCertificate -Type Custom -Subject "CN=OpenOrchestrator $Nama, O=OpenOrchestrator" `
    -KeyAlgorithm RSA -KeyLength 2048 -HashAlgorithm SHA256 -KeyExportPolicy Exportable `
    -KeyUsage DigitalSignature, KeyEncipherment -NotAfter $end -Signer $ca.Root -CertStoreLocation Cert:\CurrentUser\My `
    -TextExtension @('2.5.29.19={critical}{text}ca=0', '2.5.29.37={text}1.3.6.1.5.5.7.3.1', ('2.5.29.17={text}' + ($san -join '&')))
  try {
    # BuildChain: root ikut di .pfx, jadi rantai lengkap terkirim ke klien.
    Export-PfxCertificate -Cert $srv -FilePath $pfx -Password $password -ChainOption BuildChain -CryptoAlgorithmOption AES256_SHA256 | Out-Null
    Export-Certificate -Cert $srv -FilePath (Join-Path $destination "$Nama.cer") -Type CERT | Out-Null
    $thumbprint = GetThumbprint $srv
    $sanText = San $srv
    $until = $srv.NotAfter
  } finally {
    # Kunci server hanya di .pfx; tidak ditinggal di penyimpanan laptop.
    Remove-Item -LiteralPath ("Cert:\CurrentUser\My\" + $srv.Thumbprint) -DeleteKey -Confirm:$false
  }

  Write-Host ""
  Write-Host "Selesai."
  Write-Host "  .pfx      $pfx"
  Write-Host "  SAN       $sanText"
  Write-Host "  berlaku   sampai $until"
  Write-Host "  sidik     SHA-256 $thumbprint"
  Write-Host ""
  Write-Host "Di server (Command Prompt admin): salin $Nama.pfx, lalu"
  Write-Host "  oo https D:\$Nama.pfx --port 8443"
  Write-Host "dan hapus salinan .pfx di D:\ sesudahnya."
}

# ------------------------------------------------------------------ daftar

function ListCertificates {
  $ca = LoadCertificateAuthority
  Write-Host "Root CA  $($ca.Root.Subject)"
  Write-Host "  sidik  SHA-256 $(GetThumbprint $ca.Root)"
  Write-Host "  batas  IP $($ca.Rentang -join ', '); DNS $(if ($ca.Dns) { $ca.Dns -join ', ' } else { '(tidak ada)' })"
  Write-Host "  sampai $($ca.Root.NotAfter)"
  Get-ChildItem (Join-Path $Folder 'server') -Directory -ErrorAction SilentlyContinue | ForEach-Object {
    $file = Join-Path $_.FullName "$($_.Name).cer"
    if (Test-Path $file) {
      $c = New-Object System.Security.Cryptography.X509Certificates.X509Certificate2($file)
      Write-Host ""
      Write-Host $_.Name
      Write-Host "  SAN    $(San $c)"
      Write-Host "  sampai $($c.NotAfter)$(if ($c.NotAfter -lt (Get-Date).AddDays(30)) { '  <- HAMPIR HABIS' })"
      Write-Host "  sidik  SHA-256 $(GetThumbprint $c)"
    }
  }
}

switch ($Perintah) {
  'ca-baru' { NewCertificateAuthority }
  'server' { NewServerCertificate }
  'daftar' { ListCertificates }
}
