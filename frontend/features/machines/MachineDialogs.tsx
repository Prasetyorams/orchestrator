"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Check, Copy } from "lucide-react";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Button, ErrorNotice, getMachineStateLabel, IconButton } from "@/components/ui/primitives";
import { MACHINE_STATES } from "@/constants/api";
import { initialForm, parseRuntimeInputs, RuntimeInputs } from "@/features/machines/machineRuntimes";
import { useT } from "@/lib/i18n";
import { cn, dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { Machine, MachineState } from "@/types/api";

export function NewMachineDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { t } = useT();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [runtime, setRuntime] = useState(initialForm());
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: () =>
      OpenOrchestratorApi.saveMachine({
        name: name.trim(),
        description: description || undefined,
        runtimes: parseRuntimeInputs(runtime) ?? undefined,
      }),
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  return (
    <Dialog
      title={t("Tambah mesin")}
      expanded
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button
            variant="primary"
            onClick={() =>
              !name.trim()
                ? setError(t("Nama mesin wajib diisi."))
                : !parseRuntimeInputs(runtime)
                  ? setError(t("Jumlah runtime harus bilangan bulat 0 sampai 50."))
                  : save.mutate()
            }
            disabled={save.isPending}
          >
            {save.isPending ? t("Menyimpan...") : t("Simpan")}
          </Button>
        </>
      }
    >
      <LabeledInput label={t("Nama")} hint={t("Sebaiknya sama dengan nama komputer Windows-nya.")}>
        <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      </LabeledInput>
      <LabeledInput label={t("Keterangan")}>
        <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
      </LabeledInput>
      <RuntimeInputs value={runtime} onChange={setRuntime} />
      <ErrorNotice message={error} />
    </Dialog>
  );
}

export function EditMachineDialog({
  machine,
  onClose,
  onDone,
  onRevokeKey,
}: {
  machine: Machine;
  onClose: () => void;
  onDone: () => void;
  onRevokeKey: () => void;
}) {
  const { t } = useT();
  const [description, setDescription] = useState(machine.description ?? "");
  const [runtime, setRuntime] = useState(initialForm(machine));
  const [backgroundJobs, setBackgroundJobs] = useState(String(machine.maxBackgroundJobs ?? 8));
  const [lease, setLease] = useState(String(machine.leaseSeconds ?? 180));
  const [state, setState] = useState<MachineState>(machine.state ?? "Active");
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: () =>
      OpenOrchestratorApi.updateMachine(machine.name, {
        description: description,
        runtimes: parseRuntimeInputs(runtime) ?? undefined,
        maxBackgroundJobs: Number(backgroundJobs),
        leaseSeconds: Number(lease),
        state: state,
      }),
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  return (
    <Dialog
      title={`${t("Ubah mesin")} — ${machine.name}`}
      expanded
      onClose={onClose}
      actions={
        <>
          {machine.hasKey ? (
            <Button onClick={onRevokeKey} className="mr-auto text-danger">
              {t("Cabut machine key")}
            </Button>
          ) : null}
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button
            variant="primary"
            onClick={() =>
              parseRuntimeInputs(runtime) ? save.mutate() : setError(t("Jumlah runtime harus bilangan bulat 0 sampai 50."))
            }
            disabled={save.isPending}
          >
            {save.isPending ? t("Menyimpan...") : t("Simpan")}
          </Button>
        </>
      }
    >
      <LabeledInput
        label={t("Keadaan")}
        hint={t("Mesin dalam pemeliharaan atau nonaktif tidak mengambil job baru; job yang sedang berjalan dibiarkan selesai. Mesin nonaktif juga tidak bisa didaftarkan ke folder.")}
      >
        <select value={state} onChange={(e) => setState(e.target.value as MachineState)} className={cn(inputClass, "w-56")}>
          {MACHINE_STATES.map((k) => (
            <option key={k} value={k}>
              {t(getMachineStateLabel(k))}
            </option>
          ))}
        </select>
      </LabeledInput>
      <RuntimeInputs value={runtime} onChange={setRuntime} />
      <LabeledInput
        label={t("Job background")}
        hint={t("Berapa job proses background yang boleh berjalan bersamaan di mesin ini, di luar runtime di atas. Proses background tidak memakai layar.")}
      >
        <input
          type="number"
          min={1}
          max={64}
          value={backgroundJobs}
          onChange={(e) => setBackgroundJobs(e.target.value)}
          className={cn(inputClass, "w-40")}
        />
      </LabeledInput>
      <LabeledInput label={t("Lease penyiapan (detik)")} hint={t("Batas waktu menyiapkan sesi Windows tanpa kabar dari agent.")}>
        <input
          type="number"
          min={30}
          max={3600}
          value={lease}
          onChange={(e) => setLease(e.target.value)}
          className={cn(inputClass, "w-40")}
        />
      </LabeledInput>
      <LabeledInput label={t("Keterangan")}>
        <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
      </LabeledInput>

      {machine.agentVersion ? (
        <p className="mb-2 text-xs text-muted">
          {t(
            "Robot Agent {0} di {1}, terakhir masuk {2}.",
            machine.agentVersion,
            machine.agentOs ?? machine.agentHostName ?? "-",
            dateTimeOf(machine.lastAgentLoginAt),
          )}
        </p>
      ) : null}

      <ErrorNotice message={error} />
    </Dialog>
  );
}

/** Kuncinya terlihat sekali ini saja; setelah dialog ditutup, yang tersisa hanya hash-nya. */
export function KeyDialog({ machine, itemKey, onClose }: { machine: string; itemKey: string; onClose: () => void }) {
  const { t } = useT();
  const [isCopied, setCopied] = useState(false);

  return (
    <Dialog
      title={`${t("Machine key")} — ${machine}`}
      expanded
      onClose={onClose}
      actions={
        <Button variant="primary" onClick={onClose}>
          {t("Sudah saya simpan")}
        </Button>
      }
    >
      <p className="mb-3 text-sm">
        {t("Salin kunci ini sekarang dan masukkan saat memasang Robot Agent di mesin ini. Kunci ini tidak akan ditampilkan lagi.")}
      </p>

      <div className="mb-3 flex items-center gap-2">
        <code className="block flex-1 break-all rounded-lg bg-neutral-900 px-3 py-2 text-xs text-neutral-100 dark:bg-black/40">
          {itemKey}
        </code>
        <IconButton
          label={t(isCopied ? "Tersalin" : "Salin")}
          onClick={() => {
            void navigator.clipboard?.writeText(itemKey).then(() => setCopied(true));
          }}
        >
          {isCopied ? <Check size={16} /> : <Copy size={16} />}
        </IconButton>
      </div>

      <p className="text-xs text-muted">
        {t("Kunci yang hilang tidak bisa ditampilkan ulang — buat kunci baru, dan kunci lama langsung berhenti berlaku.")}
      </p>
    </Dialog>
  );
}
