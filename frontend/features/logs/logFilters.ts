import { dateTimeOf } from "@/lib/utils";
import type { RunTrigger } from "@/types/api";

// Tanpa TRACE dan DEBUG: OpenOrchestrator tidak menyimpan maupun menampilkan tingkat
// rincian (lihat LogLevel.rincian di backend), jadi pilihan itu selalu kosong.
// WARN juga membawa baris WARNING — satu tingkat dengan dua ejaan.
export const LEVELS = ["INFO", "WARN", "ERROR", "FATAL"];

/** Rentang waktu siap pakai; kuncinya sama dengan yang dibaca server (?time=). */
export const RANGES = [
  { itemKey: "", label: "Semua" },
  { itemKey: "15m", label: "15 menit terakhir" },
  { itemKey: "30m", label: "30 menit terakhir" },
  { itemKey: "1h", label: "1 jam terakhir" },
  { itemKey: "6h", label: "6 jam terakhir" },
  { itemKey: "12h", label: "12 jam terakhir" },
  { itemKey: "24h", label: "24 jam terakhir" },
  { itemKey: "today", label: "Hari ini" },
  { itemKey: "yesterday", label: "Kemarin" },
  { itemKey: "7d", label: "7 hari terakhir" },
];

/** Paling banyak sekian baris terbaru yang cocok; tabel memecahnya per 50. */
export const ROW_LIMIT = 500;

export type Filters = {
  /** "" = semua waktu; kunci RENTANG; atau "custom" dengan dari/sampai. */
  time: string;
  from: string;
  until: string;
  levels: string[];
  machine: string;
  process: string;
  host: string;
  /** Pemicu jalan (V14): job, manual, local-schedule; "" = semua. */
  trigger: RunTrigger | "";
  /** Satu pekerjaan — dari "Lihat Log Job Ini" di menu halaman Pekerjaan. */
  jobId: string;
  /** Field log dari robot (V22) dan nilainya; nilai kosong = asal field-nya ada. */
  field: string;
  fieldValue: string;
};

export const INITIAL_FILTERS: Filters = {
  time: "",
  from: "",
  until: "",
  levels: [],
  machine: "",
  process: "",
  host: "",
  trigger: "",
  jobId: "",
  field: "",
  fieldValue: "",
};

/** Field yang ditulis templat REFramework Open Studio — usulan di isian nama field. */
export const REFRAMEWORK_FIELDS = [
  "logF_BusinessProcessName",
  "logF_TransactionStatus",
  "logF_TransactionNumber",
  "logF_TransactionID",
  "logF_TransactionField1",
  "logF_TransactionField2",
];

/** Kolom yang bisa disembunyikan; Waktu dan Pesan selalu tampil. */
export const OPTIONAL_COLUMNS = ["Tingkat", "Robot|satu", "Mesin|satu", "Host Identity", "Proses|satu", "Pemicu|jalan"];

/** Pilihan kolom disimpan per peramban — kenyamanan tampilan, bukan data. */
export const COLUMNS_KEY = "openorchestrator.catatan.kolom";

/** "Semua", "1 jam terakhir", atau rentang khusus "30 Sep 08.00 – 30 Sep 12.00". */
export function getTimeLabel(s: Filters, t: (text: string, ...value: (string | number)[]) => string): string {
  if (s.time !== "custom") return t(RANGES.find((r) => r.itemKey === s.time)?.label ?? "Semua");

  if (s.from && s.until) return `${dateTimeOf(s.from)} – ${dateTimeOf(s.until)}`;
  if (s.from) return t("Sejak {0}", dateTimeOf(s.from));
  if (s.until) return t("Sampai {0}", dateTimeOf(s.until));
  return t("Rentang khusus");
}

export const padTwo = (n: number) => String(n).padStart(2, "0");

/**
 * Sekali ulang untuk gangguan jaringan atau server (5xx), tidak untuk 4xx:
 * saringan yang ditolak server ("Waktu awal harus sebelum waktu akhir") tidak
 * sembuh dengan diulang, dan galatnya harus langsung tampil — bukan menunggu
 * percobaan ulang yang ditahan selama tab peramban tidak terlihat.
 */
export function retryUnlessFilterError(attempt: number, e: unknown): boolean {
  const status = (e as { response?: { status?: number } })?.response?.status ?? 0;
  return attempt < 1 && (status === 0 || status >= 500);
}

/** ISO → nilai isian datetime-local (waktu setempat peramban, tanpa detik). */
export function isoToLocal(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${padTwo(d.getMonth() + 1)}-${padTwo(d.getDate())}T${padTwo(d.getHours())}:${padTwo(d.getMinutes())}`;
}
