/**
 * Tanggal kalender hari non-kerja (V16): pemeriksaan, rentang, dan pembacaan
 * daftar yang ditempel atau diunggah sebagai CSV.
 *
 * Murni — tanpa React dan tanpa impor — supaya bisa diuji langsung dengan
 * Node. Alasan penolakan ditulis sebagai teks Indonesia dan diterjemahkan
 * halamannya, sama seperti teks antarmuka lain.
 */

export type NonWorkingDay = { date: string; note: string | null };

/** Satu baris yang ditolak; `row` dihitung dari 1, sama seperti di Excel. */
export type InvalidRow = { row: number; content: string; reason: string };

/** Rentang terpanjang dalam satu baris: setahun kabisat. */
export const MAX_RANGE_DAYS = 366;
/** Sama dengan batas server (CalendarService.MAX_NOTE_LENGTH). */
export const MAX_NOTE_LENGTH = 200;
/** Berkas CSV terbesar yang dibaca; kalender penuh (3660 tanggal) jauh di bawahnya. */
export const CSV_MAX_BYTES = 1024 * 1024;

const REASON_INVALID_DATE = "tanggal tidak dikenali";
const REASON_INVALID_END_DATE = "tanggal akhir tidak dikenali";
const REASON_EMPTY = "tanggal kosong";
const REASON_REVERSED_RANGE = "tanggal akhir sebelum tanggal awal";
const REASON_RANGE_TOO_LONG = "rentang lebih dari 366 hari";
const REASON_NOTE_TOO_LONG = "catatan lebih dari 200 karakter";

const ISO_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Tanggal yang sah menurut kalender, bukan hanya bentuknya (2026-02-30 ditolak). */
export function isValidDate(s: string): boolean {
  if (!ISO_PATTERN.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Jumlah tanggal dari a sampai b, inklusif. */
function getRangeLength(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS) + 1;
}

/** Semua tanggal dari a sampai b (inklusif); panjangnya diperiksa pemanggil. */
export function expandRange(a: string, b: string): string[] {
  const result: string[] = [];
  const d = new Date(`${a}T00:00:00Z`);
  const end = new Date(`${b}T00:00:00Z`);
  while (d <= end && result.length < MAX_RANGE_DAYS) {
    result.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return result;
}

/** Gabungkan, urutkan; tanggal kembar memakai catatan terakhir yang terisi. */
export function mergeDays(previousDays: NonWorkingDay[], additions: NonWorkingDay[]): NonWorkingDay[] {
  const lookup = new Map<string, string | null>();
  for (const h of [...previousDays, ...additions]) lookup.set(h.date, h.note || lookup.get(h.date) || null);
  return [...lookup.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, note]) => ({ date, note }));
}

/** Satu baris: tanggal awal, tanggal akhir (boleh null), catatan → tanggalnya, atau alasan ditolak. */
function parseRow(start: string | null, end: string | null, rawNote: string): NonWorkingDay[] | string {
  if (!start) return REASON_INVALID_DATE;
  if (end && end < start) return REASON_REVERSED_RANGE;
  if (end && getRangeLength(start, end) > MAX_RANGE_DAYS) return REASON_RANGE_TOO_LONG;

  const note = rawNote.trim() || null;
  if (note && note.length > MAX_NOTE_LENGTH) return REASON_NOTE_TOO_LONG;

  return (end ? expandRange(start, end) : [start]).map((date) => ({ date, note }));
}

const truncate = (s: string) => (s.length > 60 ? s.slice(0, 57) + "..." : s);

/**
 * Daftar yang ditempel, satu baris per tanggal atau rentang:
 *   2026-12-25 Natal
 *   2026-12-24..2026-12-26  Cuti bersama
 * Pemisah catatan: spasi, tab, titik koma, atau koma.
 */
export function parsePastedText(text: string): { days: NonWorkingDay[]; invalid: InvalidRow[] } {
  const days: NonWorkingDay[] = [];
  const invalidRows: InvalidRow[] = [];

  text.split(/\r?\n/).forEach((raw, i) => {
    const content = raw.trim();
    if (!content) return;

    const m = /^(\d{4}-\d{2}-\d{2})(?:\s*\.\.\s*(\d{4}-\d{2}-\d{2}))?(?:[\s;,]+(.*))?$/.exec(content);
    if (!m) return invalidRows.push({ row: i + 1, content: truncate(content), reason: REASON_INVALID_DATE });

    const end = m[2] ?? null;
    if (end && !isValidDate(end)) return invalidRows.push({ row: i + 1, content: truncate(content), reason: REASON_INVALID_END_DATE });

    const result = parseRow(isValidDate(m[1]) ? m[1] : null, end, m[3] ?? "");
    if (typeof result === "string") return invalidRows.push({ row: i + 1, content: truncate(content), reason: result });
    days.push(...result);
  });

  return { days, invalid: invalidRows };
}

// ---------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------

/**
 * Isi berkas sebagai teks.
 *
 * Excel menyimpan "CSV (Comma delimited)" dalam kode halaman Windows, bukan
 * UTF-8, dan "Unicode Text" dalam UTF-16. Tanpa ini "Hari Raya Nyepi" tetap
 * terbaca, tetapi catatan dengan huruf seperti "é" menjadi tanda tanya.
 */
export function readText(byte: Uint8Array): string {
  if (byte[0] === 0xff && byte[1] === 0xfe) return new TextDecoder("utf-16le").decode(byte.subarray(2));
  if (byte[0] === 0xfe && byte[1] === 0xff) return new TextDecoder("utf-16be").decode(byte.subarray(2));

  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(byte).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(byte);
  }
}

type CsvRecord = { row: number; cells: string[] };

/** CSV menurut RFC 4180: sel bertanda kutip boleh memuat pemisah, "" dan baris baru. */
function parseRecords(text: string, separator: string): CsvRecord[] {
  const result: CsvRecord[] = [];
  let cells: string[] = [];
  let content = "";
  let inQuotes = false;
  let row = 1;
  let start = 1;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];

    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        content += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        if (c === "\n") row++;
        content += c;
      }
    } else if (c === '"' && content.trim() === "") {
      inQuotes = true;
      content = "";
    } else if (c === separator) {
      cells.push(content);
      content = "";
    } else if (c === "\r" || c === "\n") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      cells.push(content);
      result.push({ row: start, cells });
      cells = [];
      content = "";
      row++;
      start = row;
    } else {
      content += c;
    }
  }

  if (content !== "" || cells.length) {
    cells.push(content);
    result.push({ row: start, cells });
  }

  return result;
}

const isEmptyRecord = (r: CsvRecord) => r.cells.every((s) => s.trim() === "");

/** Bentuk tanggal yang dikenali: 2026-12-25, 2026/12/25, 25/12/2026, 25-12-26, 25.12.2026. */
const YEAR_FIRST_PATTERN = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/;
const YEAR_LAST_PATTERN = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/;

type DateOrder = "day-month" | "month-day";

function iso(y: number, m: number, d: number): string | null {
  const s = `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isValidDate(s) ? s : null;
}

function parseDate(text: string, order: DateOrder): string | null {
  const s = text.trim();
  let m = YEAR_FIRST_PATTERN.exec(s);
  if (m) return iso(Number(m[1]), Number(m[2]), Number(m[3]));

  m = YEAR_LAST_PATTERN.exec(s);
  if (!m) return null;

  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const [a, b] = [Number(m[1]), Number(m[2])];
  return order === "day-month" ? iso(y, b, a) : iso(y, a, b);
}

const looksLikeDate = (s: string) => YEAR_FIRST_PATTERN.test(s.trim()) || YEAR_LAST_PATTERN.test(s.trim());

/**
 * Hari dulu atau bulan dulu, dari isi berkasnya sendiri.
 *
 * Excel menulis ulang tanggal menurut setelan wilayah komputernya: 25/12/2026
 * di setelan Indonesia, 12/25/2026 di setelan Amerika. Tanggal yang salah
 * satu bagiannya di atas 12 menunjukkan urutannya; tanpa petunjuk dipakai
 * hari/bulan, kebiasaan Indonesia.
 */
function guessDateOrder(cells: string[]): DateOrder | "mixed" {
  let dayFirst = false;
  let monthFirst = false;

  for (const s of cells) {
    const m = YEAR_LAST_PATTERN.exec(s.trim());
    if (!m) continue;
    if (Number(m[1]) > 12) dayFirst = true;
    if (Number(m[2]) > 12) monthFirst = true;
  }

  if (dayFirst && monthFirst) return "mixed";
  return monthFirst ? "month-day" : "day-month";
}

const normalizeHeader = (s: string) => s.toLowerCase().replace(/[_\-./]+/g, " ").replace(/\s+/g, " ").trim();

const DATE_HEADERS = ["tanggal", "tgl", "date", "tanggal mulai", "tanggal awal", "mulai", "dari", "dari tanggal", "start", "start date", "from"];
const END_HEADERS = ["sampai", "sampai tanggal", "hingga", "s d", "sd", "tanggal akhir", "tanggal selesai", "akhir", "selesai", "end", "end date", "to", "until"];
const NOTE_HEADERS = ["catatan", "keterangan", "nama", "nama libur", "hari libur", "libur", "note", "notes", "name", "description", "deskripsi", "holiday"];

const findColumnIndex = (title: string[], name: string[]) => title.findIndex((j) => name.includes(normalizeHeader(j)));

/** Pemisah pertama yang memecah baris pertama menjadi sel tanggal atau judul kolom tanggal. */
function guessSeparator(firstRow: string): string {
  for (const p of [",", ";", "\t"]) {
    const cells = parseRecords(firstRow, p)[0]?.cells ?? [];
    if (cells.some((s) => looksLikeDate(s) || DATE_HEADERS.includes(normalizeHeader(s)))) return p;
  }
  return ",";
}

export type CsvResult = {
  days: NonWorkingDay[];
  invalid: InvalidRow[];
  /** Masalah seluruh berkas (tanpa nomor baris); hari dan salah kosong. */
  problem: string | null;
};

/**
 * CSV hari non-kerja. Kolomnya — dengan atau tanpa baris judul:
 *
 *   tanggal,sampai,catatan
 *   2026-08-17,,Hari Kemerdekaan RI
 *   2026-12-24,2026-12-26,Natal dan cuti bersama
 *
 * - Pemisah koma, titik koma (Excel bersetelan Indonesia), atau tab; baris
 *   `sep=;` dari Excel juga dikenali.
 * - Dengan baris judul, kolom dikenali dari namanya (tanggal/date,
 *   sampai/end, catatan/keterangan/nama/note) dan kolom lain diabaikan.
 *   Tanpa judul: tanggal, lalu tanggal akhir kalau sel kedua berupa tanggal
 *   atau kosong, lalu catatan.
 * - Tanggal 2026-12-25 atau 25/12/2026; lihat guessDateOrder untuk 12/25/2026.
 */
export function parseCsv(rawText: string): CsvResult {
  const clear = (problem: string): CsvResult => ({ days: [], invalid: [], problem });

  let text = rawText.replace(/^﻿/, "");
  let hint: string | null = null;

  // "sep=;" di baris pertama: petunjuk pemisah dari Excel. Barisnya diganti
  // baris kosong, supaya nomor baris lain tetap sama dengan di Excel.
  const sep = /^sep=(.)\r?\n/i.exec(text);
  if (sep) {
    hint = sep[1];
    text = "\n" + text.slice(sep[0].length);
  }

  const firstRow = text.split(/\r?\n/).find((b) => b.trim() !== "") ?? "";
  const separator = hint ?? guessSeparator(firstRow);

  const recording = parseRecords(text, separator).filter((r) => !isEmptyRecord(r));
  if (!recording.length) return clear("Berkas CSV tidak berisi tanggal.");

  // Baris judul: sel pertamanya bukan angka. Baris data yang tanggalnya
  // salah ketik (32/01/2026) tetap baris data, dan ditolak dengan nomornya.
  let data = recording;
  let extractColumns = (r: CsvRecord): [string, string, string] => {
    const [start = "", ...rest] = r.cells;
    const hasEndColumn = rest.length > 0 && (rest[0].trim() === "" ? rest.length > 1 : looksLikeDate(rest[0]));
    return hasEndColumn ? [start, rest[0], rest.slice(1).join(separator)] : [start, "", rest.join(separator)];
  };

  if (!/^\d/.test(recording[0].cells[0]?.trim() ?? "")) {
    const title = recording[0].cells;
    const dateIndex = findColumnIndex(title, DATE_HEADERS);
    const endIndex = findColumnIndex(title, END_HEADERS);
    const noteIndex = findColumnIndex(title, NOTE_HEADERS);
    if (dateIndex < 0) return clear("Baris judul CSV tidak punya kolom tanggal (tanggal atau date).");

    data = recording.slice(1);
    extractColumns = (r) => [r.cells[dateIndex] ?? "", endIndex < 0 ? "" : r.cells[endIndex] ?? "", noteIndex < 0 ? "" : r.cells[noteIndex] ?? ""];
  }

  if (!data.length) return clear("Berkas CSV tidak berisi tanggal.");

  const order = guessDateOrder(data.flatMap((r) => extractColumns(r).slice(0, 2)));
  if (order === "mixed") {
    return clear("Tanggal di berkas ini bercampur: sebagian hari/bulan, sebagian bulan/hari. Samakan bentuknya, mis. 2026-12-25.");
  }

  const days: NonWorkingDay[] = [];
  const invalidRows: InvalidRow[] = [];

  for (const r of data) {
    const [start, end, rawNote] = extractColumns(r);
    const content = truncate(r.cells.join(separator).trim());

    if (!start.trim()) {
      invalidRows.push({ row: r.row, content, reason: REASON_EMPTY });
      continue;
    }

    const endDate = end.trim() ? parseDate(end, order) : null;
    if (end.trim() && !endDate) {
      invalidRows.push({ row: r.row, content, reason: REASON_INVALID_END_DATE });
      continue;
    }

    const result = parseRow(parseDate(start, order), endDate, rawNote);
    if (typeof result === "string") invalidRows.push({ row: r.row, content, reason: result });
    else days.push(...result);
  }

  return { days: mergeDays([], days), invalid: invalidRows, problem: null };
}

/**
 * Berkas contoh untuk tombol "Unduh contoh CSV": libur nasional bertanggal
 * tetap di tahun yang diminta, dan satu rentang sebagai contoh kolom sampai.
 * ASCII saja, supaya terbaca benar di Excel dengan setelan apa pun.
 */
export function createSampleCsv(year: number): string {
  const y = String(year);
  return [
    "tanggal,sampai,catatan",
    `${y}-01-01,,Tahun Baru Masehi`,
    `${y}-05-01,,Hari Buruh Internasional`,
    `${y}-06-01,,Hari Lahir Pancasila`,
    `${y}-08-17,,Hari Kemerdekaan RI`,
    `${y}-12-24,${y}-12-26,Natal dan cuti bersama (contoh rentang)`,
    "",
  ].join("\r\n");
}
