"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import { DataTable } from "@/components/ui/DataTable";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Badge, Button, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode, Queue } from "@/types/api";

export function QueueDialog({
  folder,
  onClose,
  onDone,
}: {
  folder: FolderNode;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [maxValue, setMaxValue] = useState(3);
  const [allowDuplicates, setAllowDuplicates] = useState(false);
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: () =>
      OpenOrchestratorApi.saveQueue({
        name: name.trim(),
        description: description.trim() || undefined,
        maxRetries: maxValue,
        acceptDuplicates: allowDuplicates,
        folderId: folder.id,
      }),
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  function send() {
    setError("");
    if (!name.trim()) return setError(t("Nama antrean wajib diisi."));
    if (maxValue < 0) return setError(t("Jumlah percobaan ulang tidak boleh negatif."));

    save.mutate();
  }

  return (
    <Dialog
      title={t("Tambah antrean")}
      expanded
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button variant="primary" onClick={send} disabled={save.isPending}>
            {save.isPending ? t("Menyimpan...") : t("Simpan")}
          </Button>
        </>
      }
    >
      <LabeledInput label={t("Nama")} hint={t("Nama antrean unik untuk seluruh penyewa: robot memanggilnya lewat nama.")}>
        <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      </LabeledInput>

      <LabeledInput label={t("Keterangan")}>
        <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
      </LabeledInput>

      <LabeledInput label={t("Percobaan ulang maksimal")} hint={t("Butir yang gagal dicoba lagi sebanyak ini sebelum dianggap gagal permanen.")}>
        <input
          type="number"
          min={0}
          max={20}
          value={maxValue}
          onChange={(e) => setMaxValue(Number(e.target.value))}
          className={inputClass}
        />
      </LabeledInput>

      <label className="mb-3 flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={allowDuplicates}
          onChange={(e) => setAllowDuplicates(e.target.checked)}
          className="h-4 w-4 rounded border-line"
        />
        {t("Terima rujukan kembar")}
      </label>

      <ErrorNotice message={error} />
    </Dialog>
  );
}

/**
 * SLA sebuah antrean (V33): dibaca Pemantauan › Antrean dan SLA. Prosesnya
 * dipilih supaya robot yang sedang mengerjakan antrean itu bisa dihitung.
 */
export function QueueSlaDialog({ queue, onClose, onDone }: { queue: Queue; onClose: () => void; onDone: () => void }) {
  const { t } = useT();

  const [sla, setSla] = useState(String(queue.slaMinutes ?? ""));
  const [riskSla, setRiskSla] = useState(String(queue.riskSlaMinutes ?? ""));
  const [processName, setProcessName] = useState(queue.slaProcessName ?? "");
  const [error, setError] = useState("");

  const processes = useQuery({
    queryKey: ["processes", queue.folderId],
    queryFn: () => OpenOrchestratorApi.processes(queue.folderId),
  });

  const save = useMutation({
    mutationFn: (slaMinutes: number | null) =>
      OpenOrchestratorApi.updateQueueSla(queue.name, {
        slaMinutes,
        riskSlaMinutes: riskSla ? Number(riskSla) : null,
        processName,
      }),
    onMutate: () => setError(""),
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  return (
    <Dialog
      title={t("SLA antrean \"{0}\"", queue.name)}
      expanded
      onClose={onClose}
      actions={
        <>
          {queue.slaMinutes !== null ? (
            <Button className="mr-auto" onClick={() => save.mutate(null)} disabled={save.isPending}>
              {t("Matikan SLA")}
            </Button>
          ) : null}
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button variant="primary" onClick={() => save.mutate(Number(sla))} disabled={save.isPending}>
            {save.isPending ? t("Menyimpan...") : t("Simpan")}
          </Button>
        </>
      }
    >
      <LabeledInput label={t("Proses yang mengerjakan antrean ini")}>
        <select value={processName} onChange={(e) => setProcessName(e.target.value)} className={inputClass}>
          <option value="">{t("Pilih proses")}</option>
          {(processes.data ?? []).map((p) => (
            <option key={p.id} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>
      </LabeledInput>

      <LabeledInput label={t("SLA (menit)")} hint={t("Butir harus selesai paling lama sekian menit sesudah masuk antrean.")}>
        <input type="number" min={1} value={sla} onChange={(e) => setSla(e.target.value)} className={inputClass} />
      </LabeledInput>

      <LabeledInput label={t("Batas berisiko (menit, opsional)")} hint={t("Sesudah ini butirnya dianggap segera terlambat. Harus lebih pendek dari SLA.")}>
        <input type="number" min={1} value={riskSla} onChange={(e) => setRiskSla(e.target.value)} className={inputClass} />
      </LabeledInput>

      <ErrorNotice message={error} />
    </Dialog>
  );
}

export function QueueItemsDialog({ queue, onClose }: { queue: Queue | null; onClose: () => void }) {
  const { t } = useT();
  const { can } = usePermissions();
  const client = useQueryClient();
  const [error, setError] = useState("");

  const entry = useQuery({
    queryKey: ["queueItems", queue?.name],
    queryFn: () => OpenOrchestratorApi.queueItems(queue!.name, { limit: 500 }),
    enabled: !!queue,
  });

  const remove = useMutation({
    mutationFn: OpenOrchestratorApi.deleteQueueItem,
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["queueItems", queue?.name] });
      client.invalidateQueries({ queryKey: ["queues"] });
    },
    onError: (e) => setError(errorText(e)),
  });

  if (!queue) return null;

  return (
    <Dialog title={queue.name} expanded onClose={onClose} width="max-w-5xl">
      <ErrorNotice message={error} className="mb-3" />

      <DataTable
        data={entry.data ?? []}
        itemKey={(b) => b.id}
        pageSize={20}
        empty={entry.isFetching ? "Memuat..." : "Belum ada data."}
        columns={[
          { title: "Rujukan", cells: (b) => <span className="font-medium">{b.reference ?? "-"}</span>, sortValue: (b) => b.reference },
          { title: "Status", cells: (b) => <Badge value={b.status} />, sortValue: (b) => b.status },
          { title: "Robot|satu", cells: (b) => <span className="text-muted">{b.robotName ?? "-"}</span>, sortValue: (b) => b.robotName },
          { title: "Percobaan", cells: (b) => <span className="tabular-nums">{b.retries}</span>, sortValue: (b) => b.retries },
          {
            title: "Isi",
            cells: (b) => (
              <code className="block max-w-xs truncate font-mono text-xs text-muted" title={b.content ?? ""}>
                {b.content ?? "-"}
              </code>
            ),
          },
          {
            title: "Galat",
            cells: (b) => (
              <span className="block max-w-xs truncate text-xs text-danger" title={b.exception ?? ""}>
                {b.exception ?? ""}
              </span>
            ),
          },
          { title: "Dibuat", cells: (b) => <span className="text-muted">{dateTimeOf(b.createdAt)}</span>, sortValue: (b) => b.createdAt },
          {
            title: "",
            cells: (b) =>
              can("queues.delete") ? (
                <div className="flex justify-end">
                  <IconButton
                    label={t("Hapus")}
                    tone="danger"
                    onClick={() => {
                      if (window.confirm(`${t("Yakin menghapus")} "${b.reference ?? b.id}"?`)) remove.mutate(b.id);
                    }}
                  >
                    <Trash2 size={15} />
                  </IconButton>
                </div>
              ) : null,
          },
        ]}
      />
    </Dialog>
  );
}
