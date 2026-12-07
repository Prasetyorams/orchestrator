import axios, { AxiosError } from "axios";
import { getActiveLanguage, translate, translateMessage } from "@/lib/language";
import { saveBlob } from "@/lib/utils";
import { getLoginUrl, getPasswordChangeUrl, getToken, recordSignOut, setToken } from "@/services/authSession";
import type { SignOutReason } from "@/types/api";

/**
 * Alamat API untuk peramban.
 *
 * Bawaannya KOSONG: dasbor memanggil `/api/...` di alamatnya sendiri, dan
 * server dasbor meneruskannya ke backend (app/api/[...path]/route.ts). Dasbor
 * jadi bisa dibuka dari alamat mana pun — localhost, IP LAN, VM, domain —
 * tanpa build ulang dan tanpa setelan CORS.
 *
 * NEXT_PUBLIC_API_URL hanya dipakai kalau menunjuk ke mesin lain. Alamat
 * localhost DIABAIKAN: di peramban, "localhost" berarti komputer yang membuka
 * dasbor, bukan server-nya — itu sebabnya dasbor yang dibuka dari VM dulu
 * gagal masuk. Jalur lewat alamat sendiri mencakup kasus localhost juga.
 */
function getApiUrl(): string {
  const fromBuild = (process.env.NEXT_PUBLIC_API_URL ?? "").trim().replace(/\/+$/, "");
  if (!fromBuild) return "";

  try {
    const host = new URL(fromBuild).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]" ? "" : fromBuild;
  } catch {
    return "";
  }
}

export const api = axios.create({
  baseURL: getApiUrl(),
  headers: { "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ errorCode?: string }>) => {
    // Token kedaluwarsa: buang dan kembalikan ke layar masuk. Membiarkannya
    // hanya menghasilkan rentetan 401 di setiap panel yang menarik data.
    // Sesi dasbor yang menganggur melewati batas (V18) dijawab server dengan
    // errorCode SessionIdleTimeout — layar masuk lalu menyebut alasannya.
    if (error.response?.status === 401 && typeof window !== "undefined" && window.location.pathname !== "/login") {
      const reason: SignOutReason = error.response.data?.errorCode === "SessionIdleTimeout" ? "idle" : "expired";
      recordSignOut(reason);
      setToken(null);
      window.location.href = getLoginUrl(reason === "idle" ? "idle" : undefined);
    }
    // V34: sandi dari pengelola belum diganti — semua endpoint selain profil,
    // ganti sandi, dan keluar menolak. Pindah ke layar ganti sandi sekali saja,
    // dengan ?next= ke halaman yang tadi dituju.
    if (error.response?.status === 403 && error.response.data?.errorCode === "PASSWORD_CHANGE_REQUIRED"
        && typeof window !== "undefined" && window.location.pathname !== "/password") {
      window.location.href = getPasswordChangeUrl();
    }
    return Promise.reject(error);
  },
);

/**
 * Pesan galat dari server, atau pesan bawaan kalau bentuknya tidak dikenal —
 * dalam bahasa yang sedang dipilih.
 *
 * Server selalu menjawab dalam bahasa Indonesia (Studio dan Open Assistant membaca
 * pesan yang sama), jadi terjemahannya terjadi di sini, satu tempat untuk
 * seluruh halaman.
 */
export function errorText(e: unknown, defaultValue = "Terjadi kesalahan."): string {
  const err = e as AxiosError<{ error?: string }>;
  const message = err?.response?.data?.error ?? err?.message;

  return message ? translateMessage(getActiveLanguage(), message) : translate(getActiveLanguage(), defaultValue);
}

/** Permintaan yang dibatalkan sendiri (AbortController), bukan galat. */
export function isCancelled(e: unknown): boolean {
  return axios.isCancel(e);
}

/** Status HTTP sebuah galat, kalau ada. */
export function getErrorStatus(e: unknown): number | undefined {
  return (e as AxiosError)?.response?.status;
}

// ---------------------------------------------------------------------
// Panggilan
// ---------------------------------------------------------------------

export const get = <T,>(url: string, params?: Record<string, unknown>) =>
  api.get<T>(url, { params }).then((r) => r.data);

export const post = <T,>(url: string, body?: unknown) =>
  api.post<T>(url, body ?? {}).then((r) => r.data);

export const put = <T,>(url: string, body?: unknown, params?: Record<string, unknown>) =>
  api.put<T>(url, body ?? {}, { params }).then((r) => r.data);

export const del = <T,>(url: string, params?: Record<string, unknown>) =>
  api.delete<T>(url, { params }).then((r) => r.data);

/**
 * Unduh berkas yang butuh header Authorization.
 *
 * Tag <a href> biasa TIDAK membawa header apa pun, jadi tautan langsung ke
 * endpoint isi paket akan selalu menerima 401. Berkasnya diambil lewat axios
 * yang membawa tokennya, lalu diserahkan ke peramban sebagai blob.
 */
export async function download(url: string, fileName: string) {
  let r;

  try {
    r = await api.get(url, { responseType: "blob", baseURL: "" });
  } catch (e) {
    // Galat dari server juga datang sebagai blob — dibaca dulu sebagai JSON,
    // supaya errorText menampilkan pesan server ("Rentang waktu tidak
    // dikenal"), bukan "Request failed with status code 400".
    const err = e as AxiosError;
    if (err.response?.data instanceof Blob) {
      try {
        err.response.data = JSON.parse(await err.response.data.text());
      } catch {
        // Bukan JSON: pesan bawaan axios tetap dipakai.
      }
    }
    throw err;
  }

  saveBlob(r.data as Blob, fileName);
}
