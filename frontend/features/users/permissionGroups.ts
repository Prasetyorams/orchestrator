import { matchesPermission } from "@/lib/permissions";
import type { PermissionResource, Role } from "@/types/api";

/**
 * Peran dan izinnya, seperti Roles di Orchestrator: setiap peran adalah
 * sekumpulan izin "sumber × tindakan", dan setiap pengguna memegang satu peran.
 *
 * Administrator bawaan tidak bisa diubah atau dihapus — ia selalu berarti
 * semuanya, supaya tidak ada penyuntingan yang bisa mengunci semua orang di
 * luar OpenOrchestrator. Yang lain, termasuk peran bawaan lainnya, bisa disunting.
 */

/** Nama tiap sumber di matriks; kuncinya sama dengan kunci katalog di server. */
export const RESOURCE_LABELS: Record<string, string> = {
  processes: "Proses",
  jobs: "Pekerjaan",
  triggers: "Pemicu",
  packages: "Paket",
  queues: "Antrean",
  assets: "Aset",
  buckets: "Ember Penyimpanan",
  robots: "Robot",
  logs: "Catatan",
  folders: "Folder",
  machines: "Mesin",
  environments: "Lingkungan",
  users: "Pengguna",
  roles: "Peran",
  alerts: "Peringatan",
  audit: "Audit",
  settings: "Setelan",
  calendars: "Hari Non-Kerja",
  externalApps: "Aplikasi Eksternal",
};

export const ACTIONS = [
  { code: "read", label: "Lihat" },
  { code: "create", label: "Buat" },
  { code: "update", label: "Ubah" },
  { code: "delete", label: "Hapus" },
] as const;

/**
 * Arti yang tidak terbaca dari nama kotaknya saja. Tanpa catatan ini orang
 * yang menyusun peran robot tidak akan menebak bahwa "Robot · Ubah" adalah
 * denyutnya.
 */
export const RESOURCE_NOTES: Record<string, string> = {
  jobs: "Ubah: menghentikan pekerjaan; robot memakainya untuk mengambil dan melaporkan pekerjaan.",
  queues: "Ubah: menambah dan memproses butir antrean.",
  assets: "Lihat: termasuk membuka isi aset rahasia dan kredensial.",
  robots: "Ubah: denyut robot — akun Open Assistant memerlukannya.",
  folders: "Ubah: menugaskan orang dan robot, sekaligus melihat semua folder.",
  roles: "Izin yang bisa diberikan hanya yang juga Anda miliki.",
  calendars: "Lihat: juga terbuka bagi yang boleh melihat pemicu, untuk memilih kalendernya.",
  settings: "Ubah: mengatur batas waktu sesi menganggur dasbor (Sesi & Keamanan).",
};

export const GROUPS: { title: string; resource: string[] }[] = [
  {
    title: "Automasi",
    // NONAKTIF-SEMENTARA (ember): kembalikan "buckets" sesudah "assets" untuk menampilkan izinnya lagi.
    resource: ["processes", "jobs", "triggers", "packages", "queues", "assets", "robots", "logs"],
  },
  {
    title: "Pengelolaan penyewa",
    resource: ["folders", "machines", "environments", "users", "roles", "alerts", "audit", "settings", "calendars", "externalApps"],
  },
];

/** Setiap izin katalog yang dicakup pola peran. */
export function expandPatterns(patterns: string[], catalog: PermissionResource[]): Set<string> {
  const result = new Set<string>();

  for (const s of catalog) {
    for (const a of s.actions) {
      const permission = `${s.resource}.${a}`;
      if (matchesPermission(patterns, permission)) result.add(permission);
    }
  }

  return result;
}

export const rolePatterns = (r: Role | null | undefined) =>
  (r?.permissions ?? "").split(",").map((x) => x.trim()).filter(Boolean);
