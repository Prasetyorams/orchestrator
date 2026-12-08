"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Button, ErrorNotice } from "@/components/ui/primitives";
import { getPriorityLabel } from "@/features/jobs/jobLabels";
import { useT } from "@/lib/i18n";
import { groupPackages } from "@/lib/versions";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode, Process } from "@/types/api";

/**
 * Tambah proses dari paket yang sudah diterbitkan, atau ubah paket, versi,
 * dan lingkungannya — seperti "Add process" di Orchestrator.
 *
 * Paketnya dipilih dari umpan seluruh penyewa: paket tidak tinggal di folder,
 * prosesnya yang tinggal di folder.
 */
export function SaveProcessDialog({
  initial,
  folder,
  isNameInUse,
  onClose,
  onDone,
}: {
  initial: Process | null;
  folder: FolderNode;
  /** Nama proses yang sudah ada di folder ini. */
  isNameInUse: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();

  const packageInfo = useQuery({ queryKey: ["packages", "semua"], queryFn: () => OpenOrchestratorApi.packages() });
  const environment = useQuery({ queryKey: ["environments"], queryFn: OpenOrchestratorApi.environments });
  const summary = useMemo(() => groupPackages(packageInfo.data ?? []), [packageInfo.data]);

  const [packageName, setPackageName] = useState(initial?.packageName ?? "");
  const [version, setVersion] = useState(initial?.packageVersion ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [isNameEdited, setNameEdited] = useState(!!initial);
  const [env, setEnv] = useState(initial?.environment ?? "Production");
  const [description, setDescription] = useState(initial?.description ?? "");
  // Setelan robot unattended. Batas waktu dalam MENIT di layar, detik di server;
  // kosong berarti tanpa batas.
  const [limitMinutes, setLimitMinutes] = useState(initial?.timeoutSeconds ? String(Math.round(initial.timeoutSeconds / 60)) : "");
  const [graceSeconds, setGraceSeconds] = useState(String(initial?.stopGraceSeconds ?? 30));
  // Proses baru tidak diulang otomatis (V36); sama dengan bawaan kolom di DB.
  const [retryCount, setRetryCount] = useState(String(initial?.maxRetries ?? 0));
  const [priority, setPriority] = useState(initial?.priority ?? "Normal");
  const [error, setError] = useState("");

  const selected = summary.find((r) => r.name === packageName);

  const save = useMutation({
    mutationFn: () =>
      OpenOrchestratorApi.saveProcess({
        name: name.trim(),
        packageName: packageName || undefined,
        packageVersion: version || undefined,
        environment: env || undefined,
        description: description,
        folderId: folder.id,
        timeoutSeconds: limitMinutes.trim() ? Math.round(Number(limitMinutes) * 60) : 0,
        stopGraceSeconds: Number(graceSeconds) || 30,
        maxRetries: Number(retryCount),
        priority: priority,
      }),
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  function selectPackage(n: string) {
    setPackageName(n);

    // Versi tertinggi lebih dulu, dan nama proses mengikuti nama paket
    // selama orangnya belum mengetik nama sendiri.
    const r = summary.find((x) => x.name === n);
    setVersion(r?.latest.version ?? "");
    if (!isNameEdited) setName(n);
  }

  function send() {
    setError("");
    if (!packageName) return setError(t("Pilih paketnya dulu."));
    if (!name.trim()) return setError(t("Nama proses wajib diisi."));

    // Server memperbarui nama yang sudah ada di folder ini — itu yang dipakai
    // penerbitan ulang. Dari "Tambah proses", itu berarti diam-diam menimpa
    // proses lain; yang dimaksud orangnya hampir pasti nama yang berbeda.
    if (!initial && isNameInUse.includes(name.trim())) {
      return setError(t("Proses '{0}' sudah ada di folder ini.", name.trim()));
    }

    save.mutate();
  }

  return (
    <Dialog
      title={initial ? `${t("Ubah proses")} — ${initial.name}` : t("Tambah proses")}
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
      <div className="grid gap-x-4 sm:grid-cols-2">
        <LabeledInput label={t("Paket|satu")}>
          <select value={packageName} onChange={(e) => selectPackage(e.target.value)} className={inputClass}>
            <option value="">—</option>
            {summary.map((r) => (
              <option key={r.name} value={r.name}>
                {r.name}
              </option>
            ))}
          </select>
        </LabeledInput>

        <LabeledInput label={t("Versi")}>
          <select value={version} onChange={(e) => setVersion(e.target.value)} className={inputClass} disabled={!selected}>
            {(selected?.version ?? []).map((v) => (
              <option key={v.version} value={v.version}>
                {v.version}
                {v === selected?.latest ? ` (${t("Terbaru").toLowerCase()})` : ""}
              </option>
            ))}
          </select>
        </LabeledInput>
      </div>

      <LabeledInput
        label={t("Nama")}
        hint={initial ? undefined : t("Nama proses unik di dalam folder ini. Folder lain boleh punya proses bernama sama.")}
      >
        <input
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setNameEdited(true);
          }}
          disabled={!!initial}
          className={inputClass}
        />
      </LabeledInput>

      <div className="grid gap-x-4 sm:grid-cols-2">
        <LabeledInput label={t("Lingkungan|satu")}>
          <select value={env} onChange={(e) => setEnv(e.target.value)} className={inputClass}>
            {(environment.data?.map((l) => l.name) ?? ["Production"]).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </LabeledInput>

        <LabeledInput label={t("Prioritas job")} hint={t("Dipakai job yang dijalankan dengan prioritas Diwarisi.")}>
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className={inputClass}>
            {["Low", "Normal", "High"].map((p) => (
              <option key={p} value={p}>
                {t(getPriorityLabel(p))}
              </option>
            ))}
          </select>
        </LabeledInput>
      </div>

      <LabeledInput label={t("Keterangan")}>
        <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
      </LabeledInput>

      <h3 className="mb-2 mt-1 text-xs font-semibold uppercase tracking-wide text-muted">{t("Robot unattended")}</h3>
      <div className="grid gap-x-4 sm:grid-cols-3">
        <LabeledInput label={t("Batas waktu (menit)")} hint={t("Kosong = tanpa batas.")}>
          <input type="number" min={1} max={10080} value={limitMinutes} onChange={(e) => setLimitMinutes(e.target.value)} className={inputClass} />
        </LabeledInput>
        <LabeledInput label={t("Jeda berhenti (detik)")} hint={t("Sebelum Executor dimatikan paksa.")}>
          <input type="number" min={5} max={600} value={graceSeconds} onChange={(e) => setGraceSeconds(e.target.value)} className={inputClass} />
        </LabeledInput>
        <LabeledInput label={t("Percobaan ulang otomatis")} hint={t("Hanya kalau gagal sebelum workflow berjalan.")}>
          <select value={retryCount} onChange={(e) => setRetryCount(e.target.value)} className={inputClass}>
            {["0", "1", "2"].map((n) => (
              <option key={n} value={n}>
                {n === "0" ? t("Tidak") : n}
              </option>
            ))}
          </select>
        </LabeledInput>
      </div>

      {packageInfo.isSuccess && summary.length === 0 ? (
        <p className="mb-2 text-sm text-muted">
          {t("Belum ada paket yang diterbitkan. Terbitkan dari Studio: tab Design → grup OpenOrchestrator → Terbitkan.")}
        </p>
      ) : null}

      <ErrorNotice message={error} />
    </Dialog>
  );
}
