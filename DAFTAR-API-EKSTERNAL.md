# Daftar API untuk Aplikasi Eksternal

API yang dibuka untuk **Aplikasi Eksternal** (Tenant › Aplikasi Eksternal). Cara kerja token,
keamanan, dan skrip contoh ada di `EXTERNAL-API.md` dan `tools/external-api/`.

**Alamat (`<ORCHESTRATOR_HOST>`):**
- Docker: `http://<server>:8080`
- Windows Server dengan `oo https`: `https://<alamat>:8443`

**Aturan umum:**
- Semua endpoint selain token butuh header `Authorization: Bearer <ACCESS_TOKEN>`.
- Setiap endpoint dibatasi **folder** (dan **proses**, untuk yang terkait proses) yang diizinkan
  untuk aplikasinya. Yang di luar batas dijawab `404`, seolah tidak ada.
- Galat: `{"error": "...", "errorCode": "..."}`.

| Status | Arti |
|---|---|
| 401 | token tidak ada atau tidak sah |
| 403 | scope kurang |
| 404 | tidak ada, atau di luar batas aplikasi |
| 409 | konflik |
| 429 | terlalu banyak permintaan |

## Scope

`OR.X` = baca dan tulis, `OR.X.Read` = baca saja, `OR.X.Write` = tulis saja. Setiap endpoint di
bawah menyebut scope yang dibutuhkannya; `OR.X` selalu memenuhi `OR.X.Read` maupun `OR.X.Write`.

| Sumber | Scope yang tersedia |
|---|---|
| Administrasi | `OR.Administration`, `OR.Administration.Read` |
| Aset | `OR.Assets`, `OR.Assets.Read`, `OR.Assets.Write` |
| Audit | `OR.Audit`, `OR.Audit.Read` |
| Eksekusi (proses) | `OR.Execution`, `OR.Execution.Read` |
| Folder | `OR.Folders`, `OR.Folders.Read` |
| Job dan pemicu | `OR.Jobs`, `OR.Jobs.Read`, `OR.Jobs.Write` |
| Mesin | `OR.Machines`, `OR.Machines.Read` |
| Pemantauan (catatan) | `OR.Monitoring`, `OR.Monitoring.Read` |
| Antrean | `OR.Queues`, `OR.Queues.Read`, `OR.Queues.Write` |
| Robot | `OR.Robots`, `OR.Robots.Read` |

Belum tersedia karena fiturnya tidak ada di Open Orchestrator: Analytics, AutomationSolutions,
BackgroundTasks, Hypervisor, License, ML, Users, Webhooks, Settings, Tasks, TestSets.

---

## 1. Token

### Minta access token

```http
POST https://<ORCHESTRATOR_HOST>/api/oauth/token
Content-Type: application/x-www-form-urlencoded

grant_type=client_credentials
client_id=<CLIENT_ID>
client_secret=<CLIENT_SECRET>
scope=OR.Jobs OR.Execution.Read OR.Folders.Read
```

- Di permintaan sebenarnya, keempat isian digabung dengan `&` dan di-URL-encode. `curl
  --data-urlencode` dan `Invoke-RestMethod -Body @{...}` melakukannya sendiri.
- `scope` boleh dikosongkan: token mendapat semua scope aplikasinya.
- `client_id` dan `client_secret` boleh dikirim lewat header `Authorization: Basic` sebagai ganti
  isian badan.

Jawaban `200`:

```json
{
  "access_token": "<ACCESS_TOKEN>",
  "token_type": "Bearer",
  "expires_in": 900,
  "scope": "OR.Execution.Read OR.Folders.Read OR.Jobs"
}
```

Gagal:
- `400 invalid_scope`: scope tak dikenal atau tidak diberikan ke aplikasi;
- `401 invalid_client`: client atau secret salah, atau aplikasi nonaktif;
- `429 slow_down`: terlalu banyak percobaan.

---

## 2. Folder — `OR.Folders.Read`

### Daftar folder yang diizinkan

```http
GET https://<ORCHESTRATOR_HOST>/api/external/v1/folders
Authorization: Bearer <ACCESS_TOKEN>
```

```json
[ { "folderId": "88888888-8888-8888-8888-888888888881", "name": "Shared" } ]
```

---

## 3. Eksekusi (proses) — `OR.Execution.Read`

### Daftar proses yang boleh dijalankan

```http
GET https://<ORCHESTRATOR_HOST>/api/external/v1/processes
Authorization: Bearer <ACCESS_TOKEN>
```

### Rincian satu proses

```http
GET https://<ORCHESTRATOR_HOST>/api/external/v1/processes/<PROCESS_ID>
Authorization: Bearer <ACCESS_TOKEN>
```

```json
{
  "processId": "<PROCESS_ID>",
  "name": "Faktur",
  "folderId": "<FOLDER_ID>",
  "folderName": "Shared",
  "description": null,
  "packageVersion": "1.0.0",
  "deployable": true,
  "inputArguments": [
    { "name": "ReferenceDate", "direction": "In", "type": "x:String" },
    { "name": "Jumlah", "direction": "In", "type": "x:Int32" }
  ]
}
```

---

## 4. Job — `OR.Jobs.Read` / `OR.Jobs.Write`

### Jalankan proses (buat job) — `OR.Jobs.Write`

```http
POST https://<ORCHESTRATOR_HOST>/api/external/v1/jobs
Authorization: Bearer <ACCESS_TOKEN>
Content-Type: application/json
Idempotency-Key: jadwal-2026-12-01

{
  "folderId": "<FOLDER_ID>",
  "processId": "<PROCESS_ID>",
  "inputArguments": {
    "ReferenceDate": "2026-12-01",
    "SourceSystem": "ExternalScheduler"
  }
}
```

- `folderId` opsional; kalau dikirim, harus folder proses itu.
- `Idempotency-Key` opsional. Kunci yang sama dengan badan yang sama mengembalikan job yang sama
  (header `Idempotent-Replayed: true`); dengan badan lain, `409`.

**Memilih robot dan/atau mesin (opsional).** Tanpa pilihan, robot Unattended mana pun di folder
proses yang sedang online mengambil job-nya. Untuk menunjuk robot atau mesin tertentu:

```http
POST https://<ORCHESTRATOR_HOST>/api/external/v1/jobs
Authorization: Bearer <ACCESS_TOKEN>
Content-Type: application/json

{
  "processId": "<PROCESS_ID>",
  "robotId": "<ROBOT_ID>",
  "machineName": "VM-ROBOT-01"
}
```

- Robot lewat `robotId` **atau** `robotName`. Hanya robot Unattended (Robot Agent) yang ditugaskan
  ke folder proses, dengan mesin terdaftar dan aktif di folder itu.
- Mesin lewat `machineId` **atau** `machineName`. Kalau hanya mesin yang dipilih, robot Unattended
  mana pun di mesin itu boleh mengambilnya.
- Nama tidak membedakan huruf besar/kecil. Id-nya ada di `GET /robots` (`OR.Robots.Read`) dan
  `GET /machines` (`OR.Machines.Read`).
- Mesin yang dipilih harus **online** (Robot Agent-nya tersambung), sama dengan Start Job di
  dasbor. Kalau tidak, permintaan ditolak `409 MachineNotAvailable`; `state` berisi `OFFLINE`,
  `DISCONNECTED`, `MAINTENANCE`, atau `DISABLED`.
- Robot dan mesin ikut dalam cap `Idempotency-Key`.

Jawaban `202 Accepted` (+ header `Location: /api/external/v1/jobs/<JOB_ID>`):

```json
{
  "jobId": "<JOB_ID>",
  "status": "Pending",
  "state": "PENDING",
  "processId": "<PROCESS_ID>",
  "processName": "Faktur",
  "folderId": "<FOLDER_ID>",
  "robotName": "ROBOT-01",
  "machineName": "VM-ROBOT-01",
  "createdAt": "2026-12-02T04:00:00Z",
  "startedAt": null,
  "endedAt": null,
  "terminal": false,
  "error": null
}
```

`robotName`/`machineName`: sebelum diambil, robot/mesin yang diminta (`null` = mana pun); sesudah
diambil, robot dan mesin yang menjalankannya.

Gagal:
- `400 InvalidArguments`: argumen tak dikenal atau salah tipe;
- `400 InvalidRequest`: `robotId`/`machineId` bukan Id, atau id dan nama dikirim bersamaan;
- `400 RobotMachineMismatch`: robot yang dipilih tidak berada di mesin yang dipilih;
- `404 ProcessNotFound`;
- `409 NoUnattendedRobot`: belum ada robot unattended di folder itu;
- `409 RobotNotInFolder` / `409 MachineNotInFolder`: robot/mesin itu tidak bisa menjalankan job di
  folder proses;
- `409 MachineNotAvailable`: mesin yang dipilih (atau mesin robot yang dipilih) tidak online;
- `409 ProcessNotDeployable`.

> **Job `Pending` terus?** Job menunggu sampai Robot Agent di salah satu mesin folder itu tersambung
> dan mengambilnya. Cek `GET /machines`: kalau semua `online: false`, Robot Agent-nya belum
> berjalan atau tidak bisa menjangkau Orchestrator.

### Status satu job — `OR.Jobs.Read`

```http
GET https://<ORCHESTRATOR_HOST>/api/external/v1/jobs/<JOB_ID>
Authorization: Bearer <ACCESS_TOKEN>
```

Bentuk jawabannya sama dengan di atas. `status` bisa `Pending`, `Running`, `Stopping`,
`Successful`, `Faulted`, atau `Stopped`; tiga yang terakhir `terminal: true`. Job `Faulted`
membawa `"error": {"code": "...", "summary": "..."}`.

### Daftar job aplikasi ini — `OR.Jobs.Read`

```http
GET https://<ORCHESTRATOR_HOST>/api/external/v1/jobs?status=Successful&processId=<PROCESS_ID>&from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z&page=1&size=20
Authorization: Bearer <ACCESS_TOKEN>
```

Semua query opsional: `folderId`, `processId`, `status`, `from`, `to`, `page` (mulai 1), `size`
(maks 100).

```json
{ "items": [ { "jobId": "<JOB_ID>", "status": "Successful", "...": "..." } ], "page": 1, "size": 20, "total": 1 }
```

### Batalkan job — `OR.Jobs.Write`

```http
POST https://<ORCHESTRATOR_HOST>/api/external/v1/jobs/<JOB_ID>/cancel
Authorization: Bearer <ACCESS_TOKEN>
```

Jawaban `202`: job yang menunggu menjadi `Stopped`, yang berjalan menjadi `Stopping`. Job yang
sudah selesai: `409 JobAlreadyFinished`.

---

## 5. Pemicu — `OR.Jobs.Read` / `OR.Jobs.Write`

### Daftar pemicu — `OR.Jobs.Read`

```http
GET https://<ORCHESTRATOR_HOST>/api/external/v1/triggers
Authorization: Bearer <ACCESS_TOKEN>
```

```json
[
  {
    "triggerId": "<TRIGGER_ID>",
    "name": "Harian Faktur",
    "type": "Time",
    "processId": "<PROCESS_ID>",
    "processName": "Faktur",
    "folderId": "<FOLDER_ID>",
    "enabled": true,
    "cron": null,
    "intervalMinutes": 60,
    "queueName": null,
    "timezone": "Asia/Jakarta",
    "nextRunAt": "2026-12-02T05:00:00Z",
    "lastRunAt": null
  }
]
```

### Nyalakan pemicu — `OR.Jobs.Write`

```http
POST https://<ORCHESTRATOR_HOST>/api/external/v1/triggers/<TRIGGER_ID>/enable
Authorization: Bearer <ACCESS_TOKEN>
```

### Matikan pemicu — `OR.Jobs.Write`

```http
POST https://<ORCHESTRATOR_HOST>/api/external/v1/triggers/<TRIGGER_ID>/disable
Authorization: Bearer <ACCESS_TOKEN>
```

Keduanya menjawab pemicu itu dalam bentuk yang sama dengan daftar. Saat dinyalakan, jadwalnya
dihitung ulang.

---

## 6. Antrean — `OR.Queues.Read` / `OR.Queues.Write`

### Daftar antrean — `OR.Queues.Read`

```http
GET https://<ORCHESTRATOR_HOST>/api/external/v1/queues
Authorization: Bearer <ACCESS_TOKEN>
```

```json
[
  {
    "name": "AntreanFaktur",
    "description": null,
    "folderId": "<FOLDER_ID>",
    "maxRetries": 3,
    "acceptDuplicates": false,
    "newCount": 4,
    "inProgressCount": 1,
    "successfulCount": 20,
    "failedCount": 0
  }
]
```

### Daftar butir antrean — `OR.Queues.Read`

```http
GET https://<ORCHESTRATOR_HOST>/api/external/v1/queues/AntreanFaktur/items?status=NEW&limit=100
Authorization: Bearer <ACCESS_TOKEN>
```

- `status`: `NEW`, `IN_PROGRESS`, `SUCCESSFUL`, `FAILED`, `RETRIED`, atau `ABANDONED`.
- `limit`: maks 1000, bawaan 100.
- Setiap butir membawa `id`, `reference`, `priority`, `status`, `content`, `output`, `exception`,
  `retries`, `robotName`, `createdAt`, `startedAt`, dan `endedAt`.

### Tambah butir antrean — `OR.Queues.Write`

```http
POST https://<ORCHESTRATOR_HOST>/api/external/v1/queues/AntreanFaktur/items
Authorization: Bearer <ACCESS_TOKEN>
Content-Type: application/json

{
  "reference": "INV-0001",
  "priority": "Normal",
  "content": "{\"nomor\":\"INV-0001\",\"jumlah\":150000}"
}
```

Jawaban `201`:

```json
{ "ok": true, "id": "<QUEUE_ITEM_ID>" }
```

Pemicu antrean (Queue Trigger) langsung dinilai, jadi robot bisa berjalan hanya karena butir ini.
Referensi yang sudah menunggu di antrean yang tidak menerima duplikat ditolak `409`.

---

## 7. Aset — `OR.Assets.Read` / `OR.Assets.Write`

### Daftar aset — `OR.Assets.Read`

```http
GET https://<ORCHESTRATOR_HOST>/api/external/v1/assets
Authorization: Bearer <ACCESS_TOKEN>
```

### Satu aset — `OR.Assets.Read`

```http
GET https://<ORCHESTRATOR_HOST>/api/external/v1/assets/BatasHarian
Authorization: Bearer <ACCESS_TOKEN>
```

```json
{
  "name": "BatasHarian",
  "type": "Integer",
  "description": null,
  "folderId": "<FOLDER_ID>",
  "value": "10",
  "updatedAt": "2026-12-02T04:00:00Z"
}
```

`value` hanya terisi untuk Text, Integer, dan Bool. Credential hanya membawa `username` (tanpa
sandi), dan Secret tanpa isi.

Nama aset unik **per folder**. Kalau nama yang sama ada di beberapa folder yang boleh dibuka aplikasi
ini, tambahkan `?folderId=<FOLDER_ID>`. Tanpa itu jawabannya `409 AssetInMultipleFolders`. Berlaku
juga untuk mengubah nilai aset di bawah.

### Ubah nilai aset — `OR.Assets.Write`

```http
PUT https://<ORCHESTRATOR_HOST>/api/external/v1/assets/BatasHarian
Authorization: Bearer <ACCESS_TOKEN>
Content-Type: application/json

{ "value": 25 }
```

- Hanya aset Text, Integer, atau Bool yang sudah ada.
- Credential dan Secret ditolak `403 AssetNotWritable`.
- Nilai yang tidak cocok dengan tipenya ditolak `400`.

---

## 8. Mesin — `OR.Machines.Read`

```http
GET https://<ORCHESTRATOR_HOST>/api/external/v1/machines
Authorization: Bearer <ACCESS_TOKEN>
```

```json
[
  {
    "id": "<MACHINE_ID>",
    "name": "VM-ROBOT-01",
    "state": "Active",
    "agentVersion": "1.0.0",
    "lastAgentHeartbeatAt": "2026-12-02T04:00:00Z",
    "online": true
  }
]
```

---

## 9. Robot — `OR.Robots.Read`

```http
GET https://<ORCHESTRATOR_HOST>/api/external/v1/robots
Authorization: Bearer <ACCESS_TOKEN>
```

```json
[
  {
    "id": "<ROBOT_ID>",
    "name": "BOT-01",
    "type": "Unattended",
    "machineName": "VM-ROBOT-01",
    "agentState": "Idle",
    "sessionState": "Active",
    "unattendedAgent": true
  }
]
```

---

## 10. Catatan (log) — `OR.Monitoring.Read`

```http
GET https://<ORCHESTRATOR_HOST>/api/external/v1/logs?jobId=<JOB_ID>&level=WARN,ERROR&limit=200
Authorization: Bearer <ACCESS_TOKEN>
```

Semua query opsional: `jobId`, `level` (INFO, WARN, ERROR, FATAL; dipisah koma), `from`, `to`,
`limit` (maks 1000). Hanya catatan job dari proses yang diizinkan, terbaru lebih dulu.

```json
[
  {
    "id": 1234,
    "level": "ERROR",
    "message": "Business rule exception. #2",
    "robotName": "BOT-01",
    "machineName": "VM-ROBOT-01",
    "processName": "Faktur",
    "jobId": "<JOB_ID>",
    "folderId": "<FOLDER_ID>",
    "loggedAt": "2026-12-02T04:05:00Z",
    "fields": { "logF_TransactionStatus": "BusinessException", "logF_TransactionID": "INV-0002" }
  }
]
```

---

## 11. Audit — `OR.Audit.Read`

```http
GET https://<ORCHESTRATOR_HOST>/api/external/v1/audit?component=Pekerjaan&from=2026-12-01T00:00:00Z&limit=100
Authorization: Bearer <ACCESS_TOKEN>
```

- Jejak audit **seluruh penyewa**, tidak dibatasi folder; berikan scope ini hanya bila perlu.
- Query: `component`, `from`, `to`, `limit` (maks 500, bawaan 100).
- Setiap baris membawa `id`, `createdAt`, `username`, `component`, `action`, `target`, `detail`,
  `httpStatus`, dan `errorCode`.

---

## 12. Kalender hari non-kerja — `OR.Administration.Read`

```http
GET https://<ORCHESTRATOR_HOST>/api/external/v1/calendars
Authorization: Bearer <ACCESS_TOKEN>
```

```json
[
  {
    "calendarId": "<CALENDAR_ID>",
    "name": "Libur Nasional 2026",
    "description": null,
    "nonWorkingDays": ["2026-12-25", "2026-12-26"]
  }
]
```

---

## Nama scope lama (V27)

Nama scope V27 masih diterima saat meminta token dan diterjemahkan otomatis:

| Nama V27 | Menjadi |
|---|---|
| `processes:read` | `OR.Execution.Read` |
| `jobs:read` | `OR.Jobs.Read` |
| `jobs:create`, `jobs:cancel` | `OR.Jobs.Write` |
| `folders:read` | `OR.Folders.Read` |
