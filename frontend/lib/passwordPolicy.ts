/**
 * Syarat kata sandi baru akun lokal — salinan aturan server
 * (backend `security/PasswordPolicy.java`) untuk daftar centang di layar.
 *
 * Server tetap yang menentukan: pesan dan syaratnya harus sama persis dengan
 * di sana, karena pesan galat server diterjemahkan lewat kunci yang sama.
 */

export const PASSWORD_MIN_LENGTH = 8;

export const PASSWORD_REQUIREMENTS =
  "Kata sandi minimal 8 karakter dan harus memuat huruf besar, huruf kecil, angka, dan simbol.";
export const PASSWORD_CONTAINS_USERNAME = "Kata sandi tidak boleh memuat nama pengguna.";

/** Nama pengguna sependek ini tidak diperiksa di dalam sandi (sama dengan server). */
const MIN_CHECKED_USERNAME_LENGTH = 3;

export type PasswordRule = { label: string; met: boolean };

function containsUsername(password: string, username: string | undefined): boolean {
  const name = (username ?? "").trim().toLowerCase();
  return name.length >= MIN_CHECKED_USERNAME_LENGTH && password.toLowerCase().includes(name);
}

/**
 * Setiap syarat dan apakah sudah terpenuhi. Label adalah kunci kamus.
 * Syarat nama pengguna hanya muncul kalau namanya cukup panjang untuk diperiksa.
 */
export function passwordRules(password: string, username?: string): PasswordRule[] {
  // Array.from memecah per code point: satu emoji dihitung satu karakter, sama dengan server.
  const chars = Array.from(password);
  const any = (pattern: RegExp) => chars.some((c) => pattern.test(c));
  const name = (username ?? "").trim();

  return [
    { label: "Minimal 8 karakter", met: chars.length >= PASSWORD_MIN_LENGTH },
    { label: "Huruf besar (A–Z)", met: any(/\p{Uppercase}/u) },
    { label: "Huruf kecil (a–z)", met: any(/\p{Lowercase}/u) },
    { label: "Angka (0–9)", met: any(/\p{Nd}/u) },
    // Simbol = bukan huruf, angka, spasi, atau karakter kendali.
    { label: "Simbol, mis. ! @ # -", met: any(/^[^\p{L}\p{Nd}\s\p{Cc}]$/u) },
    ...(name.length >= MIN_CHECKED_USERNAME_LENGTH
      ? [{ label: "Tidak memuat nama pengguna", met: !containsUsername(password, name) }]
      : []),
  ];
}

/** Pesan galat pertama (kunci kamus), atau null kalau sandinya memenuhi syarat. */
export function passwordProblem(password: string, username?: string): string | null {
  const rules = passwordRules(password, username);
  const complex = rules.slice(0, 5).every((r) => r.met);
  if (!complex) return PASSWORD_REQUIREMENTS;
  if (containsUsername(password, username)) return PASSWORD_CONTAINS_USERNAME;
  return null;
}
