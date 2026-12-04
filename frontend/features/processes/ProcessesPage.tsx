"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FolderInput, Pencil, Play, Trash2, TriangleAlert } from "lucide-react";
import { FolderRequired, Toolbar } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { inputClass } from "@/components/ui/Dialog";
import { Badge, Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { MoveDialog } from "@/features/folders/MoveDialog";
import { StartJobDialog } from "@/features/jobs/StartJobDialog";
import { ProcessDialog } from "@/features/processes/ProcessDialog";
import { SaveProcessDialog } from "@/features/processes/SaveProcessDialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { cn, dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode, Process } from "@/types/api";

export function ProcessesPage() {
  return <FolderRequired>{(folder) => <ProcessesContent folder={folder} />}</FolderRequired>;
}

function ProcessesContent({ folder }: { folder: FolderNode }) {
  const { t } = useT();
  const client = useQueryClient();
  const { can } = usePermissions();

  const [detail, setDetail] = useState<Process | null>(null);
  const [editing, setEditing] = useState<Process | null>(null);
  const [newValue, setNewValue] = useState(false);
  const [moving, setMoving] = useState<Process | null>(null);
  const [start, setStart] = useState<Process | null>(null);
  const [searchText, setSearchText] = useState("");
  const [error, setError] = useState("");

  const process = useQuery({
    queryKey: ["processes", folder.id],
    queryFn: () => OpenOrchestratorApi.processes(folder.id),
    // Tombol Jalankan harus hidup lagi SENDIRI begitu pekerjaannya selesai,
    // tanpa orang menekan muat ulang. Selama ada yang berjalan, daftar
    // disegarkan tiap 3 detik; selebihnya cukup tiap 15 detik.
    refetchInterval: (q) => ((q.state.data ?? []).some((p) => p.activeJobs > 0) ? 3_000 : 15_000),
  });

  // Folder tanpa robot menjalankan apa pun menjadi pekerjaan yang menunggu
  // selamanya. Peringatannya ditaruh DI SINI, di tempat tombol Jalankan,
  // bukan baru ketahuan di halaman Pekerjaan.
  const robot = useQuery({
    queryKey: ["robots", folder.id],
    queryFn: () => OpenOrchestratorApi.robots(folder.id),
    enabled: can("robots.read"),
  });
  const withoutRobot = robot.isSuccess && robot.data.length === 0;

  const refresh = useCallback(() => {
    client.invalidateQueries({ queryKey: ["processes"] });
    client.invalidateQueries({ queryKey: ["dashboard"] });
  }, [client]);

  const remove = useMutation({
    mutationFn: (name: string) => OpenOrchestratorApi.deleteProcess(name, folder.id),
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  const closeStart = useCallback(() => setStart(null), []);

  const closeDialog = useCallback(() => {
    setNewValue(false);
    setEditing(null);
  }, []);

  const keyword = searchText.trim().toLowerCase();
  const data = (process.data ?? []).filter((p) => !keyword || p.name.toLowerCase().includes(keyword));

  return (
    <div>
      <Toolbar
        actions={
          can("processes.create") ? (
            <Button variant="primary" onClick={() => setNewValue(true)}>
              {t("Tambah proses")}
            </Button>
          ) : null
        }
      >
        <input
          type="search"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder={t("Cari proses...")}
          aria-label={t("Cari proses...")}
          className={cn(inputClass, "w-56")}
        />
      </Toolbar>

      {withoutRobot ? (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          <TriangleAlert className="h-4 w-4 shrink-0" />
          <span>
            {t("Belum ada robot yang ditugaskan ke folder ini, jadi pekerjaan yang dijalankan di sini akan menunggu.")}
          </span>
          <Link href="/folder-settings?tab=robot" className="font-medium underline underline-offset-2">
            {t("Tugaskan robot")}
          </Link>
        </div>
      ) : null}

      <ErrorNotice message={error} className="mb-4" />

      <Card>
        <DataTable
          data={data}
          itemKey={(p) => p.name}
          onOpen={setDetail}
          empty={
            process.isLoading
              ? "Memuat..."
              : keyword
                ? "Tidak ada yang cocok."
                : "Belum ada proses di folder ini. Terbitkan dari Studio — proses baru masuk ke folder Shared — atau tambahkan dari paket yang sudah ada."
          }
          columns={[
            {
              title: "Nama",
              cells: (p) => (
                <span className="inline-flex items-center gap-2 font-medium">
                  {p.name}
                  {p.isBackground ? <Badge value="BACKGROUND" label="Background" /> : null}
                </span>
              ),
              sortValue: (p) => p.name,
            },
            {
              title: "Paket|satu",
              cells: (p) =>
                p.packageName ? (
                  <span className="text-muted">
                    {p.packageName} <span className="tabular-nums">{p.packageVersion}</span>
                  </span>
                ) : (
                  <span className="text-muted">-</span>
                ),
              sortValue: (p) => p.packageVersion,
            },
            { title: "Lingkungan|satu", cells: (p) => p.environment ?? "-", sortValue: (p) => p.environment },
            {
              title: "Keadaan",
              cells: (p) => (p.activeState ? <Badge value={p.activeState} /> : <span className="text-muted">-</span>),
              sortValue: (p) => p.activeState,
            },
            {
              title: "Pekerjaan",
              cells: (p) => <span className="tabular-nums">{p.jobCount}</span>,
              sortValue: (p) => p.jobCount,
            },
            {
              title: "Jalan Terakhir",
              cells: (p) => <span className="text-muted">{dateTimeOf(p.lastRunAt)}</span>,
              sortValue: (p) => p.lastRunAt,
            },
            {
              title: "",
              cells: (p) => {
                // Tombolnya membuka Start Job, bukan langsung membuat job: klik
                // kedua tidak menggandakan apa pun, dan proses yang sedang
                // berjalan boleh dijalankan lagi — "jalankan N kali" memang
                // membuat beberapa job sekaligus.
                const isRunning = p.activeJobs > 0;

                return (
                  <div className="flex justify-end gap-0.5">
                    {can("jobs.create") ? (
                      <IconButton
                        label={
                          isRunning
                            ? t("Jalankan lagi — sedang {0}", t(getShortLabel(p.activeState ?? "PENDING")).toLowerCase())
                            : t("Jalankan")
                        }
                        tone="ok"
                        onClick={() => setStart(p)}
                      >
                        <Play size={16} fill="currentColor" />
                      </IconButton>
                    ) : null}
                    {can("processes.update") ? (
                      <>
                        <IconButton label={t("Ubah")} onClick={() => setEditing(p)}>
                          <Pencil size={15} />
                        </IconButton>
                        <IconButton label={t("Pindahkan ke folder lain")} onClick={() => setMoving(p)}>
                          <FolderInput size={16} />
                        </IconButton>
                      </>
                    ) : null}
                    {can("processes.delete") ? (
                      <IconButton
                        label={t("Hapus")}
                        tone="danger"
                        onClick={() => {
                          if (window.confirm(`${t("Yakin menghapus")} "${p.name}"?`)) remove.mutate(p.name);
                        }}
                      >
                        <Trash2 size={16} />
                      </IconButton>
                    ) : null}
                  </div>
                );
              },
            },
          ]}
        />
      </Card>

      <p className="mt-3 text-xs text-muted">
        {t("Klik ganda pada barisnya untuk melihat riwayat jalan dan catatannya.")}
      </p>

      <ProcessDialog process={detail} folderId={folder.id} onClose={() => setDetail(null)} />

      {start ? <StartJobDialog folder={folder} initialProcess={start.name} onClose={closeStart} /> : null}

      {newValue || editing ? (
        <SaveProcessDialog
          key={editing?.name ?? "baru"}
          initial={editing}
          folder={folder}
          isNameInUse={(process.data ?? []).map((p) => p.name)}
          onClose={closeDialog}
          onDone={refresh}
        />
      ) : null}

      {moving ? (
        <MoveDialog
          title={t("Pindahkan proses \"{0}\"", moving.name)}
          description={t("Pemicu dan riwayat pekerjaannya ikut pindah.")}
          currentFolder={folder.id}
          onClose={() => setMoving(null)}
          onMove={async (destination) => {
            await OpenOrchestratorApi.moveProcess(moving.name, folder.id, destination);
            refresh();
            client.invalidateQueries({ queryKey: ["triggers"] });
          }}
        />
      ) : null}
    </div>
  );
}

/** Nama keadaan untuk kalimat, bukan untuk lencana. */
function getShortLabel(state: string) {
  return (
    {
      PENDING: "Menunggu",
      RUNNING: "Berjalan",
      STOPPING: "Menghentikan",
    } as Record<string, string>
  )[state] ?? state;
}
