import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";
import { getDateLocale } from "@/lib/language";

/** Gabungkan kelas Tailwind, yang belakangan menang saat bentrok. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function dateTimeOf(iso: string | null | undefined) {
  if (!iso) return "-";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? "-"
    : d.toLocaleString(getDateLocale(), { dateStyle: "medium", timeStyle: "short" });
}

/**
 * Waktu baris catatan: "04/12/26 17:45:51.728" (dd/MM/yy HH:mm:ss.SSS), jam
 * setempat format 24 jam, sama di semua bahasa. Milidetik dipotong, bukan
 * dibulatkan, supaya tidak pernah melompat ke detik berikutnya.
 */
export function logTimeOf(iso: string | null | undefined) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";
  const two = (n: number) => String(n).padStart(2, "0");
  const date = `${two(d.getDate())}/${two(d.getMonth() + 1)}/${two(d.getFullYear() % 100)}`;
  const time = `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
  return `${date} ${time}.${String(d.getMilliseconds()).padStart(3, "0")}`;
}

/**
 * Tanggal saja ("2026-12-25") menjadi "Jum, 25 Des 2026" menurut bahasa yang dipilih.
 * Dibaca sebagai tanggal LOKAL, bukan UTC: "2026-12-25" tidak boleh bergeser
 * menjadi tanggal 24 di zona yang di belakang UTC.
 */
export function dateOf(isoDate: string | null | undefined) {
  if (!isoDate) return "-";
  const d = new Date(`${isoDate}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? isoDate
    : d.toLocaleDateString(getDateLocale(), { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

/**
 * Waktu yang ringkas untuk kolom sempit: jamnya saja kalau hari ini, tanggal
 * dan jam kalau tahun ini, dan lengkap kalau lebih lama dari itu. Tanggal
 * lengkapnya ada di petunjuk saat kursor diam di atasnya.
 */
export function formatShortTime(iso: string | null | undefined) {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "-";

  const now = new Date();
  const locale = getDateLocale();

  if (d.toDateString() === now.toDateString()) {
    return d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", hour12: false });
  }

  if (d.getFullYear() === now.getFullYear()) {
    return d.toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  }

  return dateTimeOf(iso);
}

/** Serahkan blob ke peramban sebagai berkas unduhan. */
export function saveBlob(blob: Blob, fileName: string) {
  const objectUrl = window.URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = objectUrl;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();

  // Dibersihkan setelah klik: URL objek menahan blob-nya di memori sampai
  // dilepas, dan halaman yang lama terbuka bisa menumpuk puluhan megabita.
  a.remove();
  window.URL.revokeObjectURL(objectUrl);
}

/** Bita menjadi satuan yang enak dibaca. */
export function formatFileSize(b: number) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}
