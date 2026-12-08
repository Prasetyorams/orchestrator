/** Kunci kueri bersama: menu profil dan Tenant › Setelan › Umum membaca data yang sama (V37). */
export const STUDIO_INSTALLER_KEY = ["studio-installer"] as const;

/**
 * URL yang boleh dipasang sebagai href, atau null. Server sudah menolak
 * selain http/https; ini lapis kedua supaya `javascript:` tidak pernah
 * sampai ke tautan di dasbor siapa pun.
 */
export function safeInstallerUrl(url: string | null | undefined): string | null {
  return url && /^https?:\/\//i.test(url) ? url : null;
}

/**
 * Pemeriksaan yang sama dengan server (StudioInstallerService.validate),
 * supaya kesalahan terlihat sebelum dikirim. Mengembalikan kunci teks untuk
 * t(), atau "" kalau tidak ada masalah — kosong juga sah: artinya menghapus.
 */
export function installerUrlProblem(value: string): string {
  const url = value.trim();
  if (!url) return "";
  if (url.length > 2000) return "Tautan installer paling panjang 2000 karakter.";
  if (/\s/.test(url)) return "Tautan installer tidak boleh berisi spasi.";
  if (!/^https?:\/\//i.test(url)) return "Tautan installer harus diawali https:// atau http://.";

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return "Tautan installer bukan URL yang sah.";
  }
  if (parsed.username || parsed.password) {
    return "Tautan installer tidak boleh berisi nama pengguna atau kata sandi.";
  }
  if (!parsed.hostname) return "Tautan installer bukan URL yang sah.";
  return "";
}
