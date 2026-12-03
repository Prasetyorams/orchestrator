"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CloudUpload, Trash2 } from "lucide-react";
import { DataTable } from "@/components/ui/DataTable";
import { inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Badge, Button, Card, CardHeader, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { dateTimeOf, formatFileSize } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { AgentUpdateMachine, AgentUpdateVersion } from "@/types/api";

/**
 * Pembaruan otomatis Robot Agent (V26), ala UiPath: unggah pemasang per versi,
 * tetapkan versi sasaran untuk seluruh penyewa atau per mesin, lalu lihat
 * laporan agent (DOWNLOADING … SUCCEEDED/FAILED).
 */
export function AgentUpdatesPage() {
  const { t } = useT();
  const { can } = usePermissions();
  const client = useQueryClient();
  const canUpdate = can("machines.update");
  const [error, setError] = useState("");

  const data = useQuery({ queryKey: ["agent-updates"], queryFn: OpenOrchestratorApi.agentUpdates, refetchInterval: 15_000 });
  const refresh = () => client.invalidateQueries({ queryKey: ["agent-updates"] });
  const version = data.data?.versions ?? [];

  const remove = useMutation({
    mutationFn: OpenOrchestratorApi.deleteAgentUpdate,
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  const pinVersion = useMutation({
    mutationFn: ({ name, value }: { name: string; value: string }) =>
      OpenOrchestratorApi.setMachineAgentUpdate(name, value || null),
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  return (
    <div className="space-y-5">
      <ErrorNotice message={error || (data.error ? errorText(data.error) : "")} />

      <TargetField
        version={version}
        now={data.data?.target}
        canUpdate={canUpdate}
        onDone={refresh}
        onFailure={setError}
      />

      <Card>
        <CardHeader
          title={t("Pemasang Robot Agent")}
          subtitle={t("OpenStudioSetup.exe per versi; agent mengunduhnya dari sini dan mencocokkan SHA-256-nya.")}
        />
        {canUpdate ? <UploadPanel onDone={refresh} onFailure={setError} /> : null}
        <DataTable<AgentUpdateVersion>
          data={version}
          itemKey={(v) => v.version}
          empty={data.isLoading ? "Memuat..." : "Belum ada pemasang yang diunggah."}
          columns={[
            { title: "Versi", cells: (v) => <span className="font-medium tabular-nums">{v.version}</span> },
            { title: "Berkas", cells: (v) => <span className="text-muted">{v.fileName ?? "-"}</span> },
            { title: "Ukuran", cells: (v) => <span className="tabular-nums text-muted">{formatFileSize(v.sizeBytes)}</span> },
            { title: "SHA-256", cells: (v) => <code className="text-xs text-muted">{v.sha256.slice(0, 16)}…</code> },
            { title: "Catatan Rilis", cells: (v) => <span className="text-muted">{v.releaseNotes ?? "-"}</span> },
            { title: "Diunggah", cells: (v) => <span className="whitespace-nowrap text-muted">{dateTimeOf(v.uploadedAt)}</span> },
            { title: "Oleh", cells: (v) => <span className="text-muted">{v.uploadedBy ?? "-"}</span> },
            {
              title: "",
              cells: (v) =>
                canUpdate ? (
                  <IconButton
                    label={t("Hapus")}
                    onClick={() => {
                      if (window.confirm(t("Hapus pemasang Robot Agent {0}?", v.version))) remove.mutate(v.version);
                    }}
                  >
                    <Trash2 size={15} />
                  </IconButton>
                ) : null,
            },
          ]}
        />
      </Card>

      <Card>
        <CardHeader
          title={t("Mesin")}
          subtitle={t("Patokan per mesin menimpa versi sasaran penyewa. Agent menunggu job-nya selesai sebelum memasang.")}
        />
        <DataTable<AgentUpdateMachine>
          data={data.data?.machines ?? []}
          itemKey={(m) => m.name}
          empty={data.isLoading ? "Memuat..." : "Belum ada mesin."}
          columns={[
            { title: "Mesin|satu", cells: (m) => <span className="font-medium">{m.name}</span>, sortValue: (m) => m.name },
            { title: "Versi Agent", cells: (m) => <span className="tabular-nums">{m.agentVersion ?? "-"}</span> },
            {
              title: "Patokan",
              cells: (m) => (
                <select
                  value={m.pinnedVersion ?? ""}
                  disabled={!canUpdate || pinVersion.isPending}
                  onChange={(e) => pinVersion.mutate({ name: m.name, value: e.target.value })}
                  aria-label={t("Patokan versi untuk {0}", m.name)}
                  className={`${inputClass} w-44 py-1`}
                >
                  <option value="">{t("Ikut sasaran penyewa")}</option>
                  <option value="none">{t("Jangan perbarui")}</option>
                  {m.pinnedVersion && m.pinnedVersion !== "none" && !version.some((v) => v.version === m.pinnedVersion) ? (
                    <option value={m.pinnedVersion}>{m.pinnedVersion}</option>
                  ) : null}
                  {version.map((v) => (
                    <option key={v.version} value={v.version}>
                      {v.version}
                    </option>
                  ))}
                </select>
              ),
            },
            {
              title: "Pembaruan Terakhir",
              cells: (m) =>
                m.agentUpdateState ? (
                  <div className="text-xs">
                    <Badge value={m.agentUpdateState} />{" "}
                    <span className="tabular-nums text-muted">
                      {(m.agentUpdateFrom ?? "?") + " → " + (m.agentUpdateTarget ?? "?")}
                    </span>
                    {m.agentUpdateError || m.agentUpdateMessage ? (
                      <p className="mt-0.5 text-danger">
                        {[m.agentUpdateError, m.agentUpdateMessage].filter(Boolean).join(": ")}
                      </p>
                    ) : null}
                    <p className="mt-0.5 text-muted">{dateTimeOf(m.agentUpdateReportedAt)}</p>
                  </div>
                ) : (
                  <span className="text-muted">-</span>
                ),
            },
          ]}
        />
      </Card>
    </div>
  );
}

/** Versi sasaran seluruh penyewa, dengan pilihan paksa (juga ke versi yang lebih rendah). */
function TargetField({
  version,
  now,
  canUpdate,
  onDone,
  onFailure,
}: {
  version: AgentUpdateVersion[];
  now?: { version?: string | null; force?: boolean };
  canUpdate: boolean;
  onDone: () => void;
  onFailure: (message: string) => void;
}) {
  const { t } = useT();
  const [choices, setChoices] = useState<string | null>(null);
  const [force, setForce] = useState<boolean | null>(null);
  const value = choices ?? now?.version ?? "";
  const effectiveForce = force ?? !!now?.force;

  const save = useMutation({
    mutationFn: () => OpenOrchestratorApi.setAgentUpdateTarget(value || null, effectiveForce),
    onSuccess: () => {
      setChoices(null);
      setForce(null);
      onDone();
    },
    onError: (e) => onFailure(errorText(e)),
  });

  return (
    <Card>
      <CardHeader
        title={t("Versi sasaran")}
        subtitle={t("Robot Agent yang versinya lebih rendah memasang versi ini sendiri saat sedang tidak menjalankan job.")}
      />
      <div className="flex flex-wrap items-end gap-4 px-5 py-4">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted">{t("Versi")}</span>
          <select
            value={value}
            disabled={!canUpdate}
            onChange={(e) => setChoices(e.target.value)}
            className={`${inputClass} w-56`}
          >
            <option value="">{t("Tidak ada pembaruan")}</option>
            {version.map((v) => (
              <option key={v.version} value={v.version}>
                {v.version}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={effectiveForce}
            disabled={!canUpdate}
            onChange={(e) => setForce(e.target.checked)}
            className="h-4 w-4 rounded border-line"
          />
          {t("Paksa, juga untuk agent yang versinya lebih tinggi")}
        </label>
        {canUpdate ? (
          <Button variant="primary" onClick={() => save.mutate()} disabled={save.isPending}>
            {t("Simpan")}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

/** Unggah pemasang: versi, berkas .exe, dan catatan rilis opsional. */
function UploadPanel({ onDone, onFailure }: { onDone: () => void; onFailure: (message: string) => void }) {
  const { t } = useT();
  const [version, setVersion] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState(0);
  const inputText = useRef<HTMLInputElement>(null);

  const upload = useMutation({
    mutationFn: () =>
      OpenOrchestratorApi.uploadAgentUpdate(file as File, version.trim(), note.trim(), { onProgress: setProgress }),
    onSuccess: () => {
      setVersion("");
      setNote("");
      setFile(null);
      setProgress(0);
      if (inputText.current) inputText.current.value = "";
      onDone();
    },
    onError: (e) => {
      setProgress(0);
      onFailure(errorText(e));
    },
  });

  function send() {
    onFailure("");
    if (!version.trim()) return onFailure(t("Isi versinya, mis. 1.1.0."));
    if (!file) return onFailure(t("Pilih berkas OpenStudioSetup.exe."));
    upload.mutate();
  }

  return (
    <div className="grid gap-x-4 border-b border-line px-5 pt-4 sm:grid-cols-[10rem_1fr_1fr_auto] sm:items-end">
      <LabeledInput label={t("Versi")}>
        <input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="1.1.0" className={inputClass} />
      </LabeledInput>
      <LabeledInput label={t("Berkas pemasang (.exe)")}>
        <input
          ref={inputText}
          type="file"
          accept=".exe"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className={inputClass}
        />
      </LabeledInput>
      <LabeledInput label={t("Catatan rilis (opsional)")}>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} className={inputClass} />
      </LabeledInput>
      <div className="mb-3">
        <Button variant="primary" onClick={send} disabled={upload.isPending}>
          <CloudUpload size={14} className="mr-1.5" />
          {upload.isPending ? t("Mengunggah {0}%", Math.round(progress * 100)) : t("Unggah")}
        </Button>
      </div>
    </div>
  );
}
