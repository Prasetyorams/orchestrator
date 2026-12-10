import { api, del, download, get, post, put } from "@/services/httpClient";
import type {
  AdLookup,
  AgentUpdateMachine,
  AgentUpdateVersion,
  Alert,
  Asset,
  AssistantConnection,
  AuditEntry,
  AuthMethods,
  Bucket,
  BucketFile,
  Calendar,
  CalendarDay,
  CalendarDetail,
  Dashboard,
  Environment,
  ExternalApp,
  ExternalAppDetails,
  ExternalAppInput,
  ExternalAppSettings,
  FolderMachine,
  FolderMembers,
  FolderNode,
  FolderTree,
  HistoryDay,
  Job,
  JobAttachment,
  Library,
  License,
  LogFilters,
  LoginResult,
  LogLine,
  Machine,
  MachineState,
  ManagedFolder,
  MonitoringInterval,
  MonitoringMachine,
  MonitoringOverview,
  MonitoringProcesses,
  MonitoringQueues,
  Package,
  Period,
  PermissionResource,
  Process,
  ProcessMachine,
  Profile,
  Queue,
  QueueItem,
  QueueSla,
  Robot,
  RobotSettings,
  Role,
  SearchHit,
  SessionState,
  SessionTimeoutSettings,
  Settings,
  StartOptions,
  StudioInstallerLink,
  Tenant,
  Trigger,
  UploadLibraryResult,
  UploadPackageResult,
  User,
} from "@/types/api";

/**
 * Tingkat dikirim dipisah koma ("WARN,ERROR"), bukan larik: axios mengubah
 * larik menjadi level[]=..., dan nama berkurung itu tidak dikenali server
 * sebagai parameter "level". Nilai kosong tidak dikirim sama sekali.
 */
function buildLogParams(p?: LogFilters & { limit?: number }) {
  return {
    ...p,
    folderId: p?.folderId || undefined,
    level: p?.level?.length ? p.level.join(",") : undefined,
    robot: p?.robot || undefined,
    process: p?.process || undefined,
    jobId: p?.jobId || undefined,
    machine: p?.machine || undefined,
    host: p?.host || undefined,
    time: p?.time || undefined,
    from: p?.from || undefined,
    to: p?.to || undefined,
    q: p?.q?.trim() || undefined,
    trigger: p?.trigger || undefined,
    field: p?.field?.trim() || undefined,
    fieldValue: p?.field?.trim() ? p?.fieldValue?.trim() || undefined : undefined,
  };
}

/** Nama dalam jalur bisa berisi spasi dan garis miring; selalu disandikan. */
const encodeSegment = (s: string) => encodeURIComponent(s);

/** Parameter folder: dihilangkan sama sekali kalau tidak ada, bukan dikirim kosong. */
const inFolder = (folderId?: string | null) => (folderId ? { folderId } : undefined);

export const OpenOrchestratorApi = {
  /** client=dashboard: tokennya terikat sesi dasbor dengan batas waktu menganggur (V18). */
  login: (username: string, password: string) =>
    post<LoginResult>("/api/auth/login", { username, password, client: "dashboard" }),

  /** Masuk dengan akun Windows AD (V19): hanya pengguna yang didaftarkan admin. */
  loginAd: (username: string, password: string) =>
    post<LoginResult>("/api/auth/login/ad", { username, password, client: "dashboard" }),
  /** Cara masuk yang tersedia — tanpa token. */
  authMethods: () => get<AuthMethods>("/api/auth/methods"),

  /** Keluar: sesi dasbor dicabut di server (V18). */
  logout: () => post<{ ok: boolean }>("/api/auth/logout"),
  /** Keadaan sesi dan kebijakan batas waktunya — TIDAK dihitung aktivitas. */
  session: () => get<SessionState>("/api/auth/session"),
  /** Laporan aktivitas orang, juga tombol "Tetap masuk". 401 kalau sesinya sudah berakhir. */
  sessionActivity: () => post<SessionState>("/api/auth/session/activity"),
  sessionTimeout: () => get<SessionTimeoutSettings>("/api/settings/session-timeout"),
  saveSessionTimeout: (body: { idleTimeoutEnabled: boolean; idleTimeoutMinutes: number; warningBeforeLogoutMinutes: number }) =>
    put<SessionTimeoutSettings>("/api/settings/session-timeout", body),
  /** Tautan installer Open Studio (V37): dibaca semua yang sudah masuk, diubah dengan settings.update. null menghapusnya. */
  studioInstaller: () => get<StudioInstallerLink>("/api/settings/studio-installer"),
  saveStudioInstaller: (url: string | null) => put<StudioInstallerLink>("/api/settings/studio-installer", { url }),

  me: () => get<Profile>("/api/auth/me"),

  /** Nama tampilan dan surel milik sendiri; surel kosong berarti dihapus. */
  updateProfile: (body: { displayName: string; email: string }) => put<Profile>("/api/auth/me", body),

  changePassword: (currentPassword: string, newPassword: string) =>
    post<{ status: string }>("/api/auth/password", { currentPassword, newPassword }),

  // --- Open Assistant: masuk lewat dasbor ---
  /** Persetujuan di /assistant/connect: kode sekali pakai, sudah berbentuk tautan openassistant://. */
  assistantCode: (body: {
    client: string;
    redirectUri: string;
    codeChallenge: string;
    codeChallengeMethod: string;
    state: string;
    machine?: string | null;
  }) => post<{ redirectUrl: string; expiresAt: string }>("/api/auth/assistant/code", body),
  assistantSessions: () => get<AssistantConnection[]>("/api/auth/assistant/sessions"),
  revokeAssistantSession: (id: string) => del<{ ok: boolean }>(`/api/auth/assistant/sessions/${encodeSegment(id)}`),

  // --- folder ---
  folders: () => get<FolderTree>("/api/folders"),
  foldersManage: () => get<ManagedFolder[]>("/api/folders/manage"),
  createFolder: (body: { name: string; description?: string; parentId?: string | null }) =>
    post<{ ok: boolean; id: string }>("/api/folders", body),
  /** parentId disertakan hanya kalau foldernya dipindah; null berarti ke akar. */
  updateFolder: (id: string, body: { name: string; description?: string; parentId?: string | null }) =>
    put<{ ok: boolean }>(`/api/folders/${encodeSegment(id)}`, body),
  deleteFolder: (id: string) => del<{ ok: boolean }>(`/api/folders/${encodeSegment(id)}`),
  personalFolder: () => post<FolderNode>("/api/folders/personal"),
  folderMembers: (id: string) => get<FolderMembers>(`/api/folders/${encodeSegment(id)}/members`),
  assignUser: (id: string, username: string) => post<{ ok: boolean }>(`/api/folders/${encodeSegment(id)}/users`, { username }),
  unassignUser: (id: string, username: string) =>
    del<{ ok: boolean }>(`/api/folders/${encodeSegment(id)}/users/${encodeSegment(username)}`),
  assignRobot: (id: string, robotName: string) =>
    post<{ ok: boolean }>(`/api/folders/${encodeSegment(id)}/robots`, { robotName }),
  unassignRobot: (id: string, robotName: string) =>
    del<{ ok: boolean }>(`/api/folders/${encodeSegment(id)}/robots/${encodeSegment(robotName)}`),
  /** Mesin yang terdaftar di folder itu — hanya mesin ini yang menjalankan job folder itu. */
  folderMachines: (id: string) => get<FolderMachine[]>(`/api/folders/${encodeSegment(id)}/machines`),
  /** Mesin yang bisa didaftarkan: belum terdaftar, dan tidak dinonaktifkan. */
  availableFolderMachines: (id: string) => get<FolderMachine[]>(`/api/folders/${encodeSegment(id)}/available-machines`),
  /** Satu transaksi: satu mesin yang ditolak menggagalkan semuanya. */
  addFolderMachines: (id: string, machineIds: string[]) =>
    post<{ added: number; skipped: number }>(`/api/folders/${encodeSegment(id)}/machines/bulk`, { machineIds }),
  /** Mesinnya tetap ada; ia hanya tidak lagi menjalankan job folder ini. */
  removeFolderMachine: (id: string, machineId: string) =>
    del<{ ok: boolean }>(`/api/folders/${encodeSegment(id)}/machines/${encodeSegment(machineId)}`),

  // --- dasbor ---
  dashboard: (folderId?: string | null) => get<Dashboard>("/api/dashboard", inFolder(folderId)),
  history: (period: Period) => get<HistoryDay[]>("/api/dashboard/history", { period }),
  search: (q: string) => get<SearchHit[]>("/api/search", { q }),

  // --- pemantauan folder ---
  monitoringOverview: (folderId: string) => get<MonitoringOverview>("/api/monitoring/overview", { folderId }),
  monitoringMachines: (folderId: string, includeSubfolders: boolean) =>
    get<MonitoringMachine[]>("/api/monitoring/machines", { folderId, includeSubfolders }),
  monitoringProcesses: (folderId: string, includeSubfolders: boolean, interval: MonitoringInterval) =>
    get<MonitoringProcesses>("/api/monitoring/processes", { folderId, includeSubfolders, interval }),
  monitoringQueues: (folderId: string, includeSubfolders: boolean, interval: MonitoringInterval) =>
    get<MonitoringQueues>("/api/monitoring/queues", { folderId, includeSubfolders, interval }),
  queueSla: (folderId: string, includeSubfolders: boolean) =>
    get<QueueSla[]>("/api/monitoring/queue-sla", { folderId, includeSubfolders }),

  // --- pekerjaan ---
  jobs: (params?: { state?: string; process?: string; folderId?: string | null; limit?: number }) =>
    get<Job[]>("/api/jobs", { ...params, folderId: params?.folderId || undefined }),
  job: (id: string) => get<Job>(`/api/jobs/${encodeSegment(id)}`),
  /**
   * folderId: folder prosesnya. Nama proses unik per folder, jadi dasbor
   * selalu mengirimnya; tanpa itu server memakai aturan untuk Studio.
   */
  startJob: (body: {
    processName: string;
    folderId?: string;
    /** Bila ada: proses dan foldernya ditentukan dari id ini. */
    processId?: string;
    /** Akun: robot yang diminta; kosong = robot mana pun di folder. */
    robotName?: string;
    /** Mesin yang diminta; kosong = mesin mana pun. */
    machineName?: string;
    /** Sama dengan machineName, lewat id. Harus terdaftar di folder proses dan ONLINE. */
    machineId?: string;
    runtimeType?: string;
    /** Low, Normal, High, atau Inherited (ikut prioritas proses). */
    priority?: string;
    /** Berapa kali prosesnya dijalankan, 1–100. */
    count?: number;
    /** Sesi sesudah job (V23): Logoff atau KeepLoggedIn; kosong = ikut setelan robot. */
    sessionPolicy?: string;
    /** Batas waktu menunggu (V40), 1–43200 menit; kosong = tanpa batas waktu. */
    pendingTimeoutMinutes?: number;
    inputJson?: string;
    source?: string;
  }) => post<{ ok: boolean; id: string; ids: string[] }>("/api/jobs", body),
  /** Pilihan tipe runtime, akun, dan mesin Start Job untuk satu folder. */
  startOptions: (folderId: string) => get<StartOptions>("/api/jobs/start-options", { folderId }),
  /** Mesin Start Job: yang terdaftar di folder proses itu, beserta statusnya. */
  processMachines: (processId: string, runtimeType?: string) =>
    get<ProcessMachine>(`/api/processes/${encodeSegment(processId)}/available-machines`, { runtimeType: runtimeType || undefined }),
  stopJob: (id: string) => post<{ ok: boolean }>(`/api/jobs/${encodeSegment(id)}/stop`),
  /** Matikan paksa: robot menerima KillJob tanpa menunggu jeda berhenti rapi. */
  killJob: (id: string) => post<{ ok: boolean }>(`/api/jobs/${encodeSegment(id)}/kill`),
  pauseJob: (id: string) => post<{ ok: boolean }>(`/api/jobs/${encodeSegment(id)}/pause`),
  resumeJob: (id: string) => post<{ ok: boolean }>(`/api/jobs/${encodeSegment(id)}/resume`),
  /** Job BARU dengan konfigurasi job ini; job ini sendiri tidak diubah. */
  restartJob: (id: string) => post<{ ok: boolean; id: string; ids: string[] }>(`/api/jobs/${encodeSegment(id)}/restart`),
  jobAttachments: (id: string) => get<JobAttachment[]>(`/api/jobs/${encodeSegment(id)}/attachments`),
  /** Isi lampiran sebagai Blob — lewat axios supaya tokennya ikut; <img src> biasa tidak membawa header. */
  jobAttachmentBlob: (id: string, attachmentId: string) =>
    api
      .get<Blob>(`/api/jobs/${encodeSegment(id)}/attachments/${encodeSegment(attachmentId)}/content`, { responseType: "blob" })
      .then((r) => r.data),
  deleteJob: (id: string) => del<{ ok: boolean }>(`/api/jobs/${encodeSegment(id)}`),

  // --- robot dan mesin ---
  /** Dengan folder: hanya robot yang ditugaskan ke folder itu. */
  robots: (folderId?: string | null) => get<Robot[]>("/api/robots", inFolder(folderId)),
  saveRobot: (body: RobotSettings & { name: string }) => post<{ ok: boolean }>("/api/robots", body),
  /** Sandi Windows kosong = tetap yang lama; machineName kosong = lepas dari mesin. */
  updateRobot: (name: string, body: RobotSettings) => put<{ ok: boolean }>(`/api/robots/${encodeSegment(name)}`, body),
  deleteRobot: (name: string) => del<{ ok: boolean }>(`/api/robots/${encodeSegment(name)}`),

  machines: () => get<Machine[]>("/api/machines"),
  saveMachine: (body: { name: string; type?: string; description?: string; runtimes?: Record<string, number> }) =>
    post<{ ok: boolean }>("/api/machines", body),
  deleteMachine: (name: string) => del<{ ok: boolean }>(`/api/machines/${encodeSegment(name)}`),
  updateMachine: (
    name: string,
    body: {
      description?: string;
      leaseSeconds?: number;
      runtimes?: Record<string, number>;
      maxBackgroundJobs?: number;
      state?: MachineState;
    },
  ) =>
    put<{ ok: boolean }>(`/api/machines/${encodeSegment(name)}`, body),
  /** Kuncinya hanya terlihat SEKALI di jawaban ini. */
  createMachineKey: (name: string) =>
    post<{ machineKey: string; keyPrefix: string }>(`/api/machines/${encodeSegment(name)}/key`),
  revokeMachineKey: (name: string) => del<{ ok: boolean }>(`/api/machines/${encodeSegment(name)}/key`),

  environments: () => get<Environment[]>("/api/environments"),
  saveEnvironment: (body: { name: string; description?: string }) =>
    post<{ ok: boolean }>("/api/environments", body),
  deleteEnvironment: (name: string) => del<{ ok: boolean }>(`/api/environments/${encodeSegment(name)}`),

  // --- proses dan paket ---
  processes: (folderId?: string | null) => get<Process[]>("/api/processes", inFolder(folderId)),
  saveProcess: (body: {
    name: string;
    packageName?: string;
    packageVersion?: string;
    description?: string;
    environment?: string;
    folderId?: string;
    /** 0 = tanpa batas waktu. */
    timeoutSeconds?: number;
    stopGraceSeconds?: number;
    maxRetries?: number;
    /** Prioritas bawaan job: Low, Normal, atau High. */
    priority?: string;
  }) => post<{ ok: boolean }>("/api/processes", body),
  /** Nama proses unik per folder: dari folder mana, ke folder mana. */
  moveProcess: (name: string, from: string, to: string) =>
    put<{ ok: boolean }>(`/api/processes/${encodeSegment(name)}/folder`, { folderId: to }, { folderId: from }),
  deleteProcess: (name: string, folderId: string) =>
    del<{ ok: boolean }>(`/api/processes/${encodeSegment(name)}`, { folderId }),

  /** Dengan folder: paket yang dipakai proses di folder itu; tanpa folder: seluruh umpan. */
  packages: (folderId?: string | null) => get<Package[]>("/api/packages", inFolder(folderId)),
  deletePackage: (name: string, version: string) =>
    del<{ ok: boolean }>(`/api/packages/${encodeSegment(name)}/${encodeSegment(version)}`),
  /**
   * Unggah paket manual (V17): .nupkg atau .zip proyek. Kemajuan kiriman
   * (0..1) lewat onProgress; dibatalkan lewat signal.
   */
  uploadPackage: (file: File, options?: { onProgress?: (fraction: number) => void; signal?: AbortSignal }) => {
    const data = new FormData();
    data.append("file", file, file.name);

    return api
      .post<UploadPackageResult>("/api/packages/upload", data, {
        // Bukan application/json bawaan instance ini: axios akan mengubah
        // FormData menjadi JSON. Batasnya (boundary) diisi peramban sendiri.
        headers: { "Content-Type": "multipart/form-data" },
        signal: options?.signal,
        onUploadProgress: (e) => options?.onProgress?.(e.total ? e.loaded / e.total : 0),
      })
      .then((r) => r.data);
  },
  packageUrl: (name: string, version: string) =>
    `${api.defaults.baseURL}/api/packages/${encodeSegment(name)}/${encodeSegment(version)}/content`,

  // --- feed library (V20) ---
  libraries: (search?: string) => get<Library[]>("/api/libraries", search?.trim() ? { search: search.trim() } : undefined),
  /** Unggah library (.nupkg hasil Terbitkan proyek Library); kemajuan dan pembatalan seperti uploadPackage. */
  uploadLibrary: (file: File, options?: { onProgress?: (fraction: number) => void; signal?: AbortSignal }) => {
    const data = new FormData();
    data.append("file", file, file.name);

    return api
      .post<UploadLibraryResult>("/api/libraries", data, {
        headers: { "Content-Type": "multipart/form-data" },
        signal: options?.signal,
        onUploadProgress: (e) => options?.onProgress?.(e.total ? e.loaded / e.total : 0),
      })
      .then((r) => r.data);
  },
  externalApps: (search?: string, status?: string) =>
    get<ExternalApp[]>("/api/external-apps", { search: search?.trim() || undefined, status: status || undefined }),
  externalApp: (id: string) => get<ExternalAppDetails>(`/api/external-apps/${encodeSegment(id)}`),
  externalAppSettings: () => get<ExternalAppSettings>("/api/external-apps/settings"),
  externalAppCatalog: () =>
    get<{
      folders: { id: string; name: string; parentId: string | null }[];
      processes: { id: string; name: string; folderId: string; folderName: string }[];
    }>("/api/external-apps/catalog"),
  createExternalApp: (body: ExternalAppInput) => post<ExternalAppDetails>("/api/external-apps", body),
  updateExternalApp: (id: string, body: ExternalAppInput) => put<ExternalAppDetails>(`/api/external-apps/${encodeSegment(id)}`, body),
  setExternalAppActive: (id: string, active: boolean) =>
    post<ExternalAppDetails>(`/api/external-apps/${encodeSegment(id)}/${active ? "activate" : "deactivate"}`),
  regenerateExternalAppSecret: (id: string, secretLifetimeDays: number | null) =>
    post<ExternalAppDetails>(`/api/external-apps/${encodeSegment(id)}/secret`, { secretLifetimeDays }),
  deleteExternalApp: (id: string) => del<{ ok: boolean }>(`/api/external-apps/${encodeSegment(id)}`),
  agentUpdates: () =>
    get<{ target: { version?: string | null; force?: boolean }; versions: AgentUpdateVersion[]; machines: AgentUpdateMachine[] }>(
      "/api/agent-updates",
    ),
  /** Badannya isi .exe apa adanya (bukan multipart), supaya ratusan MB bisa dialirkan. */
  uploadAgentUpdate: (file: File, version: string, releaseNotes: string, options?: { onProgress?: (fraction: number) => void }) =>
    api
      .post<{ ok: boolean; version: string; sizeBytes: number; sha256: string }>("/api/agent-updates", file, {
        params: { version, fileName: file.name, releaseNotes: releaseNotes || undefined },
        headers: { "Content-Type": "application/octet-stream" },
        onUploadProgress: (e) => options?.onProgress?.(e.total ? e.loaded / e.total : 0),
      })
      .then((r) => r.data),
  setAgentUpdateTarget: (version: string | null, force: boolean) =>
    put<{ ok: boolean }>("/api/agent-updates/target", { version, force }),
  setMachineAgentUpdate: (name: string, version: string | null, force = false) =>
    put<{ ok: boolean }>(`/api/agent-updates/machines/${encodeSegment(name)}`, { version, force }),
  deleteAgentUpdate: (version: string) => del<{ ok: boolean }>(`/api/agent-updates/${encodeSegment(version)}`),
  deleteLibrary: (id: string, version: string) =>
    del<{ ok: boolean }>(`/api/libraries/${encodeSegment(id)}/${encodeSegment(version)}`),
  libraryUrl: (id: string, version: string) =>
    `${api.defaults.baseURL}/api/libraries/${encodeSegment(id)}/${encodeSegment(version)}/content`,

  // --- pemicu ---
  triggers: (folderId?: string | null) => get<Trigger[]>("/api/triggers", inFolder(folderId)),
  /** Pemicu tinggal di folder prosesnya, dan namanya unik di folder itu. */
  saveTrigger: (body: {
    name: string;
    processName: string;
    folderId?: string;
    robotName?: string;
    cron?: string;
    intervalMinutes?: number;
    timezone?: string;
    priority?: string;
    enabled?: boolean;
    /** Kosong = tanpa kalender. */
    calendarId?: string;
    /** Inherited (ikut setelan robot), Logoff, atau KeepLoggedIn. */
    sessionPolicy?: string;
    /** "Queue" untuk pemicu antrean (V25); kosong = menurut cron/selang. */
    type?: string;
    queueName?: string;
    minNumberOfItems?: number;
    itemsActivationThreshold?: number;
    maxNumberOfPendingAndRunningJobsAllowed?: number;
    checkIntervalSeconds?: number;
    /** Batas waktu menunggu job-nya (V40), hanya pemicu waktu; null = tanpa batas waktu. */
    pendingTimeoutMinutes?: number | null;
  }) => post<{ ok: boolean; nextRunAt: string }>("/api/triggers", body),
  toggleTrigger: (name: string, folderId: string) =>
    api
      .post<{ ok: boolean; enabled: boolean }>(`/api/triggers/${encodeSegment(name)}/toggle`, {}, { params: { folderId } })
      .then((r) => r.data),
  deleteTrigger: (name: string, folderId: string) =>
    del<{ ok: boolean }>(`/api/triggers/${encodeSegment(name)}`, { folderId }),

  // --- kalender hari non-kerja (V16) ---
  calendars: () => get<Calendar[]>("/api/calendars"),
  calendar: (id: string) => get<CalendarDetail>(`/api/calendars/${encodeSegment(id)}`),
  createCalendar: (body: { name: string; description?: string; days: CalendarDay[] }) =>
    post<{ ok: boolean; id: string }>("/api/calendars", body),
  /** Mengganti SELURUH daftar tanggalnya. */
  updateCalendar: (id: string, body: { name: string; description?: string; days: CalendarDay[] }) =>
    put<{ ok: boolean }>(`/api/calendars/${encodeSegment(id)}`, body),
  deleteCalendar: (id: string) => del<{ ok: boolean }>(`/api/calendars/${encodeSegment(id)}`),

  // --- antrean ---
  queues: (folderId?: string | null) => get<Queue[]>("/api/queues", inFolder(folderId)),
  saveQueue: (body: {
    name: string;
    description?: string;
    maxRetries?: number;
    acceptDuplicates?: boolean;
    folderId?: string;
  }) => post<{ ok: boolean }>("/api/queues", body),
  moveQueue: (name: string, folderId: string) =>
    put<{ ok: boolean }>(`/api/queues/${encodeSegment(name)}/folder`, { folderId }),
  updateQueueSla: (
    name: string,
    body: { slaMinutes: number | null; riskSlaMinutes?: number | null; processName?: string },
  ) => put<{ ok: boolean }>(`/api/queues/${encodeSegment(name)}/sla`, body),
  deleteQueue: (name: string) => del<{ ok: boolean }>(`/api/queues/${encodeSegment(name)}`),
  queueItems: (name: string, params?: { status?: string; limit?: number }) =>
    get<QueueItem[]>(`/api/queues/${encodeSegment(name)}/items`, params),
  deleteQueueItem: (id: string) => del<{ ok: boolean }>(`/api/queues/items/${encodeSegment(id)}`),

  // --- aset (termasuk kredensial) ---
  //
  // /api/credentials sengaja tidak dipakai lagi dari sini. Endpoint itu tetap
  // ada di server untuk activity Get Credential, tapi yang dilayaninya sama
  // persis dengan aset bertipe Credential di bawah.
  assets: (folderId?: string | null) => get<Asset[]>("/api/assets", inFolder(folderId)),
  saveAsset: (body: {
    name: string;
    type?: string;
    /** Hanya untuk Credential. */
    username?: string;
    /** Untuk Credential: kata sandinya. Kosong pada Credential/Secret yang disunting berarti "biarkan". */
    value?: string;
    description?: string;
    folderId?: string;
  }) => post<{ ok: boolean; created: boolean }>("/api/assets", body),
  // Nama aset unik per folder: yang dimaksud selalu disebut bersama foldernya.
  moveAsset: (name: string, from: string, to: string) =>
    put<{ ok: boolean }>(`/api/assets/${encodeSegment(name)}/folder`, { folderId: to }, { folderId: from }),
  assetValue: (name: string, folderId: string) =>
    get<{ name: string; type: string; value: string | null }>(`/api/assets/${encodeSegment(name)}/value`, { folderId }),
  deleteAsset: (name: string, folderId: string) =>
    del<{ ok: boolean }>(`/api/assets/${encodeSegment(name)}`, { folderId }),

  // --- ember penyimpanan ---
  buckets: (folderId?: string | null) => get<Bucket[]>("/api/buckets", inFolder(folderId)),
  saveBucket: (body: { name: string; description?: string; folderId?: string }) =>
    post<{ ok: boolean }>("/api/buckets", body),
  moveBucket: (name: string, folderId: string) =>
    put<{ ok: boolean }>(`/api/buckets/${encodeSegment(name)}/folder`, { folderId }),
  deleteBucket: (name: string) => del<{ ok: boolean }>(`/api/buckets/${encodeSegment(name)}`),
  bucketFiles: (name: string) => get<BucketFile[]>(`/api/buckets/${encodeSegment(name)}/files`),
  uploadBucketFile: (name: string, body: { fileName: string; contentBase64: string; contentType?: string }) =>
    post<{ ok: boolean; fileName: string; sizeBytes: number }>(`/api/buckets/${encodeSegment(name)}/files`, body),
  deleteBucketFile: (name: string, id: string) =>
    del<{ ok: boolean }>(`/api/buckets/${encodeSegment(name)}/files/${encodeSegment(id)}`),
  bucketFileUrl: (name: string, id: string) =>
    `${api.defaults.baseURL}/api/buckets/${encodeSegment(name)}/files/${encodeSegment(id)}/content`,

  // --- catatan dan peringatan ---
  //
  // Tingkat boleh lebih dari satu dan dikirim dipisah koma ("WARN,ERROR").
  // Bukan larik: axios mengubah larik menjadi level[]=..., dan nama berkurung
  // itu tidak dikenali server sebagai parameter "level".
  logs: (params?: LogFilters & { limit?: number }) => get<LogLine[]>("/api/logs", buildLogParams(params)),
  /** Pilihan saringan Mesin, Proses, dan Host Identity — nilai yang ada di catatan folder dan rentang waktu itu. */
  logFilterOptions: (params: Pick<LogFilters, "folderId" | "jobId" | "time" | "from" | "to">) =>
    get<{ machines: string[]; processes: string[]; hostIdentities: string[] }>("/api/logs/filters", buildLogParams(params)),
  /** Unduh CSV dengan saringan yang sama dengan tabel (server membatasi 50.000 baris). */
  exportLogs: (params: LogFilters, fileName: string) => {
    const queryParams = new URLSearchParams();
    for (const [itemKey, value] of Object.entries(buildLogParams(params))) {
      if (value !== undefined && value !== "") queryParams.set(itemKey, String(value));
    }
    return download(`${api.defaults.baseURL}/api/logs/export?${queryParams}`, fileName);
  },
  clearLogs: (olderThanDays: number) =>
    api.delete<{ ok: boolean; deleted: number }>("/api/logs", { params: { olderThanDays } })
      .then((r) => r.data),

  alerts: (params?: { unread?: string; severity?: string[]; limit?: number }) =>
    get<Alert[]>("/api/alerts", {
      ...params,
      severity: params?.severity?.length ? params.severity.join(",") : undefined,
    }),
  /** Lonceng di bilah atas: jumlah yang belum dibaca dan delapan yang terbaru. */
  alertSummary: () => get<{ unread: number; recent: Alert[] }>("/api/alerts/summary"),
  readAlert: (id: number) => post<{ ok: boolean }>(`/api/alerts/${id}/read`),
  readAllAlerts: () => post<{ ok: boolean; changed: number }>("/api/alerts/read-all"),

  // --- pengelolaan ---
  users: () => get<User[]>("/api/users"),
  saveUser: (body: {
    username: string;
    password?: string;
    displayName?: string;
    email?: string;
    /** Satu peran — bentuk lama; diabaikan server kalau roles dikirim. */
    role?: string;
    /** V35: semua peran pengguna (paling sedikit satu); menggantikan yang lama. */
    roles?: string[];
    isActive?: boolean;
    /** V19: LOCAL atau AD. */
    authProvider?: "LOCAL" | "AD";
    adUsername?: string;
    /** V34: hanya akun lokal — wajib ganti sandi saat masuk berikutnya. */
    mustChangePassword?: boolean;
  }) => post<{ ok: boolean; created: boolean }>("/api/users", body),
  /** Tanpa username: apakah AD dan pencariannya tersedia. */
  adLookup: (username?: string) => get<AdLookup>("/api/users/ad-lookup", username ? { username } : undefined),
  unlinkAd: (username: string) => post<{ ok: boolean }>(`/api/users/${encodeSegment(username)}/ad-unlink`),
  deleteUser: (username: string) => del<{ ok: boolean }>(`/api/users/${encodeSegment(username)}`),

  roles: () => get<Role[]>("/api/roles"),
  permissionCatalog: () => get<PermissionResource[]>("/api/permissions"),
  createRole: (body: { name: string; description?: string; permissions: string[] }) =>
    post<{ ok: boolean }>("/api/roles", body),
  /** name di badan boleh berbeda dari yang di jalur: itu berarti ganti nama. */
  updateRole: (name: string, body: { name: string; description?: string; permissions: string[] }) =>
    put<{ ok: boolean }>(`/api/roles/${encodeSegment(name)}`, body),
  deleteRole: (name: string) => del<{ ok: boolean }>(`/api/roles/${encodeSegment(name)}`),
  tenants: () => get<Tenant[]>("/api/tenants"),
  licensing: () => get<License[]>("/api/licensing"),
  settings: () => get<Settings>("/api/settings"),

  audit: (params?: { component?: string; q?: string; limit?: number }) =>
    get<AuditEntry[]>("/api/audit", {
      component: params?.component || undefined,
      q: params?.q || undefined,
      limit: params?.limit,
    }),
  auditComponents: () => get<{ component: string; total: number }[]>("/api/audit/components"),
};
