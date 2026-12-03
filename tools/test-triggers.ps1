# Menguji pemicu terjadwal dan penjadwalnya terhadap OpenOrchestrator yang berjalan.
#
# Uji ini SENGAJA menunggu penjadwal benar-benar menembak, bukan sekadar
# memeriksa bahwa barisnya tersimpan. Pemicu yang tersimpan rapi tapi tidak
# pernah berjalan adalah persis kegagalan yang paling mungkin terjadi, dan
# satu-satunya cara membuktikannya tidak terjadi adalah menunggu.

$ErrorActionPreference = 'Stop'
$base = 'http://localhost:8080'
$failed = 0
$passed = 0

function Check($name, $actual, $expected) {
    $ok = ("$actual" -eq "$expected")
    if ($ok) { $script:passed++ } else { $script:failed++ }
    $marker = if ($ok) { 'LULUS' } else { 'GAGAL' }
    $row = "{0}  {1,-54} -> {2}" -f $marker, $name, $actual
    if (-not $ok) { $row += "   (harap $expected)" }
    Write-Host $row
}

$login = Invoke-RestMethod "$base/api/auth/login" -Method Post -ContentType 'application/json' `
    -Body (@{ username = 'OO_Admin'; password = 'openorchestrator' } | ConvertTo-Json)
$h = @{ Authorization = "Bearer $($login.token)" }

$name = "UjiPemicu-$(Get-Random -Maximum 99999)"

# ---------- penolakan bentuk yang salah ----------
try {
    Invoke-RestMethod "$base/api/triggers" -Method Post -Headers $h -ContentType 'application/json' `
        -Body (@{ name = $name; processName = 'cha'; cron = 'bukan cron sama sekali' } | ConvertTo-Json) | Out-Null
    Check "cron cacat ditolak saat dibuat" "diterima" "400"
} catch {
    Check "cron cacat ditolak saat dibuat" $_.Exception.Response.StatusCode.value__ 400
}

try {
    Invoke-RestMethod "$base/api/triggers" -Method Post -Headers $h -ContentType 'application/json' `
        -Body (@{ name = $name; processName = 'cha'; cron = '0 7 * * *'; timezone = 'Asia/Djakarta' } | ConvertTo-Json) | Out-Null
    Check "zona waktu salah ketik ditolak" "diterima" "400"
} catch {
    Check "zona waktu salah ketik ditolak" $_.Exception.Response.StatusCode.value__ 400
}

try {
    Invoke-RestMethod "$base/api/triggers" -Method Post -Headers $h -ContentType 'application/json' `
        -Body (@{ name = $name; processName = 'proses-yang-tidak-ada' } | ConvertTo-Json) | Out-Null
    Check "proses yang belum diterbitkan ditolak" "diterima" "400"
} catch {
    Check "proses yang belum diterbitkan ditolak" $_.Exception.Response.StatusCode.value__ 400
}

# ---------- cron dengan zona waktu ----------
$create = Invoke-RestMethod "$base/api/triggers" -Method Post -Headers $h -ContentType 'application/json' `
    -Body (@{ name = $name; processName = 'cha'; cron = '0 7 * * *'; timezone = 'Asia/Jakarta';
              priority = 'High'; enabled = $true } | ConvertTo-Json)
Check "pemicu cron dibuat" $create.ok "True"

$daftar = Invoke-RestMethod "$base/api/triggers" -Headers $h
$p = $daftar | Where-Object name -eq $name
Check "  tersimpan dengan cron-nya" $p.cron "0 7 * * *"
Check "  zonanya tersimpan" $p.timezone "Asia/Jakarta"
Check "  aktif" $p.enabled "True"

# 07:00 Asia/Jakarta = 00:00 UTC. Inilah yang salah di versi .NET, yang
# menyimpan zonanya tapi menghitung dalam UTC.
$next = [DateTimeOffset]::Parse($p.nextRunAt).ToUniversalTime()
Check "  jalan berikutnya 00:00 UTC (= 07:00 WIB)" ("{0:HH:mm}" -f $next) "00:00"

# ---------- nyala/mati ----------
$disabled = Invoke-RestMethod "$base/api/triggers/$name/toggle" -Method Post -Headers $h
Check "toggle mematikan" $disabled.enabled "False"
$p2 = (Invoke-RestMethod "$base/api/triggers" -Headers $h) | Where-Object name -eq $name
Check "  waktu jalannya dikosongkan saat mati" ($null -eq $p2.nextRunAt) $true

$enabled = Invoke-RestMethod "$base/api/triggers/$name/toggle" -Method Post -Headers $h
Check "toggle menyalakan lagi" $enabled.enabled "True"
$p3 = (Invoke-RestMethod "$base/api/triggers" -Headers $h) | Where-Object name -eq $name
Check "  waktu jalannya dihitung ulang, bukan yang lama" ($null -ne $p3.nextRunAt) $true

$next3 = [DateTimeOffset]::Parse($p3.nextRunAt).ToUniversalTime()
Check "  dan waktunya di masa depan" ($next3 -gt [DateTimeOffset]::UtcNow) $true

# ---------- penjadwal benar-benar menembak ----------
# Pemicu berselang 1 menit, lalu ditunggu. Penjadwal berputar tiap 30 detik.
$quickName = "UjiCepat-$(Get-Random -Maximum 99999)"
Invoke-RestMethod "$base/api/triggers" -Method Post -Headers $h -ContentType 'application/json' `
    -Body (@{ name = $quickName; processName = 'cha'; intervalMinutes = 1; enabled = $true } | ConvertTo-Json) | Out-Null

# Dimajukan supaya jatuh tempo sekarang, tanpa menunggu satu menit penuh.
docker exec -e PGPASSWORD=openorchestrator openorchestrator-db psql -U openorchestrator -d openorchestrator -q -c `
    "UPDATE triggers SET next_run_at = now() - interval '1 second' WHERE name = '$quickName'" | Out-Null

$before = (Invoke-RestMethod "$base/api/jobs?process=cha&limit=500" -Headers $h).Count
Write-Host "  menunggu penjadwal (maksimal 60 detik)..."

$scheduled = $null
for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Seconds 3
    $jobs = Invoke-RestMethod "$base/api/jobs?process=cha&limit=500" -Headers $h
    $scheduled = $jobs | Where-Object { $_.source -eq 'Trigger' -and $_.info -like "*$quickName*" }
    if ($scheduled) { break }
}

Check "penjadwal membuat pekerjaan" ($null -ne $scheduled) $true
if ($scheduled) {
    Check "  sumbernya Trigger" $scheduled.source "Trigger"
    Check "  keadaannya PENDING" $scheduled.state "PENDING"
    Check "  prosesnya benar" $scheduled.processName "cha"

    $p4 = (Invoke-RestMethod "$base/api/triggers" -Headers $h) | Where-Object name -eq $quickName
    Check "  waktu jalan terakhir tercatat" ($null -ne $p4.lastRunAt) $true

    $next4 = [DateTimeOffset]::Parse($p4.nextRunAt).ToUniversalTime()
    Check "  waktu berikutnya dimajukan ke depan" ($next4 -gt [DateTimeOffset]::UtcNow) $true

    Invoke-RestMethod "$base/api/jobs/$($scheduled.id)" -Method Delete -Headers $h | Out-Null
}

# ---------- pemicu yang prosesnya hilang dimatikan sendiri ----------
Invoke-RestMethod "$base/api/processes" -Method Post -Headers $h -ContentType 'application/json' `
    -Body (@{ name = 'ProsesSementara' } | ConvertTo-Json) | Out-Null

$orphanName = "UjiYatim-$(Get-Random -Maximum 99999)"
Invoke-RestMethod "$base/api/triggers" -Method Post -Headers $h -ContentType 'application/json' `
    -Body (@{ name = $orphanName; processName = 'ProsesSementara'; intervalMinutes = 1 } | ConvertTo-Json) | Out-Null

Invoke-RestMethod "$base/api/processes/ProsesSementara" -Method Delete -Headers $h | Out-Null

docker exec -e PGPASSWORD=openorchestrator openorchestrator-db psql -U openorchestrator -d openorchestrator -q -c `
    "UPDATE triggers SET next_run_at = now() - interval '1 second' WHERE name = '$orphanName'" | Out-Null

Write-Host "  menunggu penjadwal mematikan pemicu yatim..."
$orphan = $null
for ($i = 0; $i -lt 20; $i++) {
    Start-Sleep -Seconds 3
    $orphan = (Invoke-RestMethod "$base/api/triggers" -Headers $h) | Where-Object name -eq $orphanName
    if ($orphan.enabled -eq $false) { break }
}

Check "pemicu yang prosesnya hilang dimatikan" $orphan.enabled "False"

$alert = Invoke-RestMethod "$base/api/logs?limit=50" -Headers $h
Check "  dan tidak berulang tiap 30 detik" ($null -eq $orphan.nextRunAt) $true

# ---------- bersih-bersih ----------
Invoke-RestMethod "$base/api/triggers/$name" -Method Delete -Headers $h | Out-Null
Invoke-RestMethod "$base/api/triggers/$quickName" -Method Delete -Headers $h | Out-Null
Invoke-RestMethod "$base/api/triggers/$orphanName" -Method Delete -Headers $h | Out-Null

Write-Host ""
Write-Host ("{0} LULUS, {1} GAGAL" -f $passed, $failed)
if ($failed -gt 0) { exit 1 }
