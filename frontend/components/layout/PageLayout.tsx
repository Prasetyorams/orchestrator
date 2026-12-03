"use client";

import { type ReactNode, useState } from "react";
import { Building2, Folder, FolderLock, Lock } from "lucide-react";
import { Button, Card, ErrorNotice } from "@/components/ui/primitives";
import { useFolder } from "@/lib/folderContext";
import { useT } from "@/lib/i18n";
import { errorText } from "@/services/httpClient";
import type { FolderNode } from "@/types/api";

/**
 * Halaman milik folder: isinya baru digambar sesudah foldernya diketahui.
 *
 * Isinya diberikan sebagai fungsi yang menerima folder itu, jadi setiap kueri
 * di dalamnya selalu punya folderId — tidak ada kueri yang terlanjur berjalan
 * tanpa folder lalu menarik isi seluruh penyewa.
 */
export function FolderRequired({ children }: { children: (folder: FolderNode) => ReactNode }) {
  const { t } = useT();
  const { folder, isLoading, error, openPersonal } = useFolder();
  const [personalError, setPersonalError] = useState("");

  if (isLoading) return <p className="text-sm text-muted">{t("Memuat...")}</p>;

  if (error) return <ErrorNotice message={t("Daftar folder tidak bisa diambil.")} />;

  if (!folder) {
    return (
      <Card className="mx-auto max-w-lg p-8 text-center">
        <Folder className="mx-auto h-10 w-10 text-muted" strokeWidth={1.5} />
        <h1 className="mt-3 text-base font-semibold text-ink">{t("Belum ada folder yang bisa dibuka")}</h1>
        <p className="mt-1 text-sm text-muted">
          {t("Anda belum ditugaskan ke folder bersama mana pun. Minta Administrator menugaskan Anda, atau pakai Folder Saya.")}
        </p>
        <Button
          variant="primary"
          className="mt-4"
          onClick={() => openPersonal().catch((e) => setPersonalError(errorText(e)))}
        >
          {t("Buka Folder Saya")}
        </Button>
        <ErrorNotice message={personalError} className="mt-3" />
      </Card>
    );
  }

  return <>{children(folder)}</>;
}

/**
 * Pengganti isi halaman yang tidak boleh dibuka peran orangnya.
 *
 * Menu sudah tidak menawarkan halaman itu, jadi yang sampai ke sini datang
 * lewat alamat langsung atau penanda lama. Tanpa ini yang terlihat adalah
 * tabel kosong — yang terbaca sebagai "belum ada data", bukan "tidak boleh".
 */
export function NoPermission() {
  const { t } = useT();

  return (
    <Card className="mx-auto max-w-lg p-8 text-center">
      <Lock className="mx-auto h-10 w-10 text-muted" strokeWidth={1.5} />
      <h1 className="mt-3 text-base font-semibold text-ink">{t("Tidak ada akses")}</h1>
      <p className="mt-1 text-sm text-muted">
        {t("Peran Anda tidak mengizinkan membuka halaman ini. Minta Administrator menambahkan izinnya di Tenant › Pengguna › Peran.")}
      </p>
    </Card>
  );
}

/**
 * Judul halaman beserta tempatnya: jalur folder untuk halaman Folders, atau
 * "Tenant" untuk halaman pengelolaan. Orang yang berpindah folder lewat bilah
 * kiri harus bisa melihat sekilas isi folder mana yang sedang dibacanya.
 */
export function PageHeading({
  title,
  context = "folder",
  actions,
  children,
}: {
  title: string;
  context?: "folder" | "tenant";
  /** Tombol di kanan. */
  actions?: ReactNode;
  /** Penyaring di sebelah judul. */
  children?: ReactNode;
}) {
  const { t } = useT();
  const { folder, getPathName } = useFolder();

  const Icon = context === "tenant" ? Building2 : folder?.personal ? FolderLock : Folder;
  const location = context === "tenant" ? t("Tenant") : folder ? getPathName(folder.id) : "";

  return (
    <div className="mb-4 flex flex-wrap items-end gap-3">
      <div className="min-w-0">
        {location ? (
          <p className="flex items-center gap-1.5 text-xs text-muted">
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{location}</span>
          </p>
        ) : null}
        <h1 className="mt-0.5 text-xl font-semibold text-ink">{title}</h1>
      </div>

      {children ? <div className="flex flex-wrap items-center gap-2">{children}</div> : null}

      {actions ? <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/**
 * Baris alat di atas daftar: penyaring di kiri, tombol di kanan. Dipakai
 * halaman yang judulnya sudah ditulis oleh bagiannya (Automations,
 * Pemantauan, dan bagian Tenant yang punya sub-tab).
 */
export function Toolbar({ children, actions }: { children?: ReactNode; actions?: ReactNode }) {
  if (!children && !actions) return null;

  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      {children}
      {actions ? <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}
