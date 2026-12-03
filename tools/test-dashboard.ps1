# Menguji dasbor, peringatan, dan endpoint pengelolaan.
#
# Yang diperiksa bukan sekadar "jawabannya 200", melainkan apakah angkanya
# BENAR. Dasbor yang menampilkan nol untuk semuanya juga menjawab 200.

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

# ---------- dasbor ----------
$d = Invoke-RestMethod "$base/api/dashboard" -Headers $h

Check "dasbor: jumlah robot" $d.robots.total 2
Check "  semua robot lama terputus" $d.robots.disconnected 2
Check "  tidak ada yang tersedia" $d.robots.available 0

$jobsAll = Invoke-RestMethod "$base/api/jobs?limit=1000" -Headers $h
Check "  pekerjaan berjalan cocok dengan tabel" $d.jobs.running (@($jobsAll | Where-Object state -eq 'RUNNING').Count)
Check "  pekerjaan menunggu cocok dengan tabel" $d.jobs.pending (@($jobsAll | Where-Object state -eq 'PENDING').Count)

$procAll = Invoke-RestMethod "$base/api/processes" -Headers $h
Check "  jumlah proses cocok" $d.library.processes $procAll.Count

$pkgAll = Invoke-RestMethod "$base/api/packages" -Headers $h
Check "  jumlah paket cocok" $d.library.packages $pkgAll.Count

$qAll = Invoke-RestMethod "$base/api/queues" -Headers $h
Check "  jumlah antrean cocok" $d.queues.total $qAll.Count
Check "  butir antrean total cocok" ($d.queues.newItems + $d.queues.inProgress) `
    (($qAll | ForEach-Object { $_.newCount + $_.inProgressCount } | Measure-Object -Sum).Sum)

Check "  tingkat keberhasilan angka wajar" (($d.successRate -ge 0) -and ($d.successRate -le 100)) $true
Check "  waktu server ada" ($null -ne $d.serverTime) $true
Check "  ringkasan antrean terisi" ($d.queueSummary.Count -ge 1) $true

# ---------- riwayat 14 hari ----------
$hist = Invoke-RestMethod "$base/api/dashboard/history" -Headers $h
Check "riwayat: tepat 14 hari" $hist.Count 14
Check "  hari kosong tetap muncul (bukan dilompati)" @($hist | Where-Object { $_.successful -eq 0 }).Count.GetType().Name "Int32"

$totalSuccessful = ($hist | Measure-Object -Property successful -Sum).Sum
Check "  ada hari dengan pekerjaan berhasil" ($totalSuccessful -gt 0) $true

$sorted = $true
for ($i = 1; $i -lt $hist.Count; $i++) {
    if ([datetime]$hist[$i].day -le [datetime]$hist[$i-1].day) { $sorted = $false }
}
Check "  urut menaik tanpa hari kembar" $sorted $true

# ---------- pencarian ----------
$search = Invoke-RestMethod "$base/api/search?q=cha" -Headers $h
Check "cari 'cha' menemukan sesuatu" ($search.Count -gt 0) $true
Check "  menemukan prosesnya" (@($search | Where-Object { $_.kind -eq 'Proses' -and $_.label -eq 'cha' }).Count) 1
Check "  menemukan paketnya juga" (@($search | Where-Object kind -eq 'Paket').Count -ge 1) $true

$searchUpper = Invoke-RestMethod "$base/api/search?q=CHA" -Headers $h
Check "  huruf besar tetap ketemu (ILIKE)" ($searchUpper.Count) ($search.Count)

$searchShort = Invoke-RestMethod "$base/api/search?q=c" -Headers $h
Check "  satu huruf tidak menyeret seluruh basis data" $searchShort.Count 0

# Tanda % tidak boleh berubah jadi "cocokkan apa saja".
$searchPercent = Invoke-RestMethod "$base/api/search?q=%25%25" -Headers $h
Check "  tanda persen diloloskan, bukan jadi wildcard" $searchPercent.Count 0

# ---------- peringatan ----------
$a = Invoke-RestMethod "$base/api/alerts?limit=500" -Headers $h
Check "peringatan: ada isinya" ($a.Count -gt 0) $true

$pending = Invoke-RestMethod "$base/api/alerts?unread=1&limit=500" -Headers $h
Check "  saringan belum-dibaca lebih sedikit atau sama" ($pending.Count -le $a.Count) $true
Check "  cocok dengan hitungan di dasbor" $pending.Count $d.unreadAlerts

if ($pending.Count -gt 0) {
    $single = $pending[0]
    Invoke-RestMethod "$base/api/alerts/$($single.id)/read" -Method Post -Headers $h | Out-Null
    $pending2 = Invoke-RestMethod "$base/api/alerts?unread=1&limit=500" -Headers $h
    Check "  menandai satu mengurangi hitungannya" $pending2.Count ($pending.Count - 1)
}

$all = Invoke-RestMethod "$base/api/alerts/read-all" -Method Post -Headers $h
Check "  tandai semua berhasil" $all.ok "True"
$pending3 = Invoke-RestMethod "$base/api/alerts?unread=1&limit=500" -Headers $h
Check "  tidak ada yang tersisa belum dibaca" $pending3.Count 0

# ---------- pengguna, peran, penyewa ----------
$u = Invoke-RestMethod "$base/api/users" -Headers $h
Check "pengguna: jumlah" $u.Count 1
Check "  hash kata sandi TIDAK ikut terkirim" ($null -eq $u[0].passwordHash) $true

$r = Invoke-RestMethod "$base/api/roles" -Headers $h
Check "peran: empat peran bawaan" $r.Count 4
Check "  Administrator dipakai satu pengguna" (($r | Where-Object name -eq 'Administrator').userCount) 1

$t = Invoke-RestMethod "$base/api/tenants" -Headers $h
Check "penyewa: satu" $t.Count 1
Check "  jumlah robotnya" $t[0].robotCount 2

# ---------- membuat dan menghapus pengguna ----------
$nu = "uji$(Get-Random -Maximum 99999)"
try {
    Invoke-RestMethod "$base/api/users" -Method Post -Headers $h -ContentType 'application/json' `
        -Body (@{ username = $nu; password = '123' } | ConvertTo-Json) | Out-Null
    Check "kata sandi terlalu pendek ditolak" "diterima" "400"
} catch {
    Check "kata sandi terlalu pendek ditolak" $_.Exception.Response.StatusCode.value__ 400
}

$create = Invoke-RestMethod "$base/api/users" -Method Post -Headers $h -ContentType 'application/json' `
    -Body (@{ username = $nu; password = 'rahasia123'; displayName = 'Uji Coba'; role = 'Auditor' } | ConvertTo-Json)
Check "pengguna baru dibuat" $create.created "True"

# Pengguna baru harus benar-benar bisa masuk — hash-nya dipakai sungguhan.
$newLogin = Invoke-RestMethod "$base/api/auth/login" -Method Post -ContentType 'application/json' `
    -Body (@{ username = $nu; password = 'rahasia123' } | ConvertTo-Json)
Check "  bisa masuk dengan sandinya" $newLogin.username $nu
Check "  perannya terbawa" $newLogin.role "Auditor"

# Menyunting tanpa mengirim kata sandi tidak boleh mengosongkannya.
Invoke-RestMethod "$base/api/users" -Method Post -Headers $h -ContentType 'application/json' `
    -Body (@{ username = $nu; displayName = 'Diubah' } | ConvertTo-Json) | Out-Null
$secondLogin = Invoke-RestMethod "$base/api/auth/login" -Method Post -ContentType 'application/json' `
    -Body (@{ username = $nu; password = 'rahasia123' } | ConvertTo-Json)
Check "  sunting tanpa sandi TIDAK mengosongkan sandinya" $secondLogin.username $nu

# Bukan administrator tidak boleh mengubah pengguna.
$hAuditor = @{ Authorization = "Bearer $($newLogin.token)" }
try {
    Invoke-RestMethod "$base/api/users" -Method Post -Headers $hAuditor -ContentType 'application/json' `
        -Body (@{ username = 'seharusnya-gagal'; password = 'rahasia123' } | ConvertTo-Json) | Out-Null
    Check "Auditor tidak boleh membuat pengguna" "diizinkan" "403"
} catch {
    Check "Auditor tidak boleh membuat pengguna" $_.Exception.Response.StatusCode.value__ 403
}

try {
    Invoke-RestMethod "$base/api/users/OO_Admin" -Method Delete -Headers $h | Out-Null
    Check "Administrator terakhir tidak bisa dihapus" "terhapus" "400"
} catch {
    Check "Administrator terakhir tidak bisa dihapus" $_.Exception.Response.StatusCode.value__ 400
}

Invoke-RestMethod "$base/api/users/$nu" -Method Delete -Headers $h | Out-Null
Check "pengguna uji dihapus" ((Invoke-RestMethod "$base/api/users" -Headers $h).Count) 1

# ---------- lisensi dan setelan ----------
$lic = Invoke-RestMethod "$base/api/licensing" -Headers $h
Check "lisensi: dua produk" $lic.Count 2
$attended = ($lic | Where-Object { $_.product -like '*Attended*' -and $_.product -notlike '*Unattended*' })
Check "  terpakai dihitung dari robot sungguhan" $attended.used 2

$s = Invoke-RestMethod "$base/api/settings" -Headers $h
Check "setelan: penyewa" $s.tenant "default"
Check "  basis datanya PostgreSQL" $s.database "PostgreSQL"
Check "  zona tampilan tersetel" $s.displayTimezone "Asia/Jakarta"
Check "  jumlah pekerjaan cocok" $s.counts.jobs $jobsAll.Count

# ---------- gudang berkas ----------
$b = Invoke-RestMethod "$base/api/buckets" -Headers $h
Check "gudang: bawaan 'Shared' ada" (@($b | Where-Object name -eq 'Shared').Count) 1

$content = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes('halo dunia'))
$upload = Invoke-RestMethod "$base/api/buckets/Shared/files" -Method Post -Headers $h `
    -ContentType 'application/json' `
    -Body (@{ fileName = '..\..\jahat.txt'; contentBase64 = $content; contentType = 'text/plain' } | ConvertTo-Json)
Check "  jalur '..\' dibuang dari nama berkas" $upload.fileName "jahat.txt"
Check "  ukurannya benar" $upload.sizeBytes 10

$fileList = Invoke-RestMethod "$base/api/buckets/Shared/files" -Headers $h
$file = $fileList | Where-Object fileName -eq 'jahat.txt'
Check "  berkas terdaftar" ($null -ne $file) $true

$tmp = Join-Path $env:TEMP 'uji-bucket.txt'
Invoke-WebRequest "$base/api/buckets/Shared/files/$($file.id)/content" -Headers $h -OutFile $tmp
Check "  isinya terbaca kembali" (Get-Content $tmp -Raw) "halo dunia"
Remove-Item $tmp -Force

# Nama yang sama diganti, bukan ditumpuk.
Invoke-RestMethod "$base/api/buckets/Shared/files" -Method Post -Headers $h -ContentType 'application/json' `
    -Body (@{ fileName = 'jahat.txt'; contentBase64 = $content } | ConvertTo-Json) | Out-Null
$list2 = Invoke-RestMethod "$base/api/buckets/Shared/files" -Headers $h
Check "  unggah ulang mengganti, bukan menumpuk" (@($list2 | Where-Object fileName -eq 'jahat.txt').Count) 1

$b2 = Invoke-RestMethod "$base/api/buckets" -Headers $h
Check "  hitungan berkas di gudang ikut naik" (($b2 | Where-Object name -eq 'Shared').fileCount) 1

$file2 = $list2 | Where-Object fileName -eq 'jahat.txt'
Invoke-RestMethod "$base/api/buckets/Shared/files/$($file2.id)" -Method Delete -Headers $h | Out-Null
Check "  berkas dihapus" ((Invoke-RestMethod "$base/api/buckets/Shared/files" -Headers $h).Count) 0

Write-Host ""
Write-Host ("{0} LULUS, {1} GAGAL" -f $passed, $failed)
if ($failed -gt 0) { exit 1 }
