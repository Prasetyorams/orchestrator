"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy } from "lucide-react";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Button, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { ExternalApp, ExternalAppDetails } from "@/types/api";

/** Pilihan masa berlaku client secret; null = tidak kedaluwarsa. */
export const SECRET_LIFETIMES: { days: number | null; label: string }[] = [
  { days: null, label: "Tidak kedaluwarsa" },
  { days: 90, label: "90 hari" },
  { days: 180, label: "180 hari" },
  { days: 365, label: "365 hari" },
];

/** Tombol salin kecil dengan tanda "Tersalin". */
export function CopyButton({ value, label }: { value: string; label: string }) {
  const { t } = useT();
  const [isCopied, setCopied] = useState(false);

  return (
    <IconButton
      label={t(isCopied ? "Tersalin" : label)}
      onClick={() => {
        void navigator.clipboard?.writeText(value).then(() => setCopied(true));
      }}
    >
      {isCopied ? <Check size={15} /> : <Copy size={15} />}
    </IconButton>
  );
}

/** Client ID dan secret — SEKALI tampil, sesudah dibuat atau secret diganti. */
export function SecretDialog({ app, onClose }: { app: ExternalAppDetails; onClose: () => void }) {
  const { t } = useT();
  const secret = app.clientSecret ?? "";

  return (
    <Dialog
      title={`${t("Kredensial aplikasi")} — ${app.name}`}
      expanded
      onClose={onClose}
      actions={
        <Button variant="primary" onClick={onClose}>
          {t("Sudah saya simpan")}
        </Button>
      }
    >
      <div className="mb-3 flex gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-warn dark:bg-amber-500/10">
        <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        {t("Salin client secret sekarang dan simpan di tempat rahasia (mis. secret store). Secret ini tidak akan ditampilkan lagi dan tidak bisa diambil dari server.")}
      </div>

      <p className="mb-1 text-xs font-medium text-muted">Client ID</p>
      <div className="mb-3 flex items-center gap-2">
        <code className="block flex-1 break-all rounded-lg bg-slate-100 px-3 py-2 text-xs text-ink">{app.clientId}</code>
        <CopyButton value={app.clientId} label="Salin" />
      </div>

      <p className="mb-1 text-xs font-medium text-muted">Client Secret</p>
      <div className="mb-3 flex items-center gap-2">
        <code className="block flex-1 break-all rounded-lg bg-neutral-900 px-3 py-2 text-xs text-neutral-100 dark:bg-black/40">{secret}</code>
        <CopyButton value={secret} label="Salin" />
      </div>

      <p className="text-xs text-muted">
        {t("Secret yang hilang tidak bisa ditampilkan ulang — buat secret baru, dan secret lama beserta token yang sudah terbit langsung berhenti berlaku.")}
      </p>
    </Dialog>
  );
}

/** Ganti secret: secret lama dan semua token yang sudah terbit langsung tidak berlaku. */
export function RotateSecretDialog({
  app,
  onClose,
  onDone,
}: {
  app: ExternalApp;
  onClose: () => void;
  onDone: (result: ExternalAppDetails) => void;
}) {
  const { t } = useT();
  const [lifetimeDays, setLifetimeDays] = useState<number | null>(null);
  const [error, setError] = useState("");
  const replacing = useMutation({
    mutationFn: () => OpenOrchestratorApi.regenerateExternalAppSecret(app.id, lifetimeDays),
    onSuccess: onDone,
    onError: (e) => setError(errorText(e)),
  });

  return (
    <Dialog
      title={`${t("Buat ulang client secret")} — ${app.name}`}
      expanded
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button variant="danger" onClick={() => replacing.mutate()} disabled={replacing.isPending}>
            {t("Buat ulang secret")}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm">
        {t("Secret lama dan semua access token yang sudah terbit langsung berhenti berlaku. Sistem yang memakainya harus diperbarui dengan secret baru.")}
      </p>
      <LabeledInput label={t("Masa berlaku client secret")}>
        <select value={lifetimeDays ?? ""} onChange={(e) => setLifetimeDays(e.target.value ? Number(e.target.value) : null)} className={inputClass}>
          {SECRET_LIFETIMES.map((m) => (
            <option key={m.label} value={m.days ?? ""}>
              {t(m.label)}
            </option>
          ))}
        </select>
      </LabeledInput>
      <ErrorNotice message={error} />
    </Dialog>
  );
}

/** Hapus dengan mengetik namanya; server menolak selama job aplikasi ini belum selesai. */
export function DeleteAppDialog({
  app,
  onClose,
  onDone,
}: {
  app: ExternalApp;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const [typedName, setTypedName] = useState("");
  const [error, setError] = useState("");
  const remove = useMutation({
    mutationFn: () => OpenOrchestratorApi.deleteExternalApp(app.id),
    onSuccess: onDone,
    onError: (e) => setError(errorText(e)),
  });

  return (
    <Dialog
      title={`${t("Hapus aplikasi eksternal")} — ${app.name}`}
      expanded
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button variant="danger" onClick={() => remove.mutate()} disabled={typedName !== app.name || remove.isPending}>
            {t("Hapus")}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm">
        {t("Client secret dan semua access token-nya langsung berhenti berlaku. Jejak auditnya tetap disimpan. Aplikasi yang masih punya job belum selesai tidak bisa dihapus.")}
      </p>
      <LabeledInput label={t("Ketik nama aplikasinya untuk memastikan: {0}", app.name)}>
        <input value={typedName} onChange={(e) => setTypedName(e.target.value)} className={inputClass} />
      </LabeledInput>
      <ErrorNotice message={error} />
    </Dialog>
  );
}
