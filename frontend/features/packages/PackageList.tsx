"use client";

import { useCallback, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, History, Trash2 } from "lucide-react";
import { DataTable } from "@/components/ui/DataTable";
import { Dialog } from "@/components/ui/Dialog";
import { Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { dateTimeOf, formatFileSize } from "@/lib/utils";
import { getVersionSortKey, groupPackages, type PackageSummary } from "@/lib/versions";
import { download, errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { Package, PackageSource } from "@/types/api";

/** Sumber sebuah versi (V17); server lama tidak menyebutnya — semua paket dulu dari Studio. */
const RESOURCE_LABELS: Record<PackageSource, string> = { STUDIO: "Studio", MANUAL_UPLOAD: "Unggah manual" };

function SourceBadge({ packageInfo }: { packageInfo: Package }) {
  const { t } = useT();
  const manual = packageInfo.source === "MANUAL_UPLOAD";

  return (
    <span
      title={manual && packageInfo.sourceFileName ? packageInfo.sourceFileName : undefined}
      className={manual ? "rounded-full bg-brandSoft px-2 py-0.5 text-[11px] font-medium text-brand" : "text-muted"}
    >
      {t(RESOURCE_LABELS[packageInfo.source ?? "STUDIO"])}
    </span>
  );
}

/**
 * Daftar paket: satu baris per PAKET dengan versi tertingginya.
 *
 * Dipakai dua tempat. Di folder: paket yang dipakai proses folder itu. Di
 * Tenant: seluruh umpan, dan hanya di sana versi lama boleh dihapus —
 * menghapus dari dalam folder mudah disangka "keluarkan dari folder ini",
 * padahal paketnya hilang untuk semua folder.
 */
export function PackageList({ folderId, canDelete = false }: { folderId?: string | null; canDelete?: boolean }) {
  const { t } = useT();
  const client = useQueryClient();

  const [opened, setOpened] = useState<string | null>(null);
  const [error, setError] = useState("");

  const packageInfo = useQuery({
    queryKey: ["packages", folderId ?? "semua"],
    queryFn: () => OpenOrchestratorApi.packages(folderId),
  });

  // Satu baris per PAKET dengan versi tertingginya; API memberi satu baris per versi.
  const summary = useMemo(() => groupPackages(packageInfo.data ?? []), [packageInfo.data]);

  // Dicari ulang dari data terkini, bukan disimpan sebagai objek: kalau
  // daftarnya disegarkan selagi dialog terbuka, yang tampil tetap yang baru.
  const detail = summary.find((r) => r.name === opened) ?? null;

  // Stabil, supaya Dialog tidak menjalankan ulang efeknya tiap kali halaman
  // ini dirender ulang oleh penarikan data.
  const close = useCallback(() => setOpened(null), []);

  const downloadVersion = useCallback(async (p: Package) => {
    setError("");
    try {
      await download(OpenOrchestratorApi.packageUrl(p.name, p.version), `${p.name}.${p.version}.zip`);
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  const deleteVersion = useCallback(
    async (p: Package) => {
      if (!window.confirm(t("Hapus {0} versi {1} dari umpan paket? Versi yang masih dipakai proses atau sedang dijalankan robot tidak bisa dihapus.", p.name, p.version))) {
        return;
      }

      setError("");
      try {
        await OpenOrchestratorApi.deletePackage(p.name, p.version);
        client.invalidateQueries({ queryKey: ["packages"] });
      } catch (e) {
        setError(errorText(e));
      }
    },
    [client, t],
  );

  return (
    <div>
      <ErrorNotice message={error || (packageInfo.isError ? errorText(packageInfo.error) : "")} className="mb-4" />

      <Card>
        <DataTable
          data={summary}
          itemKey={(r) => r.name}
          onOpen={(r) => setOpened(r.name)}
          empty={
            packageInfo.isLoading
              ? "Memuat..."
              : folderId
                ? "Belum ada paket yang dipakai proses di folder ini."
                : "Belum ada paket. Terbitkan dari Studio (tab Design → grup OpenOrchestrator → Terbitkan), atau Unggah Paket di sini."
          }
          columns={[
            {
              title: "Nama",
              cells: (r) => (
                <button
                  type="button"
                  onClick={() => setOpened(r.name)}
                  className="font-medium text-ink hover:text-brand hover:underline"
                >
                  {r.name}
                </button>
              ),
              sortValue: (r) => r.name.toLowerCase(),
            },
            {
              title: "Versi Terbaru",
              cells: (r) => <span className="font-medium tabular-nums">{r.latest.version}</span>,
              sortValue: (r) => getVersionSortKey(r.latest.version),
            },
            {
              title: "Jumlah Versi",
              cells: (r) => <span className="tabular-nums">{r.version.length}</span>,
              sortValue: (r) => r.version.length,
            },
            {
              title: "Keterangan",
              cells: (r) => <span className="text-muted">{r.latest.description ?? "-"}</span>,
            },
            {
              title: "Diterbitkan",
              cells: (r) => <span className="text-muted">{dateTimeOf(r.latest.publishedAt)}</span>,
              sortValue: (r) => r.latest.publishedAt,
            },
            {
              title: "Diterbitkan Oleh",
              cells: (r) => <span className="text-muted">{r.latest.publishedBy ?? "-"}</span>,
              sortValue: (r) => r.latest.publishedBy,
            },
            {
              title: "Sumber",
              cells: (r) => <SourceBadge packageInfo={r.latest} />,
              sortValue: (r) => r.latest.source ?? "STUDIO",
            },
            {
              title: "",
              cells: (r) => (
                <div className="flex justify-end gap-0.5">
                  <IconButton label={t("Unduh")} onClick={() => downloadVersion(r.latest)}>
                    <Download size={16} />
                  </IconButton>
                  <IconButton label={t("Riwayat versi")} onClick={() => setOpened(r.name)}>
                    <History size={16} />
                  </IconButton>
                </div>
              ),
            },
          ]}
        />
      </Card>

      <p className="mt-3 text-xs text-muted">
        {t("Satu baris per paket, dengan versi tertingginya. Klik ganda untuk melihat semua versinya.")}
      </p>

      {detail ? (
        <VersionDialog
          packageInfo={detail}
          onClose={close}
          onDownload={downloadVersion}
          onDelete={canDelete ? deleteVersion : undefined}
        />
      ) : null}
    </div>
  );
}

function VersionDialog({
  packageInfo,
  onClose,
  onDownload,
  onDelete,
}: {
  packageInfo: PackageSummary;
  onClose: () => void;
  onDownload: (p: Package) => void;
  onDelete?: (p: Package) => void;
}) {
  const { t } = useT();

  return (
    <Dialog title={`${packageInfo.name} · ${t("Riwayat versi")}`} expanded onClose={onClose} width="max-w-3xl">
      <div className="max-h-[26rem] overflow-y-auto rounded-lg border border-line">
        <DataTable
          data={packageInfo.version}
          itemKey={(v) => v.version}
          pageSize={0}
          columns={[
            {
              title: "Versi",
              cells: (v) => (
                <span className="flex items-center gap-2">
                  <span className="font-medium tabular-nums">{v.version}</span>
                  {v === packageInfo.latest ? (
                    <span className="rounded-full bg-ok/10 px-2 py-0.5 text-[11px] font-medium text-ok">
                      {t("Terbaru")}
                    </span>
                  ) : null}
                </span>
              ),
              sortValue: (v) => getVersionSortKey(v.version),
            },
            {
              title: "Diterbitkan",
              cells: (v) => <span className="text-muted">{dateTimeOf(v.publishedAt)}</span>,
              sortValue: (v) => v.publishedAt,
            },
            { title: "Diterbitkan Oleh", cells: (v) => v.publishedBy ?? "-" },
            { title: "Sumber", cells: (v) => <SourceBadge packageInfo={v} />, sortValue: (v) => v.source ?? "STUDIO" },
            { title: "Titik Masuk", cells: (v) => <span className="text-muted">{v.entryPoint ?? "-"}</span> },
            {
              title: "Ukuran",
              cells: (v) => <span className="tabular-nums text-muted">{formatFileSize(v.sizeBytes)}</span>,
              sortValue: (v) => v.sizeBytes,
            },
            {
              title: "",
              cells: (v) => (
                <div className="flex justify-end gap-0.5">
                  <Button variant="ghost" onClick={() => onDownload(v)}>
                    {t("Unduh")}
                  </Button>
                  {onDelete ? (
                    <IconButton label={t("Hapus versi ini")} tone="danger" onClick={() => onDelete(v)}>
                      <Trash2 size={15} />
                    </IconButton>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      </div>
    </Dialog>
  );
}
