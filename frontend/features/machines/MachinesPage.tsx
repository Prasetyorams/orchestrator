"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Pencil, Plus, Trash2 } from "lucide-react";
import { Toolbar } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { Badge, Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { EditMachineDialog, KeyDialog, NewMachineDialog } from "@/features/machines/MachineDialogs";
import { RuntimeSummary } from "@/features/machines/machineRuntimes";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { Machine } from "@/types/api";

/**
 * Mesin tempat robot berjalan.
 *
 * Mesin untuk robot unattended punya MACHINE KEY: identitas Robot Agent di
 * mesin itu. Kuncinya dibuat di sini dan terlihat SEKALI; Orchestrator hanya
 * menyimpan hash-nya. Mesin robot attended (Open Assistant) tidak butuh kunci —
 * ia ikut terdaftar sendiri saat robotnya pertama kali berdenyut.
 */
export function MachinesPage() {
  const { t, tp } = useT();
  const { can } = usePermissions();
  const client = useQueryClient();
  const [error, setError] = useState("");
  const [newValue, setNewValue] = useState(false);
  const [edit, setEdit] = useState<Machine | null>(null);
  const [itemKey, setItemKey] = useState<{ machine: string; itemKey: string } | null>(null);

  const machine = useQuery({ queryKey: ["machines"], queryFn: OpenOrchestratorApi.machines, refetchInterval: 10_000 });
  const refresh = () => client.invalidateQueries({ queryKey: ["machines"] });

  // ?ubah=NAMA — dari tombol mesin di Start Job — membuka setelan mesin itu
  // begitu daftarnya ada. Dibaca lewat window: useSearchParams menuntut
  // pembungkus Suspense di seluruh halaman hanya untuk nilai awal ini.
  const [requested, setRequested] = useState<string | null>(null);
  useEffect(() => setRequested(new URLSearchParams(window.location.search).get("ubah")), []);
  const canUpdate = can("machines.update");
  useEffect(() => {
    if (!requested || !machine.data) return;
    const m = machine.data.find((x) => x.name === requested);
    if (m && canUpdate) setEdit(m);
    setRequested(null);
    // Memuat ulang halaman tidak boleh membuka lagi dialog yang sudah ditutup.
    window.history.replaceState(null, "", window.location.pathname);
  }, [requested, machine.data, canUpdate]);

  const remove = useMutation({
    mutationFn: OpenOrchestratorApi.deleteMachine,
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  const createKey = useMutation({
    mutationFn: OpenOrchestratorApi.createMachineKey,
    onSuccess: (result, name) => {
      setItemKey({ machine: name, itemKey: result.machineKey });
      refresh();
    },
    onError: (e) => setError(errorText(e)),
  });

  const revokeKey = useMutation({
    mutationFn: OpenOrchestratorApi.revokeMachineKey,
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  return (
    <div>
      <Toolbar
        actions={
          can("machines.create") ? (
            <Button variant="primary" onClick={() => setNewValue(true)}>
              <Plus size={16} />
              {t("Tambah mesin")}
            </Button>
          ) : null
        }
      >
        <p className="text-sm text-muted">
          {t("Mesin robot unattended butuh machine key untuk Robot Agent-nya. Mesin robot attended ikut terdaftar sendiri saat robotnya pertama kali berdenyut.")}
        </p>
      </Toolbar>

      <ErrorNotice message={error} className="mb-4" />

      <Card>
        <DataTable
          data={machine.data ?? []}
          itemKey={(m) => m.name}
          empty={machine.isLoading ? "Memuat..." : "Belum ada data."}
          columns={[
            {
              title: "Nama",
              cells: (m) => (
                <div className="min-w-0">
                  <span className="font-medium">{m.name}</span>
                  {/* Nama komputer yang dilaporkan Robot Agent saat masuk, kalau
                      berbeda: kunci mesin ini mungkin terpasang di komputer lain. */}
                  {m.agentHostName && m.agentHostName.toLowerCase() !== m.name.toLowerCase() ? (
                    <span
                      className="block text-xs text-warn"
                      title={t("Robot Agent terakhir masuk dari komputer bernama {0}, bukan {1}.", m.agentHostName, m.name)}
                    >
                      {t("komputer: {0}", m.agentHostName)}
                    </span>
                  ) : null}
                </div>
              ),
              sortValue: (m) => m.name,
            },
            {
              // Status V12: keadaan yang diatur di sini (Pemeliharaan,
              // Nonaktif) mengalahkan denyutnya.
              title: "Status|mesin",
              cells: (m) => <Badge value={m.status ?? "OFFLINE"} />,
              sortValue: (m) => m.status,
            },
            {
              title: "Folder",
              cells: (m) =>
                m.folders?.length ? (
                  <span className="text-muted" title={m.folders.join(", ")}>
                    {m.folders.length > 2 ? t("{0} dan {1} lainnya", m.folders.slice(0, 2).join(", "), m.folders.length - 2) : m.folders.join(", ")}
                  </span>
                ) : (
                  <span className="text-muted">-</span>
                ),
              sortValue: (m) => m.folders?.length ?? 0,
            },
            {
              title: "Robot Agent",
              cells: (m) =>
                m.agentVersion ? (
                  <span className="flex flex-wrap items-center gap-2" title={[m.agentOs, m.agentHostName].filter(Boolean).join(" · ")}>
                    <Badge value={m.agentOnline ? "AVAILABLE" : "OFFLINE"} label={t(m.agentOnline ? "Online" : "Offline")} />
                    <span className="text-xs text-muted">v{m.agentVersion}</span>
                    {/* Agent tersambung tapi tidak melayani robot mana pun: tidak
                        akan pernah mendapat job. Langkah berikutnya untuk admin. */}
                    {m.agentOnline && (m.unattendedRobotCount ?? 0) === 0 ? (
                      <span
                        className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-warn"
                        title={t("Agent mesin ini online, tapi belum ada robot unattended yang diikat ke mesin ini, jadi ia tidak akan mendapat job. Buat robot unattended dan pilih mesin ini.")}
                      >
                        {t("Belum ada robot")}
                      </span>
                    ) : null}
                  </span>
                ) : (
                  <span className="text-muted">-</span>
                ),
              sortValue: (m) => (m.agentOnline ? 1 : 0),
            },
            {
              title: "Runtime",
              cells: (m) => <RuntimeSummary machine={m} />,
              sortValue: (m) => m.slots,
            },
            {
              title: "Machine key",
              cells: (m) =>
                m.hasKey ? (
                  <span className="text-muted" title={dateTimeOf(m.keyCreatedAt)}>
                    <code className="text-xs">{m.keyPrefix}…</code>
                  </span>
                ) : (
                  <span className="text-muted">{t("Belum ada")}</span>
                ),
            },
            {
              title: "Robot",
              cells: (m) => (
                <span className="tabular-nums" title={t("Robot unattended / semua robot di mesin ini")}>
                  {m.unattendedRobotCount ?? 0} / {m.robotCount}
                </span>
              ),
              sortValue: (m) => m.robotCount,
            },
            {
              title: "Denyut",
              cells: (m) => <span className="text-muted">{dateTimeOf(m.lastAgentHeartbeatAt)}</span>,
              sortValue: (m) => m.lastAgentHeartbeatAt,
            },
            {
              title: "Keterangan",
              cells: (m) => <span className="text-muted">{m.description ? tp(m.description) : "-"}</span>,
            },
            {
              title: "",
              cells: (m) => (
                <div className="flex justify-end gap-1">
                  {can("machines.update") ? (
                    <>
                      <IconButton label={t("Ubah")} onClick={() => setEdit(m)}>
                        <Pencil size={16} />
                      </IconButton>
                      <IconButton
                        label={t(m.hasKey ? "Ganti machine key" : "Buat machine key")}
                        onClick={() => {
                          if (
                            !m.hasKey ||
                            window.confirm(t("Kunci lama mesin \"{0}\" langsung berhenti berlaku, dan Robot Agent di sana harus diberi kunci baru. Lanjutkan?", m.name))
                          ) {
                            createKey.mutate(m.name);
                          }
                        }}
                      >
                        <KeyRound size={16} />
                      </IconButton>
                    </>
                  ) : null}
                  {can("machines.delete") ? (
                    <IconButton
                      label={t("Hapus")}
                      tone="danger"
                      onClick={() => {
                        if (window.confirm(`${t("Yakin menghapus")} "${m.name}"?`)) remove.mutate(m.name);
                      }}
                    >
                      <Trash2 size={16} />
                    </IconButton>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      </Card>

      {newValue ? <NewMachineDialog onClose={() => setNewValue(false)} onDone={refresh} /> : null}

      {edit ? (
        <EditMachineDialog
          machine={edit}
          onClose={() => setEdit(null)}
          onDone={refresh}
          onRevokeKey={() => {
            if (window.confirm(t("Cabut machine key \"{0}\"? Robot Agent di mesin itu langsung berhenti bekerja.", edit.name))) {
              revokeKey.mutate(edit.name);
              setEdit(null);
            }
          }}
        />
      ) : null}

      {itemKey ? <KeyDialog machine={itemKey.machine} itemKey={itemKey.itemKey} onClose={() => setItemKey(null)} /> : null}
    </div>
  );
}
