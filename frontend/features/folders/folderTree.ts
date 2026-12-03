import type { FolderNode } from "@/types/api";

export type DataRow = { node: FolderNode; depth: number };

/**
 * Folder dalam urutan pohon — induk lalu anak-anaknya — beserta kedalamannya.
 *
 * Folder bawaan selalu paling atas, sisanya menurut nama tanpa membedakan
 * huruf besar dan dengan angka dibaca sebagai angka ("Folder 2" sebelum
 * "Folder 10"). Folder yang induknya tidak ikut dalam daftar diperlakukan
 * sebagai akar, supaya tidak ada yang hilang dari pandangan.
 */
export function flattenTree(folders: FolderNode[]): DataRow[] {
  const existing = new Set(folders.map((f) => f.id));
  const childrenByParent = new Map<string, FolderNode[]>();
  const root: FolderNode[] = [];

  for (const f of folders) {
    if (f.parentId && existing.has(f.parentId)) {
      const list = childrenByParent.get(f.parentId);
      if (list) list.push(f);
      else childrenByParent.set(f.parentId, [f]);
    } else {
      root.push(f);
    }
  }

  const sortFolders = (xs: FolderNode[]) =>
    [...xs].sort(
      (a, b) =>
        Number(b.isDefault) - Number(a.isDefault) ||
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }),
    );

  const result: DataRow[] = [];
  const visit = (xs: FolderNode[], depth: number) => {
    for (const f of sortFolders(xs)) {
      result.push({ node: f, depth });
      visit(childrenByParent.get(f.id) ?? [], depth + 1);
    }
  };

  visit(root, 0);
  return result;
}

/** Sebuah folder beserta seluruh keturunannya. */
export function collectSubtreeIds(folders: FolderNode[], id: string): Set<string> {
  const result = new Set<string>([id]);
  let hasIncreased = true;

  while (hasIncreased) {
    hasIncreased = false;
    for (const f of folders) {
      if (f.parentId && result.has(f.parentId) && !result.has(f.id)) {
        result.add(f.id);
        hasIncreased = true;
      }
    }
  }

  return result;
}
