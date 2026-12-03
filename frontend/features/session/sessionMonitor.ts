/**
 * Pengawas sesi menganggur di dasbor (V18).
 *
 * Murni — tanpa React, tanpa impor, tanpa window — supaya bisa diuji dengan
 * jam palsu di Node. Komponen SessionGuard yang menyambungkannya ke peramban:
 * event klik/papan ketik/gulir/sentuh (bukan gerakan mouse), localStorage, dan API.
 *
 * Yang dijaga di sini hanya PENGALAMAN pengguna (peringatan, hitung mundur,
 * keluar tepat waktu). Yang menegakkan tetap server: sesi yang menganggur
 * melewati batas ditolak 401 di setiap endpoint, apa pun yang dilakukan
 * peramban.
 *
 * Aturannya:
 * - Aktivitas = yang dilakukan ORANG (dilaporkan SessionGuard dari event DOM dan
 *   pindah halaman). Penarikan data berkala tidak pernah lewat sini.
 * - Aktivitas dicatat di localStorage (hanya stempel waktu, bukan token), jadi
 *   semua tab peramban yang sama berbagi satu jam menganggur.
 * - Server diberi tahu paling sering sekali per REPORT_INTERVAL_MS, dengan
 *   laporan susulan untuk aktivitas terakhir — jadi catatan server tidak
 *   pernah lebih tua daripada aktivitas terakhir lebih dari selang itu.
 * - Selama peringatan tampil, aktivitas di tab ini TIDAK memperpanjang sesi; hanya
 *   "Tetap masuk" (yang diperiksa server) atau aktivitas di tab lain.
 */

export type SessionPolicy = {
  /** Batas waktu menganggur aktif. */
  active: boolean;
  minutes: number;
  /** 0 = tanpa peringatan sebelum keluar. */
  warningMinutes: number;
};

export type SessionEnvironment = {
  now(): number;
  every(fn: () => void, ms: number): unknown;
  cancelEvery(handle: unknown): void;
  later(fn: () => void, ms: number): unknown;
  cancelLater(handle: unknown): void;
  read(itemKey: string): string | null;
  write(itemKey: string, value: string): void;
  /** POST /api/auth/session/activity. false = server menyatakan sesinya sudah berakhir (401). */
  report(): Promise<boolean>;
  /** GET /api/auth/session — memeriksa TANPA memperpanjang. false = sudah berakhir (401). */
  check(): Promise<boolean>;
  /** Tampilkan/perbarui peringatan dengan sisa detik, atau tutup (null). */
  warning(remainingSeconds: number | null): void;
  /** Batas waktu terlampaui atau server menolak: keluar. Dipanggil paling banyak sekali. */
  onExpired(): void;
};

/** Stempel waktu aktivitas terakhir (milidetik), dibagi semua tab. Bukan rahasia. */
export const ACTIVITY_KEY = "openorchestrator.sesi.aktivitas";
export const REPORT_INTERVAL_MS = 60_000;
export const SAVE_INTERVAL_MS = 5_000;
export const TICK_INTERVAL_MS = 1_000;

/**
 * Dipakai selama kebijakan server belum (atau gagal) termuat: lebih ketat
 * daripada bawaan server, supaya kegagalan memuat tidak membuat sesi terbuka
 * lebih lama. Server tetap yang menentukan.
 */
export const FALLBACK_POLICY: SessionPolicy = { active: true, minutes: 15, warningMinutes: 2 };

export class SessionMonitor {
  private readonly env: SessionEnvironment;
  private policy: SessionPolicy;
  private lastActivity: number;
  private lastSave = 0;
  private lastReport: number;
  private hasNewActivity = false;
  private reportTimer: unknown = null;
  private tickTimer: unknown = null;
  private isWarning = false;
  private isDone = false;

  constructor(env: SessionEnvironment, policy: SessionPolicy = FALLBACK_POLICY) {
    this.env = env;
    this.policy = policy;
    const now = env.now();
    const saved = this.fromStorage();
    this.lastActivity = saved ?? now;
    this.lastReport = now - REPORT_INTERVAL_MS;
  }

  /**
   * Mulai mengawasi. Halaman yang baru dibuka diperiksa ke server LEBIH DULU;
   * baru kalau sesinya masih berlaku, membuka halaman dihitung aktivitas.
   */
  start(): void {
    if (this.tickTimer !== null || this.isDone) return;
    this.tickTimer = this.env.every(() => this.tick(), TICK_INTERVAL_MS);
    this.tick();
    this.checkServer(true);
  }

  stop(): void {
    if (this.tickTimer !== null) this.env.cancelEvery(this.tickTimer);
    if (this.reportTimer !== null) this.env.cancelLater(this.reportTimer);
    this.tickTimer = null;
    this.reportTimer = null;
  }

  updatePolicy(policy: SessionPolicy): void {
    this.policy = policy;
    this.tick();
  }

  /** Klik, papan ketik, gulir, sentuh, pindah halaman — dipanggil sesering apa pun. */
  recordActivity(): void {
    if (this.isDone || this.isWarning) return;

    const now = this.env.now();
    this.lastActivity = now;
    this.hasNewActivity = true;

    if (now - this.lastSave >= SAVE_INTERVAL_MS) this.save(now);
    this.scheduleReport(now);
  }

  /** Tab lain mencatat aktivitas (event storage). */
  onOtherTabActivity(at: number): void {
    if (Number.isFinite(at) && at > this.lastActivity) this.lastActivity = at;
    this.tick();
  }

  /** Tab kembali terlihat: hitung ulang SEKARANG (pewaktu tab latar diperlambat peramban), lalu tanya server. */
  onVisible(): void {
    this.tick();
    if (!this.isDone) this.checkServer(false);
  }

  /**
   * "Tetap masuk": server yang memutuskan. Sesi yang sudah lewat batas di
   * server tidak bisa diperpanjang dari sini.
   *
   * @returns true kalau diperpanjang; false kalau jaringan gagal (peringatan tetap tampil)
   */
  async staySignedIn(): Promise<boolean> {
    if (this.isDone) return false;

    let isValid: boolean;
    try {
      isValid = await this.env.report();
    } catch {
      return false;
    }

    if (!isValid) {
      this.endSession();
      return false;
    }

    const now = this.env.now();
    this.lastActivity = now;
    this.lastReport = now;
    this.hasNewActivity = false;
    this.save(now);
    this.isWarning = false;
    this.env.warning(null);
    return true;
  }

  /** Untuk diuji dan untuk hitung mundur. */
  getRemainingMs(): number {
    return this.lastActivity + this.policy.minutes * 60_000 - this.env.now();
  }

  // ------------------------------------------------------------------

  private tick(): void {
    if (this.isDone) return;

    const saved = this.fromStorage();
    if (saved !== null && saved > this.lastActivity) this.lastActivity = saved;

    if (!this.policy.active) {
      if (this.isWarning) this.dismissWarning();
      return;
    }

    const rest = this.getRemainingMs();

    if (rest <= 0) {
      this.endSession();
    } else if (this.policy.warningMinutes > 0 && rest <= this.policy.warningMinutes * 60_000) {
      this.isWarning = true;
      this.env.warning(Math.ceil(rest / 1000));
    } else if (this.isWarning) {
      this.dismissWarning();
    }
  }

  private dismissWarning(): void {
    this.isWarning = false;
    this.env.warning(null);
  }

  private scheduleReport(now: number): void {
    if (this.reportTimer !== null) return;

    const delay = this.lastReport + REPORT_INTERVAL_MS - now;
    if (delay <= 0) {
      this.send();
      return;
    }

    this.reportTimer = this.env.later(() => {
      this.reportTimer = null;
      this.send();
    }, delay);
  }

  /** Laporan susulan: aktivitas di dalam selang tetap sampai ke server di akhir selang itu. */
  private send(): void {
    if (!this.hasNewActivity || this.isDone || this.isWarning) return;

    this.hasNewActivity = false;
    this.lastReport = this.env.now();
    this.save(this.lastActivity);

    this.env.report().then(
      (isValid) => {
        if (!isValid) this.endSession();
      },
      () => {
        // Jaringan gagal: dicoba lagi bersama aktivitas berikutnya.
        this.hasNewActivity = true;
      },
    );
  }

  private checkServer(countAsActivity: boolean): void {
    this.env.check().then(
      (isValid) => {
        if (!isValid) this.endSession();
        else if (countAsActivity) this.recordActivity();
      },
      () => {
        // Server tidak terjangkau: pengawasan di peramban tetap berjalan.
      },
    );
  }

  private save(at: number): void {
    this.lastSave = this.env.now();
    this.env.write(ACTIVITY_KEY, String(at));
  }

  private fromStorage(): number | null {
    const value = Number(this.env.read(ACTIVITY_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  private endSession(): void {
    if (this.isDone) return;
    this.isDone = true;
    this.stop();
    this.isWarning = false;
    this.env.warning(null);
    this.env.onExpired();
  }
}
