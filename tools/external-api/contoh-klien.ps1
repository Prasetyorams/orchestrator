# Contoh klien API eksternal Open Orchestrator (V27) untuk Windows Server / PowerShell 5.1+:
# minta token, jalankan job, lalu pantau statusnya sampai selesai atau batas waktu habis.
#
# Kredensial TIDAK ditulis di sini. Isi lewat variabel lingkungan atau secret store, mis.:
#   $env:OO_BASE_URL      = 'https://oo-server.kantor.local:8443'
#   $env:OO_CLIENT_ID     = 'oo_app_...'
#   $env:OO_CLIENT_SECRET = (Get-Secret -Name OpenOrchestrator -AsPlainText)   # SecretManagement, bukan teks di skrip
#   $env:OO_PROCESS_ID    = '<Id proses dari GET /api/external/v1/processes>'
#   $env:OO_FOLDER_ID     = '<Id folder proses itu>'   # opsional
#   .\contoh-klien.ps1
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

foreach ($nama in 'OO_BASE_URL', 'OO_CLIENT_ID', 'OO_CLIENT_SECRET', 'OO_PROCESS_ID') {
    if (-not [Environment]::GetEnvironmentVariable($nama)) { throw "Isi variabel lingkungan $nama." }
}
$base = $env:OO_BASE_URL.TrimEnd('/')
$batasDetik = if ($env:OO_TIMEOUT_SECONDS) { [int]$env:OO_TIMEOUT_SECONDS } else { 1800 }
$jedaDetik = if ($env:OO_POLL_SECONDS) { [int]$env:OO_POLL_SECONDS } else { 10 }

function Minta-Token {
    # OAuth 2.0 Client Credentials: badan form-urlencoded. Token hanya di memori.
    $badan = @{
        grant_type    = 'client_credentials'
        client_id     = $env:OO_CLIENT_ID
        client_secret = $env:OO_CLIENT_SECRET
        scope         = 'jobs:create jobs:read processes:read'
    }
    $jawab = Invoke-RestMethod -Method Post -Uri "$base/api/oauth/token" `
        -ContentType 'application/x-www-form-urlencoded' -Body $badan
    return $jawab.access_token
}

$token = Minta-Token
$kepala = @{ Authorization = "Bearer $token" }

# Jalankan job. Idempotency-Key yang sama untuk ulangan permintaan yang sama mencegah job ganda.
$kunci = if ($env:OO_IDEMPOTENCY_KEY) { $env:OO_IDEMPOTENCY_KEY } else { 'jadwal-' + (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmss') }
$permintaan = [ordered]@{
    processId      = $env:OO_PROCESS_ID
    inputArguments = @{ ReferenceDate = (Get-Date).ToString('yyyy-MM-dd'); SourceSystem = 'ExternalScheduler' }
}
if ($env:OO_FOLDER_ID) { $permintaan.folderId = $env:OO_FOLDER_ID }

$job = Invoke-RestMethod -Method Post -Uri "$base/api/external/v1/jobs" `
    -Headers ($kepala + @{ 'Idempotency-Key' = $kunci }) `
    -ContentType 'application/json' -Body ($permintaan | ConvertTo-Json -Depth 5)
$jobId = $job.jobId
Write-Host "Job $jobId : $($job.status)"

# Pantau sampai terminal (Successful, Faulted, Stopped) atau batas waktu.
$batas = (Get-Date).AddSeconds($batasDetik)
while ($true) {
    try {
        $status = Invoke-RestMethod -Uri "$base/api/external/v1/jobs/$jobId" -Headers $kepala
    } catch {
        # Token berumur pendek (bawaan 15 menit): minta ulang sekali kalau 401.
        if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 401) {
            $token = Minta-Token
            $kepala = @{ Authorization = "Bearer $token" }
            continue
        }
        throw
    }
    Write-Host ("{0:HH:mm:ss} {1}" -f (Get-Date), $status.status)
    if ($status.terminal) {
        if ($status.status -eq 'Successful') { exit 0 } else { exit 1 }
    }
    if ((Get-Date) -ge $batas) { Write-Warning "Batas waktu habis; job masih $($status.status)."; exit 2 }
    Start-Sleep -Seconds $jedaDetik
}
