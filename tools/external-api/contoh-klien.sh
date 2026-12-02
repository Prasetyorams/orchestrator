#!/usr/bin/env bash
# Contoh klien API eksternal Open Orchestrator (V27): minta token, jalankan job,
# lalu pantau statusnya sampai selesai atau batas waktu habis.
#
# Kredensial TIDAK ditulis di sini: isi lewat variabel lingkungan atau secret store.
#   export OO_BASE_URL="https://oo-server.kantor.local:8443"
#   export OO_CLIENT_ID="oo_app_..."
#   export OO_CLIENT_SECRET="oo_cs_..."           # dari secret store, bukan dari skrip
#   export OO_PROCESS_ID="<Id proses dari GET /api/external/v1/processes>"
#   export OO_FOLDER_ID="<Id folder proses itu>"  # opsional
#   ./contoh-klien.sh
# Butuh: curl dan jq.
set -euo pipefail

: "${OO_BASE_URL:?isi OO_BASE_URL}" "${OO_CLIENT_ID:?isi OO_CLIENT_ID}" "${OO_CLIENT_SECRET:?isi OO_CLIENT_SECRET}"
: "${OO_PROCESS_ID:?isi OO_PROCESS_ID}"
TIMEOUT_SECONDS="${OO_TIMEOUT_SECONDS:-1800}"
POLL_SECONDS="${OO_POLL_SECONDS:-10}"

# 1. Access token (OAuth 2.0 Client Credentials). Disimpan di variabel saja, tidak ke berkas atau log.
ACCESS_TOKEN=$(curl -sS --fail-with-body -X POST "$OO_BASE_URL/api/oauth/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  --data-urlencode "grant_type=client_credentials" \
  --data-urlencode "client_id=$OO_CLIENT_ID" \
  --data-urlencode "client_secret=$OO_CLIENT_SECRET" \
  --data-urlencode "scope=jobs:create jobs:read processes:read" | jq -r .access_token)

# 2. Jalankan job. Idempotency-Key yang sama untuk percobaan ulang permintaan yang sama
#    mencegah job ganda kalau jawaban pertama hilang di jalan.
IDEMPOTENCY_KEY="${OO_IDEMPOTENCY_KEY:-jadwal-$(date -u +%Y%m%dT%H%M%S)}"
BODY=$(jq -n --arg folder "${OO_FOLDER_ID:-}" --arg process "$OO_PROCESS_ID" --arg date "$(date -u +%Y-%m-%d)" \
  '{processId: $process, inputArguments: {ReferenceDate: $date, SourceSystem: "ExternalScheduler"}}
   + (if $folder == "" then {} else {folderId: $folder} end)')
JOB=$(curl -sS --fail-with-body -X POST "$OO_BASE_URL/api/external/v1/jobs" \
  -H "Authorization: Bearer $ACCESS_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: $IDEMPOTENCY_KEY" \
  -d "$BODY")
JOB_ID=$(echo "$JOB" | jq -r .jobId)
echo "Job $JOB_ID: $(echo "$JOB" | jq -r .status)"

# 3. Pantau sampai terminal (Successful, Faulted, Stopped) atau batas waktu.
DEADLINE=$(( $(date +%s) + TIMEOUT_SECONDS ))
while :; do
  STATUS_JSON=$(curl -sS --fail-with-body "$OO_BASE_URL/api/external/v1/jobs/$JOB_ID" -H "Authorization: Bearer $ACCESS_TOKEN")
  STATUS=$(echo "$STATUS_JSON" | jq -r .status)
  echo "$(date -u +%H:%M:%S) $STATUS"
  if [ "$(echo "$STATUS_JSON" | jq -r .terminal)" = "true" ]; then
    [ "$STATUS" = "Successful" ] && exit 0 || exit 1
  fi
  if [ "$(date +%s)" -ge "$DEADLINE" ]; then echo "Batas waktu habis; job masih $STATUS." >&2; exit 2; fi
  sleep "$POLL_SECONDS"
  # Token berumur pendek (bawaan 15 menit): minta ulang kalau habis (401).
done
