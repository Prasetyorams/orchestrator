/**
 * Izin peran orang yang sedang masuk, dari /api/auth/me.
 *
 * Polanya sama dengan di server (security/Izin.java): "*" berarti semuanya,
 * "processes.*" semua tindakan atas proses, "*.read" membaca apa pun, dan
 * "processes.read" satu tindakan saja.
 *
 * Yang MENJAGA adalah server — setiap endpoint diperiksa di sana. Di sini
 * izin hanya dipakai untuk tidak menawarkan tombol yang pasti ditolak: tombol
 * yang selalu berakhir "tidak berhak" hanya mengajari orang untuk berhenti
 * mencoba.
 */

export function matchesPermission(patterns: readonly string[], permission: string): boolean {
  const dotIndex = permission.indexOf(".");
  const resource = permission.slice(0, dotIndex);
  const actions = permission.slice(dotIndex + 1);

  return patterns.some((p) => p === "*" || p === permission || p === `${resource}.*` || p === `*.${actions}`);
}
