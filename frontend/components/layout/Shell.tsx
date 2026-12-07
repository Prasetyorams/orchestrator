"use client";

import { type ReactNode, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { FolderSidebar } from "@/components/layout/FolderSidebar";
import { NavBar } from "@/components/layout/NavBar";
import { NoPermission } from "@/components/layout/PageLayout";
import { TopNav } from "@/components/layout/TopNav";
import { SessionGuard } from "@/features/session/SessionGuard";
import { usePermissions } from "@/hooks/usePermissions";
import { FolderProvider, useFolder } from "@/lib/folderContext";
import { getContextFor, getPermissionsForPath, rememberPath } from "@/lib/navigation";

/**
 * Kerangka halaman, seperti Orchestrator:
 *
 *   ┌──────────────── bilah atas: produk, cari, bahasa, tema, lonceng, profil ─┐
 *   ├──────────────────┬───────────────────────────────────────────────────────┤
 *   │ Penyewa          │ Beranda  Automations  Pemantauan  ...                 │
 *   │ Folder Saya      ├───────────────────────────────────────────────────────┤
 *   │ bilah folder     │ isi halaman                                           │
 *   └──────────────────┴───────────────────────────────────────────────────────┘
 *
 * Konteksnya dipilih di bilah kiri: penyewa di puncaknya membuka pengelolaan
 * penyewa, sebuah folder membuka isi folder itu. Baris tab di atas isi
 * mengikuti pilihan itu.
 *
 * Layar masuk TIDAK memakai kerangka ini: semuanya menampilkan nama pengguna,
 * peringatan, dan folder, yang berarti memanggil API sebelum ada token.
 */
export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();

  // Layar masuk dan persetujuan Open Assistant berdiri sendiri, tanpa bilah
  // dan folder: yang kedua hanya meminta satu keputusan, dan tidak boleh
  // tertutup menu atau beranda yang sedang dimuat. Begitu juga layar wajib
  // ganti sandi (V34): sebelum sandinya diganti, server menolak isi kerangka.
  if (path === "/login" || path === "/assistant/connect" || path === "/password") {
    return <main className="min-h-screen">{children}</main>;
  }

  return (
    <FolderProvider>
      <Skeleton>{children}</Skeleton>
    </FolderProvider>
  );
}

function Skeleton({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { folderId } = useFolder();
  const { can } = usePermissions();
  const [isDrawerOpen, setDrawerOpen] = useState(false);

  // Laci folder di layar sempit menutup sendiri begitu halamannya berganti.
  useEffect(() => setDrawerOpen(false), [path]);

  // Halaman terakhir tiap konteks, untuk kembali ke sana dari bilah folder.
  useEffect(() => rememberPath(path), [path]);

  const context = getContextFor(path);

  // Halaman yang tidak boleh dibuka diganti pesan, bukan dibiarkan memanggil
  // API yang pasti menjawab 403 lalu tampil sebagai tabel kosong.
  const pagePermissions = getPermissionsForPath(path);
  const isForbidden = !!pagePermissions && !pagePermissions.some(can);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-canvas">
      {/* Batas waktu sesi menganggur (V18): di semua halaman sesudah masuk. */}
      <SessionGuard />
      <TopNav onMenu={() => setDrawerOpen((x) => !x)} />

      <div className="relative flex min-h-0 flex-1">
        <FolderSidebar expanded={isDrawerOpen} onClose={() => setDrawerOpen(false)} />

        <div className="flex min-w-0 flex-1 flex-col">
          <NavBar />

          {/* Hanya bagian isi yang menggulir; bilah atas, tab, dan bilah
              folder tetap di tempat, supaya menu tidak ikut hilang saat tabel
              panjang digulir. */}
          <main className="thin-scroll min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
            {/* Kunci per folder: berganti folder memasang ulang halamannya, jadi
                baris terpilih, dialog yang terbuka, dan isian yang setengah
                diisi dari folder lama tidak terbawa ke folder baru. */}
            <div key={context === "folder" ? (folderId ?? "-") : "tenant"}>
              {isForbidden ? <NoPermission /> : children}
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
