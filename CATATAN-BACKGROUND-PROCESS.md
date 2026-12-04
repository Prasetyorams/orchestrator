# Catatan Perubahan Repo Orchestrator (`Prasetyorams/orchestrator`) — Dukungan Banyak Background Process Paralel (1 PC, 1 Akun Windows)

Dokumen ini adalah spesifikasi teknis untuk tim **Open Orchestrator** (`Prasetyorams/orchestrator`) agar penjadwalan & eksekusi **banyak Background Process (API, Database, File) secara paralel pada 1 PC dan 1 akun Windows yang sama** bekerja penuh dari ujung ke ujung (*end-to-end*), setara dengan model **UiPath Background Process**.

> **Status sisi Open Studio, Open Assistant, dan Robot Agent (repo `Studio`, per 4 Des 2026):**
> Sudah dibangun dan lulus uji unit (agent tiruan, tanpa Orchestrator sungguhan), dirancang kompatibel mundur dengan Orchestrator versi saat ini (`V30`). **Belum dirilis dan belum diuji end-to-end** di VM/robot sungguhan — angka dan nama field di bawah bisa masih disesuaikan:
> - `project.json` menulis standar UiPath: `"runtimeOptions": { "requiresUserInteraction": false }`.
> - Open Studio menyediakan jenis proyek **Background Process**, pengaturan di **Project Settings**, dan aturan Workflow Analyzer **`OS-BGP-001`**.
> - Open Assistant sudah bisa menjalankan **1 Foreground (UI) + hingga 10 Background Process paralel** secara lokal/attended di 1 PC & 1 akun Windows.
> - Robot Agent: opsi **Session 0 per robot** (`backgroundSessionMode`, ala UiPath) — Background Process tanpa sesi Windows, sebagai akun robot atau Local Service. Lihat **§7**.
> - Robot Agent (`AgentJobHost`, `AgentV2Loop`, `AgentV2JobRunner`) sudah mendukung **1 job Foreground + hingga `maxBackgroundJobs` (bawaan 8) Background Process paralel** pada 1 robot/akun Windows, mengirim `activeJobIds[]` (semua job aktif), `pausedJobs[]`, `foregroundBusy`, `runningBackgroundJobs`, `maxBackgroundJobs`, serta opsi klaim `acceptForeground` / `acceptBackground`.
>
> **Yang masih membatasi jalur Unattended via Orchestrator saat ini** ada di sisi backend Orchestrator (4 titik penjaga di `AgentService.claim` & `JobRepository`), yang diuraikan lengkap di bawah ini.

---

## Ringkasan Akar Masalah di Orchestrator Saat Ini (per `V30`)

Pada `orchestrator/backend` saat ini:

1. **`PackageInspector` & `PackageService.java` (baris 264–272):** belum membaca `runtimeOptions.requiresUserInteraction` dari `project.json` di dalam `.nupkg`, sehingga Orchestrator tidak tahu apakah suatu paket/proses adalah **Foreground (UI)** atau **Background Process**.
2. **`AgentService.java` (`claim`, baris 299–313):**
   - Baris 303: `jobRepository.robotHoldsJob(robotId)` menolak **semua** klaim kedua untuk robot yang sama (*"Satu robot = satu akun Windows = satu job pada satu waktu"*), padahal untuk Background Process satu robot & satu akun Windows boleh memegang banyak job sekaligus.
   - Baris 307–310: `countHeldOnMachine(machineId) >= slots` memakai `effectiveSlots(slots, maxInteractiveSessions)` yang di Windows 10/11 terkunci di `1` sesi interaktif — sehingga Background Process ikut mengonsumsi slot desktop interaktif.
   - Baris 301: `Boolean.FALSE.equals(robot.get("sessionReady"))` menolak klaim Background Process ketika layar terkunci / belum ada sesi desktop interaktif.
   - Baris 302: `robot.get("busyLocalSince") != null` menolak klaim Background Process saat Open Assistant sedang menjalankan automasi lokal.
3. **`POST /api/agent/jobs/claim` (`AgentController.java:74-79`):** saat ini hanya meneruskan `robotId` dan belum membaca `acceptForeground` / `acceptBackground`, serta belum mengembalikan `isBackground` / `requiresUserInteraction` pada objek `job`.
4. **Kabar baik:** `POST /api/agent/heartbeat` (`AgentService.java:183-200`) **SUDAH** menerima `activeJobIds` berupa `List<UUID>` (`confirmHeldJobs`, `failUnreportedJobs`, `findFinishedAmong`) dan `pausedJobs` berupa list! Jadi jalur perpanjangan *lease* banyak job serentak pada dasarnya sudah siap.

---

## 1. Migrasi Basis Data (`V31__background_processes.sql`)

Letakkan di `backend/src/main/resources/db/migration/V31__background_processes.sql` (setelah `V30__assets_per_folder.sql`):

```sql
-- V31: Dukungan Background Process paralel (ala UiPath) pada satu PC & akun Windows

-- 1. Metadata paket & proses: apakah butuh interaksi UI desktop (bawaan TRUE = Foreground)
ALTER TABLE packages
    ADD COLUMN IF NOT EXISTS requires_user_interaction BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE processes
    ADD COLUMN IF NOT EXISTS requires_user_interaction BOOLEAN NOT NULL DEFAULT TRUE;

-- 2. Snapshot jenis eksekusi pada setiap job (supaya query klaim & slot cepat tanpa JOIN ulang)
ALTER TABLE jobs
    ADD COLUMN IF NOT EXISTS is_background BOOLEAN NOT NULL DEFAULT FALSE;

CREATE INDEX IF NOT EXISTS idx_jobs_machine_bg_state
    ON jobs (machine_id, is_background, state)
    WHERE contract_version = 2;

CREATE INDEX IF NOT EXISTS idx_jobs_robot_bg_state
    ON jobs (robot_id, is_background, state)
    WHERE contract_version = 2;

-- 3. Kapasitas paralel Background Process per mesin (terpisah dari slot sesi interaktif)
ALTER TABLE machines
    ADD COLUMN IF NOT EXISTS max_background_jobs INTEGER NOT NULL DEFAULT 8;

-- 4. Telemetri slot berjalan per robot (diisi dari heartbeat agent)
ALTER TABLE robots
    ADD COLUMN IF NOT EXISTS foreground_busy BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS running_background_jobs INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS max_background_jobs INTEGER NOT NULL DEFAULT 8;
```

---

## 2. Pembacaan `project.json` saat Publish / Upload Paket

### Berkas:
- `backend/src/main/java/com/openorchestrator/service/PackageInspector.java`
- `backend/src/main/java/com/openorchestrator/service/PackageService.java`
- `backend/src/main/java/com/openorchestrator/repository/PackageRepository.java`
- `backend/src/main/java/com/openorchestrator/repository/ProcessRepository.java`

### Yang perlu ditambahkan:
1. Di `PackageInspector`, saat membaca `project.json` dari isi `.nupkg` (sama seperti `projectDependencies(content)`):
   - Baca `runtimeOptions.requiresUserInteraction` (boolean, bawaan `true`).
   - Fallback bila tidak ada di dalam `runtimeOptions`: baca top-level `requiresUserInteraction` (boolean), atau `isBackgroundProcess` / `isBackground` (`true` → `requiresUserInteraction = false`).
2. Di `PackageService.store(...)` (dan endpoint upload `.nupkg` manual):
   - Simpan `requires_user_interaction` ke tabel `packages`.
   - Saat membuat atau memperbarui proses otomatis (`processRepository.insert` / `linkPackage` / saat user mengganti versi paket proses di UI): sinkronkan `processes.requires_user_interaction` dari paket terpilih (tetapi tetap boleh di-override manual oleh admin di halaman Process jika diinginkan).
3. Di `JobService.create(...)` / `TriggerService` saat membuat job `PENDING`:
   - Salin `is_background = NOT process.requires_user_interaction` ke baris `jobs` baru!
4. Sertakan field berikut di respons JSON (kompatibel mundur — aditif):
   - `GET /api/packages`: `"requiresUserInteraction": true|false`, `"isBackground": false|true`
   - `GET /api/processes`: `"requiresUserInteraction": true|false`, `"isBackground": false|true`
   - `GET /api/jobs` & `GET /api/jobs/{id}`: `"isBackground": false|true`

---

## 3. Kontrak API Agent v2 (`/api/agent/*`)

### 3.1. `POST /api/agent/login`
- **Permintaan dari Agent (sudah dikirim):**
  ```json
  {
    "machineKey": "oo_mk_...",
    "machineName": "VM-ROBOT-01",
    "agentVersion": "1.0.0",
    "os": "...",
    "maxInteractiveSessions": 1,
    "maxBackgroundJobs": 8
  }
  ```
- **Respons `machine` (tambahkan opsional):**
  ```json
  "machine": {
    "id": "...",
    "name": "VM-ROBOT-01",
    "slots": 1,
    "maxBackgroundJobs": 8,
    "leaseSeconds": 180
  }
  ```
- Tambahkan kemampuan `"agent.backgroundProcesses"` di `GET /api/health` (`capabilities[]`).

### 3.2. `POST /api/agent/heartbeat`
- **Permintaan dari Agent (sudah dikirim per robot):**
  ```json
  {
    "agentVersion": "1.0.0",
    "maxInteractiveSessions": 1,
    "maxBackgroundJobs": 8,
    "robots": [
      {
        "robotId": "...",
        "state": "Busy",
        "session": { "id": 2, "state": "Active", "windowsUser": "VM\\robot", "ready": true },
        "activeJobIds": ["job-fg-1", "job-bg-1", "job-bg-2", "job-bg-3"],
        "pausedJobs": [],
        "foregroundBusy": true,
        "runningBackgroundJobs": 3,
        "maxBackgroundJobs": 8
      }
    ]
  }
  ```
- **Perubahan di `AgentService.heartbeat(...)`:**
  - Simpan `foreground_busy`, `running_background_jobs`, `max_background_jobs` ke tabel `robots`.
  - Pastikan `confirmHeldJobs(tenantId, machineId, reportedJobIds)` tetap memperbarui lease untuk **seluruh** ID di `activeJobIds[]` (sudah mendukung list — pertahankan).
  - Untuk tampilan status robot di dasbor: bila `foreground_busy == false` dan `running_background_jobs > 0`, dasbor bisa menampilkan status informatif seperti `BUSY (3 BG)` / `AVAILABLE (3 BG)` agar operator tahu slot Foreground UI masih bebas sementara 3 Background Process sedang jalan.

### 3.3. `POST /api/agent/jobs/claim` (PALING PENTING!)
- **Permintaan dari Agent (sudah dikirim):**
  ```json
  {
    "robotId": "<uuid>",
    "acceptForeground": true,
    "acceptBackground": true
  }
  ```
  *(Bila `acceptForeground` / `acceptBackground` tidak dikirim oleh agent lama, anggap bawaannya `acceptForeground = true`, `acceptBackground = true` — namun untuk agent lama yang tidak mengirim `maxBackgroundJobs`, batasi tetap 1 job total agar tidak membanjiri agent lama!)*

- **Aturan Baru di `AgentService.claim(...)` (`AgentController.java:74` & `AgentService.java:285`):**

  Pisahkan pengecekan kelayakan menjadi dua jalur independen:

  1. **Kelayakan Foreground (`canClaimForeground`):**
     - `acceptForeground != false`
     - `robot.needsAttention == null` dan `agentState != "Error"`
     - `Boolean.TRUE.equals(robot.sessionReady)` *(wajib sesi desktop interaktif siap & tidak terkunci)*
     - `robot.busyLocalSince == null` *(tidak sedang menjalankan automasi Foreground lokal di Open Assistant)*
     - `!jobRepository.robotHoldsForegroundJob(robotId)` *(maks 1 job Foreground per robot)*
     - `jobRepository.countHeldForegroundOnMachine(machineId) < effectiveSlots` *(tetap mengikuti `effectiveSlots(machine.slots, machine.maxInteractiveSessions)`, yaitu 1 di Windows 10/11)*
     - `freeRuntimeTypes(machineId)` tidak kosong *(tetap mengikuti lisensi Unattended/Foreground)*

  2. **Kelayakan Background (`canClaimBackground`):**
     - `acceptBackground != false`
     - `robot.needsAttention == null` dan `agentState != "Error"`
     - **TIDAK** mewajibkan `sessionReady == true` *(Background Process boleh berjalan saat layar terkunci)*. Agent sendiri hanya mengirim `acceptBackground=true` bila sesi akun robot siap ATAU masih masuk dalam keadaan terkunci (`session.state = Locked`); tanpa sesi akun robot (`None`/`Disconnected`) agent tidak mengklaim, karena Background Process selalu dijalankan sebagai akun robot — tidak pernah sebagai akun service (LocalSystem). **Pengecualian:** robot dengan mode Session 0 (§7) — agent mengklaim Background Process walau tanpa sesi sama sekali, dan menjalankannya sebagai akun robot / Local Service di Session 0 (tetap bukan LocalSystem).
     - **TIDAK** mewajibkan `busyLocalSince == null` *(Background Process boleh berjalan bersamaan dengan Open Assistant lokal!)*
     - **TIDAK** memblokir jika robot sedang memegang job Foreground atau Background lain!
     - `jobRepository.countHeldBackgroundOnMachine(machineId) < effectiveMaxBackgroundJobs`
       di mana `effectiveMaxBackgroundJobs = min(machine.max_background_jobs, robot.max_background_jobs)` (bawaan `8`).
     - *(Opsional untuk agent lama)*: jika agent belum pernah melapor `maxBackgroundJobs` saat login/heartbeat, jatuh kembali ke aturan lama `robotHoldsJob == false`.

  3. **Query `JobRepository.claimNextForAgent(...)`:**
     - Jika `!canClaimForeground && !canClaimBackground` → kembalikan `Optional.empty()` (`204 No Content`).
     - Tambahkan filter `is_background` di `WHERE` query klaim:
       - `canClaimForeground && canClaimBackground`: boleh mengambil `is_background = TRUE` **maupun** `is_background = FALSE` (urut prioritas & FIFO seperti biasa).
       - `canClaimForeground && !canClaimBackground`: hanya `AND j.is_background = FALSE`.
       - `!canClaimForeground && canClaimBackground`: hanya `AND j.is_background = TRUE`.
     - Catatan: untuk job Background, tidak perlu mengurangi kuota slot `freeRuntimeTypes` Foreground (atau hitung kuota lisensi Background tersendiri sesuai kebijakan lisensi Orchestrator).

  4. **Respons JSON `POST /api/agent/jobs/claim`:**
     Tambahkan dua kolom berikut pada objek `job` (Agent sudah membacanya di `OpenOrchestratorAgentClient.ReadClaimedJob`):
     ```json
     {
       "job": {
         "id": "...",
         "processName": "SyncApiOrder",
         "isBackground": true,
         "requiresUserInteraction": false,
         "package": {
           "name": "SyncApiOrder",
           "version": "1.0.0",
           "sha256": "...",
           "sizeBytes": 12345,
           "url": "/api/packages/SyncApiOrder/1.0.0/content"
         }
       }
     }
     ```

### 3.4. Query Baru di `JobRepository.java`
Ganti / lengkapi helper pada baris 409–419:

```java
/** Jumlah job Foreground (UI) yang sedang dipegang mesin ini. */
public long countHeldForegroundOnMachine(UUID machineId) {
    return database.count(
        "SELECT count(*) FROM jobs WHERE machine_id = ? AND contract_version = 2 AND is_background = FALSE AND state IN " + HELD_STATES,
        machineId);
}

/** Jumlah Background Process yang sedang dipegang mesin ini. */
public long countHeldBackgroundOnMachine(UUID machineId) {
    return database.count(
        "SELECT count(*) FROM jobs WHERE machine_id = ? AND contract_version = 2 AND is_background = TRUE AND state IN " + HELD_STATES,
        machineId);
}

/** Apakah robot ini sedang memegang job Foreground (UI) — maksimal 1 per robot. */
public boolean robotHoldsForegroundJob(UUID robotId) {
    return database.exists(
        "SELECT count(*) FROM jobs WHERE robot_id = ? AND contract_version = 2 AND is_background = FALSE AND state IN " + HELD_STATES,
        robotId);
}
```

### 3.5. `POST /api/agent/jobs/{id}/state` & `POST /api/agent/logs` & Push WebSocket
- **`reportState`:** sudah berdasar `jobId` + `seq` per job (`lockById`) — aman dipanggil paralel dari banyak job sekaligus!
- **`writeLogs`:** sudah berdasar `(jobId, seq)` — aman dipanggil paralel!
- **Perintah `StopJob` / `KillJob` / `PauseJob` / `ResumeJob`:** sudah membawa `jobId` spesifik — Agent (`AgentJobHost.ApplyCommand`) meneruskannya hanya ke job dengan `jobId` tersebut tanpa menyentuh job paralel lainnya.
- **Push WebSocket (`jobAvailable`):** pastikan saat beberapa job Background di-start sekaligus (mis. Start Job dengan `jobsCount = 5` atau 5 proses Background berbeda), server tetap mendorong event `jobAvailable` ke mesin walau robot sudah memegang 1 job!

---

## 4. Perubahan Frontend Dasbor Orchestrator (Disarankan)

1. **Halaman Processes:**
   - Tampilkan lencana **`Background`** (mis. badge biru/ungu) bila `requiresUserInteraction === false`.
   - Saat tombol **Start Job** ditekan pada Background Process, izinkan memilih jumlah eksekusi paralel (`1..N`) pada robot yang sama (atau memilih beberapa Background Process untuk langsung jalan bersamaan di 1 robot).
2. **Halaman Machines:**
   - Tambahkan field **`Max Background Jobs`** (default `8`, rentang `1–64`) di form buat/ubah Machine, terpisah dari `Unattended Slots` (Interactive/Foreground).
3. **Halaman Robots & Monitoring:**
   - Tampilkan ringkasan slot aktif per robot, mis. `Foreground: Idle · Background: 3/8 berjalan`, dan tautan daftar semua `activeJobIds` yang sedang berjalan pada robot itu.
4. **Halaman Jobs:**
   - Tampilkan badge **`BG`** / **`Background`** pada baris job dengan `isBackground === true`, dengan tombol **Stop / Kill / Pause / Resume** per baris job (yang sudah memakai `jobId`).

---

## 5. Matriks Kompatibilitas Mundur (*Backward Compatibility*)

| Kombinasi Versi | Perilaku |
|---|---|
| **Studio / Assistant / Agent baru + Orchestrator lama (`V30`)** | ✅ Aman sepenuhnya. Open Assistant tetap bisa menjalankan banyak Background Process paralel secara lokal. Untuk Unattended via Orchestrator lama, Orchestrator mengabaikan field baru (`acceptForeground`, `acceptBackground`, `maxBackgroundJobs`, `foregroundBusy`, `runningBackgroundJobs`) dan tetap berjalan normal 1 job/robot tanpa galat HTTP 400. |
| **Agent lama + Orchestrator baru (`V31`)** | ✅ Aman bila `AgentService.claim` memeriksa: agent yang tidak mengirim `maxBackgroundJobs` saat login/heartbeat tetap dibatasi maksimal 1 job total. |
| **Studio / Assistant / Agent baru + Orchestrator baru (`V31`)** | ✅ Penuh (*end-to-end*): 1 PC & 1 akun Windows menjalankan **1 Foreground (UI) + banyak Background Process (API, DB, File) secara paralel**, baik dari Open Assistant maupun dari penjadwalan Unattended Orchestrator. |

---

## 6. Skenario Uji E2E yang Disarankan untuk Tim Orchestrator

1. **Publish Background Process dari Studio:** buat proyek Background Process di Studio (`runtimeOptions.requiresUserInteraction: false`), Publish ke Orchestrator → verifikasi `packages.requires_user_interaction = FALSE` dan `processes.requires_user_interaction = FALSE`.
2. **5 Background Process Paralel di 1 Robot & 1 Akun Windows:** jalankan 5 job Background Process (mis. 5 workflow HTTP API / DB / File yang masing-masing berdurasi 20 detik) ke 1 robot yang sama pada mesin Windows 10/11 (`slots = 1`, `max_background_jobs = 8`) → verifikasi ke-5 job berstatus `RUNNING` secara bersamaan, semua `activeJobIds` diperbarui lease-nya di heartbeat, dan semua berakhir `SUCCESSFUL`.
3. **1 Foreground UI + 3 Background Process Bersamaan:** jalankan 1 job Foreground UI + 3 job Background Process di 1 robot yang sama → verifikasi keempatnya `RUNNING` bersamaan; jika ada job Foreground ke-2 masuk antrean, job Foreground ke-2 tetap `PENDING` sampai Foreground ke-1 selesai!
4. **Stop/Kill Mandiri per Job:** saat 3 Background Process berjalan paralel di 1 robot, tekan **Stop** pada job #2 saja → verifikasi hanya job #2 yang `STOPPED`, sedangkan job #1 dan #3 tetap berjalan hingga `SUCCESSFUL`.
5. **Layar Terkunci (Background Process):** kunci layar Windows (Win+L) pada PC robot → jalankan Background Process dari Orchestrator → verifikasi job tetap ter-claim dan `SUCCESSFUL`, sementara job Foreground UI tetap menunggu sesi terbuka.

---

## 7. Mode Session 0 per Robot (`backgroundSessionMode`, ala UiPath)

> **Status sisi Robot Agent (repo `Studio`, 4 Des 2026):** sudah dibangun dan lulus uji unit (pembuat peluncur
> tiruan). Peluncur Windows sungguhan (`Session0ExecutorLauncher`: `LogonUser` + `CreateProcessAsUser` dari service
> LocalSystem) **terkompilasi, belum diuji** di VM/robot sungguhan.

UiPath menjalankan Background Process unattended di **Session 0** (tanpa sesi Windows interaktif, tanpa layar):
bawaannya sebagai *Local Service*, atau sebagai akun robot dengan kredensial dari Orchestrator
(`UIPATH_HEADLESS_WITH_USER=True` di mesin robot). Open Studio menyediakan hal yang sama, tetapi diatur **per robot
di Orchestrator** (keputusan pemilik repo Studio), bukan variabel lingkungan di mesin.

Bawaan saat ini (dan bila Orchestrator tidak mengirim field ini): Background Process berjalan di **sesi Windows akun
robot** (boleh terkunci; sesi dibuat lewat auto-logon / RDP loopback bila belum ada).

### 7.1. Nilai field

| `backgroundSessionMode` | Proses Background berjalan sebagai | Butuh sesi Windows akun robot? | Catatan |
|---|---|---|---|
| `UserSession` (bawaan) | akun robot, di sesinya | Ya | Perilaku sekarang. Office/COM paling aman. |
| `Session0RobotAccount` | akun robot, di Session 0 | **Tidak** | Setara `UIPATH_HEADLESS_WITH_USER=True`. **Wajib** `windowsPasswordLocal=false` + sandi Windows tersimpan di Orchestrator. Profil pengguna dimuat (HKCU, %APPDATA%); akses jaringan/DB Windows auth sebagai akun robot. |
| `Session0LocalService` | `NT AUTHORITY\LocalService`, di Session 0 | **Tidak** | Bawaan UiPath. Tanpa sandi, **tanpa identitas jaringan** (share/DB Windows auth gagal), tanpa akses ke berkas milik akun robot. |

Agent membaca nilai tanpa peduli huruf besar/kecil, `_`, dan `-` (mis. `SESSION0_ROBOT_ACCOUNT` juga diterima). Nilai
tak dikenal = `UserSession`. Job **Foreground** tidak terpengaruh mode ini.

### 7.2. Basis data

Tambahkan ke migrasi Background Process (`V31`, atau migrasi berikutnya bila `V31` sudah terpakai):

```sql
ALTER TABLE robots
    ADD COLUMN IF NOT EXISTS background_session_mode VARCHAR(32) NOT NULL DEFAULT 'UserSession'
    CHECK (background_session_mode IN ('UserSession', 'Session0RobotAccount', 'Session0LocalService'));
```

### 7.3. API agent

- **`POST /api/agent/login` → `robots[]`:** sertakan `"backgroundSessionMode"` per robot. Di kode saat ini cukup
  menambah kolom ke `RobotRepository.findForMachine(UUID machineId)` (yang juga membawa `resolution_*` untuk agent).
- **`POST /api/agent/jobs/{id}/windows-credential`:** **tidak berubah.** Untuk `Session0RobotAccount` agent memanggilnya
  tepat sebelum meluncurkan runtime, selagi job masih `PREPARING_SESSION` (syarat yang sudah ada di
  `AgentService.windowsCredential`). Sandi tidak disimpan agent dan tidak masuk log.
- **`POST /api/agent/jobs/claim`:** untuk robot Session 0, agent mengirim `acceptBackground=true` walau robot **tidak
  punya sesi Windows sama sekali** (`session.state = None`, `sessionReady=false`). Jadi penjaga `sessionReady` di
  `AgentService.claim` (lihat §3.3) **tidak boleh** menolak klaim Background Process bila `acceptBackground=true`.
  Job Foreground tetap butuh sesi siap (`acceptForeground` tetap `false` tanpa sesi).

### 7.4. Dasbor (Tenant › Robots)

- Pilihan **"Background Process dijalankan di"**: *Sesi Windows akun robot (bawaan)* / *Session 0 — akun robot* /
  *Session 0 — Local Service*, dengan teks bantuan batasannya (tanpa UI sama sekali; Office bisa tidak bekerja di
  Session 0; Local Service tanpa akses jaringan sebagai akun robot).
- Validasi: *Session 0 — akun robot* ditolak (atau diberi peringatan) bila sandi Windows robot disimpan di mesin
  (`windowsPasswordLocal=true`) atau belum diisi. Agent sendiri jatuh ke `UserSession` dan mencatat alasannya di
  log agent bila kombinasi ini tetap terkirim.
- Perubahan field dicatat di audit seperti field robot lain.

### 7.5. Hak Windows di mesin robot (untuk `Session0RobotAccount`)

Agent memakai `LogonUser` jenis **BATCH** (seperti Task Scheduler "jalankan walau pengguna tidak login"); bila akun
tak punya hak itu, dicoba **INTERACTIVE**. Akun robot perlu salah satu hak **"Log on as a batch job"** atau
**"Allow log on locally"** (Local Security Policy / GPO). Kalau keduanya tidak ada, job gagal `LogonFailed` dengan
pesan yang menyebut hak tersebut.

### 7.6. Kompatibilitas mundur

| Kombinasi | Perilaku |
|---|---|
| Agent baru + Orchestrator tanpa field | Field tidak dikirim → `UserSession` (perilaku sekarang). |
| Agent lama + Orchestrator dengan field | Agent mengabaikan field → `UserSession`. Dasbor sebaiknya memberi tahu bahwa mode Session 0 butuh Robot Agent versi baru. |
| Agent baru + Orchestrator dengan field | Penuh: Background Process jalan tanpa sesi Windows sesuai mode robot. |

### 7.7. Skenario uji E2E

1. Robot `Session0RobotAccount` (sandi di Orchestrator), **akun robot tidak login** (tidak ada sesi): Start Job
   Background Process berisi `whoami` → job `SUCCESSFUL` tanpa sesi RDP dibuat; keluaran = akun robot; proses
   runtime di sesi 0.
2. Robot `Session0LocalService`: job yang sama → keluaran `nt authority\local service`.
3. Robot `Session0RobotAccount` dengan sandi salah → job `FAULTED`, `errorCode = LogonFailed`, pesan tanpa sandi.
4. Robot `Session0…` menjalankan job **Foreground** → tetap menunggu/menyiapkan sesi Windows seperti biasa.
