export type SignOutReason = "idle" | "manual" | "expired";

// ---------------------------------------------------------------------
// Bentuk data
// ---------------------------------------------------------------------

/**
 * ASSIGNED, PREPARING_SESSION, dan UNRESPONSIVE hanya dipakai job Robot Agent
 * unattended (kontrak v2): diambil agent, sesi Windows sedang disiapkan, dan
 * agent hilang kontak.
 */
export type JobState =
  | "PENDING"
  | "ASSIGNED"
  | "PREPARING_SESSION"
  | "RUNNING"
  | "UNRESPONSIVE"
  | "SUCCESSFUL"
  | "FAULTED"
  | "STOPPING"
  | "STOPPED";

export type Job = {
  id: string;
  processName: string;
  robotName: string | null;
  machineName: string | null;
  state: JobState;
  source: string;
  priority: string;
  progress: number;
  info: string | null;
  inputJson?: string | null;
  outputJson?: string | null;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
  folderId?: string | null;
  /** 2 = dijalankan Robot Agent unattended. */
  contractVersion?: number;
  /** Percobaan ke berapa; percobaan ulang otomatis menunjuk job lama lewat retryOf. */
  attempt?: number;
  retryOf?: string | null;
  retried?: boolean;
  /** Kode kegagalan untuk mesin, mis. SessionPreparationFailed, WorkflowFailed, AgentLost. */
  errorCode?: string | null;
  /** Kegagalannya disimpulkan Orchestrator (robot hilang), bukan dilaporkan robot. */
  failureInferred?: boolean;
  leaseExpiresAt?: string | null;
  runningAt?: string | null;
  unresponsiveSince?: string | null;
  stopRequestedAt?: string | null;
  sessionId?: number | null;
  windowsUser?: string | null;
  executorPid?: number | null;
  timeoutSeconds?: number | null;
  stopGraceSeconds?: number | null;
  packageName?: string | null;
  packageVersion?: string | null;
  packageSha256?: string | null;
  attachmentCount?: number;
  /** Tipe runtime yang diminta — atau yang dipakai, sesudah diambil robot. */
  runtimeType?: string | null;
  /** Proses background (V31): tidak memakai layar, jalan di samping job lain robot itu. */
  isBackground?: boolean;
  /** Robot dan mesin yang DIMINTA saat job dibuat; robotName/machineName adalah yang menjalankannya. */
  targetRobotName?: string | null;
  targetMachineName?: string | null;
  /** Job lama yang dijalankan ulang menjadi job ini. */
  restartedFrom?: string | null;
  /** Batas waktu menunggu (V40) dalam menit; null = tanpa batas waktu. */
  pendingTimeoutMinutes?: number | null;
  /** Kapan batas waktu menunggu habis: createdAt + pendingTimeoutMinutes. */
  pendingExpiresAt?: string | null;
  /** Diminta dimatikan paksa: robot menerima KillJob tanpa menunggu jeda berhenti. */
  killRequestedAt?: string | null;
  /** Dasbor meminta jeda. Job tetap RUNNING. */
  pauseRequested?: boolean;
  /** Menurut robot: job ini sedang ditahan (hanya selama RUNNING). */
  paused?: boolean;
  /** Siapa yang menjeda, menurut robot: dari dasbor, atau tombol Jeda di PC robot. */
  pauseSource?: "dashboard" | "local" | null;
  pausedAt?: string | null;
  /** Lama jeda yang sudah selesai, detik. */
  pausedSeconds?: number;
};

/**
 * Status mesin (V12), dihitung server: DISABLED dan MAINTENANCE dari keadaan
 * yang diatur orang; ONLINE kalau agent atau robot v1-nya baru berdenyut;
 * DISCONNECTED kalau pernah tersambung; selebihnya OFFLINE.
 */
export type MachineStatus = "ONLINE" | "OFFLINE" | "DISCONNECTED" | "MAINTENANCE" | "DISABLED";

/** Keadaan mesin yang diatur di halaman Mesin. Hanya Active yang mengambil job baru. */
export type MachineState = "Active" | "Maintenance" | "Disabled";

/** Mesin yang terdaftar di sebuah folder (GET /api/folders/{id}/machines). */
export type FolderMachine = {
  id: string;
  name: string;
  /** Nama komputer menurut Robot Agent; null kalau belum pernah tersambung. */
  hostname: string | null;
  type: string;
  state: MachineState;
  status: MachineStatus;
  slots: number;
  /** Robot FOLDER INI yang bekerja di mesin itu. */
  folderRobots: number;
  /** Tipe runtime → jumlah. */
  runtimes: Record<string, number>;
  assignedAt?: string;
  assignedBy?: string | null;
};

/** Mesin Start Job untuk satu proses: yang terdaftar di folder PROSESNYA. */
export type ProcessMachine = {
  processId: string;
  processName: string;
  folderId: string;
  /** available: bisa dipilih — ONLINE dan punya runtime. Yang lain tampil mati. */
  machines: (FolderMachine & { available: boolean })[];
};

/** Pilihan Execution settings Start Job untuk satu folder (GET /api/jobs/start-options). */
export type StartOptions = {
  /** Katalog tipe runtime, urutan tampil. */
  runtimeTypes: string[];
  /** Mesin yang terdaftar di folder ini dan punya runtime. */
  machines: { id: string; name: string; type: string; online: boolean; status: MachineStatus; runtimes: Record<string, number> }[];
  /** Robot folder ini yang bisa mengambil job di salah satu mesin itu. */
  robots: {
    name: string;
    type: string;
    status: "AVAILABLE" | "BUSY" | "DISCONNECTED";
    machineName: string;
    username: string | null;
    userDisplayName: string | null;
    /** Robot milik akun yang sedang membuka dasbor — "jalankan sebagai diri sendiri". */
    self: boolean;
  }[];
};

export type JobAttachment = {
  id: string;
  kind: string;
  fileName: string | null;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
};

export type Robot = {
  id: string;
  name: string;
  machineName: string | null;
  username: string | null;
  type: string;
  environment: string | null;
  description: string | null;
  status: "AVAILABLE" | "BUSY" | "DISCONNECTED";
  cpuPercent: number;
  memoryMb: number;
  lastHeartbeatAt: string | null;
  createdAt: string;
  /** Nama folder bersama tempat robot ini ditugaskan. */
  folders?: string[] | null;
  /** Mesin tempat Robot Agent melayani robot ini (robot unattended). */
  machineId?: string | null;
  windowsUsername?: string | null;
  /** Sandinya sendiri tidak pernah dikirim ke dasbor. */
  hasWindowsPassword?: boolean;
  windowsPasswordLocal?: boolean;
  sessionPolicy?: "Logoff" | "KeepLoggedIn";
  backgroundSessionMode?: BackgroundSessionMode;
  /** Dari denyut Robot Agent. */
  agentState?: "Idle" | "Busy" | "Error" | null;
  sessionId?: number | null;
  sessionState?: string | null;
  sessionReady?: boolean | null;
  reasonCode?: string | null;
  reasonText?: string | null;
  executorState?: string | null;
  executorPid?: number | null;
  /** Mis. LogonFailed — robot tidak diberi job sampai sandinya diganti. */
  needsAttention?: string | null;
  currentJobId?: string | null;
  currentJobProcess?: string | null;
  currentJobState?: JobState | null;
  /** Semua job Robot Agent yang sedang berjalan; bisa lebih dari satu dengan proses background (V31). */
  activeJobs?: number;
  /** Resolusi sesi unattended (V13); 0 = bawaan agent (1024x768). */
  resolutionWidth?: number;
  resolutionHeight?: number;
  /** 0 (bawaan), 15, 16, 24, atau 32. */
  resolutionDepth?: number;
  /** Sedang menjalankan automasi lokal Open Assistant (V14) sejak kapan; null = tidak. */
  busyLocalSince?: string | null;
  busyLocalName?: string | null;
  busyLocalTrigger?: LocalTrigger | null;
};

/** Pemicu jalan automasi (V14): job Orchestrator, Play manual, atau jadwal lokal Open Assistant. */
export type RunTrigger = "job" | "manual" | "local-schedule";
export type LocalTrigger = Exclude<RunTrigger, "job">;

export type Machine = {
  id: string;
  name: string;
  type: string;
  licenseKey: string | null;
  description: string | null;
  robotCount: number;
  createdAt: string;
  /** Berapa job Robot Agent boleh berjalan bersamaan. */
  slots?: number;
  leaseSeconds?: number;
  hasKey?: boolean;
  keyPrefix?: string | null;
  keyCreatedAt?: string | null;
  agentVersion?: string | null;
  agentOs?: string | null;
  agentHostName?: string | null;
  maxInteractiveSessions?: number | null;
  agentCpuPercent?: number | null;
  agentMemoryUsedMb?: number | null;
  agentMemoryTotalMb?: number | null;
  lastAgentLoginAt?: string | null;
  lastAgentHeartbeatAt?: string | null;
  agentOnline?: boolean;
  unattendedRobotCount?: number;
  activeJobs?: number;
  /** Job background (V31) punya batas sendiri, di luar slot. */
  activeBackgroundJobs?: number;
  maxBackgroundJobs?: number;
  /** Batas menurut Robot Agent-nya; null = agent itu belum mengenal job background. */
  agentMaxBackgroundJobs?: number | null;
  /** Tipe runtime → jumlah. Jumlahnya adalah slot mesin: job yang boleh berjalan bersamaan. */
  runtimes?: Record<string, number>;
  state?: MachineState;
  status?: MachineStatus;
  /** Folder bersama tempat mesin ini terdaftar. */
  folders?: string[] | null;
};

/** Tempat proses background robot berjalan (V32); Session 0 tidak butuh akun robot login. */
export type BackgroundSessionMode = "UserSession" | "Session0RobotAccount" | "Session0LocalService";

/** Setelan robot yang bisa diubah dari dasbor (POST/PUT /api/robots). */
export type RobotSettings = {
  type?: string;
  machineName?: string;
  description?: string;
  windowsUsername?: string;
  /** Hanya bisa ditulis. */
  windowsPassword?: string;
  windowsPasswordLocal?: boolean;
  sessionPolicy?: "Logoff" | "KeepLoggedIn";
  backgroundSessionMode?: BackgroundSessionMode;
  /** Resolusi sesi unattended (V13): lebar dan tinggi berpasangan, 0 = bawaan. */
  resolutionWidth?: number;
  resolutionHeight?: number;
  resolutionDepth?: number;
};

export type Environment = {
  id: string;
  name: string;
  description: string | null;
  robotCount: number;
  createdAt: string;
};

export type Process = {
  id: string;
  name: string;
  packageName: string | null;
  packageVersion: string | null;
  environment: string | null;
  /** Versi paketnya proses background (V31). */
  isBackground?: boolean;
  description: string | null;
  jobCount: number;
  lastRunAt: string | null;
  createdAt: string;
  folderId: string;
  /** Pekerjaan yang belum selesai: PENDING, RUNNING, atau STOPPING. */
  activeJobs: number;
  /** Keadaan terjauh di antara pekerjaan itu; null kalau tidak ada. */
  activeState: JobState | null;
  /** Robot unattended: batas waktu job (null = tanpa batas), jeda berhenti, percobaan ulang otomatis. */
  timeoutSeconds?: number | null;
  stopGraceSeconds?: number;
  maxRetries?: number;
  /** Prioritas bawaan job — dipakai job yang dijalankan dengan prioritas Inherited. */
  priority?: string;
};

export type Package = {
  id: string;
  name: string;
  version: string;
  description: string | null;
  entryPoint: string | null;
  publishedBy: string | null;
  publishedAt: string;
  sizeBytes: number;
  sha256?: string | null;
  /** V17: STUDIO (Terbitkan dari OpenStudio) atau MANUAL_UPLOAD (Unggah Paket di dasbor). */
  source?: PackageSource;
  /** Berkas yang diunggah dan sidik SHA-256-nya; sha256 di atas adalah sidik isi yang disimpan. */
  sourceFileName?: string | null;
  sourceFileSha256?: string | null;
};

export type PackageSource = "STUDIO" | "MANUAL_UPLOAD";

/** GET /api/auth/session (V18). kind "token": server tidak menegakkan batas menganggurnya. */
export type SessionState = {
  kind: "dashboard" | "token";
  idleTimeoutEnabled: boolean;
  idleTimeoutMinutes: number;
  /** 0 = tanpa peringatan. */
  warningBeforeLogoutMinutes: number;
  lastActivityAt: string | null;
  idleExpiresAt: string | null;
  expiresAt: string | null;
  serverTime: string;
};

/** Tautan unduh installer Open Studio (V37). url null = belum diisi atau sudah dihapus. */
export type StudioInstallerLink = {
  url: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
};

/** Tenant › Setelan › Sesi & Keamanan (V18). */
export type SessionTimeoutSettings = {
  idleTimeoutEnabled: boolean;
  idleTimeoutMinutes: number;
  warningBeforeLogoutMinutes: number;
  updatedAt: string | null;
  updatedBy: string | null;
  minMinutes: number;
  maxMinutes: number;
  /** Kebijakan server: batas waktu tidak boleh dimatikan. */
  required: boolean;
  tokenLifetimeMinutes: number;
  durationOptions: number[];
  warningOptions: number[];
};

/** Jawaban POST /api/packages/upload (V17). */
export type UploadPackageResult = {
  ok: boolean;
  name: string;
  version: string;
  sizeBytes: number;
  sha256: string;
  entryPoint: string;
  source: PackageSource;
  /** ZIP: disimpan apa adanya; ZIP_IN_FOLDER dan NUPKG: isinya dipindah ke akar paket. */
  layout: "ZIP" | "ZIP_IN_FOLDER" | "NUPKG";
  converted: boolean;
  processName: string;
  processChange: "CREATED" | "UPDATED" | "UNCHANGED";
  dependencies: string[];
  /** V20: dependensi yang ada di feed library, "Id versi" — dipasang robot sendiri. */
  libraries?: string[];
  warnings: string[];
};

/** Satu versi library di feed library (V20). id adalah Id library dari .nuspec, bukan kunci baris. */
export type Library = {
  id: string;
  version: string;
  description: string | null;
  authors: string | null;
  /** Library OpenStudio, atau paket activity (V24) yang diunduh Robot Agent sendiri. */
  kind?: "Library" | "Activity";
  /** Jalur DLL di dalam .nupkg, mis. lib/net45/Tagihan.Umum.dll. */
  assemblyFile: string;
  /** Dependensi dari .nuspec, Id → versi. */
  dependencies: Record<string, string>;
  publishedBy: string | null;
  publishedAt: string;
  sizeBytes: number;
  sha256: string;
  sourceFileName: string | null;
};

/** Jawaban POST /api/libraries (V20). */
export type UploadLibraryResult = {
  ok: boolean;
  id: string;
  version: string;
  description: string | null;
  sizeBytes: number;
  sha256: string;
  assemblyFile: string;
  dependencies: Record<string, string>;
  warnings: string[];
  kind?: "Library" | "Activity";
};

/** Aplikasi eksternal (V27): OAuth 2.0 Client Credentials untuk memicu robot lewat API. */
export type ExternalApp = {
  id: string;
  name: string;
  description: string | null;
  clientId: string;
  authenticationMethod: string;
  status: "Active" | "Inactive";
  tokenTtlSeconds: number;
  scopes: string[];
  folderCount: number;
  processCount: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  lastTokenAt: string | null;
  lastUsedAt: string | null;
  secretCreatedAt: string;
  secretExpiresAt: string | null;
};

export type ExternalAppEvent = {
  action: string;
  detail: string | null;
  httpStatus: number | null;
  errorCode: string | null;
  resourceId: string | null;
  correlationId: string | null;
  createdAt: string;
};

export type ExternalAppDetails = ExternalApp & {
  folders: { id: string; name: string }[];
  processes: { id: string; name: string; folderId: string; folderName: string }[];
  recentEvents: ExternalAppEvent[];
  /** Hanya di jawaban buat dan ganti secret — sekali. */
  clientSecret?: string;
};

export type ExternalAppSettings = {
  scopes: string[];
  /** Bentuk UiPath (V28): OR.<Sumber>[.Read|.Write]; access ReadWrite, Read, atau Write. */
  scopeCatalog: { scope: string; resource: string; access: "ReadWrite" | "Read" | "Write" }[];
  authenticationMethods: string[];
  tokenTtlMinSeconds: number;
  tokenTtlMaxSeconds: number;
  tokenTtlDefaultSeconds: number;
  maxSecretLifetimeDays: number;
};

export type ExternalAppInput = {
  name: string;
  description?: string;
  authenticationMethod?: string;
  scopes: string[];
  folderIds: string[];
  processIds: string[];
  tokenTtlSeconds: number;
  status?: "Active" | "Inactive";
  secretLifetimeDays?: number | null;
};

/** Pemasang Robot Agent satu versi (V26). */
export type AgentUpdateVersion = {
  version: string;
  fileName: string | null;
  sizeBytes: number;
  sha256: string;
  releaseNotes: string | null;
  uploadedBy: string | null;
  uploadedAt: string;
};

/** Mesin di halaman Pembaruan Agent: versi, patokan, dan laporan terakhir agent. */
export type AgentUpdateMachine = {
  name: string;
  agentVersion: string | null;
  lastAgentHeartbeatAt: string | null;
  /** null = ikut sasaran penyewa, "none" = jangan perbarui, selain itu versi yang dipatok. */
  pinnedVersion: string | null;
  pinnedForce: boolean;
  agentUpdateId: string | null;
  agentUpdateState: string | null;
  agentUpdateFrom: string | null;
  agentUpdateTarget: string | null;
  agentUpdateError: string | null;
  agentUpdateMessage: string | null;
  agentUpdateReportedAt: string | null;
};

export type Trigger = {
  id: string;
  name: string;
  processName: string;
  robotName: string | null;
  type: string;
  cron: string | null;
  intervalMinutes: number;
  priority: string;
  timezone: string;
  runtimeType: string;
  enabled: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  createdAt: string;
  folderId?: string;
  /** Kalender hari non-kerja (V16); null = tanpa kalender. */
  calendarId?: string | null;
  calendarName?: string | null;
  /** Sesi sesudah job (V23): Logoff, KeepLoggedIn, atau null = ikut setelan robot. */
  sessionPolicy?: string | null;
  /** Pemicu antrean (type "Queue", V25): antrean dan aturannya; null untuk pemicu waktu. */
  queueName?: string | null;
  minNumberOfItems?: number | null;
  itemsActivationThreshold?: number | null;
  maxNumberOfPendingAndRunningJobsAllowed?: number | null;
  checkIntervalSeconds?: number | null;
  /** Batas waktu menunggu job-nya (V40), hanya pemicu waktu; null = tanpa batas waktu. */
  pendingTimeoutMinutes?: number | null;
};

/** Kalender hari non-kerja (V16), seperti Non-Working Days di UiPath. */
export type Calendar = {
  id: string;
  name: string;
  description: string | null;
  dayCount: number;
  /** Tanggal hari ini dan sesudahnya (menurut tanggal server). */
  upcomingDayCount: number;
  nextDay: string | null;
  triggerCount: number;
  createdAt: string;
  updatedAt: string;
};

export type CalendarDay = { date: string; note: string | null };

export type CalendarDetail = Calendar & {
  days: CalendarDay[];
  /** Pemicu yang memakainya, sebagai "folder / nama". */
  triggers: string[];
};

export type Queue = {
  id: string;
  name: string;
  description: string | null;
  maxRetries: number;
  acceptDuplicates: boolean;
  newCount: number;
  inProgressCount: number;
  successfulCount: number;
  failedCount: number;
  totalCount: number;
  createdAt: string;
  folderId: string;
  /** SLA antrean (V33); null kalau belum diatur. */
  slaMinutes: number | null;
  riskSlaMinutes: number | null;
  slaProcessName: string | null;
};

/** Rentang halaman Pemantauan. */
export type MonitoringInterval = "1h" | "1d" | "7d" | "30d";

/** Pekerjaan yang belum selesai; setiap pekerjaan di satu keadaan saja. */
export type JobStateCounts = {
  running: number;
  pending: number;
  stopping: number;
  /** Diminta dimatikan paksa. */
  terminating: number;
  suspended: number;
  /** Diminta lanjut sesudah dijeda, robotnya belum melaporkan sudah lanjut. */
  resumed: number;
};

/** Titik grafik: awalnya, lalu satu angka per deret. */
export type Timeline = { from: string; until: string; points: { start: string; [series: string]: string | number }[] };

export type MonitoringOverview = {
  jobStates: JobStateCounts;
  jobHistory: { successful: number; faulted: number; stopped: number };
  /** null untuk peran tanpa izin membaca antrean. */
  transactions: Timeline | null;
};

export type MonitoringMachine = {
  id: string;
  name: string;
  hostname: string | null;
  type: string;
  status: "ONLINE" | "DISCONNECTED" | "OFFLINE" | "MAINTENANCE" | "DISABLED";
  runtimes: number;
  inUse: number;
  lastHeartbeatAt: string | null;
};

export type MonitoringProcesses = {
  processes: { id: string; name: string; folderId: string; folderName: string; status: string }[];
  jobStates: JobStateCounts;
  runningJobs: { id: string; processName: string; robotName: string | null; startedAt: string; runningSeconds: number }[];
  completedJobs: Timeline;
};

export type MonitoringQueues = {
  queues: {
    id: string;
    name: string;
    folderId: string;
    folderName: string;
    status: string;
    remaining: number;
    inProgress: number;
    added: number;
  }[];
  transactions: Timeline;
};

/** Prakiraan SLA satu antrean; kolom SLA null kalau SLA-nya belum diatur. */
export type QueueSla = {
  id: string;
  name: string;
  folderId: string;
  folderName: string;
  processName: string | null;
  slaMinutes: number | null;
  riskSlaMinutes: number | null;
  inSla: number;
  atRisk: number;
  outSla: number;
  runningRobots: number;
  /** Rata-rata lama mengerjakan satu butir; null kalau belum ada yang berhasil. */
  handlingSeconds: number | null;
  riskBreaches: number;
  slaBreaches: number;
  riskRobots: number | null;
  slaRobots: number | null;
  status: "NO_SLA" | "OK" | "RISK" | "BREACH";
};

export type QueueItem = {
  id: string;
  reference: string | null;
  priority: string;
  status: string;
  content: string | null;
  output: string | null;
  exception: string | null;
  retries: number;
  robotName: string | null;
  createdAt: string;
  startedAt: string | null;
  endedAt: string | null;
};

/**
 * Aset, termasuk kredensial: sejak V3 kredensial adalah aset bertipe
 * Credential, dengan nama pengguna di `username` dan kata sandi yang tidak
 * pernah dikirim ke peramban.
 */
export type Asset = {
  id: string;
  name: string;
  type: string;
  scope: string;
  /** Hanya untuk tipe Credential. */
  username: string | null;
  /** Selalu null untuk Credential dan Secret; lihat `hasValue`. */
  valueText: string | null;
  hasValue: boolean;
  description: string | null;
  createdAt: string;
  updatedAt: string | null;
  folderId: string;
};

export type Bucket = {
  id: string;
  name: string;
  description: string | null;
  fileCount: number;
  totalBytes: number;
  createdAt: string;
  folderId: string;
};

export type BucketFile = {
  id: string;
  fileName: string;
  contentType: string | null;
  sizeBytes: number;
  uploadedBy: string | null;
  uploadedAt: string;
};

export type LogLine = {
  id: number;
  level: string;
  message: string;
  robotName: string | null;
  machineName: string | null;
  /** Akun Windows tempat robot berjalan ("VM-01\robot"), kalau diketahui. */
  hostIdentity?: string | null;
  processName: string | null;
  jobId: string | null;
  loggedAt: string;
  /** Pemicu jalannya (V14); null untuk baris Orchestrator yang tidak menyebut pekerjaan. */
  trigger?: RunTrigger | null;
  /** Field log dari robot (V22), mis. logF_TransactionStatus; null untuk baris tanpa field. */
  fields?: Record<string, string> | null;
};

/**
 * Saringan catatan — sama untuk daftar, pilihan saringan, dan ekspor.
 * Yang kosong tidak membatasi; yang terisi digabung dengan AND di server.
 */
export type LogFilters = {
  level?: string[];
  robot?: string;
  process?: string;
  jobId?: string;
  folderId?: string | null;
  machine?: string;
  host?: string;
  /** 15m, 30m, 1h, 6h, 12h, 24h, today, yesterday, 7d, custom; kosong = semua waktu. */
  time?: string;
  /** Batas rentang custom, ISO-8601. */
  from?: string;
  to?: string;
  /** Potongan teks di pesan. */
  q?: string;
  /** Pemicu jalan (V14). */
  trigger?: RunTrigger | "";
  /** Field log (V22): baris yang membawa field ini... */
  field?: string;
  /** ...dengan nilai persis ini; kosong = asal field-nya ada. */
  fieldValue?: string;
};

export type Alert = {
  id: number;
  severity: string;
  title: string;
  message: string | null;
  source: string | null;
  isRead: boolean;
  createdAt: string;
};

export type User = {
  id: string;
  username: string;
  displayName: string;
  email: string | null;
  /** Peran utama (Administrator kalau dipegang) — satu nama, untuk klien lama. */
  role: string;
  /** V35: semua peran pengguna; yang pertama sama dengan role. Izinnya digabung. */
  roles?: string[];
  isActive: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  /** Nama folder tempat pengguna ini ditugaskan. */
  folders?: string[] | null;
  /** V19: LOCAL (akun lokal) atau AD (Windows Active Directory). */
  authProvider?: "LOCAL" | "AD";
  /** Nama Windows AD (sAMAccountName). */
  adUsername?: string | null;
  /** objectGUID akun AD; null = belum tertaut (ditautkan saat masuk pertama). */
  adObjectGuid?: string | null;
  adLinkedAt?: string | null;
  createdBy?: string | null;
  updatedAt?: string | null;
  updatedBy?: string | null;
  /** V34: akun lokal yang wajib mengganti sandinya saat masuk berikutnya. */
  mustChangePassword?: boolean;
};

/** GET /api/auth/methods — cara masuk yang tersedia (V19). */
export type AuthMethods = { local: boolean; ad: { enabled: boolean; label: string } };

/** GET /api/users/ad-lookup (V19). */
export type AdLookup = {
  enabled: boolean;
  /** Ada akun layanan untuk mencari akun; tanpa itu identitas ditautkan saat masuk pertama. */
  lookupAvailable: boolean;
  label: string;
  found: boolean | null;
  samAccountName: string | null;
  displayName: string | null;
  email: string | null;
  objectGuid: string | null;
  distinguishedName: string | null;
  accountEnabled: boolean | null;
  /** Pengguna Open Orchestrator yang sudah memakai akun AD ini. */
  linkedTo: string | null;
};

export type Role = {
  id: string;
  name: string;
  description: string | null;
  /** Pola dipisah koma: "*", "processes.*", "*.read", "processes.read". */
  permissions: string | null;
  userCount: number;
  /** Administrator: tidak bisa diubah atau dihapus. */
  locked: boolean;
};

/** Satu baris matriks izin: sumber dan tindakan yang berlaku untuknya. */
export type PermissionResource = { resource: string; actions: string[] };

/** Orang yang sedang masuk, beserta izin perannya. */
/** Open Assistant yang tersambung atas nama pengguna ini (masuk lewat dasbor). */
export type AssistantConnection = {
  id: string;
  machineName: string;
  robotName: string;
  clientVersion?: string | null;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  /** Sambungan yang sedang dipakai memanggil API ini. */
  current?: boolean;
};

export type Profile = User & {
  tenantName: string;
  tenantDisplayName?: string | null;
  /** Pola izin peran; lihat lib/permissions.ts. */
  permissions?: string[];
};

export type Tenant = {
  id: string;
  name: string;
  displayName: string;
  userCount: number;
  robotCount: number;
  createdAt: string;
};

export type License = {
  id: string;
  product: string;
  total: number;
  used: number;
  expiresAt: string | null;
};

export type Settings = {
  tenant: string;
  serverTime: string;
  displayTimezone: string;
  robotOfflineAfterSeconds: number;
  tokenLifetimeHours: number;
  database: string;
  counts: { users: number; robots: number; processes: number; jobs: number; logs: number };
};

// ---------------------------------------------------------------------
// Folder
// ---------------------------------------------------------------------

export type FolderNode = {
  id: string;
  parentId: string | null;
  name: string;
  description: string | null;
  isDefault: boolean;
  /** Folder Saya: hanya terlihat oleh pemiliknya. */
  personal: boolean;
  createdAt: string;
};

export type FolderTree = {
  folders: FolderNode[];
  personal: FolderNode | null;
  /** Administrator: boleh membuat, mengubah, dan menghapus folder. */
  canManage: boolean;
};

/** Baris halaman pengelolaan folder: termasuk Folder Saya setiap orang, beserta isinya. */
export type ManagedFolder = FolderNode & {
  ownerUsername: string | null;
  childCount: number;
  processCount: number;
  triggerCount: number;
  queueCount: number;
  assetCount: number;
  bucketCount: number;
  userCount: number;
  robotCount: number;
};

export type FolderMembers = {
  folder: FolderNode;
  users: { id: string; username: string; displayName: string; role: string; roles?: string[]; isActive: boolean; assignedAt: string }[];
  robots: {
    id: string;
    name: string;
    machineName: string | null;
    type: string;
    assignedAt: string;
    /** Mesin tempat robot itu bekerja; null kalau mesinnya belum dikenal. */
    machineId?: string | null;
    /** Mesin robot itu terdaftar di folder ini; kalau tidak, robotnya tidak mengambil job folder ini. */
    machineRegistered?: boolean;
  }[];
  canManageUsers: boolean;
  canManageRobots: boolean;
  /** Boleh mendaftarkan dan mengeluarkan mesin folder ini. */
  canManageMachines: boolean;
};

// ---------------------------------------------------------------------
// Dasbor, audit
// ---------------------------------------------------------------------

/** Rentang waktu di dasbor: hari, minggu, bulan, atau tahun INI — rentang kalender. */
export type Period = "today" | "week" | "month" | "year";

/** Angka pekerjaan sepanjang satu periode. */
export type PeriodFigures = {
  /** Hari pertama periodenya, YYYY-MM-DD di zona tampilan server. */
  start: string;
  successful: number;
  faulted: number;
  stopped: number;
  /** Pekerjaan yang DIBUAT sepanjang periode, apa pun keadaannya. */
  total: number;
  /** Dari pekerjaan yang sudah selesai saja; 100 kalau belum ada yang selesai. */
  successRate: number;
};

/**
 * Satu irisan donat per proses. Anggotanya sama untuk keempat periode, dalam
 * urutan yang sama — warnanya mengikuti urutan itu. `other` menggabungkan
 * proses selebihnya.
 */
export type ProcessSlice = { name: string | null; count: number; other: boolean; processes?: number };

export type Dashboard = {
  robots: { total: number; available: number; busy: number; disconnected: number };
  jobs: {
    running: number;
    pending: number;
    stopping: number;
    successfulToday: number;
    faultedToday: number;
    totalToday: number;
  };
  /**
   * Keempat periode sekaligus: setiap donat di dasbor memilih rentangnya
   * sendiri, dan berganti pilihan tidak perlu menunggu permintaan baru.
   */
  periods: Record<Period, PeriodFigures>;
  processBreakdown: Record<Period, ProcessSlice[]>;
  queues: { total: number; newItems: number; inProgress: number; failed: number };
  library: {
    processes: number;
    packages: number;
    assets: number;
    queues: number;
    triggers: number;
    triggersEnabled: number;
    buckets: number;
    users: number;
    robots: number;
    machines: number;
  };
  successRate: number;
  unreadAlerts: number;
  jobsInProgress: Job[];
  activeRobots: (Robot & { runningJobs: number })[];
  upcomingTriggers: Trigger[];
  recentAlerts: Alert[];
  queueSummary: {
    name: string;
    newCount: number;
    inProgressCount: number;
    successfulCount: number;
    failedCount: number;
  }[];
  serverTime: string;
};

/**
 * Satu batang grafik. `bucket` adalah awal batangnya dalam waktu setempat
 * server, "YYYY-MM-DDTHH:mm" — jam untuk hari ini, hari untuk minggu dan
 * bulan, bulan untuk tahun.
 */
export type HistoryDay = { bucket: string; day: string; successful: number; faulted: number };

export type SearchHit = { kind: string; label: string; detail: string; page: string; folderId: string | null };

export type AuditEntry = {
  id: number;
  username: string | null;
  component: string;
  action: string;
  target: string | null;
  detail: string | null;
  createdAt: string;
};

export type LoginResult = {
  token: string;
  expiresInMinutes: number;
  userId: string;
  username: string;
  displayName: string;
  role: string;
  tenantId: string;
  tenantName: string;
  /** V34: sandi dari pengelola; dasbor meminta sandi baru sebelum apa pun. */
  mustChangePassword?: boolean;
  /** V35: semua peran; role = yang pertama. */
  roles?: string[];
};
