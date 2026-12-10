# Kontrak API Robot ↔ Open Orchestrator

Status: **v2 sudah diimplementasikan di Orchestrator** (migrasi `V8__agent_unattended.sql`),
dengan semua perubahan wajib W1–W6 dan saran dari
`docs/ROBOT-API-tanggapan-robot.md` di repo Studio. Sudah diuji ujung-ke-ujung dengan
agent tiruan melawan PostgreSQL sungguhan (83 pemeriksaan). Belum diuji melawan
Robot Agent sungguhan di VM.

**Tambahan V9** (`V9__runtime_dan_aksi_job.sql`): jeda/lanjut dari dasbor — usulan sisi
robot `docs/usulan-pause-job.md` di repo Studio, dipakai apa adanya untuk v1 — KillJob untuk
job yang diminta **dimatikan paksa**, dan **tipe runtime** mesin yang menentukan robot mana
yang boleh mengambil sebuah job. Semuanya menambah, tidak mengubah yang sudah ada; diuji
ujung-ke-ujung (103 pemeriksaan) dan dengan regresi v1.

**Tambahan V11** (`V11__open_assistant.sql`), dua usulan tim robot (PR #3 dan #4):
`GET /api/agent/triggers` — jadwal untuk agent yang masuk dengan machine key (2.10) — dan
**Open Assistant masuk lewat dasbor**, seperti UiPath Assistant (Bagian 5). Juga menambah;
diuji ujung-ke-ujung (108 pemeriksaan) dan dengan regresi v1.

**Tambahan V12** (`V12__mesin_per_folder.sql`): **mesin didaftarkan ke folder**, seperti
Machines di folder UiPath (Bagian 6). Robot — v1 maupun v2, attended maupun unattended — hanya
mengambil job dari folder tempat **mesinnya terdaftar**, selain folder tempat robotnya
ditugaskan. Pendaftaran yang sudah berjalan diisi otomatis saat migrasi, jadi setup yang ada
tetap jalan. **Tidak ada perubahan wajib di sisi robot**; yang baru untuk Studio: galat `409`
dengan `errorCode` di `POST /api/jobs` (6.3). Diuji ujung-ke-ujung (120 pemeriksaan) dan
dengan regresi v1.

**Tambahan V13–V14** (`V13__resolusi_robot.sql`, `V14__sibuk_lokal_dan_pemicu_log.sql`), usulan tim
robot PR #5, #6, dan #7: **resolusi layar robot unattended** per robot (2.2), **"sibuk lokal"** di
denyut v1 dan v2 — robot yang sedang menjalankan automasi lokal Open Assistant tidak diberi job
(Bagian 1, 2.3) — **pemicu baris catatan** (`trigger`), dan **versi paket yang sama ditolak
`409`** seperti UiPath. Juga perbaikan: `/assistant/connect` di alamat API kini dialihkan ke
dasbor (Bagian 5). Satu-satunya perilaku yang berubah: terbit ulang versi yang sama ditolak.
Catatan untuk tim robot: Bagian 4 (6 Okt 2026). Diuji ujung-ke-ujung (55 pemeriksaan), dengan
migrasi salinan data asli V11→V14, dan dengan regresi v1.

**Tambahan V16** (`V16__kalender_hari_non_kerja.sql`): **kalender hari non-kerja** untuk pemicu,
seperti Non-Working Days di UiPath. Pemicu yang memakai kalender tidak menjadwalkan job pada
tanggal-tanggalnya. Menambah medan di `GET /api/agent/triggers` (2.10); **tidak ada perubahan wajib
di sisi robot**. Catatan untuk tim robot: Bagian 4 (19 Okt 2026). Diuji ujung-ke-ujung (68 pemeriksaan).

**Tambahan V17** (`V17__sumber_paket.sql`): **unggah paket manual** di dasbor (Tenant › Paket ›
Unggah Paket), di samping Terbitkan dari Studio — `POST /api/packages/upload`. Daftar paket
menyebut sumbernya (`STUDIO`/`MANUAL_UPLOAD`); versi yang masih dipakai proses atau job robot
tidak bisa dihapus (`409 PACKAGE_IN_USE`); nama/versi paket diperiksa dengan aturan yang sama di
kedua jalur. Kontrak robot tidak berubah, tetapi **ada penyesuaian yang diminta** — terutama
Open Assistant attended jalur v1 yang belum mengunduh paket. Catatan: Bagian 4 (20 Okt 2026).

**Tambahan V18** (`V18__sesi_dasbor.sql`): **batas waktu sesi menganggur** untuk dasbor, diatur di
Tenant › Setelan › Sesi & Keamanan dan ditegakkan server. Hanya token yang diterbitkan untuk
`"client": "dashboard"`; Studio, Open Assistant, robot, dan alat lain **tidak terkena** dan tidak
perlu diubah. Catatan: Bagian 4 (20 Okt 2026, V18).

Dokumen ini punya dua bagian:

- **v1** — API untuk Open Assistant (attended), Studio, activities `Custom.Orchestrator`, dan
  Robot Agent yang masuk dengan akun pengguna. Tetap didukung.
- **v2** — API untuk Robot Agent unattended (layanan Windows, satu per mesin), di bawah
  `/api/agent/`, masuk dengan **machine key**. Tidak mengubah perilaku v1.

Konvensi untuk semua endpoint:

- JSON, UTF-8, nama medan camelCase. Waktu dalam ISO-8601 UTC.
- Kesalahan selalu `{"error": "pesan"}`; untuk yang perlu dibedakan mesin ada juga
  `errorCode` (dan kadang `state` atau `minAgentVersion`). Agent bercabang berdasarkan
  **status HTTP dan `errorCode`**, bukan teks pesan.
- `401` = token tidak ada, kedaluwarsa, atau sudah dicabut → login ulang lalu ulangi sekali.
  `403` = token sah tetapi tidak berhak → jangan diulang.
- Medan yang tidak dikenal di jawaban wajib diabaikan: Orchestrator boleh menambah medan
  tanpa menaikkan versi.
- **Jenis perintah yang tidak dikenal wajib diabaikan** (`commands` di jawaban denyut v1 dan
  v2). Orchestrator boleh mengirim jenis baru; robot yang belum mengenalnya tidak boleh gagal
  karenanya.

---

# Bagian 1 — v1

Semua memakai `Authorization: Bearer <token>` dari login akun pengguna.

### `GET /api/health` (tanpa token)

```json
{ "product": "OpenOrchestrator", "status": "OK", "time": "…",
  "contract": 2,
  "capabilities": ["jobs.next.package", "packages.sha256", "heartbeat.commands", "jobs.state.guard",
                   "jobs.pause", "jobs.kill", "agent.triggers", "assistant.signin",
                   "folder.machines", "robots.resolution", "heartbeat.busyLocal", "logs.trigger",
                   "packages.versionConflict", "packages.upload.binary", "triggers.calendar",
                   "packages.manualUpload"],
  "apiVersions": [1, 2] }
```

`contract` + `capabilities` = kemampuan tambahan v1 (lihat di bawah); `apiVersions` berisi 2
kalau `/api/agent` tersedia. `agent.triggers` = 2.10, `assistant.signin` = Bagian 5,
`folder.machines` = Bagian 6,
`robots.resolution` = 2.2, `heartbeat.busyLocal` = denyut v1 di bawah dan 2.3, `logs.trigger`,
`packages.versionConflict`, `packages.upload.binary`, dan `packages.manualUpload` (V17) = di bawah,
`triggers.calendar` = 2.10 (V16), `jobs.local` = `POST /api/jobs/local` di bawah (V39).
`queues.jobRelease` tidak diumumkan
selama antrean dinonaktifkan (lihat "Antrean" di bawah).

### `POST /api/auth/login`

`{ "username": "...", "password": "..." }` → `200 {"token": "...", "expiresInMinutes": 480, ...}`.

### `POST /api/robots/{robot}/heartbeat`

```json
{ "status": "BUSY", "cpuPercent": 3.5, "memoryMb": 210, "machineName": "PC-01",
  "pausedJobId": "…", "pauseSource": "dashboard",
  "busyLocal": true, "busyLocalName": "Rekap Harian", "busyLocalTrigger": "local-schedule" }
```
→ `200 {"ok": true, "serverTime": "…", "commands": [{"type": "StopJob", "jobId": "…"}]}`

- **heartbeat.commands:** perintah untuk job robot ini, DITURUNKAN dari keadaan job di
  setiap denyut — diulang selama syaratnya berlaku, tanpa tanda terima; robot aman
  menerimanya berkali-kali.

  | Keadaan job di server | Dilaporkan robot | Perintah |
  |---|---|---|
  | `STOPPING` | | `StopJob` |
  | `STOPPING`, diminta dimatikan paksa | | `StopJob` **dan** `KillJob` |
  | `RUNNING`, dasbor meminta jeda | `pausedJobId` bukan job ini | `PauseJob` |
  | `RUNNING`, jeda dari dasbor dibatalkan | `pausedJobId` = job ini, `pauseSource` = `dashboard` | `ResumeJob` |

  - **jobs.kill:** `KillJob` = hentikan SEKARANG, tanpa jeda berhenti rapi. Dikirim BERSAMA
    `StopJob`, jadi robot yang belum mengenal `KillJob` tetap berhenti rapi.
  - **jobs.pause:** `pausedJobId` = job yang sedang BENAR-BENAR ditahan robot (tidak ada
    medannya = tidak ada yang dijeda); `pauseSource` = `dashboard` (karena `PauseJob`) atau
    `local` (tombol Jeda di PC robot; nilai lain dianggap `local`). Dasbor menampilkan job itu
    **Dijeda**; job tetap `RUNNING` dan robot tetap `BUSY`. Jeda **lokal** tidak pernah
    dilanjutkan server — yang di depan PC itu yang memutuskan. Stop mengalahkan jeda: job
    `STOPPING` hanya mendapat `StopJob`. Lama jeda dicatat per job.
- **heartbeat.busyLocal (V14):** `busyLocal: true` = robot sedang menjalankan automasi lokal
  Open Assistant di PC attended (Play, atau jadwal lokal yang tidak disinkronkan), dengan
  `busyLocalName` (nama automasinya, opsional, ≤ 200) dan `busyLocalTrigger` (`manual` atau
  `local-schedule`, opsional). Selama denyut terakhir menyebutnya, `GET /api/jobs/next` menjawab
  `{"job": null}`, status robot `BUSY`, dan dasbor menampilkan **Sibuk (lokal)** beserta nama
  automasinya. Kirim di **setiap** denyut selama jalan lokal berlangsung; denyut tanpa
  `busyLocal` (atau `false`) = tidak sibuk lokal.
- Robot yang belum ada terdaftar otomatis, dengan akun yang dipakainya masuk sebagai
  pemiliknya (dipakai Start Job untuk "jalankan sebagai diri sendiri"). Robot yang diam lebih
  dari 45 detik tampil `DISCONNECTED`; job `RUNNING`-nya ditandai `FAULTED` sesudah 90 detik,
  dan job `STOPPING`-nya `STOPPED` — keduanya **kesimpulan** server, yang masih bisa
  digantikan laporan akhir robot itu.

### `GET /api/jobs/next?robot={robot}`

→ `200 {"job": null}` atau
```json
{ "job": { "id": "…", "processName": "Tagihan", "robotName": "Robot_Pras", "state": "RUNNING",
           "priority": "Normal", "inputJson": "{\"a\":1}", "createdAt": "…", "startedAt": "…",
           "folderId": "…", "packageName": "Tagihan", "packageVersion": "1.0.3",
           "entryPoint": "Main.xaml", "packageSha256": "9f2c…" } }
```

- **jobs.next.package:** paket, versi, titik masuk, dan folder langsung disebut — robot tidak
  perlu membaca daftar proses dan paket.
- Atomik (`FOR UPDATE SKIP LOCKED`). Job hanya diambil robot yang disebutnya, atau robot yang
  ditugaskan ke folder job itu. Urutan: prioritas, lalu umur.
- Sejak V9, job yang dibuat dari Start Job bisa meminta **mesin** dan **tipe runtime**
  (lihat 2.9). Robot hanya mengambil job untuk mesinnya sendiri (mesin dari denyutnya), dan
  job bertipe runtime hanya kalau mesinnya punya runtime tipe itu. Job tanpa keduanya —
  dari Studio, pemicu, API lama — diambil seperti sebelumnya.
- Robot yang denyut terakhirnya menyebut `busyLocal: true` (V14) tidak diberi job sampai
  denyutnya berhenti menyebutnya.

### `POST /api/jobs/{id}/state`

`{ "state": "SUCCESSFUL", "progress": 100, "info": "…", "outputJson": "{…}" }` → `200 {"ok": true}`

- `state`: `PENDING`, `RUNNING`, `SUCCESSFUL`, `FAULTED`, `STOPPING`, `STOPPED`.
- **jobs.state.guard:** `409 {"errorCode": "InvalidTransition", "state": "…"}` untuk RUNNING
  sesudah STOPPING, dan untuk laporan apa pun atas job yang sudah selesai — KECUALI
  kegagalannya kesimpulan server (robot sempat diam); itu boleh digantikan laporan robot.
  Laporan akhir yang ditolak tetap dicatat di log job.
- `409 {"errorCode": "AgentJob"}` untuk job yang dijalankan Robot Agent v2.

### `POST /api/jobs/local` — jalan lokal Open Assistant sebagai job (V39)

Untuk Play dan jadwal lokal di Open Assistant: jalannya didaftarkan sebagai job supaya tampil di
menu Jobs, lengkap dengan riwayatnya. Kemampuan **`jobs.local`**; Orchestrator tanpa kemampuan
itu = jalankan lokal seperti sebelumnya (tanpa job).

```json
{ "robot": "dina-PC01", "processName": "Tagihan", "folderId": "…",
  "localRunId": "3f2b8c1e-9d4a-4c7e-8a51-0b6e2f9c7d10", "trigger": "manual",
  "machineName": "PC-DINA", "packageVersion": "1.0.3" }
```

→ `201` (job baru) atau `200` (kiriman ulang dengan `localRunId` yang sama):

```json
{ "id": "…", "state": "RUNNING", "processName": "Tagihan", "folderId": "…",
  "source": "Assistant", "created": true }
```

- Wajib: `robot` (nama yang sama dengan di denyutnya) dan `processName`. Opsional:
  - `folderId` — folder proses (dari `GET /api/processes`). Wajib kalau nama prosesnya ada di
    beberapa folder; tanpa itu `409`.
  - `localRunId` — dibuat Open Assistant untuk satu jalan (mis. GUID), 1–64 karakter
    `A–Z a–z 0–9 . : _ -`. Kiriman ulang dengan nilai yang sama mendapat job yang sama
    (`created: false`), bukan job kedua. **Sangat disarankan** — jawaban bisa hilang di jaringan.
  - `trigger` — `manual` (Play, bawaan) atau `local-schedule`; menjadi kolom Sumber job:
    `Assistant` atau `AssistantSchedule`.
  - `machineName` — bawaannya mesin robot dari denyutnya.
  - `packageVersion` — versi yang benar-benar dijalankan; bawaannya versi proses saat ini.
    SHA-256 paket hanya dicatat kalau versinya sama dengan versi milik Orchestrator.
- Job-nya langsung `RUNNING` di robot itu (`startedAt` = saat didaftarkan), **tidak pernah**
  diberikan `jobs/next` ke robot mana pun, dan tampil di menu Jobs folder prosesnya.
- Sesudah itu ia job v1 biasa:
  - **Akhir:** `POST /api/jobs/{id}/state` dengan `SUCCESSFUL`, `FAULTED` (pesan galat di
    `info`; membuat peringatan "Pekerjaan gagal"), atau `STOPPED`.
  - **Log:** `POST /api/logs` dengan `jobId` ini. Tetap kirim `trigger` (`manual` /
    `local-schedule`): baris ber-`jobId` tanpa `trigger` tercatat `job` di saringan Pemicu.
  - **Hentikan / Matikan / Jeda / Lanjutkan dari dasbor** sampai sebagai `StopJob` / `KillJob` /
    `PauseJob` / `ResumeJob` di jawaban denyut, dengan `jobId` ini — Open Assistant memetakannya
    ke jalan lokal itu. Jeda di PC: `pausedJobId` = id ini, `pauseSource: "local"`.
  - Robot diam lebih dari 90 detik → job disimpulkan `FAULTED`; laporan asli robot sesudahnya
    menggantikan kesimpulan itu (`jobs.state.guard`).
- `busyLocal: true` tetap dikirim di **setiap** denyut selama jalan lokal (aturan V14 tidak
  berubah): itu yang membuat robot tidak diberi job lain.
- Galat:
  - `400` — `robot`/`processName` kosong, `trigger` bukan `manual`/`local-schedule`, `localRunId`
    tidak sah, `machineName`/`packageVersion` lebih dari 200 karakter.
  - `401` tanpa token; `403` akun tanpa `jobs.update`.
  - `404 {"errorCode": "RobotNotFound"}` — robot belum dikenal; kirim denyut lebih dulu.
  - `404 {"errorCode": "ProcessNotFound"}` — proses tidak ada di Orchestrator (paket lokal yang
    tidak pernah diterbitkan) atau tidak ada di folder yang disebut → **jalankan lokal tanpa job**,
    seperti sebelum V39.
  - `404` — `folderId` tidak ada atau tidak boleh dibuka akun itu.
- Gagal jaringan / `5xx`: jangan menunda automasinya. Boleh mencoba ulang dengan `localRunId`
  yang sama selama jalan itu masih berlangsung; kalau tetap gagal, jalan itu tetap lokal (log
  tanpa `jobId`).
- Izin `jobs.update`, sama dengan `jobs/next` dan `state`. Token Open Assistant yang masuk lewat
  dasbor memakai izin peran penggunanya.

### `GET /api/packages`, `GET /api/packages/{nama}/{versi}/content`

**packages.sha256:** daftar paket menyebut `sha256` (heksa kecil) isi paketnya.

**V17:** tiap versi juga menyebut `source` (`STUDIO` atau `MANUAL_UPLOAD`), `sourceFileName`, dan
`sourceFileSha256` (berkas yang diunggah; null untuk Terbitkan lewat JSON). `sha256` tetap sidik
**isi yang disimpan** — yang diunduh dan diperiksa robot; untuk .nupkg yang ditata ulang (lihat
Bagian 4) nilainya berbeda dengan `sourceFileSha256`. Isi selalu zip proyek dengan workflow di akarnya.

`DELETE /api/packages/{nama}/{versi}` (V17): versi yang disematkan proses, atau yang sedang dipegang
job robot (`ASSIGNED`…`STOPPING`, `UNRESPONSIVE`), ditolak `409 {"errorCode": "PACKAGE_IN_USE"}`
dengan nama prosesnya atau jumlah job-nya.

### `POST /api/packages` (Studio, Terbitkan)

`{ "name": "Tagihan", "version": "1.0.4", "description": "catatan rilis", "entryPoint": "Main.xaml",
"contentBase64": "…" }` → `200 {"ok": true, "name": …, "version": …, "sizeBytes": …}`

- **packages.versionConflict:** versi yang sudah ada **ditolak** `409 {"error": "Paket 'Tagihan' versi
  1.0.3 sudah ada. Naikkan versinya, lalu terbitkan lagi.", "errorCode": "PACKAGE_VERSION_EXISTS"}`
  — seperti UiPath: isi sebuah versi tidak berubah sesudah terbit, karena job dan sidik SHA-256-nya
  menunjuk versi itu. Sebelum ini versi yang sama ditimpa (izin `packages.update`). Versi yang
  lebih rendah tapi belum ada tetap diterima. Izinnya `packages.create`.
- `description` = keterangan **versi itu** (catatan rilis), tersimpan per versi. Deskripsi proses
  hanya diisi saat proses pertama kali dibuat dari paket itu, dan tidak berganti di terbit
  berikutnya.
- "Versi terbaru" di dasbor dibandingkan per angka (`1.0.10` > `1.0.9`); proses memakai versi
  yang **terakhir diterbitkan**.
- **packages.upload.binary (V15):** endpoint yang sama juga menerima `multipart/form-data`:
  bagian `file` berisi .zip/.nupkg apa adanya, medan lain sama dengan JSON (`name`, `version`,
  `description`, `entryPoint`, `environment`). Jawaban, 409, izin, dan SHA-256 sama dengan jalur
  JSON. Memori server kira-kira sebesar paketnya (JSON base64: sekitar 2,3×). Batas tetap 64 MB
  (`400 "Paket terlalu besar. Batasnya 64 MB."`); tanpa `file` → `400`. Jalur JSON base64
  tetap ada untuk Studio lama. Isinya disimpan **apa adanya**: kirim zip proyek seperti
  Terbitkan sekarang, bukan .nupkg — .nupkg mentah (isi di `lib/net45/`) tidak bisa dijalankan
  robot. .nupkg masuk lewat `POST /api/packages/upload` (Bagian 4, V17), yang menatanya ulang.
- **Nama dan versi (V17):** nama dengan `/`, `\` atau karakter kendali, atau lebih dari 200
  karakter → `400 PACKAGE_INVALID_NAME`; versi yang bukan angka bertitik (`1.0`…`1.0.3.7`, boleh
  `-beta`/`+build`) → `400 PACKAGE_INVALID_VERSION`. Studio selalu mengirim nama proyek dan
  versi x.y.z, jadi tidak terkena. Dua penerbitan versi yang sama bersamaan: yang kalah tetap
  `409 PACKAGE_VERSION_EXISTS` (dulu bisa 500).
- Sumber paket dari endpoint ini: `STUDIO`.

### `POST /api/logs` — pemicu baris (V14)

`{ "lines": [ { "level": "Info", "message": "Mulai menjalankan Rekap Harian", "robotName": "PC-01",
"trigger": "local-schedule" } ] }`

- **logs.trigger:** `trigger` per baris, opsional: `manual` (Play di Open Assistant) atau
  `local-schedule` (jadwal lokal); ejaan bebas (`Local_Schedule`) dibakukan, nilai lain
  diabaikan tanpa menggagalkan kiriman. Baris yang menyebut `jobId` otomatis `job` (yang dikirim
  robot tidak ditimpa).
- Dasbor: kolom dan saringan **Pemicu** di halaman Catatan (Job / Manual / Jadwal lokal), juga di
  ekspor CSV. `GET /api/logs?trigger=manual|local-schedule|job`; baris membawa `trigger`.

### Antrean — butir dipegang job (V15)

> Antrean **aktif lagi** sejak V25 (2 Des 2026). `/api/buckets/*` masih nonaktif (`404`).

`POST /api/queues/{q}/next` dan `POST /api/queues/items/{id}/result` — badannya tidak berubah.

- **queues.jobRelease:** butir yang diambil dengan **token Executor** (2.6) dicatat milik job itu.
  Kalau job-nya berakhir **FAULTED** atau **STOPPED** (laporan agent, agent hilang, lease habis)
  sementara butirnya masih IN_PROGRESS, butir itu **dilepas**: kembali `NEW` dengan `retries + 1`
  selama jatah `maxRetries` antreannya masih ada, selebihnya `ABANDONED`. Keterangannya "Job <id>
  berakhir <state> sebelum butir ini dilaporkan."; satu peringatan dan satu baris log WARN per job.
- Job **SUCCESSFUL** tidak melepas butirnya (bisa jadi sudah diproses; mengulang = memproses dua kali).
- **Penyapu:** butir yang IN_PROGRESS lebih dari 24 jam (`openorchestrator.queues.abandon-after`)
  menjadi `ABANDONED` — termasuk yang diambil dengan token pengguna/robot v1 (tidak tercatat
  job-nya) dan yang ditinggal job berhasil. Seperti UiPath.
- **Hasil hanya untuk butir yang sedang diproses:** `result` untuk butir yang tidak IN_PROGRESS →
  `409 QUEUE_ITEM_NOT_IN_PROGRESS` (sudah dilepas, ditinggalkan, atau dilaporkan dua kali). Dengan
  token Executor, butir yang dipegang job lain → `409 QUEUE_ITEM_HELD_BY_OTHER_JOB`. Tidak ada yang
  ditulis pada kedua penolakan itu.
- Butir `NEW` hasil pelepasan tetap dihitung "menunggu" untuk penolakan kembar; sesudah
  `ABANDONED`, referensinya boleh ditambahkan lagi.

`DELETE /api/queues/items/{id}` (activity Delete Queue Items, Des 2026)

| Token | Yang boleh dihapus |
|---|---|
| Executor, Open Assistant | hanya butir `NEW`, hanya di antrean folder tempat robotnya ditugaskan (executor: ditambah folder job-nya). Izinnya `queues.update` |
| Pengguna | status apa pun, dengan izin `queues.delete` (tidak berubah) |

Penolakan untuk robot:
- butir yang tidak `NEW`: `409 {"errorCode": "QUEUE_ITEM_NOT_NEW", "state": "IN_PROGRESS"}`, dan butirnya
  tidak dihapus;
- butir yang tidak ada, atau di antrean folder lain: `404`.

### Endpoint lain

| Endpoint | Dipakai oleh |
|---|---|
| `POST /api/logs` | Open Assistant, agent v1 |
| `POST /api/packages`, `GET /api/processes`, `POST /api/jobs` | Studio (Terbitkan, Start Job) |
| `GET /api/jobs/{id}`, `GET /api/jobs?state=` | Activity Start Job, rekonsiliasi agent v1 |
| `GET /api/assets/{nama}/value?folderId=`, `GET /api/credentials/{nama}/value?folderId=` | Activity Get Asset / Credential; `folderId` opsional (V30) |
| `POST /api/queues/{q}/items`, `…/next`, `POST /api/queues/items/{id}/result`, `DELETE /api/queues/items/{id}` | Activity antrean |

### Izin akun robot v1

Peran bawaan **Robot**: `robots.update`, `jobs.read`, `jobs.create`, `jobs.update`,
`logs.create`, `assets.read`, `queues.read`, `queues.update`, `buckets.read`,
`buckets.update`, dan sejak V8 juga `processes.read` + `packages.read`.

---

# Bagian 2 — v2 (Robot Agent unattended)

## 2.1 Gambaran

```
Admin (dasbor)                          Robot Agent (layanan Windows, LocalSystem)
  │ Tenant › Robots › Machines:
  │   buat mesin + machine key ────────► dipasang sekali saat instalasi
  │ Tenant › Robots: robot unattended      (DPAPI LocalMachine, %ProgramData%\JakForge\)
  │   = mesin + akun Windows
  ▼                                        │
Open Orchestrator ◄──── login (machine key) ┤
                  ◄──── heartbeat 15 s / 5 s ┤ ──► StopJob / KillJob, settingsVersion
                  ◄──── klaim job per robot  ┤ ──► job + paket + lease + executorToken
                  ◄──── akun Windows (per job)┤    (hanya selama penyiapan)
                  ◄──── laporan state (seq, idempoten, dari outbox)
                  ◄──── log (seq), screenshot
                                           ▼
                                  Sesi Windows → Executor (1 per job) ──► activities pakai executorToken
```

Orchestrator memutuskan *apa* dan *kapan*; agent memutuskan *bagaimana*.

## 2.2 Identitas

### Mesin dan machine key

- Dasbor: **Tenant › Robots › Machines** → *Tambah mesin*, lalu ikon kunci → *Buat machine key*.
  Kunci ditampilkan **sekali**: `oo_mk_` + 43 karakter (256 bit acak, base64url).
- Orchestrator hanya menyimpan **hash SHA-256**-nya. Kunci baru langsung membatalkan kunci lama
  — termasuk token agent yang dibuat dengan kunci lama (`401 MachineKeyRevoked` pada permintaan
  berikutnya, bukan menunggu tokennya kedaluwarsa). *Cabut machine key* ada di dialog *Ubah mesin*.
- Setelan mesin: **slot** (job bersamaan, 1–50) dan **lease penyiapan** (30–3600 detik, bawaan
  180). Slot yang berlaku = min(slot, `maxInteractiveSessions` yang dilaporkan agent).
- Izin dasbor: `machines.update` (baru) untuk kunci, slot, dan lease.

### Robot unattended

Dasbor: **Tenant › Robots** → *Tambah robot* / ikon ubah (izin `robots.create` — bukan
`robots.update`, karena itu izin denyut yang dipegang akun robot).

| Medan | Keterangan |
|---|---|
| Mesin | Robot dilayani agent mesin itu. Robot `Attended` tidak pernah diikat ke mesin |
| Akun Windows | `DOMAIN\user`, atau `.\user` untuk akun lokal |
| Sandi Windows | **Hanya bisa ditulis**, disimpan tersandi (SecretBox). Kosong saat mengubah = tetap |
| Sandi disimpan di mesin robot | W5: Orchestrator hanya menyimpan nama akun; agent memakai sandi lokalnya |
| Sesudah job selesai | `Logoff` (bawaan) atau `KeepLoggedIn` |
| Resolusi layar (V13) | Lebar × Tinggi: dua-duanya 0 (bawaan agent, 1024x768) atau dua-duanya 200..8192; kedalaman warna 0 (bawaan), 15, 16, 24, 32. Pada ubah, yang tidak dikirim tetap; pasangannya diperiksa sesudah digabung (`400` kalau tidak sah). Hanya untuk sesi yang dibuat agent |

Mengubah robot atau mesin menaikkan `settingsVersion` mesin lama dan mesin baru.

### `POST /api/agent/login` (tanpa token)

```json
{ "machineKey": "oo_mk_…", "machineName": "VM-ROBOT-01", "agentVersion": "1.0.0",
  "os": "Windows 11 Pro 25H2", "maxInteractiveSessions": 1, "maxBackgroundJobs": 8 }
```

→ `200` (`Cache-Control: no-store`)
```json
{
  "token": "eyJ…", "expiresAt": "…",
  "machine": { "id": "…", "name": "VM-ROBOT-01", "slots": 1, "maxBackgroundJobs": 8, "leaseSeconds": 180 },
  "robots": [ { "id": "…", "name": "Robot_A", "windowsUsername": ".\\robot",
                "sessionPolicy": "Logoff", "windowsPasswordLocal": false,
                "resolutionWidth": 1920, "resolutionHeight": 1080, "resolutionDepth": 32,
                "backgroundSessionMode": "UserSession" } ],
  "settings": { "heartbeatSeconds": 15, "heartbeatBusySeconds": 5, "leaseSeconds": 180,
                "minAgentVersion": "1.0.0", "settingsVersion": 3, "maxLogLinesPerRequest": 500,
                "maxAttachmentBytes": 2097152, "maxAttachmentsPerJob": 5, "maxOutputBytes": 1048576 }
}
```

| Jawaban | Arti |
|---|---|
| `401 InvalidMachineKey` | Kunci salah, dicabut, atau tidak pernah ada. Jangan diulang cepat — jeda 5 menit |
| `426 AgentTooOld` + `minAgentVersion` | Versi agent di bawah minimum (`OPENORCHESTRATOR_AGENT_MIN_VERSION`) |
| `400 AgentVersionMissing` | `agentVersion` tidak dikirim |

**robots.resolution (V13):** `resolutionWidth`, `resolutionHeight`, `resolutionDepth` selalu ada
(0 = bawaan). Mengubahnya di dasbor menaikkan `settingsVersion` mesin, jadi agent login ulang dan
memakai nilai baru pada job berikutnya.

Token berlaku **1 jam**, hanya di `/api/agent/**` dan untuk unduh paket job-nya. Kalau
`machineName` berbeda dari nama mesin dan dari komputer terakhir, dasbor mendapat peringatan
"Machine key dipakai dari komputer lain".

## 2.3 Heartbeat — `POST /api/agent/heartbeat`

Satu per agent. Jeda `heartbeatSeconds` saat idle, `heartbeatBusySeconds` selama ada job.

```json
{
  "agentVersion": "1.0.0",
  "machine": { "cpuPercent": 12.5, "memoryUsedMb": 5120, "memoryTotalMb": 16384 },
  "maxInteractiveSessions": 1,
  "robots": [ {
    "robotId": "…",
    "state": "Busy",
    "session": { "id": 3, "state": "Active", "windowsUser": "VM\\robot", "ready": true },
    "reason": { "code": "SessionLocked", "text": "Sesi terkunci" },
    "executor": { "state": "Running", "pid": 8124 },
    "activeJobIds": ["…"],
    "pausedJobs": [ { "jobId": "…", "source": "dashboard" } ]
  } ]
}
```

| Medan | Arti |
|---|---|
| `state` | `Idle`, `Busy`, `Error` (agent tidak bisa melayani robot ini) |
| `session.ready` | **W6.** Menurut agent: bisakah job dijalankan sekarang. Sesi terkunci tetap `Active` bagi WTS, jadi siap-tidaknya ditentukan agent. `false` = klaim tidak diberi job |
| `reason` | Kode + teks singkat, tampil di dasbor (mis. `SessionLocked`, `NoSession`, `LogonFailed`, `RemoteDesktopDisabled`) |
| `activeJobIds` | **W1.** Job yang belum selesai DILAPORKAN: masih berjalan **atau** laporan akhirnya masih di outbox. `runningJobIds` diterima dengan arti sama. Tanpa medan ini, rekonsiliasi tidak dijalankan |
| `pausedJobs` | *(V9, opsional)* Job robot ini yang sedang BENAR-BENAR ditahan, dengan `source` `dashboard` (karena `PauseJob`) atau `local` (dijeda di PC robot). Daftar kosong = tidak ada yang ditahan. Agent yang belum mendukung jeda tidak mengirim medan ini — ketiadaannya tidak dibaca sebagai "semua sudah dilanjutkan" |
| `busyLocal`, `busyLocalName`, `busyLocalTrigger` | *(V14, opsional)* Robot attended sedang menjalankan automasi lokal Open Assistant (Play atau jadwal lokal): nama automasinya dan pemicunya (`manual` atau `local-schedule`). Selama itu klaim robot ini `204`, statusnya `Busy`, dan dasbor menampilkan **Sibuk (lokal)**. Tidak dikirim = tidak sibuk lokal |

→ `200`
```json
{ "serverTime": "…",
  "commands": [ { "type": "StopJob", "jobId": "…", "graceSeconds": 30 },
                { "type": "KillJob", "jobId": "…" } ],
  "settingsVersion": 3, "heartbeatSeconds": 15, "heartbeatBusySeconds": 5 }
```

Aturan:

- Denyut juga dihitung sebagai denyut setiap robot yang dilaporkan (status Online/Offline).
  Robot yang bukan milik mesin ini dilewati tanpa galat.
- **Perpanjangan lease (W4):** job yang disebut di `activeJobIds` dan belum RUNNING
  lease-nya diperpanjang, sejak ASSIGNED.
- **Rekonsiliasi (W1):** job robot itu yang dipegang menurut Orchestrator tapi tidak disebut →
  `FAULTED AgentRestarted` (atau `STOPPED` kalau sudah diminta berhenti), sebagai kesimpulan.
  Job yang diambil kurang dari **30 detik** lalu dilewati — denyut yang berangkat sebelum
  klaimnya selesai memang belum menyebutnya.
- Job yang disebut padahal sudah selesai di Orchestrator (mis. sudah diulang di robot lain) →
  `StopJob`: dua eksekusi dari pekerjaan yang sama tidak boleh berlanjut.
- **Perintah diturunkan dari keadaan job:** selama job `STOPPING`, `StopJob` dikirim di setiap
  denyut; sesudah `graceSeconds` lewat, `KillJob` (agent mematikan seluruh pohon proses job itu).
  Job yang diminta **Matikan** dari dasbor langsung mendapat `KillJob`, tanpa menunggu
  `graceSeconds`. Tidak perlu ack; perintah yang sama berulang = satu perintah.
- **Jeda (V9):** job `RUNNING` yang diminta dijeda mendapat `PauseJob` sampai agent
  menyebutnya di `pausedJobs`; jeda dari dasbor yang dibatalkan mendapat `ResumeJob` selama
  agent masih menyebutnya dengan `source: "dashboard"`. Jeda `local` tidak pernah dilanjutkan
  server. Job tetap `RUNNING`, robot tetap `Busy`, dan waktu dijeda **tidak** dihitung jaring
  pengaman batas waktu. Agent yang belum mendukung jeda mengabaikan `PauseJob`/`ResumeJob`
  (jenis perintah tak dikenal), dan dasbor menampilkan "menunggu robot menjeda".
- `settingsVersion` berubah → agent login ulang untuk mengambil setelan (robot, slot, lease).

## 2.4 Job

### State

```
PENDING ──klaim──► ASSIGNED ──► PREPARING_SESSION ──► RUNNING ──► SUCCESSFUL / FAULTED / STOPPED
RUNNING/ASSIGNED/PREPARING_SESSION/UNRESPONSIVE ──Stop──► STOPPING ──► STOPPED (atau selesai lebih dulu)
RUNNING/STOPPING ──diam 60 s──► UNRESPONSIVE ──disebut lagi──► RUNNING (STOPPING kalau sempat distop)
                                     └──5 menit──► FAULTED AgentLost (STOPPED kalau sempat distop)
ASSIGNED/PREPARING_SESSION ──lease habis──► FAULTED LeaseExpired
PENDING ──batas waktu menunggu habis (V40)──► FAULTED PendingTimeout
```

`SUCCESSFUL`, `FAULTED`, `STOPPED` = akhir. Kegagalan yang **disimpulkan** Orchestrator
(`AgentRestarted`, `AgentLost`, `LeaseExpired`) ditandai `failureInferred` dan bisa digantikan
laporan asli agent (W2), selama belum ada percobaan ulang. Klien v1 tidak pernah melihat state
baru.

### `POST /api/agent/jobs/claim` — `{ "robotId": "…" }`

Sejak V31 boleh ditambah `acceptForeground` dan `acceptBackground` (bawaan `true`); lihat
"Proses background" di Bagian 4.

→ `204` kalau tidak ada job, atau `200`:
```json
{ "job": {
    "id": "…", "attempt": 1, "processName": "Tagihan", "folderId": "…", "priority": "Normal",
    "runtimeType": "Production", "isBackground": false,
    "package": { "name": "Tagihan", "version": "1.0.3", "sha256": "9f2c…", "sizeBytes": 48213,
                 "url": "/api/packages/Tagihan/1.0.3/content" },
    "entryPoint": "Main.xaml", "inputJson": "{\"bulan\":\"09\"}",
    "leaseExpiresAt": "…", "timeoutSeconds": 3600, "stopGraceSeconds": 30,
    "sessionPolicy": "Logoff", "windowsPasswordLocal": false, "executorToken": "eyJ…" } }
```

`204` juga kalau: robot sedang memegang job lain (satu robot = satu akun Windows = satu job),
`session.ready` terakhir `false`, `state` `Error`, robot ditandai **Perlu perhatian**
(`LogonFailed`, sampai sandi atau `backgroundSessionMode`-nya diganti), atau slot mesin penuh — per tipe runtime, lihat
2.9. Job background (V31) hanya terkena `Error`, **Perlu perhatian**, dan batasnya sendiri. Alasannya terlihat di dasbor. `403 NotYourRobot` kalau robot bukan milik mesin ini.

`runtimeType` (V9) = tipe runtime yang dipakai job ini di mesin ini; informasi saja, agent
tidak perlu berbuat apa-apa dengannya.

`sessionPolicy` = kebijakan sesi yang **berlaku** untuk job ini, selalu `Logoff` atau
`KeepLoggedIn`. Sejak V23 urutannya: pilihan Start Job atau pemicu, lalu bawaan robot, lalu
`Logoff`. Lihat "Kebijakan sesi per pemicu dan per Start Job" di Bagian 4.

Percobaan ulang yang baru dibuat tidak diambil robot yang baru gagal selama **60 detik** —
robot lain didahulukan; sesudah itu siapa pun boleh.

### `POST /api/agent/jobs/{id}/state`

```json
{ "seq": 3, "state": "RUNNING", "progress": 10, "info": "Workflow dimulai.",
  "context": { "sessionId": 3, "windowsUser": "VM\\robot", "executorPid": 8124 } }
```
Laporan akhir: `{ "seq": 9, "state": "FAULTED", "errorCode": "WorkflowFailed", "info": "…",
"outputJson": {…} }` → `200 {"state": "FAULTED", "stopRequested": false}`.

- `state`: `PREPARING_SESSION`, `RUNNING`, `SUCCESSFUL`, `FAULTED`, `STOPPED`.
- **Idempoten:** `seq` naik per job mulai 1. `seq` yang **sama atau lebih kecil** dari yang sudah
  diterima → `200` tanpa efek.
- Laporan akhir diterima dari keadaan mana pun yang belum selesai (laporan RUNNING bisa hilang).
  Laporan antara hanya boleh maju; selama `STOPPING`, laporan antara diterima tapi keadaan
  tetap `STOPPING` dan jawabannya `stopRequested: true`.
- `409 InvalidTransition` + `state` untuk yang tidak sah — agent membuangnya dari outbox.
  Laporan akhir yang terlambat (job sudah selesai dan sudah diulang) tetap **dicatat di log job**.
- `errorCode` disimpan untuk `FAULTED` dan `STOPPED` (mis. `AgentShutdown`).
- `outputJson` (untai atau objek) hanya bersama laporan akhir, maks **1 MB**; yang lebih besar
  dibuang dengan catatan di log, laporannya tetap diterima.
- Sesudah laporan akhir robot langsung **Idle** di server, tanpa menunggu denyut.
- `403 NotYourJob` kalau job bukan milik robot di mesin ini.

### Kode kegagalan

| Kode | Arti | Diulang otomatis |
|---|---|---|
| `SessionPreparationFailed` | Sesi Windows tidak bisa disiapkan | Ya* |
| `LogonFailed` | Login Windows ditolak — robot ditandai **Perlu perhatian** | Tidak |
| `ExecutorStartFailed` | Executor tidak mau menyala | Ya* |
| `ExecutorCrashed` | Executor mati | Ya* |
| `PackageNotFound` | Paket/versi tidak ada | Tidak |
| `PackageDownloadFailed` | Unduhan gagal | Ya* |
| `PackageIntegrityFailed` | Hash tidak cocok | Ya* |
| `WorkflowLoadFailed` | XAML rusak / tipe tidak dikenal | Tidak |
| `WorkflowFailed` | Workflow melempar kesalahan | Tidak |
| `Timeout` | Melewati `timeoutSeconds` | Tidak |
| `AgentShutdown` | Layanan dihentikan saat job berjalan (dengan `STOPPED`) | Tidak |
| `AgentRestarted` | *(Orchestrator)* Agent tidak lagi menyebut job ini | Ya* |
| `AgentLost` | *(Orchestrator)* Tidak ada kabar 5 menit | Ya* |
| `LeaseExpired` | *(Orchestrator)* Tidak ada kabar selama penyiapan | Ya* |
| `PendingTimeout` | *(Orchestrator, V40)* Tidak diambil robot sebelum batas waktu menunggunya habis | Tidak |

\* **W3:** hanya kalau job **belum pernah RUNNING** — workflow yang sudah berjalan bisa saja
sudah mengirim email atau mengisi data. Jumlah per proses (`maxRetries`, bawaan 1, maks 2, 0 =
mati). Percobaan ulang = job baru dengan `attempt + 1` dan `retryOf`; job lama tetap `FAULTED`.
Robot sasarannya sama dengan permintaan ASLI.

### Stop, kill, batas waktu

1. Dasbor → Hentikan: job `STOPPING`; denyut membawa `StopJob` (Cancel → Terminate di agent).
2. Sesudah `stopGraceSeconds` (setelan proses, bawaan 30): `KillJob`.
3. Dasbor → Matikan (V9): job `STOPPING` dengan permintaan mati paksa; denyut langsung membawa
   `KillJob`.
4. Batas waktu (`timeoutSeconds`, setelan proses) dijalankan **agent** → lapor `FAULTED Timeout`.
   Jaring pengaman: job RUNNING melewati batas + jeda berhenti + 5 menit — tidak termasuk
   waktu dijeda — diminta berhenti Orchestrator.

## 2.5 Akun Windows — `POST /api/agent/jobs/{id}/windows-credential`

→ `200 {"username": "…", "password": "…"}` (`Cache-Control: no-store`), hanya selama job
`ASSIGNED` atau `PREPARING_SESSION`. Setiap pengambilan dicatat di jejak audit (tanpa sandinya).

| Galat | Arti |
|---|---|
| `403 CredentialNotAvailable` | Job sudah lewat penyiapan |
| `409 PasswordStoredLocally` | W5: sandi robot ini disimpan di mesin robot |
| `409 NoWindowsAccount` / `NoWindowsPassword` | Belum diisi, atau `signing.key` Orchestrator berbeda |

HTTPS adalah tanggung jawab penyebaran (`DEPLOY.md`); agent menolak mengambil sandi lewat
`http://` ke mesin lain kecuali setelan lab dinyalakan.

## 2.6 Token executor

Diberikan di jawaban klaim; diteruskan agent ke Executor (berkas ber-ACL atau pipa, **bukan**
argumen atau variabel lingkungan). Dipakai activities untuk endpoint v1 atas nama robotnya:

- izin: `assets.read`, `queues.read`, `queues.update`, `buckets.read`, `buckets.update`,
  `jobs.read`, `jobs.create`, `processes.read`, `logs.create` — tidak lebih. Menghapus butir antrean
  cukup `queues.update`, hanya untuk butir `NEW` (Bagian 1, "Antrean");
- folder: folder tempat robotnya ditugaskan, ditambah folder job-nya;
- **berhenti berlaku begitu job selesai** (`401 ExecutorTokenExpired`, paling lambat 5 detik);
- butir antrean yang diambilnya tercatat milik job itu dan dilepas kalau job berakhir FAULTED/STOPPED
  (V15, Bagian 1 "Antrean"). Laporan hasil dalam 5 detik terakhir itu ditolak `409` kalau butirnya
  sudah dilepas.

## 2.7 Log dan lampiran

### `POST /api/agent/logs`

```json
{ "lines": [ { "jobId": "…", "robotId": "…", "seq": 41, "level": "INFO",
               "source": "Executor/Click", "sessionId": 3, "message": "Klik 'Simpan'.",
               "loggedAt": "2026-09-29T15:16:11+07:00" } ] }
```
→ `200 {"ok": true, "written": 40, "skipped": 1}`

- `(jobId, seq)` yang sudah ada dilewati (kiriman ulang). Baris robot/job mesin lain, `DEBUG`,
  dan `TRACE` dilewati. Maks **500 baris** (`413` kalau lebih), 8 KB per pesan.
- JWT dan machine key di pesan **disensor** Orchestrator — jaring pengaman, bukan izin.
- Opsional `fields` (V22, kemampuan `logs.fields`): objek datar nama → teks dari Add/Remove Log Fields.
  Disimpan per baris, tampil dan bisa disaring di halaman Catatan, dan ikut ekspor CSV. Lihat
  "Field log dari robot" di Bagian 4.

### `POST /api/agent/jobs/{id}/attachments`

`multipart/form-data`: `file` (PNG/JPEG, dikenali dari isinya), `kind` (bawaan `Screenshot`).
Maks **2 MB** per berkas, **5** per job (`413`). Tampil di rincian job di dasbor.

## 2.8 Waktu dan batas

| Nilai | Bawaan | Setelan |
|---|---|---|
| Denyut idle / sibuk | 15 s / 5 s | `openorchestrator.agent.heartbeat-seconds`, `heartbeat-busy-seconds` |
| Offline, job → UNRESPONSIVE | 60 s | `agent.offline-after` |
| UNRESPONSIVE → AgentLost | 5 menit | `agent.lost-after` |
| Tenggang rekonsiliasi | 30 s | `agent.reconcile-grace` |
| Lease penyiapan | 180 s | per mesin (dasbor) |
| Jeda stop / batas waktu / percobaan ulang | 30 s / – / 1 | per proses (dasbor) |
| Jendela hindar percobaan ulang | 60 s | `agent.retry-avoid-window` |
| Token agent | 1 jam | `agent.token-ttl` |
| Versi agent minimal | 1.0.0 | `OPENORCHESTRATOR_AGENT_MIN_VERSION` |

## 2.9 Tipe runtime dan sasaran job (V9)

Berlaku untuk v1 dan v2; agent tidak perlu mengirim apa pun yang baru.

- **Tipe runtime** — katalog tetap: `Production`, `Testing`, `Development`. Setiap mesin punya
  jumlah runtime per tipe (dasbor: Tenant › Robot › Mesin). Jumlah semuanya = `slots` mesin di
  jawaban login agent, maknanya tidak berubah. Mesin yang sudah ada sebelum V9, dan mesin baru
  tanpa setelan, punya runtime `Production` sebanyak slotnya.
- **Start Job** di dasbor meminta satu tipe runtime, dan boleh juga meminta satu **robot**
  (Akun) dan satu **mesin**. Server menolak kombinasi yang tidak dimiliki folder itu.
- **Klaim:** robot hanya mengambil job yang (a) tidak meminta mesin atau meminta mesinnya
  sendiri, dan (b) tidak meminta tipe runtime atau meminta tipe yang dimiliki mesinnya — v2:
  yang masih punya tempat kosong untuk tipe itu. Job tanpa tipe mendapat tipe pertama mesinnya
  yang masih kosong (urutan katalog), dan tipe itu yang dicatat di job.
- Job dari Studio, pemicu, dan API lama tidak meminta tipe maupun mesin: perilakunya sama
  dengan sebelum V9.
- **Sejak V12** ada syarat ketiga: (c) mesin robot itu **terdaftar di folder job** dan
  keadaannya `Active` — lihat Bagian 6.

## 2.10 Jadwal — `GET /api/agent/triggers` (V11)

Usulan tim robot (PR #3, `USULAN-AGENT-TRIGGERS.md`): halaman Jadwal Open Assistant yang
tersambung dengan machine key. Hanya membaca; mengubah pemicu tetap lewat dasbor.
Kemampuan `agent.triggers` di `/api/health`.

```json
{ "triggers": [
    { "id": "…", "name": "Tagihan harian", "folderId": "…", "folderName": "Shared",
      "processName": "Tagihan", "robotId": "…", "robotName": "Robot_A",
      "type": "Cron", "cron": "0 8 * * 1-5", "intervalMinutes": 60, "timezone": "Asia/Jakarta",
      "priority": "Normal", "enabled": true,
      "nextRunAt": "2026-10-02T01:00:00.000000Z", "lastRunAt": null,
      "calendarId": "…", "calendarName": "Libur Nasional 2026",
      "nonWorkingDays": ["2026-12-24", "2026-12-25", "2026-12-26"] } ] }
```

- **Cakupan:** pemicu yang menargetkan salah satu robot mesin ini (`robotId` sama dengan
  `robots[].id` di jawaban login), ATAU yang tidak menargetkan robot tertentu (`robotId` dan
  `robotName` null) dan foldernya — folder prosesnya — adalah folder salah satu robot mesin
  ini. Pemicu untuk robot lain tidak ikut walau prosesnya di folder yang sama. Penyewa lain
  tidak pernah. **Sejak V12** keduanya hanya kalau mesin ini terdaftar di folder pemicunya —
  di folder lain job-nya tidak akan diambil mesin ini.
- Pemicu yang **dimatikan** ikut, dengan `enabled: false`. Urutannya: yang aktif dulu, lalu
  menurut `nextRunAt`.
- `type`: `Time` (berkala tiap `intervalMinutes`) atau `Cron` — `cron` **lima ruas**: menit jam
  tanggal bulan hari (`0 8 * * 1-5` = hari kerja pukul 08:00), bukan enam ruas seperti contoh
  di usulan.
- `nextRunAt` dihitung **server**, di zona waktu pemicunya (`timezone`, bawaan `UTC`), dan
  ditulis dalam UTC seperti waktu lain. Agent tidak perlu menghitung cron sendiri.
- **Kalender hari non-kerja (V16, `triggers.calendar`):** `calendarId`/`calendarName` = kalender
  pemicu, `null` kalau tanpa kalender. `nonWorkingDays` = tanggalnya (`YYYY-MM-DD`, terurut) dari
  **kemarin sampai 400 hari ke depan** (UTC); `[]` kalau tanpa kalender — medannya selalu ada.
  Tanggal dibaca **di zona waktu pemicu** (`timezone`), bukan zona mesin. `nextRunAt` sudah
  melompati tanggal-tanggal itu; daftarnya hanya untuk ditampilkan.
- Tidak ada → `200 {"triggers": []}`. `401` = token kedaluwarsa atau kunci diganti (login
  ulang); token selain agent → `403`.
- Beban: baca saat halaman Jadwal dibuka, paling sering tiap 60 detik. `triggersVersion` di
  denyut belum ada.

Jawaban pertanyaan di PR #3: (1) pemicu boleh menargetkan satu robot ATAU tidak (robot mana
pun yang ditugaskan ke foldernya) — cakupan di atas mengikuti keduanya; (2) zona waktu **per
pemicu**; (3) `nextRunAt` dihitung server.

---

# Bagian 3 — Status

Sudah ada di Orchestrator:

- v1: `contract`/`capabilities`, `jobs.next.package`, `packages.sha256`, `heartbeat.commands`,
  `jobs.state.guard`, `jobs.pause`, `jobs.kill`, izin peran Robot.
- v2: semua endpoint `/api/agent/*`, machine key, rekonsiliasi, lease, UNRESPONSIVE/AgentLost,
  percobaan ulang, stop/kill, jeda (`pausedJobs`, PauseJob/ResumeJob), akun Windows per job,
  token executor, log, lampiran.
- Tipe runtime mesin dan sasaran job (2.9).
- V13–V14: resolusi layar robot unattended (2.2), sibuk lokal di denyut v1/v2, pemicu baris
  catatan, versi paket yang sama ditolak `409`, dan `/assistant/connect` di alamat API dialihkan
  ke dasbor.
- Jeda/lanjut v2 di sisi robot **lulus uji VM** Windows Server pada 4 Okt (Studio
  `docs/rencana-klien-v2-fase3f.md`, Fase 3h).
- V12: mesin per folder (Bagian 6): tab **Mesin** di Setelan folder (tambah satu atau
  beberapa, lihat, hapus dari folder), keadaan mesin Active/Maintenance/Disabled, Start Job
  hanya menawarkan mesin folder prosesnya beserta statusnya.
- V11: jadwal untuk agent (2.10) dan Open Assistant masuk lewat dasbor (Bagian 5): halaman
  `/assistant/connect`, kode + PKCE, token yang bisa dicabut, daftar "Open Assistant
  tersambung" di menu profil. Halaman Machines menandai agent online tanpa robot dan nama
  komputer agent yang berbeda dari nama mesin.
- Dasbor: Machines (kunci, runtime per tipe, lease, status agent), Robots (mesin, akun Windows,
  kebijakan sesi, status sesi dan alasan, job yang sedang dipegang), Jobs (state baru, kode
  galat, percobaan, konteks eksekusi, rekaman; menu Hentikan/Matikan/Jeda/Lanjutkan/Jalankan
  Ulang/log), Start Job (tipe runtime, akun, mesin, jumlah jalan, prioritas), setelan proses
  (batas waktu, jeda stop, ulang, prioritas bawaan).

Diuji: 268 uji unit; uji ujung-ke-ujung 83 (agent) + 103 (Start Job, aksi job, jeda, runtime)
+ 108 (jadwal agent, masuk lewat dasbor) + 120 (mesin per folder) + 55 (V13–V14) pemeriksaan
melawan PostgreSQL, ditambah migrasi salinan data asli V11→V14; regresi v1 253 panggilan (hanya
tambahan medan dan perubahan yang disengaja). Klien v2 tim robot sudah diuji
melawan Orchestrator ini di VM (Windows 11 Pro dan Windows Server 2022) — lihat
`UJI-ROBOT-UNATTENDED-VMWARE.md`.

Belum:

1. Masuk lewat dasbor belum diuji dengan Open Assistant sungguhan (sisi robot sudah di Studio
   `main` sejak 4 Okt).
2. Beberapa robot per mesin baru bisa diuji di Windows Server + RDS.
3. Mesin per folder (V12), resolusi sesi, dan sibuk lokal (V13–V14) belum diuji dengan robot
   sungguhan di VM — baru dengan agent dan robot v1 tiruan melawan PostgreSQL.
4. Tidak ada pembatasan laju untuk `/api/agent/login` (kunci 256 bit tidak bisa ditebak, tapi
   percobaan berulang tetap memakai sumber daya).

---

# Bagian 4 — Catatan integrasi untuk sisi robot (V9)

Untuk tim Studio/robot. Dibaca dari kode Studio `main` (`f5e075b`) dan cabang Open Assistant
`claude/interesting-sanderson-e62fa8-zvdgmb` (`a43c4f3`) per 30 Sep 2026.

## Yang WAJIB diubah: tidak ada

Semua perubahan V9 menambah. Robot, Open Assistant, dan Studio yang sekarang tetap bekerja tanpa
diubah. Yang perlu diketahui karena perilakunya berubah:

- **Prioritas di Start Job (activity Studio dan `POST /api/jobs`)** hanya `Low`, `Normal`,
  `High`, atau `Inherited`, tanpa membedakan huruf besar. Nilai lain sekarang ditolak `400`
  ("Prioritas tidak dikenal: …"); dulu diterima diam-diam lalu diurutkan seperti `Low`.
  Tanpa prioritas = `Inherited` = prioritas bawaan proses (Normal selama belum diubah).
- **Job yang meminta mesin** (dari Start Job dasbor) hanya diambil robot yang `machineName`
  denyutnya sama persis dengan nama mesin itu. Open Assistant dan agent mengirim
  `Environment.MachineName`, jadi sudah cocok. Job dari Studio dan pemicu tidak meminta mesin
  maupun tipe runtime — tidak berubah.
- **Job v1 `STOPPING` yang robotnya diam 90 detik** kini menjadi `STOPPED` (kesimpulan server);
  laporan akhir robot yang terlambat tetap diterima.
- **Akun yang dipakai robot v1 untuk denyut** dicatat sekali sebagai pemilik robotnya. Dasbor
  memakainya untuk "jalankan sebagai diri sendiri" di Start Job.

## Yang disarankan, per komponen

**Open Assistant (cabang di atas).** Denyutnya (`pausedJobId`, `pauseSource`, 5 detik selama sibuk)
dan penanganan `StopJob`/`PauseJob`/`ResumeJob` sudah persis sesuai server. Dua hal:

1. `KillJob` belum ditangani (diabaikan — sesuai kontrak, tidak rusak). Server mengirimnya
   BERSAMA `StopJob` saat orang memilih **Matikan** di dasbor. Saran: saat `KillJob` datang,
   hentikan paksa seketika, tanpa menunggu 30 detik jeda `LocalExecution`.
2. **Lanjutkan di PC robot untuk jeda dari dasbor.** Selama permintaan jeda dari dasbor masih
   berlaku, server terus mengirim `PauseJob` (tabel di usulan), jadi job yang dilanjutkan di
   PC akan dijeda lagi dalam ±5 detik. Saran: matikan tombol Lanjutkan Open Assistant selama
   `pauseSource = dashboard`, dengan keterangan "Dijeda dari dasbor". Kalau yang diinginkan
   justru Lanjutkan lokal membatalkan permintaan dasbor, kabari kami — server perlu tanda
   baru untuk itu.

**Robot Agent mode v1 (`JakForge.Robot.Core`).** `RobotAgent` hanya bertindak atas `StopJob`
dan mengabaikan jenis lain — benar menurut kontrak. Untuk mendukung aksi dasbor yang baru:

- `KillJob` → jalur paksa `JobRunner`, bukan berhenti rapi.
- `PauseJob`/`ResumeJob` → tahan runtime sebelum activity berikutnya (mekanisme yang sama
  dengan perintah debug `pause` di cabang Open Assistant), lalu sebut `pausedJobId` +
  `pauseSource` di denyut.
- Tambahkan `jobs.pause` dan `jobs.kill` ke `OrchestratorCapabilities`.

**Robot Agent v2 (`/api/agent`),** kalau sudah pindah: `pausedJobs: [{jobId, source}]` per
robot di denyut (jangan kirim medannya kalau belum mendukung jeda); `PauseJob`/`ResumeJob` di
`commands`; `KillJob` bisa datang seketika tanpa menunggu `graceSeconds`. `runtimeType` di
jawaban klaim hanya informasi; kapasitas per tipe runtime diurus server.

**Studio — activity Start Job (`Custom.Orchestrator`).**

- Ganti isian prioritas bebas dengan pilihan `Inherited`/`Low`/`Normal`/`High` (bawaan
  `Inherited`), karena nilai lain kini ditolak.
- Opsional: `POST /api/jobs` kini menerima `runtimeType`, `machineName` (mesin sasaran), dan
  `count` (1–100). Jawabannya membawa `ids` (semua job yang dibuat); `id` tetap job pertama,
  jadi kode yang sekarang tidak terpengaruh. Kombinasi yang tidak dimiliki folder proses
  ditolak `400` dengan pesan yang menyebut sebabnya.

## Cara menguji jeda dengan dasbor

1. Jalankan workflow panjang (mis. beberapa Delay) di Open Assistant lewat dasbor.
2. Pekerjaan › ⋮ › **Jeda** → baris menampilkan "Menunggu robot menjeda…", lalu **Dijeda**
   begitu Open Assistant melaporkannya (≤ 5 detik).
3. ⋮ › **Lanjutkan** → "Menunggu robot melanjutkan…", lalu kembali Berjalan.
4. Tombol Jeda di Open Assistant → dasbor menampilkan "Dijeda di PC robot", dan Lanjutkan di dasbor
   nonaktif (server juga menolaknya `409`): jeda itu hanya dilanjutkan di PC robot.
5. ⋮ › **Matikan** → `StopJob` + `KillJob`; log job mencatat siapa yang memintanya.

Setiap perubahan jeda juga tercatat di log job ("Robot menjeda pekerjaan…", "Robot melanjutkan
pekerjaan.").

## Dasbor bisa dibuka dari VM atau mesin lain (30 Sep 2026)

**Sebelumnya:** alamat API ditanam ke dasbor saat build (`NEXT_PUBLIC_API_URL`, bawaannya
`http://localhost:8080`). Dasbor yang dibuka dari mesin lain — mis. VM uji di
`http://<IP-host>:3000` — gagal login, karena peramban di VM memanggil `localhost:8080` milik
VM itu sendiri.

**Sekarang:** peramban memanggil `/api/*` di alamat dasbor itu sendiri, dan server dasbor
meneruskannya ke backend lewat jaringan Docker (`API_INTERNAL_URL`, di Docker Compose
`http://backend:8080`). Dasbor bisa dibuka dari alamat mana pun — localhost, IP LAN, VM,
domain — tanpa build ulang dan tanpa setelan CORS.

Untuk sisi robot:

- **Tidak ada yang berubah.** Studio, Open Assistant, dan Robot Agent tetap memanggil backend
  langsung: `http://<IP-host>:8080` saat uji, `https://api.<domain>` di server. Jangan
  arahkan mereka ke port 3000 (dasbor).
- Menjalankan Docker Orchestrator sendiri untuk uji: `NEXT_PUBLIC_API_URL` di `.env` boleh
  kosong — nilai `localhost` diabaikan. `CORS_ORIGINS` hanya berpengaruh kalau
  `NEXT_PUBLIC_API_URL` diisi.
- Uji di VM kini bisa sekalian memantau dari dasbor di dalam VM: buka `http://<IP-host>:3000`
  (Ctrl+F5 kalau halaman lama masih tersimpan di cache).

Kodenya: `frontend/app/api/[...path]/route.ts` (penerus), `frontend/services/httpClient.ts`
(`getApiUrl`), dan `API_INTERNAL_URL` di `docker-compose.yml`. Penyebaran di server:
`DEPLOY.md` langkah `.env`.

## Saringan halaman Catatan: Mesin, Proses, Host Identity (30 Sep 2026, V10)

Halaman Catatan di dasbor kini bisa disaring per Waktu, Tingkat, Mesin, Proses, dan
**Host Identity** — akun Windows tempat robot berjalan, mis. `VM-01\robot` — ditambah
pencarian teks pesan dan ekspor CSV.

Untuk sisi robot:

- **Tidak ada yang wajib diubah.** Mesin dan Host Identity diisi server sendiri saat baris
  ditulis: dari job-nya (mesin dan akun Windows job itu), atau dari robotnya (mesin yang
  terikat atau mesin dari denyut, dan akun Windows yang diatur di dasbor). Nilai yang dikirim
  robot tidak pernah ditimpa.
- **Disarankan untuk Open Assistant dan agent v1:** kirim `hostIdentity` per baris di
  `POST /api/logs`, berisi akun Windows yang menjalankan robot (`DOMAIN\user`, mis.
  `Environment.UserDomainName + "\\" + Environment.UserName`). Tanpa itu, baris robot
  attended hanya punya Host Identity kalau akun Windows robotnya diisi di dasbor.

  ```json
  { "lines": [ { "level": "Info", "message": "…", "robotName": "ROBOT-PC", "machineName": "PC-01",
                 "processName": "Tagihan", "jobId": "…", "hostIdentity": "PC-01\\budi" } ] }
  ```

  Paling panjang 200 karakter; yang lebih panjang diabaikan (lalu diisi server seperti di
  atas), bukan menggagalkan kiriman.
- **Robot Agent v2 (`POST /api/agent/logs`):** tidak perlu apa-apa — Host Identity diambil
  dari akun Windows job-nya.
- Endpoint baca yang baru (`GET /api/logs/filters`, `GET /api/logs/export`, dan parameter
  `machine`, `host`, `time`, `from`, `to`, `q` di `GET /api/logs`) hanya dipakai dasbor dan
  butuh izin `logs.read`. Akun robot tidak memilikinya, jadi tidak berpengaruh.

## Open Assistant lewat dasbor dan mesin per folder (1 Okt 2026, V11–V12)

Untuk tim Studio/robot. Rinciannya di 2.10, Bagian 5, dan Bagian 6; di sini yang perlu
diketahui dan cara mengujinya.

**Usulan kalian sudah jalan di Orchestrator.** PR #3 (`GET /api/agent/triggers`) → 2.10;
PR #4 (masuk lewat dasbor) → Bagian 5, dengan jawaban pertanyaan PR #4 dan
`CATATAN-IDENTITAS-OPEN-ASSISTANT.md` di 5.6–5.7. Kemampuannya `agent.triggers` dan
`assistant.signin` di `/api/health`. Satu beda dari usulan: cron **lima ruas**, bukan enam.

**Yang WAJIB diubah: tidak ada.** Semuanya menambah; Open Assistant, Robot Agent (v1 maupun v2),
dan Studio yang sekarang tetap bekerja.

**Yang berubah perilakunya — mesin per folder (V12, Bagian 6):**

- Robot hanya mengambil job dari folder tempat **mesinnya terdaftar**, selain robotnya
  ditugaskan ke folder itu. Berlaku untuk semua robot, attended juga (Open
  Assistant). Mesin baru — dibuat di dasbor, lahir dari denyut pertama, atau dari masuk Open
  Assistant — otomatis terdaftar di **Shared**, jadi uji di Shared tidak berubah. Untuk
  folder lain: dasbor › Setelan folder › tab **Mesin** › Tambah Mesin, atau tombol
  **Daftarkan mesin** di tab Robot.
- Mesin berkeadaan **Pemeliharaan** atau **Nonaktif** (Tenant › Robot › Mesin › Ubah) tidak
  mengambil job baru; job yang sedang berjalan dibiarkan selesai.
- `POST /api/jobs` (activity Start Job) bisa menjawab `409` dengan `errorCode`
  `MACHINE_NOT_ASSIGNED_TO_FOLDER` atau `MACHINE_NOT_AVAILABLE` (6.3) — juga untuk
  permintaan yang hanya menyebut `robotName`, kalau mesin robot itu tidak terdaftar di folder
  prosesnya.
- `GET /api/agent/triggers` hanya menyebut pemicu di folder tempat mesin agent terdaftar.
- Orchestrator di Docker tidak lagi membuat mesin bernama host container setiap kali naik. Di
  Docker uji yang baru, halaman Mesin kosong sampai robot pertama tersambung.

**Yang disarankan, per komponen:**

- **Open Assistant:** alur Bagian 5 — cek `assistant.signin`, buka `/assistant/connect` di
  peramban, tangkap `openassistant://signin`, tukar kodenya di
  `POST /api/auth/assistant/token`, simpan refresh token dengan DPAPI, dan perbarui sebelum
  `expiresAt`. Robotnya (`robotName` di jawaban) dibuat server; tidak perlu mendaftarkan
  robot sendiri. Tanpa `assistant.signin`, tetap pakai cara masuk yang sekarang.
- **Studio — activity Start Job:** tampilkan `error` dari jawaban `409` apa adanya. Kalau
  nanti ada pilihan mesin, ambil dari `GET /api/processes/{processId}/available-machines`,
  bukan `GET /api/machines`.
- **Open Assistant dan Robot Agent:** tidak ada. Kalau job di folder selain Shared tidak pernah
  diambil, periksa dulu apakah mesinnya terdaftar di folder itu.

**Cara menguji mesin per folder (VM):**

1. Dasbor: buat folder uji di akar (bukan subfolder — subfolder mewarisi mesin induknya),
   pindahkan satu proses ke sana (Proses › **Pindahkan ke folder lain**), lalu tugaskan robot
   VM ke folder itu (Setelan › Robot). Jangan daftarkan mesinnya dulu: tab Robot menandai
   "Mesin ini belum terdaftar di folder ini", dan Start Job di dasbor belum bisa dijalankan
   ("Tidak ada runtime yang tersedia … daftarkan mesin ke folder ini").
2. Jalankan proses itu dari activity Start Job Studio tanpa robot → job dibuat tetapi
   menunggu; robot VM tidak mengambilnya. Dengan `robotName` robot VM → `409`
   `MACHINE_NOT_ASSIGNED_TO_FOLDER`.
3. **Daftarkan mesin** di tab Robot → job tadi diambil pada klaim berikutnya (v1
   `jobs/next`, v2 `jobs/claim`).
4. Start Job di dasbor: pilihan Mesin hanya berisi mesin folder itu; mesin yang tidak online
   tampil ○ dan tidak bisa dipilih. Hentikan agent → statusnya **Terputus** sesudah 60 detik
   (robot v1: 45 detik).
5. Mesin › Ubah › Keadaan **Pemeliharaan** → tidak ada job baru yang diambil; kembalikan ke
   **Aktif** → diambil lagi.
6. Setelan › Mesin › ⋮ › **Hapus dari Folder** → job baru folder itu tidak diambil lagi; job
   yang sedang berjalan tidak terganggu.

## Usulan PR #5, #6, #7 dan perbaikan masuk lewat dasbor (6 Okt 2026, V13–V14)

Untuk tim Studio/robot. Dibaca dari Studio `main` (`e7f64a2`) dan PR orchestrator #5–#7 per
6 Okt 2026. Rinciannya di Bagian 1, 2.2, 2.3, dan 5.1.

**Yang WAJIB diubah: tidak ada.** Semuanya menambah; klien yang sekarang tetap jalan. Satu
perilaku berubah: **terbit ulang versi paket yang sama kini ditolak** (PR #5 di bawah).

**Perbaikan — "Masuk lewat dasbor" dari Open Assistant.** Open Assistant membuka
`<URL Orchestrator>/assistant/connect` dengan alamat API (mis. `http://localhost:8080`), padahal
halaman itu ada di dasbor (`:3000`) — peramban mendarat di halaman galat. Sekarang backend
mengalihkannya ke halaman dasbor dengan parameter yang sama persis; **klien tidak perlu diubah**.
Dari VM pun benar: `http://192.168.231.1:8080/assistant/connect` → `http://192.168.231.1:3000/…`.

**PR #6 — resolusi layar robot unattended: dikerjakan seperti diminta.**

- Migrasi `V13__resolusi_robot.sql` (nomor V10 sudah terpakai); kolom dan CHECK sama dengan usulan.
- API robot: `resolutionWidth`, `resolutionHeight`, `resolutionDepth` di `POST /api/robots`,
  `PUT /api/robots/{name}` (`null` = tidak diubah; pasangan diperiksa sesudah digabung dengan nilai
  tersimpan), dan `GET`. Nilai tidak sah → `400` dengan pesan yang menyebut aturannya.
- `robots[]` di jawaban `POST /api/agent/login` selalu membawa ketiganya (0 = bawaan). Mengubahnya
  menaikkan `settingsVersion` mesin — dipertahankan, seperti diminta.
- Dasbor: Tenant › Robot › Ubah › **Resolusi layar (unattended)** — Lebar, Tinggi, Kedalaman warna
  (Bawaan, 32/24/16/15-bit) — dengan teks bantuan dari usulan; kolom Sesi Windows menyebut
  resolusinya. Kemampuan `robots.resolution`.
- Klaim job v2 tetap `POST /api/agent/jobs/claim` (usulan menyebut `jobs/next`); tidak berubah.

**PR #5 — Publish OpenStudio: jawaban.**

1. **Versi yang sudah ada: ditolak** `409`, `errorCode: PACKAGE_VERSION_EXISTS`, `error`: "Paket
   'Tagihan' versi 1.0.3 sudah ada. Naikkan versinya, lalu terbitkan lagi." — seperti UiPath. Dulu
   ditimpa. Versi lebih rendah yang belum ada tetap diterima. Kemampuan `packages.versionConflict`.
2. **`releaseNotes` terpisah: tidak perlu.** Di Orchestrator `description` disimpan per versi
   paket — itulah catatan rilis versi itu — dan deskripsi proses hanya diisi saat proses pertama
   kali dibuat, tidak berganti di terbit berikutnya. Kirim catatan rilis di `description` seperti
   sekarang.
3. **Urutan versi:** dasbor membandingkan per angka (`1.0.10` > `1.0.9`). Proses memakai versi
   yang terakhir diterbitkan.

**PR #7 — jadwal lokal attended: usulan 1 dan 2 dikerjakan.**

1. **Sibuk lokal** — nama kolomnya, sama di v1 dan v2:
   - v1 `POST /api/robots/{robot}/heartbeat` dan v2 `POST /api/agent/heartbeat` (di tiap objek
     `robots[]`): `busyLocal` (boolean), `busyLocalName` (nama automasi, opsional),
     `busyLocalTrigger` (`manual` | `local-schedule`, opsional).
   - Selama denyut terakhir menyebut `busyLocal: true`: robot itu **tidak diberi job**
     (`jobs/next` → `{"job": null}`, `jobs/claim` → `204`), statusnya `BUSY`, dan dasbor
     (Pemantauan › Robot, Tenant › Robot) menampilkan **Sibuk (lokal)** + nama automasi + pemicu.
   - Kirim di **setiap** denyut selama jalan lokal berlangsung; denyut tanpa `busyLocal` = selesai.
     Penolakan "sibuk lokal" di sisi robot tetap berguna untuk jeda antara klaim dan denyut
     berikutnya. Kemampuan `heartbeat.busyLocal`.
2. **Pemicu di log v1:** `POST /api/logs` menerima `trigger` per baris — `manual` atau
   `local-schedule`; nilai lain diabaikan. Baris yang menyebut `jobId` otomatis `job`. Dasbor:
   kolom dan saringan **Pemicu** di halaman Catatan (Job / Manual / Jadwal lokal), juga di ekspor
   CSV. Kemampuan `logs.trigger`.
3. **Penolakan yang bisa diulang:** belum ada kode baru. Yang sudah berlaku: penolakan **sebelum**
   job RUNNING dengan `SessionPreparationFailed` (jalur sesi terkunci) atau `ExecutorStartFailed`
   diulang otomatis sesuai "percobaan ulang" proses (bawaan 1; sejak V36, 8 Des 2026, bawaan 0
   untuk proses baru), dan robot itu dihindari 60 detik.
   Dengan `busyLocal`, klaim memang tidak terjadi selama jalan lokal.

**Cara menguji (VM):**

1. Resolusi: Tenant › Robot › ubah robot unattended yang sandinya disimpan di Orchestrator →
   1920×1080, 32-bit → jalankan job → log agent menyebut resolusi itu. Ganti ke 1366×768 tanpa
   menyalakan ulang service → job berikutnya memakai resolusi baru.
2. Sibuk lokal: di PC attended, jalankan automasi dari jadwal lokal; selama berjalan Pemantauan ›
   Robot menampilkan **Sibuk (lokal)** dan job dari dasbor menunggu; sesudah selesai job diambil.
3. Pemicu: halaman Catatan › saringan **Pemicu** = Jadwal lokal.
4. Publish: terbitkan versi yang sama dua kali dari OpenStudio → dialog menampilkan pesan `409`.
5. Masuk lewat dasbor: Open Assistant › Hubungkan › **Masuk lewat dasbor** dengan URL
   `http://<IP-host>:8080` → peramban terbuka di halaman persetujuan dasbor.

## Catatan antrean tertahan dan unggah paket (12 Okt 2026, V15)

Jawaban `CATATAN-ANTREAN-DAN-UNGGAH-PAKET.md` (cabang `jakforge/catatan-antrean-dan-unggah-paket`).
Kedua temuan benar dan **dikerjakan**. Rinciannya di Bagian 1 ("POST /api/packages", "Antrean").

**Yang WAJIB diubah: tidak ada.** Satu perilaku berubah: `result` untuk butir yang tidak sedang
IN_PROGRESS kini `409` (dulu diterima dan menimpa). Set Queue Item Status selalu memakai butir dari
Get Queue Item, jadi alur normal tidak terkena; yang terkena memang laporan terlambat.

**1. Butir IN_PROGRESS tertahan — dikerjakan seperti diusulkan, dengan dua tambahan.**

- Migrasi `V15__antrean_dipegang_job.sql`: `queue_items.job_id UUID NULL` (tanpa foreign key),
  indeks `(tenant_id, job_id) WHERE status = 'IN_PROGRESS'` dan indeks `started_at` untuk penyapu.
- `next` mengisi `job_id` dari token Executor; pengguna/v1 → NULL.
- `JobOutcomeService.afterFinished`, FAULTED/STOPPED: `requeueForRetry` selama jatah ada (juga
  mengosongkan `job_id`), selebihnya `ABANDONED`. Satu peringatan "Butir antrean dilepas" + satu
  log WARN per job.
- Penyapu `QueueMonitor` (tiap 5 menit): IN_PROGRESS > 24 jam → `ABANDONED`, satu peringatan per
  penyewa. **Tambahan:** berlaku untuk **semua** butir IN_PROGRESS, bukan hanya yang `job_id`-nya
  NULL — butir yang ditinggal job **berhasil** juga perlu jalan keluar, dan job berhasil sengaja
  tidak melepas butirnya (bisa sudah diproses).
- **Tambahan:** laporan dari Executor untuk butir yang dipegang job lain → `409
  QUEUE_ITEM_HELD_BY_OTHER_JOB`. Ini menutup celah 5 detik cache token Executor (2.6): job lama yang
  baru berakhir tidak bisa menimpa hasil pengambil berikutnya.
- Dasbor: status butir `ABANDONED` tampil **Ditinggalkan**.

**2. Unggah paket biner — dikerjakan: multipart/form-data.** Bagian `file` + medan yang sama dengan
JSON. Kemampuan `packages.upload.binary`; jalur base64 tetap. Pemeriksaan izin dan versi (409)
**sebelum** berkasnya dibaca. Feed NuGet: setuju dibahas terpisah.

**Teruji** melawan PostgreSQL (58 pemeriksaan): A dan B diambil Executor J1 → J1 FAULTED → keduanya
NEW, `retries` 1, satu peringatan; laporan terlambat J1 → 409, lalu `401 ExecutorTokenExpired`
sesudah 5 detik; J2 mengambil A (jatah habis) → STOPPED → ABANDONED, referensinya boleh ditambah lagi;
butir milik job lain → 409; job berhasil tidak melepas butirnya, penyapu menangkapnya bersama butir
v1; unggah biner 5 MB byte-per-byte sama dengan unduhannya; 65 MB → 400; JSON base64 tetap jalan.

**Untuk sisi robot (saran, tidak wajib):**

1. Studio Publish: pakai multipart bila `packages.upload.binary` ada di `/api/health`.
2. Set Queue Item Status: `409 QUEUE_ITEM_NOT_IN_PROGRESS` / `QUEUE_ITEM_HELD_BY_OTHER_JOB` berarti
   butirnya sudah bukan milik workflow ini — tampilkan pesannya; jangan dicoba ulang.
3. Robot v1 / Open Assistant (token pengguna): butirnya tidak tercatat milik job, jadi hanya penyapu
   24 jam yang menolong. Kalau perlu lebih cepat, laporkan `FAILED` sendiri di blok Catch.

**Cara menguji (VM):** antrean dengan Max Retries 1 → workflow Get Queue Item lalu Throw → job Faulted
→ Antrean › butirnya kembali **Baru** dengan percobaan 1, peringatan "Butir antrean dilepas" muncul.
Jalankan sekali lagi → butirnya **Ditinggalkan**.

## Antrean dan ember penyimpanan dinonaktifkan sementara (14 Okt 2026)

> **Des 2026:** **antrean aktif lagi** untuk Queue Trigger (issue #17). Lihat "Pemicu antrean"
> di bawah. **Ember penyimpanan tetap nonaktif** (No. 44).

Keputusan tim Orchestrator: fitur **Queues** dan **Storage Buckets** disembunyikan dan API-nya
dimatikan dulu, sampai dipakai lagi. Sudah di-deploy (produksi, migrasi V15 ikut terpasang).

**Yang berubah di server:**

- `/api/queues/*` dan `/api/buckets/*` menjawab **`404`** — rutenya tidak ada lagi, bukan ditolak
  karena izin (`403`). Tanpa token tetap `401` dulu, seperti semua endpoint lain.
- `/api/health`: `queues.jobRelease` **tidak diumumkan** (14 kemampuan). Kemampuan lain tidak berubah.
- Dasbor: menu Queues dan Ember Penyimpanan, kartu antrean di Beranda, kolom Antrean di Tenant › Folder,
  dan izin antrean/ember di editor Peran disembunyikan; `/queues` dan `/buckets` dialihkan ke Beranda.
  Pencarian tidak lagi menampilkan antrean dan ember.
- **Data tidak dihapus:** antrean, butir, ember, dan berkasnya tetap di basis data.

**Akibat di sisi robot/Studio:**

1. Activity **Add Queue Item**, **Get Queue Item**, dan **Set Queue Item Status** akan gagal dengan
   `404`. Workflow yang memakai antrean (termasuk template REFramework Antrean) tidak bisa jalan selama
   ini. Activity aset/kredensial, Start Job, log, dan seluruh `/api/agent/*` tidak terpengaruh.
2. Activity ember (belum ada di Studio) tidak terpengaruh.

**Saran (tidak wajib):**

- Activity antrean: `404` dari `/api/queues/...` tampilkan sebagai pesan jelas, mis. "Fitur antrean
  dinonaktifkan di Orchestrator", bukan galat jaringan umum; jangan dicoba ulang.
- Toolbox/template Studio: pertimbangkan menyembunyikan activity antrean dan template REFramework
  Antrean selama ini, supaya pengembang tidak membangun workflow yang pasti gagal. Deteksinya: `GET
  /api/queues` dengan token pengguna menjawab `404`. (`queues.jobRelease` yang hilang bukan penanda
  yang andal — server sebelum V15 juga tidak mengumumkannya padahal antreannya ada.)

**Mengaktifkan lagi** (di repo orchestrator): cari `NONAKTIF-SEMENTARA` di `backend` dan `frontend`,
buka komentarnya, lalu deploy. Kontrak antrean di Bagian 1 dan catatan V15 di atas berlaku lagi tanpa
perubahan; tidak perlu migrasi.

## Kalender hari non-kerja (19 Okt 2026, V16)

Fitur baru di Orchestrator, seperti **Non-Working Days** di UiPath Orchestrator: kalender berisi
tanggal libur, dan pemicu yang memakainya tidak menjadwalkan job pada tanggal itu. **Sudah di-deploy**
ke produksi (19 Okt 2026, migrasi `V16__kalender_hari_non_kerja.sql`).

**Yang berubah di server:**

- Dasbor: **Tenant › Setelan › Hari Non-Kerja** — buat kalender (nama, keterangan, tanggal + catatan;
  bisa tempel daftar `2026-12-25 Natal` atau rentang `2026-12-24..2026-12-26 Cuti bersama`, atau
  unggah CSV `tanggal,sampai,catatan` — contohnya bisa diunduh di dialog). CSV dibaca di peramban;
  API-nya tetap `PUT /api/calendars/{id}`. Satu kalender bisa dipakai banyak pemicu di folder mana
  pun. Di dialog pemicu ada pilihan **Kalender hari non-kerja** (bawaan: tanpa kalender).
- Jadwal: tanggal dinilai di **zona waktu pemicu**. Cron melompat ke kecocokan berikutnya di hari kerja
  (`0 9 * * *` + 25 Des libur → 26 Des 09:00); pemicu berkala (`Time`) yang jatuh di hari libur
  menunggu sampai 00:00 hari kerja berikutnya. Kalau saat jatuh tempo ternyata hari libur (kalendernya
  baru diubah), job **tidak** dibuat; baris catatan *"Pemicu 'X' dilewati: 2026-12-25 adalah hari
  non-kerja di kalender 'Y'. Berikutnya …"* ditulis, dan `nextRunAt` maju.
- Mengubah tanggal kalender menghitung ulang `nextRunAt` pemicu pemakainya. Kalender yang masih dipakai
  tidak bisa dihapus (`409`, `errorCode: CALENDAR_IN_USE`).
- API: `GET/POST /api/calendars`, `GET/PUT/DELETE /api/calendars/{id}`; `POST /api/triggers` menerima
  `calendarId` (kosong = lepas). Izin baru `calendars.*`; `triggers.read` juga boleh membaca daftar
  kalender. Perubahan kalender tercatat di Tenant › Audit.
- `/api/health`: kemampuan baru `triggers.calendar` (15 kemampuan).
- `GET /api/agent/triggers`: tiap pemicu kini membawa `calendarId`, `calendarName`, dan
  `nonWorkingDays` (2.10).

**Akibat di sisi robot/Studio:** tidak ada yang wajib. Job dari pemicu tetap diambil dengan cara yang
sama — yang berubah hanya **kapan** job dibuat, dan itu sepenuhnya di server. Start Job manual dan
activity Start Job **tidak** terpengaruh kalender.

**Saran (tidak wajib):**

- Halaman Jadwal Open Assistant: tampilkan `calendarName` (mis. kolom "Hari Non-Kerja") dan, kalau
  mau, tandai tanggal `nonWorkingDays` di tampilan kalender. Jangan menghitung jadwal sendiri;
  `nextRunAt` sudah benar.
- Agent lama yang belum mengenal medan baru tetap jalan (medan tak dikenal wajib diabaikan).

**Cara menguji dari sisi robot:**

1. Dasbor: buat kalender berisi tanggal **hari ini** dan **besok**, lalu pasang di pemicu cron
   (mis. `0 9 * * *`, zona waktu `Asia/Jakarta`) yang menargetkan robot unattended mesin uji.
2. `GET /api/agent/triggers` dengan token agent mesin itu: pemicunya membawa `calendarName` dan
   `nonWorkingDays` berisi kedua tanggal itu, dan `nextRunAt` jatuh pada **lusa** 09:00 WIB
   (`02:00Z`).
3. Hapus kedua tanggal dari kalender lalu Simpan: `nextRunAt` kembali ke 09:00 berikutnya.
4. Kalau `/api/health` tidak menyebut `triggers.calendar`, server belum V16 — medan-medan itu tidak ada.

---

## Unggah paket manual (20 Okt 2026, V17)

Fitur baru di Orchestrator: **Tenant › Paket › Unggah Paket** — memasukkan paket yang sudah jadi
tanpa OpenStudio. Hasilnya masuk ke umpan, proses, dan riwayat versi yang sama dengan Terbitkan.
**Sudah di-deploy** ke produksi (20 Okt 2026, migrasi `V17__sumber_paket.sql`). Penyesuaian yang
diminta dari tim robot/Studio ada di bawah ("Penyesuaian yang diminta").

**`POST /api/packages/upload`** (`multipart/form-data`, bagian `file`; izin `packages.create`;
kemampuan `packages.manualUpload`) → `200`:

```json
{ "ok": true, "name": "Laporan Harian", "version": "1.0.0", "sizeBytes": 1234, "sha256": "…",
  "entryPoint": "Main.xaml", "source": "MANUAL_UPLOAD", "layout": "NUPKG", "converted": true,
  "processName": "Laporan Harian", "processChange": "CREATED",
  "dependencies": ["JakForge.Mail.Activities 1.0.0"], "warnings": ["Paket ini membutuhkan activity: …"] }
```

- **Format:** `.nupkg` dari OpenStudio (Terbitkan → Folder lokal, `ProjectPackage.Build`) atau
  `.zip` proyek (mis. hasil unduh `/content`). **Nama, versi, dan titik masuk dibaca dari
  paketnya**: nama dari `project.json` `name` (sama dengan yang dikirim Terbitkan), lalu `<id>`
  .nuspec; versi dari `<version>` .nuspec, atau nama berkas `<nama>.<versi>.zip`.
- **Tata letak — penting untuk robot.** `PackageCache.ExtractSafely` + `EntryPointResolver`
  mencari workflow di **akar** paket. Karena itu isi `lib/<target>/` .nupkg (dengan nama OPC
  `%20` dikembalikan menjadi spasi) dan zip yang berisi satu folder proyek **ditata ulang** ke
  akar; yang disimpan adalah zip proyek yang sama bentuknya dengan hasil Terbitkan. Zip yang sudah
  benar disimpan apa adanya. `.nuspec`, `_rels/`, `[Content_Types].xml` tidak ikut.
- **Diperiksa seperti robot membacanya:** arsip utuh; jalur aman (tanpa `..`, jalur mutlak,
  `<>:"|?*`, berkas ganda beda huruf besar-kecil); XAML terbaca (tanpa DOCTYPE/entitas luar);
  titik masuk dengan **urutan EntryPointResolver** (`main`/`entryPoint` project.json yang ada →
  Main.xaml → satu-satunya .xaml di akar), dan akarnya `<Activity>`.
- **Ditolak `400`** dengan `errorCode`: `PACKAGE_FILE_TYPE`, `PACKAGE_CORRUPT`, `PACKAGE_UNSAFE_PATH`,
  `PACKAGE_NOT_PROCESS` (paket activity .dll — pasang lewat Kelola Paket), `PACKAGE_NO_WORKFLOW`,
  `PACKAGE_ENTRY_POINT`, `PACKAGE_INVALID_XAML`, `PACKAGE_INVALID_PROJECT`, `PACKAGE_TOO_LARGE`,
  `PACKAGE_INVALID_NAME`/`VERSION`, dan `PACKAGE_UIPATH_UNSUPPORTED` (dependency `UiPath.*`,
  namespace `schemas.uipath.com`, atau `assembly=UiPath.*` — activity UiPath tidak ada di robot).
  Versi yang sudah ada → `409 PACKAGE_VERSION_EXISTS`, sama dengan Terbitkan. Di atas batas
  multipart → `413 UPLOAD_TOO_LARGE`.
- **Yang tidak bisa dipastikan server → `warnings`:** `dependencies` di project.json (robot
  tidak memasang paket activity sendiri — harus sudah ada di mesinnya), pustaka di `assembly=`
  yang bukan bawaan OpenStudio, `main` yang menunjuk berkas yang tidak ada, jalur > 160 karakter
  (MAX_PATH robot). Server **tidak menjanjikan** paket itu jalan; ia menolak yang pasti gagal.
- **Proses:** dibuat di folder bawaan kalau belum ada (seperti Terbitkan); kalau sudah ada,
  hanya **dipindah ke versi yang lebih baru** — unggahan versi lama tidak menurunkan proses.
- **Penyimpanan:** sama dengan Terbitkan — isi dan metadata di satu baris `packages` PostgreSQL
  (volume basis data), satu transaksi; tidak ada berkas paket di disk container.

**Yang tidak berubah:** klaim job, `/content`, `sha256`, dan `entryPoint` sama persis. Robot
Agent v2 dan Open Assistant yang tersambung dengan **machine key** (`AttendedAgent` →
`AgentV2JobRunner` + `PackageCache`) sudah mengunduh paket dari Orchestrator, jadi paket unggahan
langsung jalan di sana — **asalkan activity yang dibutuhkannya terpasang** (lihat 3).

### Penyesuaian yang diminta

Diurutkan dari yang paling berdampak. Ditemukan saat memeriksa repo Studio `origin/main`
(`5d896ae`, 19 Okt — sesudah ganti nama JakRunner → OpenAssistant) untuk fitur ini.

1. **Open Assistant jalur v1 harus mengunduh paket (PENTING).** Open Assistant yang masuk
   dengan **akun pengguna** (tanpa machine key) mengambil job lewat `GET /api/jobs/next`, lalu
   `OpenAssistant/Views/RunnerWindow.xaml.cs` `StartHubJob` → `MatchAutomation(job.ProcessName)`
   (baris 884) mencari **proyek lokal** bernama sama. Paketnya tidak pernah diunduh. Akibatnya:
   - paket yang diunggah manual (dan paket Studio yang tidak ada salinannya di PC itu) selalu
     gagal: job `FAULTED` "Proses 'X' tidak ada di komputer ini";
   - kalau salinan lokalnya ada, yang jalan adalah salinan itu, **bukan versi yang diterbitkan**
     — `packageVersion` dan `packageSha256` diabaikan.

   Yang diminta: pakai `packageName`, `packageVersion`, `packageSha256`, dan `entryPoint` dari
   jawaban `jobs/next` (kemampuan `jobs.next.package`, sudah ada), unduh
   `GET /api/packages/{nama}/{versi}/content` (izin `packages.read` sudah ada di peran Robot sejak
   V8), periksa sidiknya, ekstrak dengan `PackageCache`, dan tentukan titik masuk dengan
   `EntryPointResolver` (`OpenStudio.Robot.Core/Packages/`) — sama dengan `AgentV2JobRunner`.
   Proyek lokal cukup jadi cadangan kalau server tidak menyebut paket sama sekali (server lama).
2. **Studio: kirim zip proyek, bukan .nupkg, di jalur Terbitkan.** `POST /api/packages`
   (JSON maupun multipart) menyimpan isinya **apa adanya**; .nupkg mentah (isi di `lib/net45/`)
   tidak bisa dijalankan robot. `StudioOrchestratorClient.PublishProject` saat ini sudah mengirim
   zip — pertahankan begitu kalau kelak pindah ke multipart (`packages.upload.binary`). .nupkg masuk
   lewat `/api/packages/upload`.
3. **Robot: dependency activity.** Robot tidak memulihkan `dependencies` di project.json (tidak ada
   kode pemulihan di OpenAssistant/OpenStudio.Robot.Core; hanya Studio yang memulihkannya). Paket
   yang diunggah manual lebih mungkin membawa activity yang belum terpasang di mesin robot. Yang
   diminta, minimal: galat `WorkflowLoadFailed` yang **menyebut assembly/activity yang hilang**,
   bukan kegagalan XAML umum. Lebih baik (boleh menyusul): pulihkan dependency dari sumber paket
   activity sebelum menjalankan, seperti `OpenStudioPackages.RestoreAllProjects` di Studio.
   Server sudah memberi tahu pengunggah lewat `warnings`, tetapi tidak bisa memastikan isi mesin.
4. **Studio: versi berikutnya di dialog Terbitkan.** `StudioOrchestratorClient.HighestVersion`
   hanya menghitung versi x.y.z (`ParseVersion` menolak `-beta` dan 4 bagian). Unggah manual
   menerima juga `1.3.0-beta` dan `1.0.3.7`, jadi saran versi Studio bisa lebih rendah daripada
   versi yang sudah ada — dan Terbitkan memindah proses ke versi Studio itu. Yang diminta: ikut
   hitung versi pra-rilis (bagian angkanya) dan 4 bagian saat mencari yang tertinggi, atau
   tampilkan peringatan kalau ada versi yang lebih tinggi yang tidak bisa dibaca.
5. **Alat yang menghapus versi paket:** tangani `409 PACKAGE_IN_USE` sebagai pesan untuk pengguna,
   jangan dicoba ulang. Studio saat ini tidak menghapus paket Orchestrator, jadi tidak terkena.

**Sudah aman, tidak perlu diubah:** dialog Terbitkan Studio menampilkan `error` dari server apa
adanya (`StudioOrchestratorClient.Send`), jadi galat baru `PACKAGE_INVALID_NAME`/`PACKAGE_INVALID_VERSION`
langsung terbaca; Studio selalu mengirim nama proyek dan versi x.y.z sehingga tidak terkena. Medan
baru di `GET /api/packages` (`source`, `sourceFileName`, `sourceFileSha256`) diabaikan klien lama.

### Cara menguji dari sisi robot

1. OpenStudio: Terbitkan → **Folder lokal**, ambil `.nupkg`-nya.
2. Dasbor: Tenant › Paket › **Unggah Paket** → pilih .nupkg → hasilnya menyebut nama, versi,
   titik masuk, dan proses (dibuat / dipindah / tetap).
3. Start Job ke robot dengan **machine key** (Robot Agent v2 atau Open Assistant v2): harus jalan.
4. Start Job ke Open Assistant yang masuk dengan **akun pengguna**, di PC tanpa salinan proyeknya:
   saat ini `FAULTED` "tidak ada di komputer ini" — setelah penyesuaian 1, harus jalan.
5. Hapus versi yang masih dipakai proses dari dasbor: `409` dengan nama prosesnya.

**Diuji di sisi Orchestrator:** E2E 51 pemeriksaan melawan PostgreSQL uji — .nupkg dibuat dengan
`ProjectPackage.Build` asli Studio, diunggah, lalu isi yang tersimpan diekstrak dengan salinan
`ExtractSafely`, dicari titik masuknya dengan `EntryPointResolver` asli, dan workflow-nya dijalankan
WF4; klaim job agent v2 mendapat paket dan sidik yang benar; unggah lewat proxy dasbor juga diuji.
**Belum** diuji dengan Robot Agent sungguhan di VM.

### Jawaban `CATATAN-PREFIKS-OPENSTUDIO.md` (20 Okt 2026)

Kedua usulan diterapkan dan **sudah di-deploy** (20 Okt 2026):

1. Pustaka bernama `OpenStudio` dan `OpenStudio.*` kini dikenal sebagai bawaan; prefiks lama
   (`OpenRPA`, `Custom.`, `JakForge.`) tetap dikenal untuk paket dari Studio sebelum ganti nama.
   Peringatan "pustaka yang bukan bawaan OpenStudio" hanya muncul untuk pustaka yang benar-benar asing.
2. Komentar kelas `PackageInspector` kini menyebut `OpenStudio.Robot.Core`.

**Diuji:** uji unit dengan semua nama di tabel catatan (ditambah dua nama lama) → tanpa peringatan.
Ke-9 workflow `.xaml` di Studio `main` (`ef7a7c3`) yang memakai `assembly=OpenStudio…` juga diperiksa
dengan pemeriksa paket: sebelum perbaikan 9/9 mendapat peringatan, sesudahnya 0/9. Unggah `.nupkg` dari
Terbitkan → Folder lokal di Studio sungguhan **belum** dicoba; mohon dicek setelah deploy.

---

## Batas waktu sesi dasbor (20 Okt 2026, V18)

Fitur Orchestrator untuk **peramban**: sesi dasbor berakhir kalau penggunanya tidak beraktivitas
selama batas yang diatur admin (bawaan 30 menit, peringatan 2 menit sebelumnya). **Tidak ada
perubahan wajib di sisi robot/Studio.** **Sudah di-deploy** ke produksi (20 Okt 2026, migrasi
`V18__sesi_dasbor.sql`).

- **Yang terkena hanya token dasbor.** `POST /api/auth/login` dengan `"client": "dashboard"` membuat
  satu baris `dashboard_sessions`; tokennya menyebut baris itu (klaim `dsid`) dan setiap
  permintaannya diperiksa: dicabut, habis umur, atau menganggur → `401`. Tanpa `client` — Studio,
  Open Assistant v1, activity `Custom.Orchestrator`, skrip — token biasa seperti dulu, hanya
  dibatasi umurnya (`expiresInMinutes`). Token Robot Agent, executor, dan Open Assistant (V11) tidak
  berubah. Jawaban login tidak berubah bentuk.
- **Jangan kirim `client: "dashboard"`** dari Studio, robot, atau Open Assistant: robot yang
  menunggu job tidak pernah "beraktivitas", jadi tokennya akan diputus sesudah batas menganggur.
- `401` baru, hanya untuk token dasbor: `errorCode` `SessionIdleTimeout` (menganggur) atau
  `SessionEnded` (keluar, sandi diganti/direset, akun dinonaktifkan/dihapus, umur habis). Klien
  lain tetap hanya menerima 401 token kedaluwarsa seperti biasa.
- Endpoint baru (boleh dipakai, tidak wajib): `POST /api/auth/logout` (mencabut sesi dasbor; tanpa
  efek untuk token biasa), `GET /api/auth/session` (keadaan sesi, `kind` `dashboard`/`token`,
  tidak memperpanjang), `POST /api/auth/session/activity` (aktivitas orang, khusus dasbor),
  `GET|PUT /api/settings/session-timeout` (`settings.read` / izin baru `settings.update`).
- **Open Assistant yang "masuk lewat dasbor" (V11) tidak terkena.** Halaman `/assistant/connect`
  memakai sesi dasbor hanya untuk MENYETUJUI sambungan; token yang diterima Open Assistant adalah
  token sesi Open Assistant (`asid`), bukan sesi dasbor. Sesi dasbor itu berakhir (menganggur atau
  Keluar) → Open Assistant tetap tersambung, refresh token tetap berlaku (diuji). Yang terkena hanya
  kalau orangnya membiarkan halaman persetujuan terbuka melewati batas: menyetujui dijawab `401`
  dan ia diminta masuk lagi, dengan parameter sambungan tetap utuh.
- Mengganti sandi lewat `POST /api/auth/password` kini juga mengakhiri sesi **dasbor** lain milik
  orang itu (sesi yang dipakai mengganti dibiarkan); token Studio/robot tetap tidak dicabut, sama
  seperti sebelumnya.

## Masuk dengan Windows AD (20 Okt 2026, V19)

Fitur baru Orchestrator: admin bisa mendaftarkan pengguna sebagai **akun Windows AD**. Orang itu
masuk ke dasbor dengan nama pengguna dan kata sandi Windows kantornya; Orchestrator memeriksanya ke
domain controller lewat LDAPS. Sandi Windows tidak pernah disimpan. Hanya pengguna yang sudah
didaftarkan admin yang bisa masuk; akun AD lain ditolak walau sandinya benar. Peran dan izin tetap
diatur di Orchestrator. Fitur ini **mati secara bawaan** (`AD_AUTH_ENABLED=false`) dan **belum
di-deploy** (migrasi `V19__akun_windows_ad.sql`).

**Tidak ada perubahan wajib di sisi robot/Studio** selama akun yang dipakai Studio, Open Assistant,
Robot Agent v1, dan activity `Custom.Orchestrator` tetap **akun lokal**. Robot Agent v2 (machine key,
`/api/agent/*`) dan executor token tidak terkena.

- **Akun robot harus tetap akun lokal.** `POST /api/auth/login` dengan akun AD dijawab `401`
  "Nama pengguna atau kata sandi salah." — sama persis dengan sandi salah, supaya tidak membocorkan
  jenis akunnya. Jadi kredensial robot di `JakRunner/Core/ForgeHubClient.cs:951` dan
  `Custom.Orchestrator/Runtime/HubConnection.cs:290` jangan diisi akun AD.
- **Endpoint baru `POST /api/auth/login/ad`** (tanpa token). Isi dan jawaban sama dengan
  `/api/auth/login`: `{username, password, client?}` → `{token, expiresInMinutes, userId, username, …}`.
  - `username` boleh `nama`, `DOMAIN\nama`, atau `nama@domain`. Yang dikembalikan adalah nama
    pengguna **di Orchestrator**, yang bisa berbeda dari nama Windows-nya.
  - Tanpa `client` → token biasa seperti `/api/auth/login`. **Jangan kirim `client: "dashboard"`**
    dari Studio/Open Assistant (lihat V18).
  - Kode galat (`errorCode`):

    | HTTP | errorCode | Artinya |
    |---|---|---|
    | 400 | `AD_DISABLED` | masuk Windows AD tidak diaktifkan di server ini |
    | 401 | `AD_INVALID_CREDENTIALS` | sandi salah, akun Windows terkunci/nonaktif/kedaluwarsa — satu pesan untuk semuanya |
    | 403 | `AD_NOT_REGISTERED` | sandi benar, tetapi belum didaftarkan admin di Orchestrator |
    | 403 | `AD_USER_INACTIVE` | pengguna Orchestrator-nya dinonaktifkan |
    | 403 | `AD_IDENTITY_MISMATCH` | akun Windows dengan nama itu sudah diganti (objectGUID lain); admin perlu melepas tautan |
    | 403 | `AD_GROUP_NOT_ALLOWED` | bukan anggota grup AD yang diizinkan |
    | 503 | `AD_UNAVAILABLE` | domain controller tidak terjangkau / TLS ditolak — coba lagi nanti |

    Pesannya (`error`) aman ditampilkan apa adanya ke pengguna.
- **`GET /api/auth/methods`** (tanpa token): `{"local": true, "ad": {"enabled": true, "label": "Windows AD"}}`.
  Pakai ini untuk memutuskan apakah pilihan "Masuk dengan Windows AD" ditampilkan. Tidak menyebut
  nama domain atau server.
- **Open Assistant yang "masuk lewat dasbor" (V11) sudah bisa dipakai pengguna AD tanpa perubahan**
  (diuji): halaman `/assistant/connect` mengarahkan ke layar masuk dasbor, orangnya memilih
  "Masuk dengan Windows AD", menyetujui, dan Open Assistant menerima token sesi Assistant (`asid`)
  atas nama pengguna AD itu. Ini jalur yang disarankan untuk pengguna AD.
- **Yang disarankan (tidak wajib):** pengguna AD belum bisa memakai masuk-dengan-sandi di
  - Studio: `OpenRPA/ForgeHub/StudioForgeHubClient.cs:190`;
  - Open Assistant v1: `JakRunner/Views/RunnerWindow.xaml.cs:1900`.

  Kalau ingin mendukungnya, tanyakan `GET /api/auth/methods`, tampilkan pilihan "Windows AD", lalu
  kirim nama dan sandi yang sama ke `/api/auth/login/ad` (bentuk jawabannya sama). Sandi tetap
  disimpan lewat DPAPI seperti sekarang, tidak pernah polos. Tangani `503 AD_UNAVAILABLE` sebagai
  galat sementara (coba lagi), bukan sandi salah.
- **`GET /api/users`** punya kolom baru: `authProvider` (`LOCAL`/`AD`), `adUsername`,
  `adObjectGuid`, `adLinkedAt`, `createdBy`, `updatedAt`, `updatedBy`. **`POST /api/users`**
  menerima `authProvider` dan `adUsername`; tanpa `authProvider` tetap membuat akun lokal seperti
  dulu. Akun AD tidak boleh diberi `password` (`400`).
- `POST /api/auth/password` untuk akun AD dijawab `400`: sandinya diganti di Windows.
- Endpoint admin baru (izin `users.create`/`users.update`): `GET /api/users/ad-lookup?username=`
  (cari akun di AD) dan `POST /api/users/{username}/ad-unlink`. Tidak perlu dipakai dari sisi robot.

## Feed library (21 Okt 2026, V20)

Jawaban `CATATAN-FEED-LIBRARY-OPENSTUDIO.md` (cabang `jakforge/catatan-feed-library`). Semua usulan
diterapkan dan **sudah di-deploy** (21 Okt 2026; migrasi `V20__feed_library.sql`, kemampuan `libraries.feed` di
`/api/health`). **Tidak ada perubahan wajib**: agent yang tidak membaca `libraries` berjalan seperti dulu.

**Diuji di sisi Orchestrator:** uji unit, dan E2E 55 pemeriksaan melawan backend uji. E2E mencakup unggah,
izin, klaim dengan `libraries[]` beserta turunannya, unduh dengan token agent dan pencocokan sidik, gagal
`LibraryNotFound`, paket dari sebelum V20, dan hapus. **Belum** diuji dengan Robot Agent sungguhan.

### Jawaban tiga pertanyaan

1. **Satu feed untuk seluruh tenant**, sama seperti umpan paket proses (tabel `packages` juga tidak
   per folder). Feed per folder bisa ditambah nanti kalau dibutuhkan.
2. **Server yang mengisi `libraries`.** Server sudah membaca `project.json` saat paket terbit, jadi
   robot tidak perlu menebak, dan library yang tidak ada ditolak sebelum robot menyiapkan sesi.
3. **Batas ukuran sama dengan paket proses**: `openorchestrator.limits.max-package-size` (bawaan 64 MB),
   dan unggahan multipart dibatasi 70 MB per berkas.

### Endpoint (izinnya izin paket)

| Endpoint | Izin | Isi |
|---|---|---|
| `POST /api/libraries` | `packages.create` | multipart, bagian `file` = satu `.nupkg` |
| `GET /api/libraries?search=` | `packages.read` | satu baris per versi, tanpa isi |
| `GET /api/libraries/{id}/{version}/content` | `packages.read`, atau token agent untuk library job-nya | `.nupkg` apa adanya |
| `DELETE /api/libraries/{id}/{version}` | `packages.delete` | |
| `GET /api/agent/libraries/{id}/{version}/content` | token agent (machine key) | `.nupkg` apa adanya |

- **Validasi unggah:**
  - berkas harus `.nupkg` dengan `.nuspec` di akar;
  - id dan versi diambil dari `<metadata>`; id hanya huruf, angka, `.`, `_`, `-`;
  - harus ada tag `OpenStudio` dan `Library` (dipisah spasi, huruf besar-kecil bebas);
  - harus ada **tepat satu** DLL di seluruh paket, langsung di `lib/net45/`, dan bertanda `MZ`;
  - aturan arsip sama dengan paket proses: jalur keluar folder ditolak, `.nuspec` tanpa DTD;
  - nama DLL yang bukan `<Id>.dll` hanya diperingatkan;
  - versi yang sudah ada dijawab `409 LIBRARY_VERSION_EXISTS`. Id tidak peka huruf besar-kecil, dan `1.2` dianggap sama dengan `1.2.0`.

  Kode galat `400`: `LIBRARY_FILE_TYPE`, `LIBRARY_NOT_LIBRARY` (paket proses diarahkan ke Unggah Paket, paket
  activity ke Kelola Paket), `LIBRARY_ASSEMBLY`, `LIBRARY_INVALID_NAME`.
- **Jawaban unggah:** `{ok, id, version, description, sizeBytes, sha256, assemblyFile, dependencies, warnings}`.
  `sha256` adalah sidik **berkas .nupkg**, dan isi itulah yang disimpan dan diunduh.
- **Daftar:** `[{id, version, description, authors, assemblyFile, dependencies, publishedBy, publishedAt,
  sizeBytes, sha256, sourceFileName}]`. `id` adalah Id library (NuGet), bukan kunci baris. Urutannya per Id,
  lalu versi tertinggi lebih dulu.
- **Hapus:** `409 LIBRARY_IN_USE` kalau versi itu sedang dipakai job yang dipegang robot, atau masih dibutuhkan
  paket yang disematkan proses (termasuk lewat library lain).
- **Keamanan:**
  - unggah dan hapus masuk audit (komponen "Library");
  - isi sebuah versi tidak pernah berubah;
  - token agent hanya boleh mengunduh library yang diberikan ke job yang **sedang dipegang mesinnya**
    (aturan yang sama dengan unduhan paket); library lain dijawab `403`.
- **Paket proses:**
  - Unggah Paket tidak lagi memperingatkan dependensi yang ada di feed library, dan menyebutnya di `libraries`;
  - versi library yang belum ada diperingatkan;
  - library yang diunggah lewat Unggah Paket ditolak `400 PACKAGE_IS_LIBRARY`.

### Klaim job (`POST /api/agent/jobs/claim`)

Catatan menyebut `GET /api/agent/jobs/next`; di kontrak v2 namanya `POST /api/agent/jobs/claim`. Jawabannya kini
selalu membawa `libraries` (kosong kalau tidak ada):

```json
"libraries": [
  { "id": "Tagihan.Umum", "version": "1.2.0", "sha256": "…", "sizeBytes": 4096,
    "url": "/api/agent/libraries/Tagihan.Umum/1.2.0/content" },
  { "id": "Tagihan.Dasar", "version": "1.0.0", "sha256": "…", "sizeBytes": 3072,
    "url": "/api/agent/libraries/Tagihan.Dasar/1.0.0/content" }
]
```

- **Cara memilih library:**
  - dependensi `project.json` yang Id-nya ada di feed adalah library;
  - yang tidak ada di feed dianggap paket activity di mesin robot, seperti dulu;
  - dependensi library di `.nuspec`-nya ikut diberikan, bertingkat.
- **Versi** sama dengan cara Studio memulihkan dependensi (`Project.InstallDependencies`): batas bawah
  rentang NuGet yang inklusif, **persis**. `1.2.0`, `[1.2.0]`, dan `[1.2.0, )` berarti 1.2.0 — bukan versi
  yang lebih baru di feed.
- **Kalau tidak bisa dipenuhi:** versi tidak ada di feed, rentang tanpa batas bawah inklusif, atau satu library
  dibutuhkan dalam dua versi. Akibatnya:
  - job **gagal saat klaim** dengan `error_code` `LibraryNotFound` dan alasannya di `info` dan catatan job;
  - klaim dijawab `204`, dan robot tetap bebas mengambil job lain;
  - job seperti itu tidak diulang otomatis.
- **Yang perlu dilakukan robot:**
  1. unduh tiap `url` dengan token agent;
  2. cocokkan SHA-256 dengan `sha256`;
  3. ambil DLL dari `lib/net45/` dan taruh di folder extensions sebelum job dijalankan.

  Sidik yang tidak cocok sebaiknya dilaporkan seperti `PackageIntegrityFailed`.
- Daftar library per job tersimpan (`job_libraries`), jadi riwayat job tetap menyebut versi library yang dipakai.

### Yang belum bisa kami cocokkan

- **Format dicocokkan dengan catatan Anda, bukan dengan berkas sungguhan.** Kode Library (`OpenStudioLibrary.zip`,
  tag `OpenStudio Library`) belum ada di cabang Studio mana pun yang sudah di-push. Pemeriksanya kami cocokkan
  dengan isi catatan; DLL uji dikompilasi dengan csc .NET Framework dan berisi sumber daya `OpenStudioLibrary.zip`.
  **Mohon kirim satu `.nupkg` library hasil Studio** atau push cabangnya, supaya bisa diuji dengan berkas asli.
- **Dependensi yang tidak dikenal tidak bisa ditandai sebagai library yang hilang.** Library yang **belum pernah**
  diunggah sama sekali tidak bisa dibedakan dari paket activity, jadi tetap dianggap activity, dan robot akan
  gagal dengan "Could not load file or assembly". Kalau Studio bisa menandai dependensi library di
  `project.json` (mis. kunci terpisah), server bisa menolaknya lebih awal. Apakah itu memungkinkan?

  Kedua hal di atas sudah dijawab tim robot di `CATATAN-CONTOH-LIBRARY-OPENSTUDIO.md`; tindak lanjutnya di bawah.

### Jawaban `CATATAN-CONTOH-LIBRARY-OPENSTUDIO.md` (22 Okt 2026, V21)

Terima kasih untuk contoh paketnya dan untuk kunci `libraries`. **Sudah di-deploy** (22 Okt 2026; migrasi
`V21__penanda_library.sql`). Tidak ada perubahan wajib di sisi robot.

1. **Kunci `"libraries"` di `project.json` dipakai server**, sesuai usulan Anda:
   - **Klaim:** Id yang ditandai di `libraries` tetapi tidak ada di feed membuat job gagal saat klaim dengan
     `LibraryNotFound`. Contoh alasannya: "Library ContohPajak versi 1.2.0 belum ada di feed library."
   - **Unggah Paket:** paket tetap **diterima**, tetapi dengan peringatan "belum ada di feed library", supaya
     proses boleh diunggah lebih dulu daripada library-nya.
   - **Id tanpa versi:** Id di `libraries` yang tidak ada di `dependencies` juga dianggap masalah.
   - **Paket Studio lama** tanpa `libraries` tetap seperti dulu: Id yang tidak dikenal dianggap activity.
   - **Versi tetap hanya dibaca dari `dependencies`**, dengan aturan versi persis yang sama.
   - **Paket yang sudah tersimpan** dibaca ulang dari isinya saat pertama dibutuhkan, karena V21 mengosongkan
     dependensi yang tersimpan. Jadi paket yang terbit sesudah V20 pun ikut terbaca penandanya.
2. **Peringatan palsu diperbaiki.** Unggah Paket untuk `LibraryConsumer` sempat memperingatkan "Workflow merujuk
   pustaka yang bukan bawaan OpenStudio: ContohPajak", karena XAML-nya merujuk `assembly=ContohPajak`. Sekarang
   pustaka yang namanya ada di feed, atau ditandai di `libraries`, tidak lagi dianggap asing.
3. **Kedua contoh paket asli diuji melawan backend uji V21**:
   - sidiknya cocok dengan catatan Anda;
   - `LibraryConsumer` yang diunggah sebelum library ada diterima dengan peringatan, lalu job-nya `LibraryNotFound`;
   - `ContohPajak` diterima tanpa peringatan;
   - klaim berikutnya membawa `libraries[] = ContohPajak 1.2.0` dengan sidik berkas asli;
   - agent mengunduh bita yang identik;
   - menghapus `ContohPajak` ditolak 409 selama proses masih membutuhkannya.

   Seluruh E2E: 64 pemeriksaan lulus. Job-nya sendiri tidak dijalankan di sini; itu sudah Anda uji di lab
   (`docs/catatan-orchestrator-feed-library.md` di cabang `claude/st4-multifile`).
4. **Catatan untuk sisi robot:** pemeriksaan `LibraryNotFound` dari penanda ini terjadi di server saat klaim. Robot
   tidak perlu membaca `libraries` dari `project.json` sendiri.

## Ringkasan tindak lanjut catatan tim robot (per 2 Nov 2026)

Semua catatan yang Anda tinggalkan di repo ini sejak 20 Okt sudah ditindaklanjuti dan sudah di-deploy.
Rinciannya ada di bagian masing-masing di berkas ini.

| Catatan Anda (cabang `jakforge/…`) | Yang kami kerjakan | Status |
|---|---|---|
| `CATATAN-PREFIKS-OPENSTUDIO.md` (20 Okt) | Unggah Paket mengenal pustaka `OpenStudio` / `OpenStudio.*`; peringatan palsu hilang | di-deploy 20 Okt (`3c4c4e5`) |
| `CATATAN-FEED-LIBRARY-OPENSTUDIO.md` (21 Okt) | feed library V20: `/api/libraries`, `libraries[]` di klaim, `/api/agent/libraries/…`, `LibraryNotFound` | di-deploy 21 Okt (`4654eea`) |
| `CATATAN-CONTOH-LIBRARY-OPENSTUDIO.md` (21 Okt) | V21: kunci `"libraries"` di `project.json` dipakai server; peringatan palsu untuk assembly library hilang; kedua contoh paket asli Anda diuji | di-deploy 22 Okt (`17903d3`) |
| `CATATAN-JALUR-PUSH-AGENT.md` (27 Okt) | WebSocket `/api/agent/ws` (kemampuan `agent.ws`): petunjuk `jobAvailable` / `command` / `settingsChanged`; gerbang `oo https` meneruskan WebSocket | di-deploy 2 Nov |

**Yang kami tunggu dari sisi Anda:**
1. **Robot Agent memakai `agent.ws`:** sambung ke `/api/agent/ws` kalau kemampuannya ada di `/api/health`, dan
   tetap polling sebagai cadangan. Kabari kalau sudah diuji melawan server.
2. **Info proxy di jaringan tujuan (bank):** apakah ada proxy yang memeriksa TLS di antara robot dan server. Kalau
   WebSocket ternyata diblokir di sana, kami bisa menambah klaim long-poll (usulan A Anda).
3. **Cabang catatan yang sudah dijawab** silakan ditutup atau dihapus. Kalau ada yang masih kurang, tulis catatan
   baru seperti biasa.

## Push WebSocket ke Robot Agent (2 Nov 2026)

Jawaban `CATATAN-JALUR-PUSH-AGENT.md` (cabang `jakforge/catatan-jalur-push-agent`). Yang dibuat adalah
**WebSocket**, sesuai rekomendasi tim robot, dalam bentuk yang ringan:
- hanya **petunjuk** dari server ke agent, jadi isinya seperti usulan B tetapi lewat WebSocket;
- klaim, laporan keadaan, log, dan denyut **tetap HTTP** seperti sekarang.

**Sudah di-deploy** (2 Nov 2026). Tidak ada migrasi dan **tidak ada perubahan wajib**: agent yang tidak menyambung tetap polling.

### Sambungan

- **Endpoint:** `GET /api/agent/ws`, dengan header `Authorization: Bearer <token agent>` (token tidak pernah di alamat).
  - Docker: `ws://<server>:8080/api/agent/ws`.
  - Windows Server dengan `oo https`: `wss://<alamat>:8443/api/agent/ws`. Gerbang sudah meneruskan WebSocket.
  - Kemampuannya diumumkan sebagai `agent.ws` di `/api/health`.
- **Handshake adalah permintaan HTTP biasa**, jadi aturannya sama dengan endpoint agent lain, dan penolakannya
  berupa jawaban HTTP JSON, bukan sambungan yang langsung ditutup:
  - tanpa token atau token rusak: `401`;
  - token pengguna: `403`;
  - machine key sudah diganti atau dicabut: `401 MachineKeyRevoked`;
  - `GET` tanpa `Upgrade: websocket`: `400`.
- **Satu sambungan per mesin.** Sambungan baru dari mesin yang sama menggantikan yang lama, dan yang lama ditutup
  dengan kode `4000`.
- **Ping:** server mengirim ping tiap 25 detik. `ClientWebSocket` menjawab pong sendiri.
- **Pesan dari agent ke server tidak dipakai.** Pesan teks dibaca lalu diabaikan, dan pesan di atas 4 KB menutup
  sambungan.

### Pesan (teks JSON, server → agent)

| `type` | Isi | Yang dilakukan agent |
|---|---|---|
| `hello` | `machineId`, `serverTime`, `events`, `pingSeconds` (25), `settingsVersion` | selalu pesan pertama; tidak perlu apa-apa |
| `jobAvailable` | `robotId` | klaim sekarang untuk robot itu (`POST /api/agent/jobs/claim`) |
| `command` | `jobId`, `command` (`StopJob`/`KillJob`/`PauseJob`/`ResumeJob`) | berdenyut sekarang; perintah yang berlaku tetap yang di jawaban denyut |
| `settingsChanged` | `settingsVersion` | masuk lagi untuk mengambil setelan, seperti `settingsVersion` di denyut |

- **`jobAvailable`** dikirim untuk job PENDING yang **bisa diambil robot itu**, dengan aturan yang sama dengan klaim:
  robot sasaran atau robot folder, mesin sasaran, dan mesin yang terdaftar dan aktif di folder. Sumber job-nya
  bisa Start Job, Jalankan Ulang, pemicu, atau percobaan ulang otomatis.
- **`command`** dikirim saat Stop/Kill/Pause/Resume diminta dari dasbor, dan saat Orchestrator menghentikan job
  yang melewati batas waktunya.
- **`settingsChanged`** dikirim saat versi setelan mesin berubah: slot, lease, runtime, robot, atau machine key.
- **`type` lain** sebaiknya diabaikan, karena jenis petunjuk bisa bertambah.
- **Petunjuk bisa hilang** (sambungan putus atau ditolak proxy) **tanpa menghilangkan apa pun**: job tetap menunggu
  klaim berikutnya, dan perintah tetap ada di denyut berikutnya.

### Kode tutup

| Kode | Arti | Saran untuk agent |
|---|---|---|
| `4000` | diganti sambungan baru dari mesin yang sama | jangan menyambung ulang dari sambungan lama ini |
| `4401` | token kedaluwarsa, machine key diganti/dicabut, atau mesin dihapus | masuk lagi (`/api/agent/login`), lalu sambung lagi |
| `1001` | server berhenti, atau pengiriman/ping gagal | sambung lagi dengan jeda bertambah (mis. 1, 2, 5, 10, 30 dtk) |

Sambungan **ditutup tepat saat token agent kedaluwarsa** (umurnya 1 jam). Sesudah login ulang, sambungkan lagi
dengan token yang baru.

### Saran pemakaian di sisi agent

- **Selama tersambung:** klaim di sela denyut boleh dijarangkan (mis. hanya saat `jobAvailable` ditambah sekali tiap
  denyut). Polling sebaiknya tetap ada sebagai jaring pengaman kalau ada petunjuk yang tidak sampai.
- **Tanpa `agent.ws` di `/api/health`, atau handshake gagal:** pakai polling 3 detik seperti sekarang.
- **Persyaratan:** `ClientWebSocket` di .NET Framework 4.6.2 butuh Windows 8 / Server 2012 ke atas.

### Jawaban tiga pertanyaan

1. **Dibuat** dalam bentuk WebSocket petunjuk di atas. Long-poll (A) tidak dibuat sekarang; bisa ditambah kalau
   ternyata WebSocket diblokir di jaringan tujuan.
2. **Batas yang dipasang:**
   - satu sambungan per mesin;
   - sambungan yang diam tidak memakan utas Tomcat, dan batas sambungan Tomcat 8.192;
   - pengiriman ke agent yang macet lebih dari 5 detik menutup sambungannya;
   - pesan dari agent paling besar 4 KB.

   Sambungan disimpan di memori satu instance backend; kalau nanti backend lebih dari satu instance, perlu
   jalur bersama di antaranya.
3. **Proxy:**
   - Gerbang `oo https` meneruskan WebSocket, tanpa batas waktu permintaan, dengan keep-alive 65 detik.
   - Ping 25 detik menjaga sambungan dari proxy yang memutus sambungan diam.
   - Proxy kantor yang memeriksa TLS bisa memblokir upgrade, dan ini **belum** diuji di jaringan bank; polling tetap
     jadi cadangan. Kalau di jaringan tujuan ada proxy seperti itu, mohon kabari supaya bisa dicoba bersama.

### Diuji di sisi Orchestrator

**E2E 32 pemeriksaan** melawan backend uji, langsung dan lewat gerbang `oo https` dengan sertifikat uji (verifikasi
TLS menyala). Yang diuji: handshake (401/403/400/101), `hello`, `jobAvailable` (Start Job dan percobaan ulang,
dan tidak ada untuk mesin lain), `command` untuk Stop/Kill/Pause/Resume, `settingsChanged`, penggantian sambungan
(`4000`), dan penutupan saat machine key diganti (`4401`). Jeda yang terukur di lab:

| Kejadian | Jeda |
|---|---|
| Start Job → `jobAvailable` | ±60 ms |
| Stop → `command` | ±40 ms |
| lewat gerbang 8443 | ±45 ms |
| `settingsChanged` | ≤ ±2 dtk |
| key diganti → sambungan ditutup | ≤ ±2 dtk |

**Belum** diuji dengan Robot Agent sungguhan, dan belum di jaringan bank.

## Batas waktu menunggu job (10 Des 2026, V40)

**Untuk tim robot: tidak ada yang wajib diubah.** Fitur ini sepenuhnya di sisi Orchestrator.

"Schedule ending of job execution" kini ada di Start Job (dasbor) dan pemicu waktu (selang dan
cron). Isinya batas berapa lama job boleh **menunggu** (PENDING) robot: 1 menit sampai 30 hari.
Bawaannya tanpa batas waktu, sama seperti sebelumnya.

- Dihitung sejak job dibuat. Job yang sudah diambil robot tidak terpengaruh: batas ini bukan
  `timeoutSeconds`.
- Job yang batasnya habis tidak lagi dikembalikan oleh klaim v1/v2 dan tidak dikirim lewat
  push. Penyapu Orchestrator (tiap putaran pemantau, ±10 detik) menandainya
  `FAULTED` / `PendingTimeout` dengan `failureInferred`. Peringatan "Pekerjaan gagal" dan
  baris catatan WARN ikut dibuat. Job ini tidak diulang otomatis.
- Percobaan ulang otomatis dan Jalankan Ulang membawa batas yang sama, dihitung lagi dari job
  barunya.
- `POST /api/jobs` menerima medan opsional `pendingTimeoutMinutes` (bilangan bulat
  1–43200). Kosong atau tidak dikirim berarti tanpa batas. Nilai yang salah ditolak dengan
  `400 PENDING_TIMEOUT_INVALID`. Activity Studio "Start Job" boleh menambahkannya; tanpa medan
  itu perilakunya tidak berubah.
- `GET /api/jobs/{id}` membawa `pendingTimeoutMinutes` dan `pendingExpiresAt`.
  `POST/GET /api/triggers` membawa `pendingTimeoutMinutes`; untuk pemicu antrean nilainya
  selalu null.

## Job untuk jalan lokal Open Assistant (8 Des 2026, V39)

**Permintaan untuk Open Assistant.** Sisi Orchestrator **sudah di-deploy** (8 Des 2026; migrasi
V39, kemampuan `jobs.local`). Kontraknya di Bagian 1: `POST /api/jobs/local`. Sampai Open
Assistant memakainya, jalan dari Play tetap tidak tampil di menu Jobs.

**Latar.** Pengguna menjalankan proses dari Open Assistant, tetapi job yang berjalan dan
riwayatnya tidak tampil di menu Jobs. Penyebabnya terlihat di kode dan data: Play hanya mengirim
denyut `busyLocal` dan baris log (`Mulai menjalankan …`, `Selesai: …`, `GAGAL: …`). Tidak ada
panggilan yang membuat job. Contoh 8 Des 2026 pukul 15:08: robot `OO_Admin-PRAS` menjalankan
*RPA Challenge* (gagal di "Click 'a'") dan *Test_Orchestrator*. Lognya masuk tanpa `jobId` dan
tanpa `trigger`, dan tidak ada baris job.

**Yang sudah ada di Orchestrator:**

- `POST /api/jobs/local`: jalan lokal menjadi job `RUNNING` di robot itu.
- Kolom `jobs.local_run_id` dengan indeks unik per robot (migrasi V39).
- Kemampuan `jobs.local`.

Endpoint lama tidak berubah. Open Assistant versi sekarang tetap berjalan seperti biasa, hanya
jalannya belum tampil di Jobs.

**Yang kami minta dari Open Assistant,** untuk Play dan jadwal lokal:

1. Saat tersambung, catat apakah `GET /api/health` menyebut `jobs.local`. Tanpa itu, perilakunya
   tetap seperti sekarang.
2. Sebelum automasi mulai, buat `localRunId` (GUID), lalu kirim `POST /api/jobs/local` dengan
   `robot`, `processName`, `folderId` (dari katalog proses), `trigger`, `machineName`, dan
   `packageVersion`. Pakai batas waktu pendek (beberapa detik). Automasinya tidak menunggu lebih
   lama dari itu.
3. Pakai `id` dari jawaban sebagai nomor job jalan itu (`Custom.Shared.RobotLog.JobId`), supaya
   setiap baris log membawa `jobId`. Tetap kirim `trigger`.
4. Saat selesai, kirim `POST /api/jobs/{id}/state`:
   - `SUCCESSFUL`;
   - `FAULTED`, dengan pesan galat di `info`;
   - `STOPPED`, kalau dihentikan.
5. Petakan `StopJob`, `KillJob`, `PauseJob`, dan `ResumeJob` dengan `jobId` itu ke jalan lokalnya.
   Jeda dari tombol di PC dilaporkan lewat `pausedJobId` = id itu.
6. Kalau jawabannya `404` (`ProcessNotFound` atau `RobotNotFound`), atau jaringan gagal, jalankan
   tanpa job seperti sekarang.
7. Tetap kirim `busyLocal` di setiap denyut selama jalan lokal.

**Cara menguji sesudah deploy:**

1. Tekan Play di Open Assistant.
2. Buka Jobs di folder proses itu. Harus ada baris **Running** dengan sumber `Assistant`, robot
   dan mesin PC itu.
3. Saat selesai, statusnya harus menjadi Successful atau Faulted. Detail job menampilkan lognya.
4. Ulangi, lalu tekan **Hentikan** di dasbor selama jalan berlangsung. Jalan di PC harus berhenti
   dan job menjadi Stopped.

**Diuji di sisi Orchestrator:** 521 unit test, dan E2E 41 cek di backend uji. Yang dicek E2E:

- Job dibuat `201`, dan kiriman ulang dengan `localRunId` yang sama mendapat job yang sama.
- Job tampil di daftar folder dan detailnya, dan tidak pernah diambil `jobs/next`.
- Log ber-`jobId` tetap berpemicu `manual`.
- Stop dari dasbor menghasilkan `StopJob` di denyut, lalu laporan `STOPPED`.
- Jadwal lokal bersumber `AssistantSchedule`, dan laporan `SUCCESSFUL` menjadikan progres 100.
- Versi paket lain dicatat tanpa SHA-256, dan `FAULTED` membuat peringatan.
- Penolakan `400`, `401`, `403`, `404 RobotNotFound`, dan `404 ProcessNotFound`.
- Robot yang diam membuat job disimpulkan `FAULTED`, lalu laporan asli robot menggantikannya.

Belum diuji dengan Open Assistant sungguhan.

## Check for Updates Open Assistant ke GitHub (8 Des 2026)

**Permintaan untuk tim robot.** Pengguna meminta tombol Periksa Pembaruan di Open Assistant yang
benar-benar memeriksa rilis di GitHub. Tidak ada perubahan di Orchestrator untuk ini.

Pemeriksanya sudah ada: `Custom.Shared.OpenStudioUpdateChecker`. Ia dipakai tombol di Pengaturan
Open Assistant dan di dasbor Open Studio. Saat kami cek (8 Des 2026), hasilnya keliru karena
empat hal berikut.

**Temuan:**

1. **Repo rilis tidak terbaca tanpa login.** `GET
   https://api.github.com/repos/Fahib16/Studio/releases/latest` tanpa login dijawab `404`
   (`GET /repos/Fahib16/Studio` juga `404`; repo privat atau belum ada rilis). Pemeriksa
   menganggap `404` sebagai "Sudah memakai versi terbaru". Akibatnya pengguna diberi tahu
   versinya terbaru, padahal pemeriksaannya tidak pernah berhasil.
2. **Versi terkunci di 1.0.0.** `AssemblyVersion("1.0.0.0")` di Open Assistant dan Executor, dan
   `<Version>1.0.0</Version>` di `OpenStudio.csproj`. Perbandingan dengan tag rilis tidak
   bermakna sebelum versi itu ikut naik setiap rilis.
3. **Tombol buka rilis membuka halaman yang salah.** Regex `"(?:html_url|url)"` mengambil
   kecocokan pertama. Di JSON rilis GitHub, kunci pertama adalah `url`, yaitu URL API
   (`https://api.github.com/repos/…/releases/<id>`); `html_url` baru datang sesudahnya. Kami
   pastikan urutan ini pada rilis repo publik. Jadi tombolnya membuka JSON API, bukan halaman
   rilis. Baca JSON-nya dengan pengurai, bukan regex, lalu ambil `html_url`.
4. **Hanya membuka halaman rilis.** Belum ada unduh dan pasang.

**Usulan:**

1. **Sumber rilis.** Selama repo itu privat, pemeriksaan tanpa token tidak akan pernah berhasil.
   Token GitHub juga tidak boleh dibawa di Open Assistant. Ada dua jalan, dan pemilik repo yang
   memilih:
   - rilis di repo yang bisa dibaca publik (mis. repo khusus rilis);
   - manifest JSON di alamat yang bisa dibaca. `OPENSTUDIO_UPDATE_URL` sudah didukung.
2. **Nomor versi.** Naikkan `AssemblyVersion`/`AssemblyFileVersion` Studio, Assistant, dan
   Executor setiap rilis, sama dengan tag `vX.Y.Z`. Misalnya diatur di `buat-installer.ps1` atau
   proses rilisnya.
3. **Tiga hasil yang jujur:**
   - ada versi baru;
   - sudah terbaru;
   - gagal memeriksa, beserta alasannya: `404`, `403` (batas 60 permintaan per jam per IP tanpa
     login), tanpa jaringan, atau proxy.

   `404` bukan "sudah terbaru".
4. **Unduh dan pasang:**
   - ambil aset `OpenStudioSetup.exe` dari `browser_download_url`;
   - cocokkan SHA-256-nya dengan `digest` aset di jawaban API GitHub (`"sha256:…"`), dan periksa
     tanda tangan Authenticode-nya (ada `sign.ps1`);
   - jalankan pemasang hanya sesudah pengguna setuju, dan jangan saat ada job berjalan (Play
     lokal maupun job Orchestrator): tunggu sampai robot menganggur;
   - jangan pernah mematikan verifikasi TLS. Untuk proxy kantor, pakai `WebRequest.DefaultWebProxy`
     dengan kredensial Windows.
5. **Pemeriksaan otomatis:** sekali saat mulai, atau sehari sekali, tanpa memblokir UI, dan bisa
   dimatikan di Pengaturan. Tidak untuk robot unattended: Robot Agent sudah punya pembaruan
   sendiri lewat Orchestrator (V26, `agent.autoUpdate`).
6. **Jaringan tanpa akses GitHub (mis. bank).** Sejak V37, Orchestrator menyimpan tautan installer
   Open Studio per tenant: `GET /api/settings/studio-installer`, boleh dibaca token Open Assistant,
   jawabannya `{ "url": …, "updatedAt": …, "updatedBy": … }`. Open Assistant yang tersambung bisa
   menampilkannya sebagai cadangan "Unduh dari Orchestrator". Tautan itu tanpa nomor versi, jadi
   hanya untuk unduhan manual.
7. **Tautan yang selalu ke rilis terbaru.** Kalau repo rilisnya publik,
   `https://github.com/<pemilik>/<repo>/releases/latest/download/OpenStudioSetup.exe` selalu
   mengarah ke aset rilis terbaru. Admin bisa memasangnya di Tenant › Setelan › Installer Open
   Studio, supaya tautan di Orchestrator tidak perlu diubah setiap rilis.

## Wajib ganti kata sandi dan syarat sandi kuat (7 Des 2026, V34)

Dua fitur akun lokal, keduanya **sudah di-deploy** (7 Des 2026; commit `e095771` dan `5ebb7ff`, migrasi
`V34__must_change_password.sql`). Robot Agent v2 (machine key, `/api/agent/*`), token executor, dan aplikasi
eksternal **tidak terkena**. Yang terkena hanya klien yang masuk dengan nama dan sandi akun lokal: Studio, Open
Assistant (v1 dan sesi V11), robot v1, dan activity `Custom.Orchestrator`. Tidak ada penanda baru di `/api/health`;
kenali dari `errorCode`.

**1. Syarat sandi (commit `e095771`).** Minimal 8 karakter dan harus memuat huruf besar, huruf kecil, angka, serta
simbol (spasi tidak dihitung simbol). Sandi juga tidak boleh memuat nama pengguna. Sandi lama yang lemah **tetap
bisa dipakai masuk**; aturannya hanya berlaku saat sandi dibuat atau diganti:

- `POST /api/users` (tambah pengguna atau reset oleh admin) dan `POST /api/auth/password` → `400`, `errorCode`
  `PASSWORD_TOO_WEAK`. Pesannya (`error`) aman ditampilkan apa adanya.
- `POST /api/auth/password` juga menolak sandi baru yang sama dengan sandi saat ini (`400`).
- Sandi Windows robot dan aset Credential tidak terkena.

**2. Wajib ganti sandi saat masuk berikutnya (V34, commit `5ebb7ff`).** Admin bisa menandai akun lokal di
**Tenant › Pengguna**. Pemiliknya harus mengganti sandi di dasbor sebelum bisa memakai Orchestrator.

- **Masuk tanpa `client: "dashboard"`** (Studio, Open Assistant v1, robot v1, `Custom.Orchestrator`) dengan sandi
  yang **benar** dijawab `403`:
  `{"error": "Kata sandi akun ini harus diganti dulu. Masuk ke dasbor Open Orchestrator untuk menggantinya.",
  "errorCode": "PASSWORD_CHANGE_REQUIRED"}`. Sandi yang salah tetap dijawab `401` seperti biasa, jadi tanda ini tidak
  pernah terbaca tanpa sandi yang benar.
- **Token yang sudah terbit ikut tertahan** begitu admin memasang tandanya, termasuk token sesi Open Assistant V11
  (`asid`). Semua endpoint dijawab `403 PASSWORD_CHANGE_REQUIRED` dengan pesan "Ganti kata sandi Anda dulu sebelum
  memakai Open Orchestrator.", **kecuali** `GET /api/auth/me`, `POST /api/auth/password`, `POST /api/auth/logout`,
  `GET /api/auth/session`, dan `POST /api/auth/session/activity`. Begitu sandinya diganti, atau admin mencabut
  tandanya, token yang sama langsung berlaku lagi tanpa perlu masuk ulang.
- `GET /api/auth/me` dan `GET /api/users` punya kolom baru `mustChangePassword` (boolean). Jawaban
  `POST /api/auth/login` juga membawa `mustChangePassword`, tetapi untuk klien selain dasbor nilainya selalu `false`,
  karena kalau `true` masuknya sudah ditolak.
- `POST /api/users` menerima `mustChangePassword` (boolean, opsional). Kalau isian ini tidak dikirim, tandanya tidak
  berubah, dan pengguna baru dibuat tanpa tanda, seperti sebelumnya.

**Penting untuk akun robot/layanan:** di dialog **Tambah pengguna** dasbor, centang "Wajib ganti kata sandi saat
masuk berikutnya" **menyala secara bawaan** untuk akun lokal baru. Akun yang dipakai robot v1, Studio di VM robot,
atau `Custom.Orchestrator` sebaiknya dibuat dengan centang itu **dimatikan**. Kalau tidak, akun itu akan tertolak
`403` sampai seseorang masuk ke dasbor dan mengganti sandinya.

**Yang disarankan (tidak wajib):** perlakukan `403 PASSWORD_CHANGE_REQUIRED` sebagai galat tetap, bukan galat
sementara. Jangan mengulang masuk terus-menerus; tampilkan pesan dari server (mis. robot v1 masuk ke keadaan perlu
perhatian). Titik masuknya di Studio `main`:

- `OpenStudio/Orchestrator/StudioOrchestratorClient.cs:386`
- `OpenAssistant/Core/AssistantOrchestratorClient.cs:1096`
- `OpenAssistant/Views/RunnerWindow.xaml.cs:2774`
- `OpenStudio.Robot.Core/Orchestrator/ForgeHubOrchestratorClient.cs:127`
- `Custom.Orchestrator/Runtime/HubConnection.cs:471`

Open Assistant V11 (`/assistant/connect`) tidak perlu diubah. Pemilik akun bertanda yang masuk lewat halaman itu
diarahkan dulu ke layar ganti sandi di dasbor, lalu kembali ke halaman persetujuan.

**Diuji di sisi Orchestrator:**

- 487 uji unit.
- E2E syarat sandi (32 pemeriksaan) dan E2E wajib ganti sandi (42 pemeriksaan) melawan backend uji. Yang diperiksa
  antara lain masuk tanpa `client` → `403`, token lama tertahan lalu lepas lagi, dan audit.
- Layar dasbor.

**Belum diuji:** tampilan pesan `403` di Studio, Open Assistant, dan robot v1 yang sungguhan; alur `/assistant/connect`
untuk akun bertanda; token `asid` yang tertahan (sudah diterapkan di kode, tetapi belum diperiksa E2E).

## Balasan untuk tim robot: mode Session 0 per robot (PR #21 §7, V32)

Sudah dibuat sesuai §7 catatan Anda dan **sudah di-deploy** (4 Des 2026). Penandanya
`robots.backgroundSessionMode` di `/api/health`. Field dan
nilainya sama dengan yang dibaca Studio `b132280`, jadi sisi robot **tidak perlu diubah**.

- `robots[]` di jawaban `POST /api/agent/login` selalu membawa `backgroundSessionMode`: `UserSession` (bawaan),
  `Session0RobotAccount`, atau `Session0LocalService`. Mengubahnya di dasbor menaikkan `settingsVersion`.
- Diatur di **Tenant › Robots**, atau lewat `backgroundSessionMode` di `POST /api/robots` dan
  `PUT /api/robots/{nama}`. Di sini ejaannya harus persis.
- `Session0RobotAccount` ditolak `400` kalau akun atau sandi Windows-nya tidak tersimpan di Orchestrator, termasuk
  saat sandinya kemudian dipindah ke mesin robot.
- Klaim job background tanpa sesi Windows dan `windows-credential` selagi `PREPARING_SESSION` sudah berlaku sejak
  V31; tidak ada yang berubah.

**Perhatikan `LogonFailed`:** kode ini menahan robotnya untuk **semua** job, termasuk yang memakai layar, sampai admin
mengganti sandinya. Di Session 0, penyebabnya bisa hak "Log on as a batch job" yang belum diberikan. Karena itu
penahanannya sekarang juga lepas saat `backgroundSessionMode`-nya diganti. Sesudah haknya diberikan di Windows, admin
perlu menyimpan ulang sandinya atau mengganti modenya di dasbor.

Diuji dengan agent tiruan melawan PostgreSQL (28 pemeriksaan). **Belum** diuji dengan Robot Agent sungguhan; skenario
§7.7 menunggu uji Anda di VM.

## Balasan untuk tim robot: proses background (PR #21, V31)

Sudah dibuat dan **sudah di-deploy** (4 Des 2026). Penandanya `agent.backgroundProcesses` di `/api/health`; server yang belum
menyebutnya masih memakai aturan lama. Field yang dikirim Studio `ca1cc89` dibaca apa adanya, jadi sisi
robot **tidak perlu diubah**.

| Jenis job | Boleh diambil kalau |
|---|---|
| Memakai layar | `acceptForeground` bukan `false`, `session.ready` bukan `false`, tidak ada automasi lokal, robot tidak memegang job layar lain, slot dan runtime mesin masih ada |
| Background | `acceptBackground` bukan `false` dan batas job background mesin belum penuh |

Robot berkeadaan `Error` atau **Perlu perhatian** tidak diberi job jenis apa pun.

- **Batasnya per mesin**, dipakai bersama semua robot di mesin itu: yang terkecil antara setelan mesin di
  dasbor (bawaan 8, 1–64) dan `maxBackgroundJobs` dari agent. Jawaban login membawa hasilnya di
  `machine.maxBackgroundJobs`.
- Job background tidak memakai slot maupun runtime, jadi `runtimeType`-nya bisa `null`. Kalau job itu meminta
  satu tipe, mesinnya harus punya tipe itu, tetapi tidak harus kosong.
- **Agent lama** (tidak mengirim `maxBackgroundJobs` saat login) tetap satu job per robot, dan semua job-nya
  dianggap memakai layar. `machine.maxBackgroundJobs` berisi `0`.

**Beda dari catatan Anda:**

| Usulan | Yang dibuat |
|---|---|
| `requiresUserInteraction` dan `isBackground` di semua jawaban | hanya `isBackground`, di paket, proses, job, dan klaim; klien Anda membaca yang ini lebih dulu |
| jenis disalin ke proses dan bisa diubah admin | ikut versi paket yang disematkan prosesnya. Mengganti versi mengganti jenisnya |
| `is_background` diisi saat job dibuat | diisi saat job diambil, jadi versi paket yang benar-benar dijalankan yang menentukan |
| `foregroundBusy` dan `runningBackgroundJobs` disimpan per robot | tidak disimpan; dasbor menghitungnya dari job yang sedang dipegang |

**Yang perlu diketahui:** paket yang terbit sebelum V31 dianggap memakai layar. Terbitkan versi baru supaya
setelan `requiresUserInteraction`-nya terbaca.

Diuji dengan agent tiruan melawan PostgreSQL (37 pemeriksaan), termasuk skenario 1–5 di catatan Anda dan dua
robot paralel di satu mesin. **Belum** diuji dengan Robot Agent sungguhan.

## Balasan untuk tim robot: aset per folder (issue #20, V30)

Sudah dibuat sesuai usulan di issue #20 dan **sudah di-deploy** (3 Des 2026). Penandanya `assets.folderValue` di
`/api/health`.

### Nilai aset dan kredensial

`GET /api/assets/{nama}/value?folderId=<uuid>` dan `GET /api/credentials/{nama}/value?folderId=<uuid>`.
Bentuk jawabannya tidak berubah. Nama aset sekarang unik **per folder**.

| Permintaan | Jawaban |
|---|---|
| `folderId` folder yang boleh dibuka | nilai aset di folder itu; `404` kalau tidak ada di sana |
| `folderId` folder yang tidak boleh dibuka | `403` untuk pengguna, `404` untuk token executor |
| tanpa `folderId`, nama ada di satu folder yang boleh dibuka | nilai aset itu |
| tanpa `folderId`, nama ada di beberapa folder | folder **job yang sedang berjalan**, lalu folder bawaan, selain itu `409` |

Robot yang sudah terpasang dan belum mengirim `folderId` tetap jalan: ia mendapat aset dari folder
job-nya.

### Siapa boleh membuka folder apa

**Perubahan perilaku:** sebelumnya aset bisa dibaca dari folder mana pun asal namanya diketahui.
Sekarang hanya dari folder yang boleh dibuka.

| Pemanggil | Folder |
|---|---|
| Pengguna, lewat dasbor maupun login portal di Studio/Open Assistant | folder yang ditugaskan kepadanya dan Folder Saya; peran dengan `folders.update` (Administrator) semua folder bersama |
| Open Assistant yang sedang menjalankan job | ditambah folder job itu, selama job berjalan |
| Token executor (Robot Agent) | folder tempat robotnya ditugaskan dan folder job-nya |

- `GET /api/folders` hanya mengirim folder yang boleh dibuka. Folder induk yang tidak boleh dibuka
  tidak ikut lagi; anaknya tampil di bawah leluhur terdekat yang terlihat, atau di akar.
- `GET /api/assets` dan `GET /api/credentials` tanpa `folderId` hanya memuat folder-folder itu.

### Kolom Folder Path di job unattended (4 Des 2026)

Pemilih folder Anda (`aab11ab`, `50bfee4`) sudah kami cocokkan. Satu hal gagal: activity yang
**Folder Path**-nya diisi memanggil `GET /api/folders`, dan token executor dulu dijawab `403`, sehingga
job unattended berhenti dengan "Folder Orchestrator '...' tidak ditemukan". Sudah kami perbaiki di
Orchestrator; sisi robot **tidak perlu diubah**.

Untuk token executor, `GET /api/folders` berisi:

- folder tempat robotnya ditugaskan dan folder job-nya, dengan `accessible: true`;
- folder induknya yang tidak boleh dibuka, hanya `id`, `parentId`, dan `name` dengan `accessible: false`,
  supaya jalur seperti `Keuangan/Tagihan` tetap cocok;
- `personal`: Folder Saya, hanya kalau job-nya berjalan di sana.

`?folderId=` untuk antrean dan ember (poin 4, opsional) belum dibuat.

## Balasan untuk tim robot (3 Des 2026)

Membalas issue #17 (Delete Queue Items) dan issue #19 (Studio mewarisi sambungan Open Assistant).

### 1. Delete Queue Items (#17): sudah dibuat

Sesuai kesepakatan: token executor dan Open Assistant hanya boleh menghapus butir `NEW` di antrean
folder robotnya; status lain `409 QUEUE_ITEM_NOT_NEW`. Kontraknya ada di Bagian 1, "Antrean — butir
dipegang job". Sudah diuji di server uji dengan token executor dan Open Assistant, dan **sudah
di-deploy** (3 Des 2026).

### 2. Machine key, login, dan publish (#19): keputusan kami

| Keadaan Open Assistant | License type | Publish ke Orchestrator |
|---|---|---|
| Tersambung lewat **machine key** saja | **Unattended** | **Tidak bisa** (`403`, seperti sekarang) |
| Machine key **dan** login lewat portal | keduanya aktif bersamaan | Bisa, sebagai pengguna yang login |
| Login lewat portal saja | — | Bisa, sebagai pengguna yang login |

Jadi usulan publish lewat machine key (poin 1 di #19) **tidak kami buat**. Publish selalu atas nama
orang yang login.

**Yang kami minta di Open Assistant dan Open Studio:**
1. Sesudah tersambung lewat machine key, Open Assistant menampilkan license type **Unattended**.
2. **Opsi login tetap tersedia** walau sudah tersambung lewat machine key. Login tidak memutus
   machine key, dan sebaliknya.
3. Publish mewajibkan login lewat portal Orchestrator (alur "Masuk lewat dasbor", Bagian 5). Sesudah
   login, **Open Assistant dan Open Studio di PC itu otomatis ikut login**, tanpa popup username dan
   sandi.
4. Kalau baru tersambung lewat machine key, tombol Publish mengarahkan pengguna ke login itu.

**Yang sudah siap di server** (diuji 3 Des, satu mesin memakai machine key dan login sekaligus):
- Denyut Robot Agent dan denyut Open Assistant sama-sama diterima. Robotnya dua dan terpisah: robot
  Unattended milik mesin, dan robot Attended `{username}-{komputer}` milik pengguna.
- Dengan token hasil login: `GET /api/packages`, `GET /api/libraries`, nilai aset dan kredensial,
  activity antrean, serta Start Job sudah diterima. Jadi Run/Debug (F5) bisa memakai sesi login itu.

**Publish dengan token hasil login: sudah dibuka dan di-deploy** (3 Des 2026).
- `POST /api/packages` (JSON maupun multipart) dan `POST /api/libraries` menerima token Open Assistant
  kalau peran penggunanya punya `packages.create`. Tanpa izin itu: `403`.
- `publishedBy` berisi username yang login.
- Versi yang sudah ada tetap `409 PACKAGE_VERSION_EXISTS`. Menghapus paket tetap hanya lewat dasbor.
- Penanda di `/api/health`: `assistant.publish`. Tanpa penanda itu servernya masih versi lama, jadi
  Studio memakai login username dan sandi seperti sekarang.

**Penting saat Studio dan Open Assistant berbagi satu sesi:** refresh token berotasi (5.3). Refresh
token lama yang dipakai lagi dianggap dicuri, dan **seluruh sesi dicabut**. Jadi:
- hanya **satu** proses yang boleh memanggil `/api/auth/assistant/refresh`; sarannya Open Assistant.
  Studio cukup membaca token akses terbaru;
- kalau keduanya harus bisa memperbarui, pakai kunci antarproses dan baca ulang token tersimpan
  sesudah kuncinya didapat;
- `401 AssistantSessionRevoked` berarti keduanya sudah logout, jadi minta login lagi.

**Run/Debug lewat machine key saja** (poin 3 di #19) belum kami putuskan. Kabari kalau masih
diperlukan setelah F5 bisa memakai sesi login.

## Balasan untuk tim robot (2 Des 2026 sore)

Membalas komentar tim robot di #15, #16, #17, dan #18 (2 Des, 15:37 WIB), serta commit Studio
`bbc5f76` dan `7cc3cd0`.

1. **Terima kasih atas cek silang V22–V26.** Kami catat semuanya cocok dan keempat issue/PR
   dibiarkan terbuka sampai uji gabungan di staging atau VM. Kabari jadwalnya; dari sisi kami tidak
   ada yang perlu disiapkan selain alamat server dan machine key.
2. **`bbc5f76` (force yang sama versi ditolak) sejalan dengan server.**
   - Orchestrator tidak pernah mengirim `agentUpdate` ke agent yang versinya sudah sama dengan
     sasaran, dipaksa atau tidak.
   - Dengan `force`, `agentUpdate` hanya dikirim selama versinya berbeda.
3. **Activity antrean baru (`7cc3cd0`)**, dicek terhadap server:

   | Activity | Endpoint | Status |
   |---|---|---|
   | Bulk Add Queue Items | `POST /api/queues/{name}/items` per butir | **Jalan** untuk token executor (`queues.update`). Setiap butir menilai Queue Trigger (V25), dan referensi kembar ditolak `409` per butir |
   | Get Queue Items | `GET /api/queues/{name}/items?limit&status` | **Jalan** (`queues.read`). `limit` maks 2000, bawaan 200; status `RETRIED` juga ada di server |
   | Delete Queue Items | `DELETE /api/queues/items/{id}` | **Ditolak `403` saat dijalankan robot**, lihat di bawah |

   **Delete Queue Items** butuh izin `queues.delete`, yang tidak dimiliki token executor (Robot
   Agent) maupun token Open Assistant. Activity itu hanya jalan bila dijalankan dengan token pengguna
   yang perannya punya `queues.delete`, misalnya Run/Debug di Studio oleh Administrator.

   Usulan kami, ala UiPath:
   - token executor (dan Open Assistant) boleh menghapus butir lewat endpoint ini, **hanya yang
     masih `NEW`**, dan hanya di antrean folder yang bisa dibuka robotnya;
   - butir yang sedang diproses atau sudah selesai ditolak `409`;
   - penghapusan dari dasbor tetap seperti sekarang.

   **Mohon konfirmasi** apakah perilaku itu yang dimaksud activity-nya. Setelah itu kami buatkan,
   dan uji `QueueActivitiesTests` di sisi Anda bisa menambah kasus `409`.
4. **Aplikasi Eksternal (V27–V28)** belum ditanggapi. Fitur ini tidak mengubah kontrak agent.
   Ringkasannya ada di bagian "Aplikasi eksternal memicu job (V27)" dan "Scope OR.* dan sumber lain
   untuk aplikasi eksternal (V28)" di bawah, dan daftar endpoint-nya di `DAFTAR-API-EKSTERNAL.md`.

## Ringkasan tindak lanjut catatan tim robot (per 2 Des 2026)

| Catatan tim robot | Yang dibuat | Migrasi | Bagian di bawah |
|---|---|---|---|
| PR #15 `CATATAN-LOG-FIELDS.md` | `fields` log disimpan, tampil, disaring, diekspor | V22 | Field log dari robot |
| Issue #18 (No. 21) | `sessionPolicy` per pemicu dan Start Job | V23 | Kebijakan sesi per pemicu dan per Start Job |
| Issue #16 bag. 2 (No. 35) | paket activity di feed library, unduh oleh agent | V24 | Paket activity di feed library |
| Issue #16 komentar | `OPENORCHESTRATOR_AGENT_MIN_VERSION` aman untuk 1.0.0 | — | Versi Robot Agent 1.0.0 |
| Issue #17 (No. 39) + #16 bag. 3 | antrean aktif lagi, Queue Trigger; ember tetap disembunyikan | V25 | Pemicu antrean / Queue Trigger |
| Issue #16 bag. 1 (No. 37) | pembaruan otomatis Robot Agent | V26 | Pembaruan otomatis Robot Agent |
| — (permintaan tim Orchestrator) | Aplikasi Eksternal: sistem lain memicu robot unattended lewat API OAuth | V27 | Aplikasi eksternal memicu job (V27) |
| — (permintaan tim Orchestrator) | Scope bentuk UiPath `OR.*` dan API eksternal untuk pemicu, antrean, aset, mesin, robot, catatan, audit, kalender | V28 | Scope OR.* dan sumber lain untuk aplikasi eksternal (V28) |

**Semuanya sudah di-deploy** (2 Des 2026, migrasi V22–V26).

Kemampuan baru di `/api/health`: `logs.fields`, `jobs.sessionPolicy`, `agent.activityFeed`,
`triggers.queue`, `queues.jobRelease` (kembali), dan `agent.autoUpdate`. Semuanya tambahan; agent
lama tetap jalan.

**Yang kami tunggu dari sisi Anda:**
1. Uji gabungan di staging: `fields` REFramework, `sessionPolicy`, dependensi activity dari feed,
   Queue Trigger, dan pembaruan otomatis, bersama Time Trigger. Kabari jadwalnya.
2. Kode `AgentAutoUpdater` belum ada di repo Studio yang bisa kami baca. Kalau nama medan atau
   endpoint di sini perlu disesuaikan, mohon kabari.
3. Info proxy di jaringan bank (dari catatan 2 Nov) masih kami tunggu.

## Field log dari robot (Des 2026, V22)

Jawaban `CATATAN-LOG-FIELDS.md` (PR #15). Keempat usulan dibuat.

- **Simpan:** kolom baru `logs.fields jsonb` (migrasi V22), diisi dari `fields` di
  `POST /api/agent/logs`. Kemampuan `logs.fields` diumumkan di `/api/health`.
- **Batas dan sensor:**
  - `fields` yang bukan objek diabaikan; barisnya tetap disimpan.
  - Hanya nilai **teks** yang diambil. Nama kosong atau lebih dari 100 karakter dilewati, dan
    spasi di tepi nama dibuang.
  - Paling banyak **50 field** per baris; sisanya dibuang.
  - Nilai dipotong **1 KB**, dan JWT/machine key disensor seperti pesan.
  - Nilai kosong `""` tetap disimpan.
- **Urutan:** JSONB tidak menyimpan urutan kiriman. Dasbor dan ekspor menampilkan field menurut
  nama (tanpa membedakan huruf besar).
- **Tampil:** di halaman Catatan, field tampil sebagai label kecil di bawah pesan (yang kosong tidak
  ditampilkan). Mengeklik label menyaring dengan field dan nilai itu.
- **Saring:** pil saringan **Field log** (nama dengan usulan `logF_*` REFramework, dan nilai).
  Lewat API: `GET /api/logs?field=logF_TransactionStatus&fieldValue=BusinessException`; tanpa
  `fieldValue` = baris yang membawa field itu. Nilai dicocokkan persis, dengan indeks GIN.
- **Ekspor:** `GET /api/logs/export` punya kolom **Field** berisi `nama=nilai; nama=nilai`.

Diuji di sisi Orchestrator:
- 420 uji unit;
- E2E 18 pemeriksaan melawan backend dan PostgreSQL uji: baris REFramework (Success,
  BusinessException), field aneh (angka, nama kosong, objek bersarang, machine key), `fields` bukan
  objek, saringan dengan dan tanpa nilai, indeks terpakai, ekspor, dan kiriman ulang `seq` yang sama.

**Belum** diuji dengan job REFramework sungguhan dari Robot Agent; tawaran uji di VM dari PR #15
kami terima.

## Kebijakan sesi per pemicu dan per Start Job (Des 2026, V23)

Jawaban issue #18 (No. 21). Usulan a–f dibuat.

- **Migrasi V23:** kolom `session_policy` di `triggers` dan `jobs`, boleh NULL. Nilai yang
  disimpan hanya `Logoff` atau `KeepLoggedIn`; NULL berarti ikut robot (`Inherited`).
- **API:** medan `sessionPolicy` di tiga tempat:
  - `POST /api/jobs`: Start Job di dasbor dan activity Start Job Open Studio;
  - `POST /api/triggers`;
  - `GET /api/triggers` dan `GET /api/agent/triggers`.
- **Nilai yang diterima:** `Inherited`, `Logoff`, `KeepLoggedIn`, tanpa membedakan huruf besar.
  Kosong sama dengan `Inherited`. Selain itu ditolak `400`: "Kebijakan sesi tidak dikenal: 'X'.
  Pilih Inherited, Logoff, atau KeepLoggedIn." Di jawaban GET, `Inherited` muncul sebagai `null`.
- **Pewarisan:**
  - job dari pemicu menyalin kebijakan pemicunya saat dibuat;
  - **Jalankan Ulang** dan **percobaan ulang otomatis** menyalin kebijakan job lamanya.
- **Klaim:** `sessionPolicy` di jawaban klaim kini yang **berlaku**: job, lalu robot, lalu
  `Logoff`. Isinya tetap salah satu dari dua nilai, tidak pernah `Inherited` atau `null`.
- **Dasbor:** pilihan **Sesi sesudah job** di Start Job dan di formulir pemicu, dengan tiga pilihan:
  Ikuti setelan robot, Log off sesi buatan robot sesudah job, dan Biarkan sesi tetap login.
- **Kemampuan:** `jobs.sessionPolicy` di `/api/health`.

Penjaga di sisi robot (sesi konsol atau ambil-alih tidak pernah di-log off; tunggu job terakhir di
akun yang sama) tetap milik Robot Agent. Orchestrator hanya menyampaikan pilihannya.

Diuji di sisi Orchestrator:
- 422 uji unit;
- E2E 19 pemeriksaan melawan backend dan PostgreSQL uji:
  - Start Job dengan `KeepLoggedIn`, `Logoff`, `Inherited`, dan tanpa medan, terhadap bawaan
    robot `Logoff` dan `KeepLoggedIn`;
  - Jalankan Ulang;
  - nilai tak dikenal (job dan pemicu);
  - pemicu tersimpan dan terbaca di kedua GET;
  - job hasil pemicu yang menembak, dan klaimnya.

**Belum** diuji dengan Robot Agent sungguhan.

## Paket activity di feed library (Des 2026, V24)

Jawaban issue #16 bagian 2 (No. 35). Usulan 1 dan 2 dibuat, memakai feed yang sudah ada.

**Unggah.** Tenant › Library › Unggah Library kini juga menerima **paket activity**: .nupkg
tanpa tag `OpenStudio Library`, dengan satu DLL atau lebih langsung di `lib/net4x/` (net45,
net462, net48, …), semuanya berkas PE. Contohnya `OpenStudio.Excel.Activities.2.0.0.nupkg`.
- Izinnya sama dengan library (`packages.*`), begitu juga versi ganda (`409`) dan hapus versi
  yang sedang dipakai job (`409`).
- Paket tanpa DLL di `lib/net4x/` ditolak `400 LIBRARY_ASSEMBLY`.
- Paket proses (ada .xaml) tetap diarahkan ke Unggah Paket.
- Daftar dan jawaban unggah membawa `kind`: `Library` atau `Activity` (migrasi V24).

**Saat klaim.** Dependensi project.json yang Id-nya ada di feed sebagai paket activity
diselesaikan dengan aturan versi yang sama dengan library (batas bawah inklusif, persis), lalu:
- **tidak** ikut `libraries[]` di jawaban klaim, karena isi `libraries[]` ditaruh agent di
  extensions sebagai library;
- **dicatat** untuk job itu, sehingga mesin yang memegang job-nya boleh mengunduhnya lewat
  `GET /api/agent/libraries/{id}/{version}/content` (urutan pertama `ActivityDependencyResolver`)
  atau alamat baru `GET /api/agent/activities/{id}/{version}/content`. Keduanya memakai token
  agent, dan hanya untuk dependensi job yang sedang dipegang mesin itu; selain itu `403`.
- Versi activity yang **tidak** ada di feed bukan masalah. Klaim tetap berhasil, karena mesin robot
  mungkin sudah punya (paket bawaan, cache, atau `packageFeeds`). Library yang tidak ada versinya
  tetap `LibraryNotFound` seperti V20/V21.
- Kemampuan `agent.activityFeed` diumumkan di `/api/health`.

Peringatan Unggah Paket untuk activity yang tidak ada di feed kini menyarankan mengunggahnya ke
Tenant › Library.

Diuji di sisi Orchestrator:
- 424 uji unit;
- E2E 18 pemeriksaan melawan backend dan PostgreSQL uji:
  - unggah paket activity dengan dua DLL, library, dan paket tanpa DLL;
  - klaim proses yang bergantung pada activity di feed, library, dan activity yang tidak ada;
  - unduh lewat kedua alamat dengan SHA-256 yang sama;
  - versi lain dan token pengguna ditolak;
  - versi activity yang tidak ada tidak menggagalkan klaim.

**Belum** diuji dengan `ActivityDependencyResolver` sungguhan.

## Versi Robot Agent 1.0.0 (komentar issue #16)

`OPENORCHESTRATOR_AGENT_MIN_VERSION` bawaannya `1.0.0` dan **tidak disetel** di `.env` produksi
kami (sudah dicek), jadi Robot Agent 1.0.0 tidak ditolak `426 AgentTooOld`. Soal `force` untuk
pindah dari 1.4.57.x ke 1.0.0: lihat "Pembaruan otomatis Robot Agent" di bawah.

## Pemicu antrean / Queue Trigger (Des 2026, V25)

Jawaban issue #17 (No. 39). Bagian 1–5 dibuat.

**Antrean aktif lagi.**
- `/api/queues/*` kembali (izin `queues.*`, juga untuk token executor: tambah, ambil, dan hasil
  butir), dan `queues.jobRelease` (V15) diumumkan lagi di `/api/health`.
- Dasbor: menu **Queues**, kartu dan ringkasan antrean di Beranda, kolom Antrean di Tenant › Folder,
  dan izin antrean di editor Peran tampil lagi.
- Ember penyimpanan tetap disembunyikan, sesuai matriks (No. 44).

**Skema (migrasi V25).**
- Kolom baru di `triggers`: `queue_name`, `min_number_of_items`, `items_activation_threshold`,
  `max_number_of_pending_and_running_jobs_allowed`, `check_interval_seconds`, `last_checked_at`.
- Kolom baru di `jobs`: `trigger_id` dan `queue_name`. Job dari pemicu waktu juga kini
  mencatat `trigger_id`.

**Menyimpan pemicu.** `POST /api/triggers` dengan `type: "Queue"`.
- Medan dan nama JSON-nya persis seperti di issue. Bawaannya: `minNumberOfItems` 1,
  `itemsActivationThreshold` 1, `maxNumberOfPendingAndRunningJobsAllowed` 1,
  `checkIntervalSeconds` 30.
- Ditolak `400` kalau:
  - `queueName` kosong, atau antreannya tidak di folder proses;
  - salah satu angka di bawah 1;
  - `checkIntervalSeconds` di luar 5–3600.
- `cron` dan selang diabaikan, dan `next_run_at` tetap `null`, karena pemicu antrean tidak
  punya jadwal.
- Kalender, zona waktu, prioritas, robot sasaran, dan `sessionPolicy` (V23) tetap berlaku.

**Rumus.** Sama dengan issue (bagian 3):
- `newItems` = butir `NEW` di antrean itu;
- `activeJobs` = job **pemicu itu** yang berstatus PENDING, ASSIGNED, PREPARING_SESSION, RUNNING,
  STOPPING, atau UNRESPONSIVE;
- hari ini (zona pemicu) di kalender non-kerja: tidak ada job;
- pemicu mati, atau prosesnya hilang: tidak ada job.

Antrean kami **tidak punya `deferDate`**, jadi semua butir `NEW` dihitung.

**Kapan dinilai.**
1. **Sesudah butir masuk** (`POST /api/queues/{name}/items`), setelah transaksinya selesai.
   Penilaian bersamaan menunggu giliran pada baris pemicunya (`FOR UPDATE`), jadi 100 butir
   sekaligus tidak membuat job melebihi batas.
2. **Berkala** tiap `checkIntervalSeconds` (diperiksa tiap 5 detik). Ini menangkap butir yang
   dilepas kembali menjadi `NEW` (`queues.jobRelease`, percobaan ulang) dan job yang selesai
   sementara butir masih tersisa. Untuk dua kasus itu tidak ada penilaian seketika.

**Kontrak yang dibaca robot.**
- `/api/health`: `triggers.queue`.
- `GET /api/triggers` dan `GET /api/agent/triggers`: `type: "Queue"` beserta kelima medan
  antrean. `calendarId` dan `sessionPolicy` tetap ada. `nextRunAt` bernilai `null`.
- Klaim (`POST /api/agent/jobs/claim`): `job.triggerType` (`Queue`, `Time`, atau `null` untuk job
  tanpa pemicu) dan `job.queueName` (hanya untuk `Queue`). Job pemicu antrean ber-`source`
  `Trigger`.

**Dasbor.** Formulir pemicu punya pilihan ketiga, **Antrean**, dengan isian:
- antrean (daftar antrean di folder itu);
- minimum butir;
- job tambahan tiap N butir;
- maksimum job menunggu dan berjalan;
- periksa ulang tiap N detik.

Kolom Jadwal di daftar pemicu menampilkan `Antrean X (min N, maks M job)`.

Diuji di sisi Orchestrator:
- 426 uji unit, termasuk kelima contoh rumus di issue;
- E2E 23 pemeriksaan melawan backend dan PostgreSQL uji:
  - antrean aktif lagi, dan validasi simpan;
  - 2 → 0, 3 → 1, 7 → 3, dan 50 → 4 job saat butir ditambahkan satu per satu, tanpa menunggu
    pemeriksaan berkala;
  - pemeriksaan berkala membuat 4 job baru setelah job lama selesai;
  - pemicu dimatikan tidak membuat job, dan setelah dinyalakan lagi tetap tanpa jadwal;
  - `triggerType` `Queue` dan `Time` di klaim;
  - kedua GET pemicu.

**Belum** diuji: kalender hari non-kerja pada pemicu antrean (memakai fungsi yang sama dengan
pemicu waktu), dan uji gabungan dengan Robot Agent/Open Assistant sungguhan. Untuk itu kami ikut
rencana uji E2E gabungan di komentar issue #16.

## Pembaruan otomatis Robot Agent (Des 2026, V26)

Jawaban issue #16 bagian 1 (No. 37). Butir 1–4 dibuat. Instruksinya dikirim lewat **jawaban denyut
(`agentUpdate`)**, bukan `commands[]`.

**Orchestrator.**
- **Unggah pemasang:** `POST /api/agent-updates?version=1.1.0&fileName=OpenStudioSetup.exe&releaseNotes=…`.
  - Badannya isi .exe apa adanya (`application/octet-stream`), bukan multipart, supaya ratusan MB
    dialirkan langsung ke berkas.
  - Server menghitung `sha256` dan `sizeBytes`, dan menolak `400` berkas yang bukan PE ("MZ"),
    versi yang tidak sah, atau berkas kosong. Batasnya 1 GB.
  - Versi yang sudah ada ditolak `409 AGENT_UPDATE_VERSION_EXISTS`.
  - Isinya disimpan sebagai berkas di folder pembaruan (Docker: `<folder data>agent-updates`;
    Windows Server: `dataagent-updates`), **bukan** di basis data.
- **Sasaran:**
  - `PUT /api/agent-updates/target {version, force}` untuk seluruh penyewa (`version: null` =
    tidak ada pembaruan);
  - `PUT /api/agent-updates/machines/{name} {version, force}` per mesin: `null` = ikut penyewa,
    `"none"` = jangan diperbarui, atau versi yang dipatok.
  - Izinnya `machines.read`/`machines.update`.
  - Versi yang masih jadi sasaran tidak bisa dihapus (`409`).
- **Dasbor:** Tenant › Robot › **Pembaruan Agent**: unggah pemasang, versi sasaran (dengan "Paksa"),
  dan per mesin versi agent, patokan, serta laporan terakhir.
- **Kemampuan:** `agent.autoUpdate` di `/api/health`.

**Kontrak untuk agent.**
- **Denyut:** jawaban `POST /api/agent/heartbeat` membawa `agentUpdate` (atau `null`). Bentuknya
  sama dengan usulan di issue:
  ```json
  { "updateId": "upd-1.1.0-3f2a9c1d0b7e", "targetVersion": "1.1.0",
    "url": "/api/agent/updates/1.1.0/content", "sha256": "<64 hex>", "sizeBytes": 123456789,
    "force": false, "releaseNotes": "…" }
  ```
  - Dikirim selama versi di denyut **lebih rendah** dari sasaran, atau berbeda bila `force`.
    Mesin `none` dan agent yang sudah di versi sasaran mendapat `null`.
  - `updateId` tetap untuk satu berkas: versi ditambah 12 hex SHA-256. Penjaga anti-loop
    (maks 3 kali per paket) di sisi agent tetap berlaku.
  - **1.4.57.x → 1.0.0:** setel sasaran 1.0.0 dengan **Paksa** (`force: true`). Sesudah itu
    pembaruan normal 1.0.1, 1.0.2, … tanpa paksa.
- **Unduh:** `GET /api/agent/updates/{version}/content` dengan token agent.
  - Hanya versi yang memang jadi sasaran mesin itu; selain itu `403`.
  - Isinya dialirkan dengan `Content-Length` dan header `X-Content-SHA256`.
- **Laporan:** `POST /api/agent/update-status` dengan bentuk sama dengan issue
  (`updateId`, `fromVersion`, `targetVersion`, `state`, `errorCode`, `message`, `reportedAt`).
  - `state` harus salah satu dari DOWNLOADING, VERIFYING, PENDING_IDLE, INSTALLING, SUCCEEDED,
    atau FAILED; selain itu `400`.
  - Laporan terakhir per mesin tampil di dasbor.
  - FAILED menjadi peringatan Error, dan SUCCEEDED peringatan Info.

Diuji di sisi Orchestrator: E2E 25 pemeriksaan melawan backend dan PostgreSQL uji.
- Unggah 3 MB dengan SHA-256 dan ukuran yang cocok; versi ganda, bukan .exe, dan versi tak sah
  ditolak; tidak ada berkas sementara yang tertinggal.
- `agentUpdate` di denyut untuk:
  - tanpa sasaran;
  - 1.0.0 → 1.1.0;
  - sudah 1.1.0;
  - 1.4.57.13 tanpa dan dengan `force`;
  - mesin `none`.
- Sasaran ke versi yang belum diunggah ditolak.
- Unduh: isi sama; versi lain dan token pengguna ditolak.
- Laporan DOWNLOADING dan FAILED (peringatan), state tak dikenal ditolak, dan ringkasan dasbor.
- Hapus sasaran ditolak `409`; sesudah dilepas, berkasnya ikut terhapus.

**Belum** diuji:
- dengan `AgentAutoUpdater` sungguhan (kodenya belum ada di repo Studio yang bisa kami baca);
- pemasang sungguhan ratusan MB lewat dasbor, dan lewat gerbang `oo https`.

Kami siap uji gabungan di staging bersama #17 dan Time Trigger.

## Aplikasi eksternal memicu job (Des 2026, V27)

Fitur baru Orchestrator, padanan **External Applications** UiPath, **bukan** dari catatan tim robot.
Sistem lain (penjadwal, ERP) masuk dengan OAuth 2.0 Client Credentials (`POST /api/oauth/token`)
dan membuat job lewat `/api/external/v1/jobs`. Rincian lengkap API, keamanan, dan contohnya ada di
**`EXTERNAL-API.md`**.

**Yang perlu diketahui sisi robot:**

- **Job-nya job biasa.** Dibuat lewat `JobService.create`, sama dengan Start Job:
  - klaim Robot Agent v2, petunjuk WebSocket `jobAvailable`, denyut, laporan keadaan, log, dan
    Stop tidak berubah;
  - `source` job-nya `ExternalApp`, dan `inputArguments` dari aplikasi menjadi `inputJson` job
    seperti biasa;
  - log job mendapat baris "Dijalankan aplikasi eksternal '<nama>'."
- **Hanya robot unattended** (kolom baru `jobs.unattended_only`):
  - **Klaim v1** (`GET /api/jobs/next`, robot attended / Open Assistant) **tidak** pernah
    mendapat job aplikasi eksternal.
  - **Klaim v2** (`POST /api/agent/jobs/claim`) memberikannya hanya ke robot bertipe
    **`Unattended`**. Robot lain di mesin yang sama tetap mendapat job biasa.
  - Petunjuk `jobAvailable` WebSocket memakai aturan yang sama.
  - Job lain tidak terpengaruh: `unattended_only` bawaannya `false`.
- **Pembatalan** dari aplikasi memakai jalan tombol Hentikan: PENDING menjadi STOPPED; yang berjalan
  menjadi STOPPING lalu StopJob (dan petunjuk `command`) seperti biasa.
- **Status yang dilihat aplikasi** dibaca dari keadaan job yang dilaporkan agent: `Running` baru
  muncul sesudah agent melaporkan RUNNING. Laporan keadaan yang akurat dan cepat langsung terlihat
  oleh sistem pemanggil.
- **Argumen:** Orchestrator memeriksa `inputArguments` terhadap `x:Members` XAML titik masuk
  paket (nama, arah In/InOut, dan tipe sederhana) sebelum membuat job. Konversi tipe tetap di
  executor.
- **Kontrak agent tidak berubah:** tidak ada medan baru di klaim, denyut, atau login, dan tidak
  ada perubahan wajib di Robot Agent.

Diuji di sisi Orchestrator:
- 438 uji unit;
- E2E 69 pemeriksaan, termasuk job aplikasi yang diambil Robot Agent uji lalu dilaporkan Running
  dan Successful;
- regresi kelima suite E2E V22–V26 (103 pemeriksaan) dengan kueri klaim yang baru.

**Belum** diuji dengan Robot Agent sungguhan.

## Scope OR.* dan sumber lain untuk aplikasi eksternal (Des 2026, V28)

Lanjutan V27, juga **bukan** dari catatan tim robot.
- **Scope:** sekarang berbentuk UiPath Orchestrator: `OR.X` = baca dan tulis, `OR.X.Read`,
  `OR.X.Write`. Hanya untuk sumber yang ada di Open Orchestrator.
- **Endpoint baru di `/api/external/v1`:** pemicu, antrean, aset, mesin, robot, catatan, audit, dan
  kalender.
- **Dokumen:** daftar lengkapnya di **`DAFTAR-API-EKSTERNAL.md`**, dan rincian token serta
  keamanan di `EXTERNAL-API.md`.

**Yang perlu diketahui sisi robot:**

- **Butir antrean dari aplikasi eksternal** (`POST /api/external/v1/queues/{name}/items`,
  `OR.Queues.Write`) masuk lewat `QueueService.addItem`, jalan yang sama dengan Add Queue Item
  dari robot:
  - aturan referensi kembar tetap berlaku;
  - **Queue Trigger (V25) langsung dinilai**, jadi sistem lain bisa menjalankan robot cukup dengan
    menambah butir;
  - Get Transaction Item / Set Transaction Status dari robot tidak berubah.
- **Nilai aset bisa diubah aplikasi eksternal** (`PUT /api/external/v1/assets/{name}`,
  `OR.Assets.Write`), tetapi hanya Text, Integer, dan Bool yang sudah ada.
  - Get Asset di robot membaca nilai terbarunya seperti biasa.
  - Credential dan Secret tidak bisa dibaca isinya maupun diubah lewat API eksternal: aplikasi
    hanya melihat `username` Credential.
- **Pemicu bisa dinyalakan atau dimatikan aplikasi eksternal** (`OR.Jobs.Write`) lewat jalan yang
  sama dengan tombol di dasbor. Jadwal dihitung ulang saat dinyalakan, dan `GET /api/agent/triggers`
  ikut berubah.
- **Catatan (log) yang dikirim robot** bisa dibaca aplikasi eksternal (`OR.Monitoring.Read`), hanya
  untuk job proses yang diizinkan, dan tetap tersensor seperti biasa:
  - `fields` (V22) ikut terbaca;
  - jangan menaruh rahasia di pesan log atau field log.
- **Mesin dan robot** (`OR.Machines.Read`, `OR.Robots.Read`) tampil apa adanya: keadaan agent,
  sesi, versi, dan denyut terakhir. Ini satu alasan lagi untuk menjaga laporan denyut tetap akurat.
- **Kontrak Robot Agent tidak berubah:** tidak ada medan baru di klaim, denyut, atau login.

Scope V27 tetap diterima saat meminta token, dan migrasi V28 memindahkan scope aplikasi yang sudah
ada ke bentuk `OR.*`.

Diuji di sisi Orchestrator:
- 438 uji unit;
- E2E 32 pemeriksaan untuk endpoint V28 (batas folder, scope baca vs tulis, aset rahasia, Queue
  Trigger lewat butir, nyalakan/matikan pemicu);
- E2E V27 70 pemeriksaan dengan scope baru;
- skrip contoh PowerShell sampai job Successful.

**Belum** diuji dengan Robot Agent sungguhan.

---

# Bagian 5 — Open Assistant: masuk lewat dasbor (V11)

Usulan tim robot (PR #4, `USULAN-ASSISTANT-SIGNIN.md`), diimplementasikan seperti
diusulkan: OAuth 2.0 untuk aplikasi desktop (RFC 8252) dengan PKCE S256 (RFC 7636).
Kemampuan `assistant.signin` di `/api/health`. Tidak ada sandi yang diketik di Open
Assistant, dan tidak ada token di alamat.

```
Open Assistant                    Peramban / dasbor                       Orchestrator API
  state, code_verifier (acak, di memori)
  buka /assistant/connect?… ─────► belum masuk? → layar masuk, lalu kembali ke sini
                                   "Sambungkan Open Assistant di PC-X sebagai Fajar?"
                                   [Buka Open Assistant] ── POST /api/auth/assistant/code ─►
  ◄── openassistant://signin?code=…&state=…
  cocokkan state
  POST /api/auth/assistant/token {code, codeVerifier, machineName, clientVersion} ─────────►
  ◄──────────────────────────────── {token, expiresAt, refreshToken, user, robotName}
  denyut / klaim job v1 sebagai robotName, dengan token itu
```

## 5.1 Halaman dasbor `GET /assistant/connect`

| Parameter | Isi |
|---|---|
| `client` | `open-assistant` (hanya ini) |
| `state` | penanda acak url-safe, 8–512 karakter (`[A-Za-z0-9._~=-]`) — dikembalikan apa adanya |
| `code_challenge` | `BASE64URL(SHA256(code_verifier))`, 43 karakter |
| `code_challenge_method` | `S256` (hanya ini) |
| `redirect_uri` | `openassistant://signin` (hanya ini) |
| `machine` | nama komputer, hanya untuk ditampilkan (opsional) |

- Parameter yang salah → "Tautan sambungan tidak sah"; halaman tidak pernah meneruskan ke mana
  pun.
- **Di alamat API juga:** `GET <API>/assistant/connect?…` (mis. `http://localhost:8080`) dialihkan
  `302` ke halaman ini di dasbor dengan parameter yang sama persis — Open Assistant cukup tahu
  satu alamat. Alamat dasbor = asal pertama `CORS_ORIGINS`; `localhost` di sana berarti
  "komputer server ini", jadi peramban di VM yang membuka `http://192.168.231.1:8080/assistant/connect`
  diarahkan ke `http://192.168.231.1:3000/assistant/connect`.
- Belum masuk → layar masuk dasbor, lalu kembali ke halaman ini dengan parameter yang sama.
- Sudah masuk → kartu "Sambungkan Open Assistant? Open Assistant di **{machine}** akan
  tersambung … sebagai **{nama}**" dengan **Buka Open Assistant** dan **Batal**, serta "Masuk
  dengan akun lain". **Tidak pernah diteruskan otomatis tanpa klik.**
- **Buka Open Assistant** → `openassistant://signin?code={kode}&state={state}`. Kodenya sekali
  pakai, 256 bit, berlaku **60 detik**, terikat ke pengguna dan `code_challenge`. Halaman lalu
  menampilkan "Kalau peramban bertanya, pilih Buka … tab ini boleh ditutup", dan tautan "Coba
  buka lagi" selama kodenya belum dipakai.
- **Batal** → `openassistant://signin?error=access_denied&state={state}`.
- Peran tanpa izin `robots.update` (mis. Auditor) mendapat penjelasan, dan tombolnya mati.

## 5.2 `POST /api/auth/assistant/token` (tanpa token)

```json
{ "code": "…", "codeVerifier": "…", "machineName": "DESKTOP-ILR0BGM", "clientVersion": "1.0.0.0" }
```
→ `200` (`Cache-Control: no-store`)
```json
{ "token": "eyJ…", "expiresAt": "2026-10-01T04:00:00.000000Z", "refreshToken": "…",
  "user": { "username": "fajar", "displayName": "Fajar" },
  "robotName": "fajar-DESKTOP-ILR0BGM" }
```

| Galat | Arti |
|---|---|
| `400` `errorCode: invalid_request` | `code` atau `codeVerifier` kosong |
| `400` `errorCode: invalid_grant` | kode tidak dikenal, kedaluwarsa, atau sudah dipakai; atau `codeVerifier` salah |

- Setiap percobaan **menghabiskan** kodenya — juga yang gagal karena verifier salah.
- Kode yang dipakai **kedua kali** mencabut sambungan yang sudah terbit darinya.
- `machineName` kosong → dipakai `machine` yang disebut di peramban.

## 5.3 `POST /api/auth/assistant/refresh` dan `/logout` (tanpa token)

- `refresh` `{ "refreshToken": "…" }` → bentuk yang sama dengan 5.2: token **dan** refresh
  token baru (rotasi; yang lama langsung tidak berlaku). Refresh token LAMA yang dipakai lagi
  dianggap disalin orang lain: **seluruh sambungan dicabut**. `401 invalid_grant` = sambungan
  berakhir atau dicabut → tampilkan "Sesi berakhir" dan halaman Hubungkan. `400
  invalid_request` kalau kosong.
- `logout` `{ "refreshToken": "…" }` → `200 {"ok": true}`, idempoten. Untuk tombol Putuskan.

## 5.4 Token akses

- Token pengguna biasa (`Authorization: Bearer`), berlaku **1 jam**, membawa id sambungannya.
  Sambungan yang dicabut memutusnya **seketika**: `401 errorCode: AssistantSessionRevoked`.
- Izinnya = izin peran pengguna yang juga termasuk pekerjaan robot attended: `robots.read`,
  `robots.update` (denyut), `jobs.read`/`create`/`update`, `processes.read`, `packages.read`/`create`,
  `triggers.read` (halaman Jadwal), `logs.create`, `assets.read`, `queues.read`/`update`,
  `buckets.read`/`update`. Administrator pun tidak mendapat izin mengelola penyewa lewat token
  ini. Endpoint untuk orang hanya bisa dibaca (`GET /api/auth/me`, folder); mengubah profil
  atau sandi → `403`.
- Dipakai seperti akun robot v1: `POST /api/robots/{robotName}/heartbeat`,
  `GET /api/jobs/next?robot={robotName}`, laporan state, `POST /api/logs`, jadwal
  `GET /api/triggers?folderId=`, dan `session.json` job (activity).

## 5.5 Dasbor

- Menu profil › **Open Assistant tersambung**: mesin, robot, versi, terakhir aktif, dengan
  tombol **Cabut**.
- Semua sambungan seseorang dicabut otomatis saat ia mengganti sandi, sandinya direset admin,
  atau akunnya dinonaktifkan atau dihapus.

## 5.6 Jawaban pertanyaan PR #4

1. **Robot attended dibuat otomatis** saat masuk pertama: tipe `Attended`, pemilik = pengguna
   itu, masuk folder bawaan seperti robot baru lain. Namanya `{username}-{komputer}` (selain
   huruf, angka, titik, garis bawah, dan tanda hubung menjadi `-`), mis.
   `fajar-DESKTOP-ILR0BGM`. Kalau nama itu sudah dipakai robot lain (pemilik lain atau robot
   unattended) → `-2`, `-3`, dan seterusnya.
2. **Satu robot per pengguna + mesin**, bukan per pengguna: robot yang berdenyut dari dua
   komputer sekaligus berganti mesin setiap denyut, dan job untuknya bisa diambil komputer
   yang salah. Masuk lagi dari komputer yang sama memakai robot yang sama.
3. **Umur:** token akses 1 jam; refresh token 30 hari, bergeser (setiap pembaruan
   memperpanjangnya); kode 60 detik. **Tidak ada izin baru:** yang boleh menyambungkan adalah
   peran yang punya `robots.update` — izin denyut robot (Administrator, Automation Developer,
   Automation User, Robot). Token Open Assistant sendiri tidak bisa menyetujui sambungan baru.

## 5.7 Jawaban `CATATAN-IDENTITAS-OPEN-ASSISTANT.md`

1. **PC attended:** tonjolkan **Masuk lewat dasbor** — identitasnya pengguna, robotnya robot
   attended milik pengguna itu, seperti UiPath. Machine key untuk mesin unattended (robot
   diikat ke mesin, akun Windows robot). Machine key di PC attended tetap bisa (robot tipe
   unattended dengan akun Windows = orang yang memakai PC), tapi bukan jalur utamanya.
2. **Mesin tanpa robot:** halaman Machines kini menandai mesin yang agent-nya online tetapi
   belum melayani robot unattended mana pun ("Belum ada robot").
3. **Nama komputer:** halaman Machines menampilkan nama komputer dari login agent
   (`agentHostName`) di bawah nama mesin kalau keduanya berbeda.

---

# Bagian 6 — Mesin per folder (V12)

Seperti Machines di folder UiPath: mesin **didaftarkan** ke folder, terpisah dari penugasan
robot. Kemampuan `folder.machines` di `/api/health`.

## 6.1 Aturan

- Robot mengambil job sebuah folder hanya kalau (1) robotnya ditugaskan ke folder itu — atau
  job-nya menyebut robot itu langsung — **dan** (2) **mesinnya terdaftar di folder itu** dan
  keadaannya `Active`. Berlaku untuk `GET /api/jobs/next` (v1: Open Assistant)
  dan `POST /api/agent/jobs/claim` (v2). Yang tidak memenuhi: tidak mendapat job (seperti
  antrean kosong), bukan galat.
- Mesin robot v1 = mesin bernama `machineName` di denyutnya; robot v2 = mesin yang diikat.
- **Migrasi:** setiap mesin didaftarkan ke folder tempat robotnya bekerja; mesin tanpa robot
  ke folder bawaan (Shared). Setup yang ada tetap jalan.
- **Mesin baru** — dibuat di dasbor, lahir dari denyut robot, atau dari masuk Open Assistant
  — otomatis terdaftar di **Shared**, seperti robot baru. Untuk folder lain, admin
  mendaftarkannya: Setelan folder › tab **Mesin** › Tambah Mesin, atau **Daftarkan mesin** di
  tab Robot (robot yang mesinnya belum terdaftar diberi tanda). Subfolder baru mewarisi mesin
  induknya.
- **Attended juga:** PC orang yang memakai Open Assistant harus terdaftar di folder
  proses yang dijalankannya. Kalau job di folder selain Shared tidak pernah diambil, periksa
  ini dulu.
- Mesin yang ditanam server saat naik (nama host container) tidak didaftarkan ke folder mana
  pun.
- Mesin yang dikeluarkan dari folder tetap ada; job yang sedang berjalan di sana tidak
  dihentikan.

## 6.2 Keadaan dan status mesin

- `state` (Tenant › Robot › Mesin › Ubah): `Active` | `Maintenance` (sementara tidak
  mengambil job baru) | `Disabled` (tidak dipakai; juga tidak bisa didaftarkan ke folder).
  Job yang sedang berjalan dibiarkan selesai.
- `status` (dihitung server): `DISABLED` / `MAINTENANCE` dari keadaannya; `ONLINE` kalau
  Robot Agent-nya, atau robot v1 di sana, baru berdenyut; `DISCONNECTED` kalau pernah
  tersambung lalu hilang; selebihnya `OFFLINE`.

## 6.3 `POST /api/jobs` (Start Job, termasuk activity Studio)

Medan lama tetap. Tambahan opsional: `processId` (menentukan proses dan foldernya) dan
`machineId` (sama dengan `machineName`, lewat id). Penolakan baru:

| Kasus | Jawaban |
|---|---|
| Mesin yang diminta tidak terdaftar di folder proses (atau tidak dikenal) | `409`, `errorCode: MACHINE_NOT_ASSIGNED_TO_FOLDER` |
| Hanya `robotName`, dan mesin robot itu (yang dikenal) tidak terdaftar di folder proses | `409`, `MACHINE_NOT_ASSIGNED_TO_FOLDER` |
| Mesin terdaftar tapi tidak `ONLINE` | `409`, `errorCode: MACHINE_NOT_AVAILABLE`, `state` = statusnya |
| `processId` tidak dikenal | `404` |

"Mesin mana pun" (tanpa mesin) tetap diterima walau belum ada mesin online — job menunggu,
dan hanya diambil mesin folder itu. Jalankan Ulang job yang meminta mesin atau robot yang
mesinnya sudah dikeluarkan dari folder juga `409 MACHINE_NOT_ASSIGNED_TO_FOLDER`. Pemicu tidak
diperiksa saat membuat job (job-nya menunggu sampai mesinnya terdaftar).

```json
{ "error": "Mesin 'RPA-PROD-03' sedang offline, jadi tidak bisa dipilih. Pilih mesin yang online, atau Mesin mana pun.",
  "errorCode": "MACHINE_NOT_AVAILABLE", "state": "OFFLINE" }
```

## 6.4 Endpoint (token pengguna)

| Endpoint | Siapa / jawaban |
|---|---|
| `GET /api/folders/{folderId}/machines` | yang boleh membuka folder itu |
| `GET /api/folders/{folderId}/available-machines` | pengelola folder (`folders.update`); pemilik Folder Saya hanya melihat mesin tempat robotnya sendiri bekerja |
| `POST /api/folders/{folderId}/machines` `{"machineId"}` | sama; sudah terdaftar → `409 MACHINE_ALREADY_ASSIGNED`; Disabled → `400` |
| `POST /api/folders/{folderId}/machines/bulk` `{"machineIds": [...]}` | sama; satu transaksi (satu ditolak = semua batal), paling banyak 100 → `{"added", "skipped"}` |
| `DELETE /api/folders/{folderId}/machines/{machineId}` | sama; tidak terdaftar → `404` |
| `GET /api/processes/{processId}/available-machines?runtimeType=` | `jobs.create` + akses ke folder proses |

```json
{ "processId": "…", "processName": "Tagihan", "folderId": "…",
  "machines": [
    { "id": "…", "name": "RPA-PROD-01", "hostname": "rpa-prod-01", "type": "Standard",
      "state": "Active", "status": "ONLINE", "available": true, "slots": 2,
      "runtimes": { "Production": 2 }, "folderRobots": 1, "assignedAt": "…", "assignedBy": "admin" },
    { "id": "…", "name": "RPA-PROD-03", "hostname": null, "status": "OFFLINE", "available": false } ] }
```

`available` = bisa dipilih di Start Job (ONLINE dan punya runtime); yang lain dikirim supaya
bisa ditampilkan tidak aktif beserta statusnya. Tambah/hapus tercatat di Audit (komponen
Folder: "Tambah mesin" / "Keluarkan mesin").

## 6.5 Untuk sisi robot

- **Wajib: tidak ada.** Klien yang tidak mengenal medan atau endpoint baru tetap jalan.
- **Studio (activity / tombol Start Job):** tampilkan `error` dari jawaban `409` apa adanya;
  bercabang dengan `errorCode` kalau perlu. Kalau ada pilihan mesin, ambil dari
  `GET /api/processes/{id}/available-machines`, bukan `GET /api/machines`.
- **Open Assistant:** tidak ada perubahan; kalau job di folder selain Shared tidak
  pernah diambil, mesinnya belum terdaftar di folder itu (6.1).
- **Robot Agent:** tidak ada perubahan. `GET /api/agent/triggers` kini hanya menyebut pemicu
  di folder tempat mesinnya terdaftar (2.10).
