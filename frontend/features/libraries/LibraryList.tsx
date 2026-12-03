"use client";

import { useCallback, useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, History, Trash2 } from "lucide-react";
import { DataTable } from "@/components/ui/DataTable";
import { Dialog } from "@/components/ui/Dialog";
import { Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { cn, dateTimeOf, formatFileSize } from "@/lib/utils";
import { getVersionSortKey, groupLibraries, type LibrarySummary } from "@/lib/versions";
import { download, errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { Library } from "@/types/api";

/** "Id versi, Id versi" dari dependensi .nuspec. */
function formatDependencies(l: Library): string {
  const all = Object.entries(l.dependencies ?? {}).map(([id, version]) => `${id} ${version}`.trim());
  return all.length ? all.join(", ") : "-";
}

/**
 * Feed library (V20): satu baris per library dengan versi tertingginya, dan
 * riwayat versinya di dialog — sama dengan daftar paket.
 */
export function LibraryList({ searchText, canDelete = false }: { searchText: string; canDelete?: boolean }) {
  const { t } = useT();
  const client = useQueryClient();

  const [opened, setOpened] = useState<string | null>(null);
  const [error, setError] = useState("");

  const library = useQuery({
    queryKey: ["libraries", searchText.trim()],
    queryFn: () => OpenOrchestratorApi.libraries(searchText),
    placeholderData: keepPreviousData,
  });

  const summary = useMemo(() => groupLibraries(library.data ?? []), [library.data]);
  const detail = summary.find((r) => r.name === opened) ?? null;
  const close = useCallback(() => setOpened(null), []);

  const downloadVersion = useCallback(async (l: Library) => {
    setError("");
    try {
      await download(OpenOrchestratorApi.libraryUrl(l.id, l.version), `${l.id}.${l.version}.nupkg`);
    } catch (e) {
      setError(errorText(e));
    }
  }, []);

  const deleteVersion = useCallback(
    async (l: Library) => {
      if (!window.confirm(t("Hapus {0} versi {1} dari feed library? Versi yang masih dibutuhkan proses atau sedang dipakai robot tidak bisa dihapus.", l.id, l.version))) {
        return;
      }

      setError("");
      try {
        await OpenOrchestratorApi.deleteLibrary(l.id, l.version);
        client.invalidateQueries({ queryKey: ["libraries"] });
      } catch (e) {
        setError(errorText(e));
      }
    },
    [client, t],
  );

  return (
    <div>
      <ErrorNotice message={error || (library.isError ? errorText(library.error) : "")} className="mb-4" />

      <Card className={cn("transition-opacity", library.isPlaceholderData && "opacity-60")}>
        <DataTable
          data={summary}
          itemKey={(r) => r.name.toLowerCase()}
          onOpen={(r) => setOpened(r.name)}
          empty={
            library.isLoading
              ? "Memuat..."
              : searchText.trim()
                ? "Tidak ada library yang cocok."
                : "Belum ada library. Terbitkan proyek Library dari OpenStudio, atau Unggah Library di sini."
          }
          columns={[
            {
              title: "Id",
              cells: (r) => (
                <>
                  <button
                    type="button"
                    onClick={() => setOpened(r.name)}
                    className="font-medium text-ink hover:text-brand hover:underline"
                  >
                    {r.name}
                  </button>
                  {r.latest.kind === "Activity" ? (
                    <span className="ml-2 whitespace-nowrap rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-muted">
                      {t("Paket activity")}
                    </span>
                  ) : null}
                </>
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
        {t("Satu baris per library, dengan versi tertingginya. Proses yang menyebut library ini di dependensinya mendapat versi persis yang disebut; robot memasangnya sebelum job berjalan.")}
      </p>

      {detail ? (
        <VersionDialog
          library={detail}
          onClose={close}
          onDownload={downloadVersion}
          onDelete={canDelete ? deleteVersion : undefined}
        />
      ) : null}
    </div>
  );
}

function VersionDialog({
  library,
  onClose,
  onDownload,
  onDelete,
}: {
  library: LibrarySummary;
  onClose: () => void;
  onDownload: (l: Library) => void;
  onDelete?: (l: Library) => void;
}) {
  const { t } = useT();

  return (
    <Dialog title={`${library.name} · ${t("Riwayat versi")}`} expanded onClose={onClose} width="max-w-4xl">
      <div className="max-h-[26rem] overflow-y-auto rounded-lg border border-line">
        <DataTable
          data={library.version}
          itemKey={(v) => v.version}
          pageSize={0}
          columns={[
            {
              title: "Versi",
              cells: (v) => (
                <span className="flex items-center gap-2">
                  <span className="font-medium tabular-nums">{v.version}</span>
                  {v === library.latest ? (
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
            { title: "Dependensi", cells: (v) => <span className="text-muted">{formatDependencies(v)}</span> },
            {
              title: "Ukuran",
              cells: (v) => <span className="tabular-nums text-muted">{formatFileSize(v.sizeBytes)}</span>,
              sortValue: (v) => v.sizeBytes,
            },
            {
              title: "SHA-256",
              cells: (v) => (
                <span title={v.sha256} className="font-mono text-xs text-muted">
                  {v.sha256.slice(0, 12)}…
                </span>
              ),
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
