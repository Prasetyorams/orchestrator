"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/lib/i18n";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode, FolderTree } from "@/types/api";

/**
 * Folder yang sedang dibuka, untuk seluruh halaman.
 *
 * Dipegang di SATU tempat, bukan di setiap halaman: bilah folder, dasbor, dan
 * setiap daftar harus sepakat tentang folder mana yang sedang dilihat. Setiap
 * kueri yang bergantung padanya memasukkan folderId ke kuncinya, jadi
 * berganti folder cukup dengan mengganti nilai ini — datanya menyusul sendiri.
 *
 * Pilihannya diingat per peramban, tidak ditaruh di alamat halaman: alamat
 * yang membawa folder berarti setiap tautan di seluruh antarmuka harus ingat
 * menyertakannya, dan satu tautan yang lupa melempar orang ke folder lain.
 */

const STORAGE_KEY = "openorchestrator.folder";

type FolderContextValue = {
  tree: FolderTree | undefined;
  isLoading: boolean;
  error: boolean;
  /** Folder yang sedang dibuka; null kalau tidak ada satu pun yang boleh dibuka. */
  folder: FolderNode | null;
  folderId: string | null;
  select: (id: string) => void;
  /** Buka Folder Saya — dibuat lebih dulu kalau belum pernah dibuka. */
  openPersonal: () => Promise<void>;
  /** Folder dan seluruh leluhurnya, dari akar. */
  path: (id: string | null | undefined) => FolderNode[];
  /** "Keuangan / Tagihan", atau "Folder Saya". */
  getPathName: (id: string | null | undefined) => string;
  /** Semua folder yang boleh dibuka, termasuk Folder Saya — untuk pilihan "pindahkan ke". */
  accessibleFolders: FolderNode[];
  canAdminister: boolean;
};

const FolderContext = createContext<FolderContextValue | null>(null);

export function FolderProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const client = useQueryClient();
  const { t } = useT();

  // Dibaca SESUDAH dipasang, alasannya sama dengan pilihan bahasa: di server
  // tidak ada localStorage, dan membacanya saat render pertama membuat isi
  // dari server dan dari peramban tidak sama.
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    try {
      setSelected(window.localStorage.getItem(STORAGE_KEY));
    } catch {
      /* tanpa penyimpanan: mulai dari folder bawaan */
    }
  }, []);

  const tree = useQuery({
    queryKey: ["folders"],
    queryFn: OpenOrchestratorApi.folders,
    // Layar masuk belum punya token; pohonnya baru ditarik sesudah masuk.
    enabled: pathname !== "/login",
    staleTime: 30_000,
    // Folder yang dibuat atau dihapus orang lain muncul tanpa muat ulang.
    refetchInterval: 60_000,
  });

  // Server hanya mengirim folder yang boleh dibuka.
  const accessibleFolders = useMemo(() => {
    const data = tree.data;
    if (!data) return [] as FolderNode[];

    return data.personal ? [...data.folders, data.personal] : data.folders;
  }, [tree.data]);

  const byId = useMemo(() => new Map(accessibleFolders.map((f) => [f.id, f])), [accessibleFolders]);

  // Folder yang tersimpan bisa saja sudah dihapus, atau penggunanya sudah
  // tidak ditugaskan ke sana. Jatuhnya ke folder bawaan, lalu folder bersama
  // pertama yang boleh dibuka, lalu Folder Saya.
  const folder = useMemo<FolderNode | null>(() => {
    return (
      accessibleFolders.find((f) => f.id === selected) ??
      accessibleFolders.find((f) => f.isDefault) ??
      accessibleFolders.find((f) => !f.personal) ??
      accessibleFolders[0] ??
      null
    );
  }, [accessibleFolders, selected]);

  const select = useCallback((id: string) => {
    setSelected(id);
    try {
      window.localStorage.setItem(STORAGE_KEY, id);
    } catch {
      /* diabaikan */
    }
  }, []);

  const openPersonal = useCallback(async () => {
    const existing = tree.data?.personal;

    if (existing) {
      select(existing.id);
      return;
    }

    const newValue = await OpenOrchestratorApi.personalFolder();
    await client.invalidateQueries({ queryKey: ["folders"] });
    select(newValue.id);
  }, [client, select, tree.data?.personal]);

  const path = useCallback(
    (id: string | null | undefined) => {
      const result: FolderNode[] = [];
      let x = id ? byId.get(id) : undefined;

      // Dibatasi supaya data yang rusak — induk yang menunjuk dirinya
      // sendiri — tidak membekukan halaman.
      for (let i = 0; x && i < 32; i++) {
        result.unshift(x);
        x = x.parentId ? byId.get(x.parentId) : undefined;
      }

      return result;
    },
    [byId],
  );

  const getPathName = useCallback(
    (id: string | null | undefined) =>
      path(id)
        .map((f) => (f.personal ? t("Folder Saya") : f.name))
        .join(" / "),
    [path, t],
  );

  const content = useMemo<FolderContextValue>(
    () => ({
      tree: tree.data,
      isLoading: tree.isLoading,
      error: tree.isError,
      folder,
      folderId: folder?.id ?? null,
      select,
      openPersonal,
      path,
      getPathName,
      accessibleFolders,
      canAdminister: tree.data?.canManage ?? false,
    }),
    [tree.data, tree.isLoading, tree.isError, folder, select, openPersonal, path, getPathName, accessibleFolders],
  );

  return <FolderContext.Provider value={content}>{children}</FolderContext.Provider>;
}

export function useFolder(): FolderContextValue {
  const content = useContext(FolderContext);
  if (!content) throw new Error("useFolder harus dipakai di dalam FolderProvider.");
  return content;
}
