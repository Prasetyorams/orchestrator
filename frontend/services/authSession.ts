import type { SignOutReason } from "@/types/api";

/**
 * Klien HTTP ke backend OpenOrchestrator.
 *
 * Token disimpan di localStorage, bukan cookie. Konsekuensinya disebut di sini
 * supaya tidak jadi kejutan: pilihan ini kebal CSRF (header tidak ikut terkirim
 * sendiri oleh peramban) tapi terbuka terhadap XSS. Yang menjaga sisi itu
 * adalah React, yang meng-escape seluruh teks yang dirender — selama tidak ada
 * dangerouslySetInnerHTML, tidak ada jalan masuknya. (Satu-satunya yang ada,
 * di app/layout.tsx, berisi skrip tema yang tetap — tanpa data apa pun.)
 *
 * BENTUK DATANYA mengikuti kontrak yang sama dengan yang dipakai Studio dan
 * Open Assistant. Itu bukan kebetulan: satu API melayani ketiganya, dan tipe di
 * berkas ini adalah satu-satunya tempat bentuk itu dituliskan di sisi
 * peramban.
 *
 * FOLDER dikirim sebagai parameter ?folderId=, bukan header: CORS server hanya
 * mengizinkan Authorization dan Content-Type, dan permintaan TANPA folder tetap
 * berarti seluruh penyewa — bentuk yang dipakai Studio dan Open Assistant.
 */
export const TOKEN_KEY = "openorchestrator.token";

/**
 * Alasan keluar terakhir, untuk tab lain dan layar masuk (V18): {"alasan":
 * "idle"|"manual"|"expired","pada":ms}. Hanya alasan dan waktu — tidak ada
 * token atau rahasia apa pun.
 */
export const SIGN_OUT_KEY = "openorchestrator.sesi.keluar";

/** Catat alasan keluar sebelum token dibuang; tab lain membacanya dari event storage. */
export function recordSignOut(reason: SignOutReason) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SIGN_OUT_KEY, JSON.stringify({ reason, at: Date.now() }));
  } catch {
    /* penyimpanan dilarang: tab lain tetap ke layar masuk, tanpa alasannya */
  }
}

/** Alasan keluar yang baru saja dicatat (≤ 1 menit), atau null. */
export function getLastSignOutReason(): SignOutReason | null {
  if (typeof window === "undefined") return null;
  try {
    const value = JSON.parse(window.localStorage.getItem(SIGN_OUT_KEY) ?? "null");
    return value && Date.now() - value.at < 60_000 ? value.reason : null;
  } catch {
    return null;
  }
}

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) window.localStorage.setItem(TOKEN_KEY, token);
  else window.localStorage.removeItem(TOKEN_KEY);
}

/**
 * Layar masuk yang membawa alamat halaman ini, supaya sesudah masuk orangnya
 * kembali ke sana — termasuk ke /assistant/connect dengan parameter Open
 * Assistant yang masih utuh.
 */
export function getLoginUrl(reason?: "idle"): string {
  if (typeof window === "undefined") return "/login";

  const currentUrl = window.location.pathname + window.location.search;
  const parameter = new URLSearchParams();
  if (reason) parameter.set("alasan", reason);
  if (currentUrl !== "/") parameter.set("next", currentUrl);

  const queryString = parameter.toString();
  return queryString ? `/login?${queryString}` : "/login";
}

/**
 * Alamat ?next= yang boleh dituju sesudah masuk: hanya jalur di dasbor ini
 * sendiri. "//situs-lain" dan "https://..." ditolak — tanpa itu tautan masuk
 * bisa dipakai untuk melempar orang ke situs lain sesudah ia memasukkan sandi.
 */
export function getSafeReturnPath(next: string | null): string {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return "/";
  if (next === "/login" || next.startsWith("/login?")) return "/";
  if (next === "/password" || next.startsWith("/password?")) return "/";
  return next;
}

/**
 * V34: layar wajib ganti sandi, membawa ?next= ke halaman yang dituju sesudahnya.
 *
 * @param next jalur tujuan; tanpa itu, halaman yang sedang dibuka
 */
export function getPasswordChangeUrl(next?: string): string {
  const target = next ?? (typeof window === "undefined" ? "/" : window.location.pathname + window.location.search);
  const safe = getSafeReturnPath(target);
  return safe === "/" ? "/password" : `/password?next=${encodeURIComponent(safe)}`;
}
