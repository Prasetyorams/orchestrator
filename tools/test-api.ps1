# Menguji kontrak yang benar-benar dipanggil Studio, Open Assistant, dan activity
# Orchestrator — terhadap OpenOrchestrator Java + PostgreSQL yang sedang berjalan.
#
# Setiap pemeriksaan menyebut apa yang DIHARAPKAN, bukan sekadar "tidak error".
# Uji yang hanya memastikan panggilan tidak melempar akan tetap hijau ketika
# jawabannya kosong.

$ErrorActionPreference = 'Stop'
$base = 'http://localhost:8080'
$failed = 0
$passed = 0

function Check($name, $actual, $expected) {
    $ok = ("$actual" -eq "$expected")
    if ($ok) { $script:passed++ } else { $script:failed++ }
    $marker = if ($ok) { 'LULUS' } else { 'GAGAL' }
    $row = "{0}  {1,-52} -> {2}" -f $marker, $name, $actual
    if (-not $ok) { $row += "   (harap $expected)" }
    Write-Host $row
}

function CheckTrue($name, $condition, $value) {
    $script:passed += 0
    Check $name $condition $true
    if (-not $condition) { Write-Host ("        nilai: {0}" -f $value) }
}

# ---------- kesehatan (tanpa token) ----------
$health = Invoke-RestMethod "$base/api/health"
Check "GET /api/health tanpa token" $health.status "OK"
Check "  produknya" $health.product "OpenOrchestrator"

# ---------- endpoint tertutup harus 401 ----------
try {
    Invoke-RestMethod "$base/api/processes" | Out-Null
    Check "GET /api/processes tanpa token ditolak" "tembus" "401"
} catch {
    Check "GET /api/processes tanpa token ditolak" $_.Exception.Response.StatusCode.value__ 401
}

# ---------- masuk dengan kata sandi dari basis data lama ----------
$login = Invoke-RestMethod "$base/api/auth/login" -Method Post -ContentType 'application/json' `
    -Body (@{ username = 'OO_Admin'; password = 'openorchestrator' } | ConvertTo-Json)

CheckTrue "POST /api/auth/login mengembalikan token" ($login.token.Length -gt 20) $login.token
Check "  penggunanya" $login.username "OO_Admin"
Check "  perannya" $login.role "Administrator"
Check "  penyewanya" $login.tenantName "default"

$h = @{ Authorization = "Bearer $($login.token)" }

# ---------- kata sandi salah harus ditolak ----------
try {
    Invoke-RestMethod "$base/api/auth/login" -Method Post -ContentType 'application/json' `
        -Body (@{ username = 'OO_Admin'; password = 'salah' } | ConvertTo-Json) | Out-Null
    Check "kata sandi salah ditolak" "diterima" "401"
} catch {
    Check "kata sandi salah ditolak" $_.Exception.Response.StatusCode.value__ 401
}

# ---------- data pindahan terbaca ----------
$proc = Invoke-RestMethod "$base/api/processes" -Headers $h
Check "GET /api/processes: jumlah" $proc.Count 3
Check "  proses 'cha' versi paketnya" ($proc | Where-Object name -eq 'cha').packageVersion "1.0.3"
CheckTrue "  'cha' punya riwayat pekerjaan" ((($proc | Where-Object name -eq 'cha').jobCount) -gt 0) ($proc | Where-Object name -eq 'cha').jobCount

$pkg = Invoke-RestMethod "$base/api/packages" -Headers $h
Check "GET /api/packages: jumlah" $pkg.Count 6
Check "  ukuran cha 1.0.3" (($pkg | Where-Object { $_.name -eq 'cha' -and $_.version -eq '1.0.3' }).sizeBytes) 16928

$rob = Invoke-RestMethod "$base/api/robots" -Headers $h
Check "GET /api/robots: jumlah" $rob.Count 2
Check "  robot lama sudah DISCONNECTED" (($rob | Where-Object name -eq 'UjiRobot').status) "DISCONNECTED"

$jobs = Invoke-RestMethod "$base/api/jobs?limit=500" -Headers $h
Check "GET /api/jobs: jumlah" $jobs.Count 34
Check "  yang berhasil" (@($jobs | Where-Object state -eq 'SUCCESSFUL').Count) 28

$logs = Invoke-RestMethod "$base/api/logs?limit=5000" -Headers $h
Check "GET /api/logs: dibatasi di 2000, bukan seluruhnya" $logs.Count 2000

$q = Invoke-RestMethod "$base/api/queues" -Headers $h
Check "GET /api/queues: jumlah" $q.Count 1
Check "  TransactionQueue total butir" ($q[0].totalCount) 6

# ---------- unduh isi paket ----------
$tmp = Join-Path $env:TEMP 'cha-uji.zip'
Invoke-WebRequest "$base/api/packages/cha/1.0.3/content" -Headers $h -OutFile $tmp
Check "GET /packages/cha/1.0.3/content: ukuran" (Get-Item $tmp).Length 16928
$sig = [System.IO.File]::ReadAllBytes($tmp)[0..3] -join ','
Check "  tanda tangan ZIP (PK..)" $sig "80,75,3,4"
Remove-Item $tmp -Force

# ---------- denyut robot: robot baru mendaftar sendiri ----------
$testName = "RobotUji-$(Get-Random -Maximum 99999)"
$hb = Invoke-RestMethod "$base/api/robots/$testName/heartbeat" -Method Post -Headers $h `
    -ContentType 'application/json' `
    -Body (@{ status = 'AVAILABLE'; cpuPercent = 12.5; memoryMb = 640; machineName = 'MESIN-UJI-BARU' } | ConvertTo-Json)
Check "POST heartbeat robot baru" $hb.ok "True"

$rob2 = Invoke-RestMethod "$base/api/robots" -Headers $h
$created = $rob2 | Where-Object name -eq $testName
CheckTrue "  robot mendaftarkan dirinya sendiri" ($null -ne $created) $testName
Check "  statusnya AVAILABLE (baru berdenyut)" $created.status "AVAILABLE"
Check "  cpu tercatat" $created.cpuPercent 12.5

$machine = Invoke-RestMethod "$base/api/machines" -Headers $h
CheckTrue "  mesinnya ikut terdaftar" (($machine | Where-Object name -eq 'MESIN-UJI-BARU') -ne $null) ($machine.name -join ',')

# ---------- siklus penuh sebuah pekerjaan ----------
$job = Invoke-RestMethod "$base/api/jobs" -Method Post -Headers $h -ContentType 'application/json' `
    -Body (@{ processName = 'cha'; robotName = $testName; source = 'Uji'; priority = 'High';
              inputJson = '{"in_Nama":"Budi"}' } | ConvertTo-Json)
CheckTrue "POST /api/jobs membuat pekerjaan" ($job.id.Length -eq 36) $job.id

$fetched = Invoke-RestMethod "$base/api/jobs/next?robot=$testName" -Headers $h
Check "GET /api/jobs/next mengambil pekerjaan itu" $fetched.job.id $job.id
Check "  keadaannya jadi RUNNING" $fetched.job.state "RUNNING"
Check "  argumen masukan terbawa" $fetched.job.inputJson '{"in_Nama":"Budi"}'

$repeated = Invoke-RestMethod "$base/api/jobs/next?robot=$testName" -Headers $h
Check "  pengambilan kedua tidak mengembalikan yang sama" ($null -eq $repeated.job) $true

Invoke-RestMethod "$base/api/jobs/$($job.id)/state" -Method Post -Headers $h -ContentType 'application/json' `
    -Body (@{ state = 'RUNNING'; progress = 40; info = 'Sedang memproses' } | ConvertTo-Json) | Out-Null

$check = Invoke-RestMethod "$base/api/jobs/$($job.id)" -Headers $h
Check "POST state: kemajuan tercatat" $check.progress 40

Invoke-RestMethod "$base/api/jobs/$($job.id)/state" -Method Post -Headers $h -ContentType 'application/json' `
    -Body (@{ state = 'SUCCESSFUL'; outputJson = '{"hasil":"ok"}' } | ConvertTo-Json) | Out-Null

$check2 = Invoke-RestMethod "$base/api/jobs/$($job.id)" -Headers $h
Check "  selesai jadi SUCCESSFUL" $check2.state "SUCCESSFUL"
Check "  kemajuan dipaksa 100" $check2.progress 100
Check "  keluaran tersimpan" $check2.outputJson '{"hasil":"ok"}'
Check "  info lama tidak terhapus" $check2.info "Sedang memproses"
CheckTrue "  waktu selesai terisi" ($null -ne $check2.endedAt) $check2.endedAt

# ---------- keadaan yang tidak dikenal ditolak ----------
try {
    Invoke-RestMethod "$base/api/jobs/$($job.id)/state" -Method Post -Headers $h -ContentType 'application/json' `
        -Body (@{ state = 'ENTAHLAH' } | ConvertTo-Json) | Out-Null
    Check "keadaan tak dikenal ditolak" "diterima" "400"
} catch {
    Check "keadaan tak dikenal ditolak" $_.Exception.Response.StatusCode.value__ 400
}

# ---------- log berkelompok ----------
$before = (Invoke-RestMethod "$base/api/logs?jobId=$($job.id)" -Headers $h).Count
$write = Invoke-RestMethod "$base/api/logs" -Method Post -Headers $h -ContentType 'application/json' `
    -Body (@{ lines = @(
        @{ level = 'INFO';  message = 'baris uji satu'; robotName = $testName; jobId = $job.id },
        @{ level = 'ANEH';  message = 'tingkat tak dikenal jadi INFO'; robotName = $testName },
        @{ level = 'INFO';  message = '' }
      )} | ConvertTo-Json)
Check "POST /api/logs: yang ditulis" $write.written 2
Check "  baris kosong dilewat" ((Invoke-RestMethod "$base/api/logs?jobId=$($job.id)" -Headers $h).Count) ($before + 1)

$logJob = Invoke-RestMethod "$base/api/logs?jobId=$($job.id)" -Headers $h
CheckTrue "  log tersaring per pekerjaan" ($logJob.Count -ge 2) $logJob.Count

# ---------- aset dan kredensial: bolak-balik penyandian ----------
Invoke-RestMethod "$base/api/assets" -Method Post -Headers $h -ContentType 'application/json' `
    -Body (@{ name = 'UjiRahasia'; type = 'Secret'; value = 'sandi-super-rahasia' } | ConvertTo-Json) | Out-Null

$assetList = Invoke-RestMethod "$base/api/assets" -Headers $h
$secret = $assetList | Where-Object name -eq 'UjiRahasia'
Check "aset Secret: nilainya TIDAK muncul di daftar" ($null -eq $secret.valueText) $true
Check "  tapi ditandai punya isi" $secret.hasValue "True"

$value = Invoke-RestMethod "$base/api/assets/UjiRahasia/value" -Headers $h
Check "  dibuka di endpoint /value" $value.value "sandi-super-rahasia"

try {
    Invoke-RestMethod "$base/api/assets" -Method Post -Headers $h -ContentType 'application/json' `
        -Body (@{ name = 'UjiAngka'; type = 'Integer'; value = 'bukan angka' } | ConvertTo-Json) | Out-Null
    Check "aset Integer berisi huruf ditolak" "diterima" "400"
} catch {
    Check "aset Integer berisi huruf ditolak" $_.Exception.Response.StatusCode.value__ 400
}

Invoke-RestMethod "$base/api/credentials" -Method Post -Headers $h -ContentType 'application/json' `
    -Body (@{ name = 'UjiKredensial'; username = 'budi'; password = 'rahasia123'; description = 'awal' } | ConvertTo-Json) | Out-Null
$credential = Invoke-RestMethod "$base/api/credentials/UjiKredensial/value" -Headers $h
Check "kredensial: nama pengguna" $credential.username "budi"
Check "  kata sandi terbaca kembali" $credential.password "rahasia123"

# Menyunting keterangan TANPA kata sandi tidak boleh menghapus kata sandinya.
Invoke-RestMethod "$base/api/credentials" -Method Post -Headers $h -ContentType 'application/json' `
    -Body (@{ name = 'UjiKredensial'; username = 'budi'; description = 'diubah' } | ConvertTo-Json) | Out-Null
$credential2 = Invoke-RestMethod "$base/api/credentials/UjiKredensial/value" -Headers $h
Check "  sunting tanpa sandi TIDAK menghapus sandinya" $credential2.password "rahasia123"

# ---------- antrean: siklus penuh dengan percobaan ulang ----------
$item = Invoke-RestMethod "$base/api/queues/TransactionQueue/items" -Method Post -Headers $h `
    -ContentType 'application/json' -Body (@{ reference = "UJI-$(Get-Random -Maximum 99999)"; content = '{"a":1}' } | ConvertTo-Json)
CheckTrue "POST butir antrean" ($item.id.Length -eq 36) $item.id

$ambilB = Invoke-RestMethod "$base/api/queues/TransactionQueue/next" -Method Post -Headers $h `
    -ContentType 'application/json' -Body (@{ robotName = $testName } | ConvertTo-Json)
Check "  diambil robot" $ambilB.item.id $item.id
Check "  isinya terbawa" $ambilB.item.content '{"a":1}'

$failed1 = Invoke-RestMethod "$base/api/queues/items/$($item.id)/result" -Method Post -Headers $h `
    -ContentType 'application/json' -Body (@{ status = 'FAILED'; exception = 'coba lagi' } | ConvertTo-Json)
Check "  FAILED pertama dicoba lagi" $failed1.retried "True"
Check "  percobaan ke-" $failed1.attempt 1

$ambilB2 = Invoke-RestMethod "$base/api/queues/TransactionQueue/next" -Method Post -Headers $h `
    -ContentType 'application/json' -Body (@{ robotName = $testName } | ConvertTo-Json)
Check "  kembali ke antrean dan bisa diambil lagi" $ambilB2.item.id $item.id
Check "  hitungan percobaannya naik" $ambilB2.item.retries 1

$succeeded = Invoke-RestMethod "$base/api/queues/items/$($item.id)/result" -Method Post -Headers $h `
    -ContentType 'application/json' -Body (@{ status = 'SUCCESSFUL'; output = '{"ok":true}' } | ConvertTo-Json)
Check "  SUCCESSFUL tidak dicoba lagi" $succeeded.retried "False"

# ---------- bersih-bersih ----------
Invoke-RestMethod "$base/api/jobs/$($job.id)" -Method Delete -Headers $h | Out-Null
Invoke-RestMethod "$base/api/queues/items/$($item.id)" -Method Delete -Headers $h | Out-Null
Invoke-RestMethod "$base/api/assets/UjiRahasia" -Method Delete -Headers $h | Out-Null
Invoke-RestMethod "$base/api/credentials/UjiKredensial" -Method Delete -Headers $h | Out-Null
Invoke-RestMethod "$base/api/robots/$testName" -Method Delete -Headers $h | Out-Null
Invoke-RestMethod "$base/api/machines/MESIN-UJI-BARU" -Method Delete -Headers $h | Out-Null

Write-Host ""
Write-Host ("{0} LULUS, {1} GAGAL" -f $passed, $failed)
if ($failed -gt 0) { exit 1 }
