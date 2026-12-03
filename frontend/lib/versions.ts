import type { Library, Package } from "@/types/api";

/**
 * Bandingkan dua nomor versi bagian demi bagian, sebagai ANGKA.
 *
 * Membandingkan teks menaruh "1.0.10" SEBELUM "1.0.9" — dan Studio menaikkan
 * angka ketiga setiap kali menerbitkan, jadi kekeliruan itu muncul tepat pada
 * penerbitan kesepuluh. Label pra-rilis mengikuti SemVer: 1.0.0-beta lebih
 * rendah daripada 1.0.0. Metadata build (+...) diabaikan.
 *
 * Hasilnya negatif kalau a lebih rendah, positif kalau lebih tinggi.
 */
export function compareVersions(a: string, b: string): number {
  const [coreA, preReleaseA] = splitVersion(a);
  const [coreB, preReleaseB] = splitVersion(b);

  const core = compareParts(coreA, coreB);
  if (core !== 0) return core;

  if (preReleaseA === null && preReleaseB !== null) return 1;
  if (preReleaseA !== null && preReleaseB === null) return -1;

  return compareParts(preReleaseA ?? "", preReleaseB ?? "");
}

/**
 * Kunci pengurutan untuk kolom tabel: urutan TEKS kunci ini sama dengan urutan
 * versinya. Bagian angka diberi nol di depan ("1.0.10" menjadi
 * "000000001.000000000.000000010"), dan rilis diberi "~" di belakang supaya
 * jatuh SESUDAH pra-rilisnya.
 */
export function getVersionSortKey(v: string): string {
  const [core, preRelease] = splitVersion(v);
  const parts = core.split(".").map((x) => (/^\d+$/.test(x) ? x.padStart(9, "0") : x));

  while (parts.length < 3) parts.push("0".repeat(9));

  return parts.join(".") + (preRelease === null ? "~" : `-${preRelease}`);
}

function splitVersion(v: string): [string, string | null] {
  const withoutBuild = v.trim().split("+")[0];
  const i = withoutBuild.indexOf("-");

  return i < 0 ? [withoutBuild, null] : [withoutBuild.slice(0, i), withoutBuild.slice(i + 1)];
}

function compareParts(a: string, b: string): number {
  const pa = a.split(".");
  const pb = b.split(".");

  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    // Bagian yang tidak ada dianggap nol: 1.0 sama dengan 1.0.0.
    const x = pa[i] ?? "0";
    const y = pb[i] ?? "0";

    const numberX = /^\d+$/.test(x);
    const numberY = /^\d+$/.test(y);

    if (numberX && numberY) {
      const difference = Number(x) - Number(y);
      if (difference !== 0) return difference;
      continue;
    }

    // SemVer: bagian angka lebih rendah daripada bagian huruf (1.0.0-1 < 1.0.0-alpha).
    if (numberX !== numberY) return numberX ? -1 : 1;

    const text = x.localeCompare(y);
    if (text !== 0) return text;
  }

  return 0;
}

/** Satu paket atau library: versi tertingginya, dan seluruh versinya dari yang tertinggi. */
export type VersionedSummary<T> = { name: string; latest: T; version: T[] };
export type PackageSummary = VersionedSummary<Package>;
export type LibrarySummary = VersionedSummary<Library>;

/**
 * API mengembalikan SATU BARIS PER VERSI, sedangkan yang dicari orang di
 * daftar paket adalah PAKETNYA — jadi dikelompokkan per nama.
 *
 * "Terbaru" berarti versi TERTINGGI, bukan yang paling akhir diterbitkan:
 * perbaikan untuk versi lama bisa saja diterbitkan belakangan, dan Studio
 * sendiri menghitung versi berikutnya dari yang tertinggi. Tanggal terbit
 * hanya menjadi penentu kalau nomor versinya sama persis.
 *
 * @param itemKey nama kelompok: nama paket, atau Id library (huruf kecil — Id NuGet tidak peka huruf besar-kecil)
 * @param name  nama yang ditampilkan, dari versi tertinggi
 */
export function groupVersions<T extends { version: string; publishedAt: string }>(
  all: T[],
  itemKey: (x: T) => string,
  name: (x: T) => string,
): VersionedSummary<T>[] {
  const byName = new Map<string, T[]>();

  for (const p of all) {
    const list = byName.get(itemKey(p));
    if (list) list.push(p);
    else byName.set(itemKey(p), [p]);
  }

  return [...byName.values()]
    .map((version) => {
      const sortedVersions = [...version].sort(
        (a, b) => compareVersions(b.version, a.version) || b.publishedAt.localeCompare(a.publishedAt),
      );
      return { name: name(sortedVersions[0]), latest: sortedVersions[0], version: sortedVersions };
    })
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
}

export function groupPackages(all: Package[]): PackageSummary[] {
  return groupVersions(all, (p) => p.name, (p) => p.name);
}

export function groupLibraries(all: Library[]): LibrarySummary[] {
  return groupVersions(all, (l) => l.id.toLowerCase(), (l) => l.id);
}
