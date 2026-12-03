# Contoh klien API eksternal Open Orchestrator (V27) untuk Windows Server / PowerShell 5.1+:
# minta token, jalankan job, lalu pantau statusnya sampai selesai atau batas waktu habis.
#
# Kredensial TIDAK ditulis di sini. Isi lewat variabel lingkungan atau secret store, mis.:
#   $env:OO_BASE_URL      = 'https://oo-server.kantor.local:8443'
#   $env:OO_CLIENT_ID     = 'oo_app_...'
#   $env:OO_CLIENT_SECRET = (Get-Secret -Name OpenOrchestrator -AsPlainText)   # SecretManagement, bukan teks di skrip
#   $env:OO_PROCESS_ID    = '<Id proses dari GET /api/external/v1/processes>'
#   $env:OO_FOLDER_ID     = '<Id folder proses itu>'   # opsional
#   .\sample-client.ps1
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

foreach ($name in 'OO_BASE_URL', 'OO_CLIENT_ID', 'OO_CLIENT_SECRET', 'OO_PROCESS_ID') {
    if (-not [Environment]::GetEnvironmentVariable($name)) { throw "Isi variabel lingkungan $name." }
}
$base = $env:OO_BASE_URL.TrimEnd('/')
$timeoutSeconds = if ($env:OO_TIMEOUT_SECONDS) { [int]$env:OO_TIMEOUT_SECONDS } else { 1800 }
$pollSeconds = if ($env:OO_POLL_SECONDS) { [int]$env:OO_POLL_SECONDS } else { 10 }

function Request-Token {
    # OAuth 2.0 Client Credentials: badan form-urlencoded. Token hanya di memori.
    $body = @{
        grant_type    = 'client_credentials'
        client_id     = $env:OO_CLIENT_ID
        client_secret = $env:OO_CLIENT_SECRET
        scope         = 'OR.Jobs OR.Execution.Read'
    }
    $response = Invoke-RestMethod -Method Post -Uri "$base/api/oauth/token" `
        -ContentType 'application/x-www-form-urlencoded' -Body $body
    return $response.access_token
}

$token = Request-Token
$headers = @{ Authorization = "Bearer $token" }

# Jalankan job. Idempotency-Key yang sama untuk ulangan permintaan yang sama mencegah job ganda.
$key = if ($env:OO_IDEMPOTENCY_KEY) { $env:OO_IDEMPOTENCY_KEY } else { 'jadwal-' + (Get-Date).ToUniversalTime().ToString('yyyyMMddTHHmmss') }
$request = [ordered]@{
    processId      = $env:OO_PROCESS_ID
    inputArguments = @{ ReferenceDate = (Get-Date).ToString('yyyy-MM-dd'); SourceSystem = 'ExternalScheduler' }
}
if ($env:OO_FOLDER_ID) { $request.folderId = $env:OO_FOLDER_ID }

$job = Invoke-RestMethod -Method Post -Uri "$base/api/external/v1/jobs" `
    -Headers ($headers + @{ 'Idempotency-Key' = $key }) `
    -ContentType 'application/json' -Body ($request | ConvertTo-Json -Depth 5)
$jobId = $job.jobId
Write-Host "Job $jobId : $($job.status)"

# Pantau sampai terminal (Successful, Faulted, Stopped) atau batas waktu.
$limit = (Get-Date).AddSeconds($timeoutSeconds)
while ($true) {
    try {
        $status = Invoke-RestMethod -Uri "$base/api/external/v1/jobs/$jobId" -Headers $headers
    } catch {
        # Token berumur pendek (bawaan 15 menit): minta ulang sekali kalau 401.
        if ($_.Exception.Response -and [int]$_.Exception.Response.StatusCode -eq 401) {
            $token = Request-Token
            $headers = @{ Authorization = "Bearer $token" }
            continue
        }
        throw
    }
    Write-Host ("{0:HH:mm:ss} {1}" -f (Get-Date), $status.status)
    if ($status.terminal) {
        if ($status.status -eq 'Successful') { exit 0 } else { exit 1 }
    }
    if ((Get-Date) -ge $limit) { Write-Warning "Batas waktu habis; job masih $($status.status)."; exit 2 }
    Start-Sleep -Seconds $pollSeconds
}
