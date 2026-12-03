import { EN, PESAN_EN } from "@/lib/dictionaries/en";
import { JV } from "@/lib/dictionaries/jv";

/**
 * Bahasa antarmuka: Indonesia, Inggris, Jawa.
 *
 * KUNCINYA adalah teks Indonesianya sendiri, sama seperti di Studio dan
 * Open Assistant. Teks yang belum diterjemahkan karena itu jatuh kembali ke bahasa
 * Indonesia yang BENAR — bukan menjadi kode seperti "nav.home" yang bocor ke
 * layar. Dan sumbernya tetap bisa dibaca tanpa membuka kamusnya.
 *
 * Kamus yang belum lengkap tidak pernah merusak antarmuka; ia hanya membuat
 * sebagian tetap berbahasa Indonesia.
 *
 * Berkas ini sengaja BUKAN komponen React: format tanggal di lib/utils dan
 * pesan galat di lib/api juga perlu tahu bahasanya, dan keduanya dipanggil
 * dari tempat yang tidak bisa memakai hook.
 */
export type Language = "id" | "en" | "jv";

export const LANGUAGES: { code: Language; name: string }[] = [
  { code: "id", name: "Indonesia" },
  { code: "en", name: "English" },
  { code: "jv", name: "Jawa" },
];

const DICTIONARIES: Record<Language, Record<string, string>> = { id: {}, en: EN, jv: JV };
const MESSAGES: Record<Language, Record<string, string>> = { id: {}, en: PESAN_EN, jv: {} };

export function isKnownLanguage(b: string | null | undefined): b is Language {
  return b === "id" || b === "en" || b === "jv";
}

// ---------------------------------------------------------------------
// Bahasa yang sedang dipakai
// ---------------------------------------------------------------------

let active: Language = "id";

/** Dipanggil I18nProvider; yang lain cukup membacanya. */
export function setActiveLanguage(b: Language) {
  active = b;
}

export function getActiveLanguage(): Language {
  return active;
}

/**
 * Lokal untuk tanggal dan angka.
 *
 * Inggris memakai en-GB, bukan en-US: jam 24 dan urutan tanggal-bulan sama
 * dengan yang dipakai orang di sini sehari-hari. Jawa memakai format
 * Indonesia — data lokal "jv" tidak tersedia di semua peramban, dan yang
 * tidak tersedia diam-diam jatuh ke format bawaan peramban.
 */
export function getDateLocale(): string {
  return active === "en" ? "en-GB" : "id-ID";
}

// ---------------------------------------------------------------------
// Terjemahan
// ---------------------------------------------------------------------

/** Isi {0}, {1}, ... dengan nilainya; tempat yang tidak punya nilai dibiarkan. */
function fillPlaceholders(text: string, value: (string | number)[]): string {
  if (value.length === 0) return text;
  return text.replace(/\{(\d+)\}/g, (original, i) => {
    const v = value[Number(i)];
    return v === undefined ? original : String(v);
  });
}

/**
 * Teks antarmuka.
 *
 * Kunci boleh membawa PENANDA KONTEKS sesudah "|": "Robot|satu" adalah kolom
 * yang berisi SATU robot, sedangkan "Robot" adalah nama menunya. Bahasa
 * Indonesia memakai kata yang sama untuk keduanya, bahasa Inggris tidak
 * ("Robot" dan "Robots"). Penandanya tidak pernah tampil: tanpa terjemahan,
 * yang tampil adalah bagian sebelum "|".
 */
export function translate(language: Language, text: string, value: (string | number)[] = []): string {
  return fillPlaceholders(DICTIONARIES[language][text] ?? stripMarkers(text), value);
}

function stripMarkers(text: string): string {
  const i = text.indexOf("|");
  return i < 0 ? text : text.slice(0, i);
}

type Pattern = { regex: RegExp; result: string; indexes: number[]; literalLength: number };

const patternsByLanguage: Partial<Record<Language, Pattern[]>> = {};

function escapeRegExp(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Pola dari kunci yang memuat {0}, {1}, ...
 *
 * Diurutkan dari yang teks tetapnya paling panjang: pola yang lebih rinci
 * harus menang atas pola yang lebih umum, bukan kalah hanya karena letaknya
 * di kamus lebih belakang.
 */
function getPatternsFor(language: Language): Pattern[] {
  const existing = patternsByLanguage[language];
  if (existing) return existing;

  const patternList = Object.entries(MESSAGES[language])
    .filter(([itemKey]) => /\{\d+\}/.test(itemKey))
    .map(([itemKey, result]) => {
      const fragments = itemKey.split(/\{\d+\}/);
      return {
        regex: new RegExp("^" + fragments.map(escapeRegExp).join("(.*?)") + "$", "s"),
        result,
        indexes: [...itemKey.matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1])),
        literalLength: fragments.join("").length,
      };
    })
    .sort((a, b) => b.literalLength - a.literalLength);

  patternsByLanguage[language] = patternList;
  return patternList;
}

const translationCache = new Map<string, string>();

/**
 * Teks dari SERVER: pesan galat, peringatan, keterangan pekerjaan, catatan.
 *
 * Server menulis dalam bahasa Indonesia dan menyimpannya begitu — peringatan
 * kemarin sudah ada di basis data, jadi terjemahannya harus terjadi saat
 * DITAMPILKAN, bukan saat dibuat. Teks dengan nama di dalamnya dicocokkan
 * dengan pola ("Proses '{0}' tidak ada."), dan nilai yang tertangkap ikut
 * diterjemahkan kalau nilai itu sendiri teks yang dikenal ("tanpa keterangan").
 *
 * Hasilnya diingat: halaman Catatan menampilkan ratusan baris dan
 * menyegarkannya tiap tiga detik, dan sebagian besar barisnya berulang.
 */
export function translateMessage(language: Language, text: string | null | undefined): string {
  if (!text) return text ?? "";
  if (language === "id") return text;

  const exactMatch = MESSAGES[language][text] ?? DICTIONARIES[language][text];
  if (exactMatch !== undefined) return exactMatch;

  const itemKey = language + "\u0000" + text;
  const cached = translationCache.get(itemKey);
  if (cached !== undefined) return cached;

  let result = text;

  for (const p of getPatternsFor(language)) {
    const m = p.regex.exec(text);
    if (!m) continue;

    const value: string[] = [];
    p.indexes.forEach((n, i) => {
      const captured = m[i + 1] ?? "";
      value[n] = MESSAGES[language][captured] ?? captured;
    });

    result = fillPlaceholders(p.result, value);
    break;
  }

  // Dibatasi supaya halaman yang terbuka berhari-hari tidak menimbun
  // setiap baris catatan yang pernah lewat.
  if (translationCache.size > 5000) translationCache.clear();
  translationCache.set(itemKey, result);

  return result;
}
