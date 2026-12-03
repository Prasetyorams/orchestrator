# Aplikasi Eksternal — memicu robot unattended lewat API (V27)

Padanan **External Applications** di UiPath Orchestrator. Sistem lain, misalnya penjadwal, ERP,
atau middleware, masuk dengan **OAuth 2.0 Client Credentials**, lalu menjalankan proses lewat
**mesin eksekusi yang sama** dengan Start Job di dasbor. Job-nya tampil di halaman Pekerjaan
seperti job lain (sumber `ExternalApp`).

## 1. Arsitektur yang dipakai ulang

| Bagian | Yang dipakai |
|---|---|
| Autentikasi dasbor | JWT HS256 (`JwtService`) + `JwtAuthenticationFilter`, tidak diubah |
| Otorisasi | `PermissionInterceptor`: setiap endpoint punya aturan. Ditambah `Access.EXTERNAL` (token aplikasi + satu scope) |
| Izin peran | `PermissionCatalog`: sumber baru `externalApps` (read/create/update/delete); Administrator otomatis punya |
| Job | `JobService.create`, sama dengan Start Job. Klaim Robot Agent v2 (`claimNextForAgent`), push WebSocket, dan denyut tidak berubah |
| Pembatalan | `JobService.requestStop`, sama dengan tombol Hentikan: PENDING menjadi STOPPED, yang berjalan menjadi STOPPING lalu StopJob lewat denyut |
| Audit | Tabel `audit_logs` yang sudah ada (Tenant › Audit), ditambah kolom untuk panggilan aplikasi |
| Folder dan proses | Tabel `folders` dan `processes` yang sudah ada; batasan hanya menyimpan Id-nya |

## 2. Rancangan singkat

- **Token aplikasi terpisah dari token pengguna.**
  - Kuncinya diturunkan dari `JWT_SECRET` dengan HMAC berlabel (`openorchestrator/external-apps/v1`),
    jadi tidak perlu rahasia baru di `.env`.
  - Token pengguna gagal verifikasi di API eksternal, dan sebaliknya.
  - Yang diperiksa: HS256 saja, header `typ: at+jwt`, `iss = openorchestrator`,
    `aud = openorchestrator-external-api`, `exp` (selisih jam ±30 dtk), dan `gen`.
- **Tanda tangan sah saja tidak cukup.** Setiap panggilan memeriksa basis data:
  - aplikasi masih ada, `Active`, dan di penyewa yang sama;
  - `token_generation` sama dengan `gen` di token, karena generasi naik saat aplikasi dinonaktifkan,
    secret diganti, atau aplikasi dihapus. Token lama langsung mati, walau belum kedaluwarsa;
  - scope yang berlaku = scope token ∩ scope aplikasi **saat ini**.
- **Batasan akses:**
  - daftar folder: semua proses di folder itu;
  - daftar proses: hanya proses itu, dan harus di folder terpilih bila folder juga dipilih;
  - minimal salah satu wajib diisi; tanpa keduanya tidak ada yang boleh;
  - folder pribadi tidak pernah bisa dipilih.
- **Hanya robot unattended.**
  - Job aplikasi ditandai `jobs.unattended_only`. Klaim robot v1 (Open Assistant/attended,
    `/api/jobs/next`) melewatinya, dan klaim Robot Agent hanya memberikannya ke robot bertipe
    `Unattended`.
  - Folder tanpa robot Unattended yang terikat mesin terdaftar dan aktif di folder itu ditolak
    `409 NoUnattendedRobot`, tanpa membuat job.

## 3. Basis data (migrasi `V27__aplikasi_eksternal.sql`)

| Tabel / kolom | Isi |
|---|---|
| `external_apps` | Nama, keterangan, `client_id` (unik), `client_secret_hash` (BCrypt), `status` (Active/Inactive/Deleted), `token_ttl_seconds`, `token_generation`, waktu buat/ubah/token terakhir/pakai terakhir, `secret_created_at`, `secret_expires_at`, `created_by`, `deleted_at` |
| `external_app_scopes` | (aplikasi, scope); CHECK hanya scope yang dikenal. Sejak V28 bentuk UiPath `OR.*`; scope V27 dipetakan otomatis |
| `external_app_folders` | (aplikasi, folder) → `folders`, ON DELETE CASCADE |
| `external_app_processes` | (aplikasi, proses) → `processes`, ON DELETE CASCADE |
| `external_app_jobs` | job milik aplikasi (→ `jobs` CASCADE), `idempotency_key` unik per aplikasi, `request_sha256` |
| `jobs.unattended_only` | job yang hanya boleh diambil Robot Agent dengan robot Unattended |
| `audit_logs` + `external_app_id`, `http_status`, `correlation_id`, `error_code`, `resource_id` | jejak panggilan; tanpa secret, token, header, atau argumen |

Menghapus aplikasi bersifat **lunak**:
- status `Deleted`, hash secret dibuang, dan generasi token naik;
- jejak audit dan kaitan job tetap ada;
- penghapusan ditolak `409` selama job aplikasi itu belum berakhir.

## 4. Endpoint

### Token — `POST /api/oauth/token` (tanpa token)

Badan `application/x-www-form-urlencoded`:
- `grant_type=client_credentials`;
- kredensial lewat `client_id` + `client_secret` di badan, **atau** header
  `Authorization: Basic` (tidak keduanya);
- `scope` dipisah spasi; kalau kosong, semua scope aplikasi.

```json
{ "access_token": "<ACCESS_TOKEN>", "token_type": "Bearer", "expires_in": 900,
  "scope": "OR.Execution.Read OR.Jobs.Read OR.Jobs.Write" }
```

Galat berbentuk OAuth (`{"error": ..., "error_description": ...}`):

| Status | `error` | Kapan |
|---|---|---|
| 400 | `invalid_request` | badan bukan form-encoded, `grant_type` kosong, atau kredensial di dua tempat |
| 400 | `unsupported_grant_type` | selain `client_credentials` |
| 400 | `invalid_scope` | scope tak dikenal atau tidak diberikan ke aplikasi |
| 401 | `invalid_client` | client tak dikenal, secret salah, aplikasi nonaktif atau terhapus, secret kedaluwarsa. Jawabannya sengaja satu bentuk untuk semua sebab ini |
| 429 | `slow_down` | lebih dari 30 permintaan per menit per IP, atau 5 secret salah dalam 15 menit untuk satu client (dikunci 15 menit); `Retry-After: 60` |

Jawabannya selalu `Cache-Control: no-store`.

### API eksternal — `Authorization: Bearer <ACCESS_TOKEN>`

Semua jawaban membawa `X-Correlation-Id`: dari permintaan kalau ada, selain itu dibuat baru.

| Metode dan jalur | Scope | Isi |
|---|---|---|
| `GET /api/external/v1/processes` | `OR.Execution.Read` | Proses yang boleh dipakai: `processId`, `name`, `folderId`, `folderName`, `packageVersion`, `deployable`, `inputArguments` (dari XAML titik masuk) |
| `GET /api/external/v1/folders` | `OR.Folders.Read` | Folder yang diizinkan |
| `POST /api/external/v1/jobs` | `OR.Jobs.Write` | Membuat job. Badan `{processId, folderId?, inputArguments?}`; header `Idempotency-Key` opsional. **202** + `Location` |
| `GET /api/external/v1/jobs` | `OR.Jobs.Read` | Job milik aplikasi ini. Saringan: `folderId`, `processId`, `status`, `from`, `to` (ISO UTC), `page` (mulai 1), `size` (≤ 100) |
| `GET /api/external/v1/jobs/{jobId}` | `OR.Jobs.Read` | Satu job milik aplikasi ini |
| `POST /api/external/v1/jobs/{jobId}/cancel` | `OR.Jobs.Write` | Batalkan; **202** |

**Sejak V28** scope berbentuk UiPath (`OR.X` = baca dan tulis, `OR.X.Read`, `OR.X.Write`), dan API
eksternal juga membuka pemicu, antrean, aset, mesin, robot, catatan, audit, dan kalender. Daftar
lengkap endpoint dan scope-nya ada di **`DAFTAR-API-EKSTERNAL.md`**. Nama scope V27
(`processes:read`, `jobs:read`, `jobs:create`, `jobs:cancel`, `folders:read`) masih diterima
saat meminta token.

**Bentuk job.** `status` diturunkan dari keadaan job di Orchestrator apa adanya, dan `state` adalah
keadaan aslinya:

| `status` | `state` |
|---|---|
| `Pending` | PENDING, ASSIGNED, PREPARING_SESSION |
| `Running` | RUNNING, UNRESPONSIVE |
| `Stopping` | STOPPING |
| `Successful`, `Faulted`, `Stopped` | terminal |

`Running` hanya muncul sesudah Robot Agent melaporkannya.

```json
{ "jobId": "…", "status": "Pending", "state": "PENDING", "processId": "…", "processName": "Faktur",
  "folderId": "…", "createdAt": "2026-12-02T04:00:00Z", "startedAt": null, "endedAt": null,
  "terminal": false, "error": null }
```

Job `Faulted` membawa `"error": {"code": "<kode galat job>", "summary": "Job gagal. Rinciannya ada
di Open Orchestrator."}`. Pesan workflow tidak dibocorkan.

**Membuat job, berurutan:**
1. token;
2. scope;
3. aplikasi aktif;
4. proses ada **dan** boleh dipakai (`404` kalau tidak);
5. `folderId` (opsional) cocok;
6. `inputArguments` objek ≤ 64 KB; badan ≤ 128 KB (`413`);
7. Idempotency-Key: kunci sama dengan badan sama mengembalikan job yang sama
   (`Idempotent-Replayed: true`); badan lain `409 IdempotencyKeyReused`;
8. proses punya paket (`409 ProcessNotDeployable`);
9. argumen dicek terhadap `x:Members` XAML titik masuk: nama tak dikenal, argumen `Out`, dan tipe
   sederhana (String, Int, Double/Decimal, Boolean, DateTime) ditolak `400 InvalidArguments`;
10. ada robot Unattended untuk folder itu (`409 NoUnattendedRobot`);
11. robot/mesin pilihan (opsional; `robotId`|`robotName`, `machineId`|`machineName`) harus salah satu
    robot Unattended folder itu dan mesinnya (`409 RobotNotInFolder`, `409 MachineNotInFolder`,
    `400 RobotMachineMismatch`). Mesin yang dipilih harus online, seperti Start Job di dasbor
    (`409 MachineNotAvailable` + `state`);
12. `JobService.create`, dengan robot/mesin pilihan sebagai sasaran job (`target_robot_name`,
    `target_machine_name`). Klaim Robot Agent menghormati sasaran itu.

Ketersediaan slot dan konkurensi diputuskan saat klaim, seperti job lain: job menunggu `Pending`
sampai ada robot bebas. Tanpa pilihan robot/mesin, job tetap diterima walau semua Robot Agent folder
itu sedang offline, dan menunggu sampai salah satunya tersambung. Jawaban job membawa `robotName` dan
`machineName`: yang diminta selama menunggu, lalu yang menjalankan sesudah diambil.

**Kode galat API:**

| Status | Arti |
|---|---|
| 401 | token tidak ada atau tidak sah (`WWW-Authenticate: Bearer … error="invalid_token"`) |
| 403 | scope kurang (`error="insufficient_scope"`) |
| 404 | proses atau job tidak ada / bukan milik aplikasi |
| 400 | badan tidak sah (`InvalidRequest`, `InvalidArguments`, `RobotMachineMismatch`, …) |
| 409 | konflik (lihat di atas, dan `JobAlreadyFinished`) |
| 429 | lebih dari 120 panggilan per menit per aplikasi, atau lebih dari 30 job per menit |

### Dasbor — Tenant › Aplikasi Eksternal (izin `externalApps.*`)

| Metode dan jalur | Izin |
|---|---|
| `GET /api/external-apps?search=&status=` | read |
| `GET /api/external-apps/settings` | read (scope, batas umur token) |
| `GET /api/external-apps/catalog` | create/update (folder dan proses yang bisa dipilih) |
| `GET /api/external-apps/{id}` | read (rincian dan 25 peristiwa API terbaru) |
| `POST /api/external-apps` | create; jawabannya membawa `clientSecret` **sekali** |
| `PUT /api/external-apps/{id}` | update |
| `POST /api/external-apps/{id}/activate`, `/deactivate` | update |
| `POST /api/external-apps/{id}/secret` | update; secret baru sekali tampil |
| `DELETE /api/external-apps/{id}` | delete |

## 5. Contoh integrasi

Skrip lengkap ada di `tools/external-api/`:
- `sample-client.ps1`: PowerShell 5.1+, untuk Windows Server; **teruji** melawan backend uji;
- `sample-client.sh`: curl + jq.

Keduanya meminta token, membuat job dengan Idempotency-Key, lalu memantau sampai terminal atau
batas waktu. Kredensial **hanya** dari variabel lingkungan atau secret store, tidak pernah ditulis
di skrip.

```bash
curl -X POST "https://<ORCHESTRATOR_HOST>/api/oauth/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  --data-urlencode "grant_type=client_credentials" \
  --data-urlencode "client_id=$OO_CLIENT_ID" \
  --data-urlencode "client_secret=$OO_CLIENT_SECRET" \
  --data-urlencode "scope=OR.Jobs OR.Execution.Read"

curl -X POST "https://<ORCHESTRATOR_HOST>/api/external/v1/jobs" \
  -H "Authorization: Bearer $ACCESS_TOKEN" -H "Content-Type: application/json" \
  -H "Idempotency-Key: jadwal-2026-12-01" \
  -d '{"folderId":"<FOLDER_ID>","processId":"<PROCESS_ID>","inputArguments":{"ReferenceDate":"2026-12-01"}}'

curl "https://<ORCHESTRATOR_HOST>/api/external/v1/jobs/<JOB_ID>" -H "Authorization: Bearer $ACCESS_TOKEN"
```

```powershell
$token = (Invoke-RestMethod -Method Post -Uri "$env:OO_BASE_URL/api/oauth/token" `
  -ContentType 'application/x-www-form-urlencoded' -Body @{
    grant_type = 'client_credentials'; client_id = $env:OO_CLIENT_ID
    client_secret = $env:OO_CLIENT_SECRET; scope = 'OR.Jobs OR.Execution.Read' }).access_token
$job = Invoke-RestMethod -Method Post -Uri "$env:OO_BASE_URL/api/external/v1/jobs" `
  -Headers @{ Authorization = "Bearer $token"; 'Idempotency-Key' = 'jadwal-2026-12-01' } `
  -ContentType 'application/json' -Body (@{ processId = $env:OO_PROCESS_ID
    inputArguments = @{ ReferenceDate = '2026-12-01' } } | ConvertTo-Json)
Invoke-RestMethod -Uri "$env:OO_BASE_URL/api/external/v1/jobs/$($job.jobId)" -Headers @{ Authorization = "Bearer $token" }
```

Alamat untuk sistem lain:
- Docker: `http://<server>:8080`;
- Windows Server dengan `oo https`: `https://<alamat>:8443`.

## 6. Keamanan

- **Secret dan client ID:**
  - Client ID `oo_app_` + 128 bit acak, dan client secret `oo_cs_` + 256 bit acak, keduanya dari
    `SecureRandom`.
  - Yang disimpan hanya **BCrypt kekuatan 12** (spring-security-crypto, sudah ada, tanpa
    dependensi baru). Secret tampil sekali saat dibuat atau diganti dan tidak bisa diambil lagi,
    termasuk bila jawaban pembuatannya hilang.
  - Client tak dikenal tetap menjalankan satu BCrypt, supaya waktu jawabannya sama.
- **Token:**
  - Umur bawaan 15 menit, bisa diatur per aplikasi antara 5 dan 60 menit (batasnya di
    `application.yml`, lihat bagian 7).
  - Pencabutan seketika lewat generasi token.
- **Bukan bagian implementasi:** implicit flow, password grant, maupun refresh token.
- **Kebocoran:**
  - Secret, token, header Authorization, dan argumen proses tidak pernah dicatat, baik di
    audit_logs maupun di log aplikasi.
  - `SecretRedaction` juga menyensor `oo_cs_…`.
  - Jawaban yang membawa secret: `Cache-Control: no-store`.
- **IDOR:** setiap job dicari dengan **Id aplikasi + Id job + batasan proses saat ini**. Id
  folder, proses, atau penyewa dari pemanggil tidak pernah dipercaya; penyewa diambil dari
  aplikasinya.
- **Pembatas laju** di memori satu instance backend: token per IP dan per client, dan API per
  aplikasi dan per job.
- **HTTPS:** di produksi pakai gerbang `oo https` (Windows Server) atau reverse proxy TLS. Token
  pembawa tidak boleh lewat HTTP biasa di jaringan bersama.

## 7. Konfigurasi

Tidak ada variabel `.env` baru: kunci token diturunkan dari `JWT_SECRET`. Mengganti `JWT_SECRET`
membuat semua access token aplikasi (dan token pengguna) tidak berlaku. Client secret tidak
terpengaruh, jadi aplikasi cukup meminta token baru.

Opsional di `application.yml` (`openorchestrator.external-apps`):
- `token-ttl-min-seconds` (300);
- `token-ttl-max-seconds` (3600);
- `token-ttl-default-seconds` (900).

## 8. Membangun, migrasi, uji, dan deploy

```bash
cd backend && mvn -o test          # 441 uji unit
cd frontend && npx tsc --noEmit && npx next build
```

Migrasi V27 berjalan otomatis lewat Flyway saat backend menyala. Deploy sama seperti biasa:
1. cadangkan basis data (`pg_dump -Fc`);
2. `docker compose up -d --build backend frontend`;
3. periksa `flyway_schema_history` (27) dan `/api/health`.

## 9. Hasil uji

**Uji unit** (`ExternalAppSecurityTest`, `ExternalAppServicesTest`, dan `PermissionInterceptorTest`):
- secret dan BCrypt;
- token: terbit dan terbaca, kedaluwarsa, kunci lain, token pengguna ↔ token aplikasi, issuer,
  audience, `typ`, HS512, alg none;
- autentikasi API: tanpa token, generasi lama, nonaktif, scope dicabut, scope kurang, 429;
- endpoint token: berhasil, grant, client, secret, nonaktif, secret kedaluwarsa, scope, kunci
  brute force, batas per IP;
- argumen XAML; status job;
- pilihan robot/mesin: id atau nama, id + nama sekaligus, robot di mesin lain, tak dikenal.

**E2E 69 pemeriksaan** melawan backend dan PostgreSQL uji:
- formulir dasbor dan validasinya;
- secret sekali tampil, hash BCrypt;
- token form/Basic dan galat OAuth;
- token pengguna ↔ API eksternal;
- proses di luar izin; argumen salah tipe atau tak dikenal; `folderId` salah; 413;
- 202 + Location; job tampil di `/api/jobs` dengan sumber `ExternalApp`;
- Idempotency-Key: diulang dan dipakai ulang;
- Robot Agent mengambil job, status Pending → Running → Successful dari laporan robot;
- saringan dan halaman;
- aplikasi lain tidak bisa melihat atau membatalkan job; folder tanpa robot `409`;
- batal dengan dan tanpa scope;
- nonaktif, aktif lagi, ganti secret, kunci brute force;
- hapus ditolak selama ada job aktif, lalu berhasil;
- audit dengan status dan correlation ID, tanpa secret, token, atau argumen; log backend bersih;
- regresi masuk dasbor dan daftar job.

**E2E pilihan robot/mesin, 23 pemeriksaan:**
- `GET /robots` dan `/machines` memberi id untuk dipilih;
- `robotId` dan `machineName` diterima, lalu tersimpan sebagai sasaran job;
- tanpa pilihan, perilakunya tetap seperti sebelumnya;
- ditolak tanpa membuat job:
  - mesin offline (`409 MachineNotAvailable`, `state: OFFLINE`);
  - robot di mesin lain (`400`);
  - robot atau mesin tak dikenal (`409`);
  - robot Attended (`409`);
  - id rusak, atau id + nama sekaligus (`400`);
- `Idempotency-Key` dengan sasaran lain: `409`;
- Robot Agent mengambil job yang memilih robotnya; jawaban membawa `robotName`/`machineName`.

`sample-client.ps1` dijalankan sungguhan: job Pending → Running → Successful, keluar 0, keluaran
tanpa secret atau token.

## 10. Batasan yang diketahui

- **Pembatas laju dan penguncian brute force** di memori. Mulai ulang backend menghapusnya, dan
  lebih dari satu instance backend berarti batas per instance.
- **IP pemanggil** dibaca dari koneksi. Di belakang proxy (gerbang `oo https`, Docker), batas per
  IP berlaku untuk alamat proxy-nya.
- **Validasi argumen** hanya untuk tipe sederhana dan hanya kalau XAML titik masuk terbaca.
  Argumen wajib (`RequiredArgument`) belum diperiksa; tipe lain (larik, DataTable, objek)
  diserahkan ke executor.
- **Lisensi** belum ditegakkan Orchestrator untuk job mana pun.
- **Ketersediaan robot** diperiksa saat job dibuat (ada robot Unattended untuk folder itu). Robot
  yang sibuk membuat job menunggu `Pending`, seperti job dasbor; tidak ada batas waktu tunggu
  khusus.
- **Job `Running` yang dibatalkan** menjadi `Stopping` sampai Robot Agent menerima StopJob lewat
  denyut atau WebSocket.
- **Belum diuji:** dengan Robot Agent sungguhan di VM, dan lewat gerbang HTTPS `oo https`.
