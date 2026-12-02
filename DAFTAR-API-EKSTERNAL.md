# Daftar API untuk Aplikasi Eksternal

API yang dibuka untuk **Aplikasi Eksternal** (Tenant › Aplikasi Eksternal), dengan scope bentuk
UiPath Orchestrator (`OR.*`). Cara kerja token, keamanan, dan contoh klien ada di `EXTERNAL-API.md`.

- **Alamat dasar:** `http://<server>:8080` (Docker) atau `https://<alamat>:8443` (Windows Server
  dengan `oo https`).
- **Token:** `POST /api/oauth/token` (OAuth 2.0 Client Credentials). Semua endpoint di bawah butuh
  `Authorization: Bearer <access_token>`.
- **Batas akses:** setiap endpoint dibatasi **folder** (dan **proses**, untuk yang terkait proses)
  yang diizinkan untuk aplikasinya. Yang di luar batas dijawab `404`, seolah tidak ada.
- **Jawaban galat:** `{"error": "...", "errorCode": "..."}`. 401 = token tidak sah, 403 = scope
  kurang, 404 = tidak ada / di luar batas, 429 = terlalu rapat.

## Scope

`OR.X` berarti baca dan tulis. `OR.X.Read` hanya untuk endpoint baca, dan `OR.X.Write` hanya untuk
endpoint tulis. Hanya sumber yang benar-benar ada di Open Orchestrator yang punya scope.

| Scope | Sumber | Isi |
|---|---|---|
| `OR.Administration`, `OR.Administration.Read` | Administrasi | Kalender hari non-kerja (baca) |
| `OR.Assets`, `.Read`, `.Write` | Aset | Baca aset; ubah nilai aset Text/Integer/Bool |
| `OR.Audit`, `OR.Audit.Read` | Audit | Jejak audit penyewa (baca) |
| `OR.Execution`, `OR.Execution.Read` | Eksekusi | Proses dan argumen masukannya (baca) |
| `OR.Folders`, `OR.Folders.Read` | Folder | Folder yang diizinkan (baca) |
| `OR.Jobs`, `.Read`, `.Write` | Job dan pemicu | Baca job dan pemicu; jalankan dan batalkan job; nyalakan atau matikan pemicu |
| `OR.Machines`, `OR.Machines.Read` | Mesin | Mesin di folder yang diizinkan (baca) |
| `OR.Monitoring`, `OR.Monitoring.Read` | Pemantauan | Catatan (log) job (baca) |
| `OR.Queues`, `.Read`, `.Write` | Antrean | Baca antrean dan butirnya; tambah butir |
| `OR.Robots`, `OR.Robots.Read` | Robot | Robot di folder yang diizinkan (baca) |

**Belum tersedia** (fiturnya tidak ada di Open Orchestrator): Analytics, AutomationSolutions,
BackgroundTasks, Hypervisor, License, ML, Users, Webhooks, Settings, Tasks, TestSets.

**Nama V27 masih diterima saat meminta token** dan diterjemahkan otomatis:

| Nama V27 | Menjadi |
|---|---|
| `processes:read` | `OR.Execution.Read` |
| `jobs:read` | `OR.Jobs.Read` |
| `jobs:create`, `jobs:cancel` | `OR.Jobs.Write` |
| `folders:read` | `OR.Folders.Read` |

## Endpoint

### Token

| Metode | Jalur | Scope | Keterangan |
|---|---|---|---|
| POST | `/api/oauth/token` | — | `grant_type=client_credentials`, `client_id`, `client_secret` (atau header Basic), `scope` opsional (dipisah spasi). Jawaban: `access_token`, `token_type`, `expires_in`, `scope` |

### Folder — `OR.Folders`

| Metode | Jalur | Scope | Keterangan |
|---|---|---|---|
| GET | `/api/external/v1/folders` | `OR.Folders.Read` | Folder yang diizinkan: `folderId`, `name` |

### Eksekusi — `OR.Execution`

| Metode | Jalur | Scope | Keterangan |
|---|---|---|---|
| GET | `/api/external/v1/processes` | `OR.Execution.Read` | Proses yang boleh dipakai: `processId`, `name`, `folderId`, `folderName`, `packageVersion`, `deployable`, `inputArguments` (nama, arah, tipe) |
| GET | `/api/external/v1/processes/{processId}` | `OR.Execution.Read` | Satu proses |

### Job dan pemicu — `OR.Jobs`

| Metode | Jalur | Scope | Keterangan |
|---|---|---|---|
| POST | `/api/external/v1/jobs` | `OR.Jobs.Write` | Jalankan proses (robot unattended). Badan `{processId, folderId?, inputArguments?}`, header `Idempotency-Key` opsional. **202** + `Location` |
| GET | `/api/external/v1/jobs` | `OR.Jobs.Read` | Job milik aplikasi ini. Query: `folderId`, `processId`, `status` (Pending, Running, Stopping, Successful, Faulted, Stopped), `from`, `to` (ISO UTC), `page` (mulai 1), `size` (≤ 100) |
| GET | `/api/external/v1/jobs/{jobId}` | `OR.Jobs.Read` | Status job: `status`, `state`, waktu mulai/selesai, `terminal`, `error` (kode saja) |
| POST | `/api/external/v1/jobs/{jobId}/cancel` | `OR.Jobs.Write` | Batalkan: menunggu → Stopped, berjalan → Stopping. **202** |
| GET | `/api/external/v1/triggers` | `OR.Jobs.Read` | Pemicu proses yang diizinkan: `triggerId`, `name`, `type` (Time/Cron/Queue), `enabled`, jadwal, `nextRunAt` |
| POST | `/api/external/v1/triggers/{triggerId}/enable` | `OR.Jobs.Write` | Nyalakan pemicu (jadwal dihitung ulang) |
| POST | `/api/external/v1/triggers/{triggerId}/disable` | `OR.Jobs.Write` | Matikan pemicu |

### Antrean — `OR.Queues`

| Metode | Jalur | Scope | Keterangan |
|---|---|---|---|
| GET | `/api/external/v1/queues` | `OR.Queues.Read` | Antrean di folder yang diizinkan, dengan jumlah butir per status |
| GET | `/api/external/v1/queues/{name}/items` | `OR.Queues.Read` | Butir antrean. Query: `status` (NEW, IN_PROGRESS, SUCCESSFUL, FAILED, RETRIED, ABANDONED), `limit` (≤ 1000, bawaan 100) |
| POST | `/api/external/v1/queues/{name}/items` | `OR.Queues.Write` | Tambah butir `{reference?, priority?, content?}`. **201** `{id}`. Aturan referensi kembar dan pemicu antrean berlaku seperti dari robot |

### Aset — `OR.Assets`

| Metode | Jalur | Scope | Keterangan |
|---|---|---|---|
| GET | `/api/external/v1/assets` | `OR.Assets.Read` | Aset di folder yang diizinkan. `value` hanya untuk Text, Integer, dan Bool; Credential hanya `username`; Secret tanpa isi |
| GET | `/api/external/v1/assets/{name}` | `OR.Assets.Read` | Satu aset |
| PUT | `/api/external/v1/assets/{name}` | `OR.Assets.Write` | Ubah nilai aset Text, Integer, atau Bool yang sudah ada: `{value}`. Credential dan Secret ditolak `403 AssetNotWritable` |

### Mesin dan robot — `OR.Machines`, `OR.Robots`

| Metode | Jalur | Scope | Keterangan |
|---|---|---|---|
| GET | `/api/external/v1/machines` | `OR.Machines.Read` | Mesin terdaftar di folder yang diizinkan: `name`, `state`, `agentVersion`, `lastAgentHeartbeatAt`, `online` |
| GET | `/api/external/v1/robots` | `OR.Robots.Read` | Robot di folder yang diizinkan: `name`, `type`, `machineName`, `agentState`, `sessionState`, `unattendedAgent` |

### Pemantauan — `OR.Monitoring`

| Metode | Jalur | Scope | Keterangan |
|---|---|---|---|
| GET | `/api/external/v1/logs` | `OR.Monitoring.Read` | Catatan job dari proses yang diizinkan, terbaru dulu. Query: `jobId`, `level` (INFO,WARN,ERROR,FATAL; dipisah koma), `from`, `to`, `limit` (≤ 1000). Membawa `fields` (field log robot) |

### Audit — `OR.Audit`

| Metode | Jalur | Scope | Keterangan |
|---|---|---|---|
| GET | `/api/external/v1/audit` | `OR.Audit.Read` | Jejak audit penyewa, terbaru dulu. Query: `component`, `from`, `to`, `limit` (≤ 500, bawaan 100). Tanpa secret atau token. **Tidak dibatasi folder**: berikan scope ini hanya bila perlu |

### Administrasi — `OR.Administration`

| Metode | Jalur | Scope | Keterangan |
|---|---|---|---|
| GET | `/api/external/v1/calendars` | `OR.Administration.Read` | Kalender hari non-kerja penyewa: `calendarId`, `name`, `nonWorkingDays` |

## Contoh singkat

```bash
# Token dengan scope sempit
curl -X POST "$OO_BASE_URL/api/oauth/token" -H "Content-Type: application/x-www-form-urlencoded" \
  --data-urlencode "grant_type=client_credentials" --data-urlencode "client_id=$OO_CLIENT_ID" \
  --data-urlencode "client_secret=$OO_CLIENT_SECRET" --data-urlencode "scope=OR.Jobs OR.Queues.Write"

# Tambah butir antrean (pemicu antrean menjalankan robotnya)
curl -X POST "$OO_BASE_URL/api/external/v1/queues/AntreanFaktur/items" \
  -H "Authorization: Bearer $ACCESS_TOKEN" -H "Content-Type: application/json" \
  -d '{"reference":"INV-0001","content":"{\"nomor\":\"INV-0001\"}"}'
```

Contoh lengkap (minta token, jalankan job, pantau sampai selesai) untuk PowerShell dan curl:
`tools/external-api/`.
