"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Button, ErrorNotice } from "@/components/ui/primitives";
import { SECRET_LIFETIMES } from "@/features/external-apps/AppDialogs";
import { describeScope } from "@/features/external-apps/appLabels";
import { useT } from "@/lib/i18n";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { ExternalAppDetails, ExternalAppInput } from "@/types/api";

/**
 * Formulir buat atau ubah aplikasi eksternal. Folder dan proses dipilih dari
 * yang sudah ada di Orchestrator; scope tidak ada yang dipilih otomatis.
 */
export function AppForm({
  initial,
  onClose,
  onDone,
}: {
  /** null = buat baru. */
  initial: ExternalAppDetails | null;
  onClose: () => void;
  /** Jawaban server; berisi clientSecret kalau aplikasinya baru dibuat. */
  onDone: (result: ExternalAppDetails) => void;
}) {
  const { t } = useT();
  const settings = useQuery({ queryKey: ["external-app-settings"], queryFn: OpenOrchestratorApi.externalAppSettings });
  const catalog = useQuery({ queryKey: ["external-app-catalog"], queryFn: OpenOrchestratorApi.externalAppCatalog });

  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [scope, setScope] = useState<string[]>(initial?.scopes ?? []);
  const [folder, setFolder] = useState<string[]>(initial?.folders.map((f) => f.id) ?? []);
  const [process, setProcess] = useState<string[]>(initial?.processes.map((p) => p.id) ?? []);
  const [minutes, setMinutes] = useState<number | null>(initial ? Math.round(initial.tokenTtlSeconds / 60) : null);
  const [active, setActive] = useState(true);
  const [secretLifetime, setSecretLifetime] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [scopeSearch, setScopeSearch] = useState("");

  const allScopes = settings.data?.scopes ?? [];
  const visibleScopes = allScopes.filter(
    (s) => !scopeSearch.trim() || (s + " " + describeScope(s, t)).toLowerCase().includes(scopeSearch.trim().toLowerCase()),
  );

  const minMinutes = Math.ceil((settings.data?.tokenTtlMinSeconds ?? 300) / 60);
  const maxMinutes = Math.floor((settings.data?.tokenTtlMaxSeconds ?? 3600) / 60);
  const effectiveMinutes = minutes ?? Math.round((settings.data?.tokenTtlDefaultSeconds ?? 900) / 60);

  // Proses hanya dari folder yang dipilih; tanpa folder, semua proses boleh dipilih satu per satu.
  const visibleProcesses = useMemo(
    () => (catalog.data?.processes ?? []).filter((p) => !folder.length || folder.includes(p.folderId)),
    [catalog.data, folder],
  );

  const save = useMutation({
    mutationFn: (body: ExternalAppInput) =>
      initial ? OpenOrchestratorApi.updateExternalApp(initial.id, body) : OpenOrchestratorApi.createExternalApp(body),
    onSuccess: (result) => onDone(result),
    onError: (e) => setError(errorText(e)),
  });

  function toggle(list: string[], value: string): string[] {
    return list.includes(value) ? list.filter((x) => x !== value) : [...list, value];
  }

  function send() {
    setError("");
    if (!name.trim()) return setError(t("Nama aplikasi wajib diisi."));
    if (!scope.length) return setError(t("Pilih minimal satu scope."));
    if (!folder.length && !process.length) return setError(t("Pilih minimal satu folder atau proses yang boleh diakses aplikasi ini."));
    if (effectiveMinutes < minMinutes || effectiveMinutes > maxMinutes) {
      return setError(t("Umur token harus {0} sampai {1} menit.", minMinutes, maxMinutes));
    }

    save.mutate({
      name: name.trim(),
      description: description.trim() || undefined,
      authenticationMethod: "OAuth 2.0 Client Credentials",
      scopes: scope,
      folderIds: folder,
      // Proses dari folder yang sudah tidak dipilih ikut dilepas.
      processIds: process.filter((id) => visibleProcesses.some((p) => p.id === id)),
      tokenTtlSeconds: effectiveMinutes * 60,
      ...(initial ? {} : { status: active ? "Active" : "Inactive", secretLifetimeDays: secretLifetime }),
    });
  }

  return (
    <Dialog
      title={initial ? t("Ubah aplikasi eksternal") : t("Buat aplikasi eksternal")}
      expanded
      onClose={onClose}
      width="max-w-2xl"
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button variant="primary" onClick={send} disabled={save.isPending}>
            {initial ? t("Simpan") : t("Buat")}
          </Button>
        </>
      }
    >
      <LabeledInput label={`${t("Nama aplikasi")} *`}>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="External Scheduler" className={inputClass} />
      </LabeledInput>
      <LabeledInput label={t("Keterangan")}>
        <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={400} className={inputClass} />
      </LabeledInput>
      <LabeledInput label={t("Metode autentikasi")} hint={t("Mesin ke mesin: client ID dan client secret ditukar dengan access token berumur pendek.")}>
        <select value="OAuth 2.0 Client Credentials" disabled className={inputClass}>
          <option>OAuth 2.0 Client Credentials</option>
        </select>
      </LabeledInput>

      <fieldset className="mb-3">
        <legend className="mb-1 text-xs font-medium text-muted">
          {t("Application Scope(s)")} * <span className="font-normal">({t("{0} dipilih", scope.length)})</span>
        </legend>
        <input
          type="search"
          value={scopeSearch}
          onChange={(e) => setScopeSearch(e.target.value)}
          placeholder={t("Cari scope...")}
          aria-label={t("Cari scope...")}
          className={`${inputClass} mb-2`}
        />
        <div className="max-h-64 overflow-y-auto rounded-lg border border-line p-2">
          <label className="flex items-center gap-2 border-b border-line px-1 pb-1.5 text-sm font-medium">
            <input
              type="checkbox"
              checked={visibleScopes.length > 0 && visibleScopes.every((s) => scope.includes(s))}
              onChange={(e) =>
                setScope(e.target.checked
                  ? [...new Set([...scope, ...visibleScopes])]
                  : scope.filter((s) => !visibleScopes.includes(s)))
              }
              className="h-4 w-4"
            />
            {t("Pilih semua")}
          </label>
          {visibleScopes.map((s) => (
            <label key={s} className="flex items-start gap-2 px-1 py-1 text-sm">
              <input type="checkbox" checked={scope.includes(s)} onChange={() => setScope(toggle(scope, s))} className="mt-0.5 h-4 w-4" />
              <span>
                <code className="text-xs font-semibold text-ink">{s}</code>
                <span className="block text-xs text-muted">{describeScope(s, t)}</span>
              </span>
            </label>
          ))}
          {!visibleScopes.length && !settings.isLoading ? <p className="px-1 text-xs text-muted">{t("Tidak ada scope yang cocok.")}</p> : null}
        </div>
        <p className="mt-1 text-xs text-muted">
          {t("OR.X = baca dan tulis; OR.X.Read = baca saja; OR.X.Write = tulis saja. Pilih yang paling sempit yang dibutuhkan.")}
        </p>
      </fieldset>

      <div className="grid gap-x-4 sm:grid-cols-2">
        <fieldset className="mb-3">
          <legend className="mb-1 text-xs font-medium text-muted">{t("Folder yang diizinkan")}</legend>
          <div className="max-h-48 overflow-y-auto rounded-lg border border-line p-2">
            {(catalog.data?.folders ?? []).map((f) => (
              <label key={f.id} className="flex items-center gap-2 px-1 py-0.5 text-sm">
                <input type="checkbox" checked={folder.includes(f.id)} onChange={() => setFolder(toggle(folder, f.id))} className="h-4 w-4" />
                {f.name}
              </label>
            ))}
            {catalog.isLoading ? <p className="text-xs text-muted">{t("Memuat...")}</p> : null}
          </div>
        </fieldset>
        <fieldset className="mb-3">
          <legend className="mb-1 text-xs font-medium text-muted">{t("Proses yang diizinkan")}</legend>
          <div className="max-h-48 overflow-y-auto rounded-lg border border-line p-2">
            {visibleProcesses.map((p) => (
              <label key={p.id} className="flex items-center gap-2 px-1 py-0.5 text-sm">
                <input type="checkbox" checked={process.includes(p.id)} onChange={() => setProcess(toggle(process, p.id))} className="h-4 w-4" />
                <span>
                  {p.name} <span className="text-xs text-muted">· {p.folderName}</span>
                </span>
              </label>
            ))}
            {!visibleProcesses.length && !catalog.isLoading ? <p className="text-xs text-muted">{t("Belum ada proses.")}</p> : null}
          </div>
        </fieldset>
      </div>
      <p className="-mt-1 mb-3 text-xs text-muted">
        {t("Folder saja: semua proses di folder itu. Proses dipilih: hanya proses itu. Minimal salah satu harus dipilih.")}
      </p>

      <div className="grid gap-x-4 sm:grid-cols-2">
        <LabeledInput label={t("Umur access token (menit)")} hint={t("{0} sampai {1} menit, ditetapkan administrator server.", minMinutes, maxMinutes)}>
          <input type="number" min={minMinutes} max={maxMinutes} value={effectiveMinutes} onChange={(e) => setMinutes(Number(e.target.value))} className={inputClass} />
        </LabeledInput>
        {initial ? null : (
          <LabeledInput label={t("Masa berlaku client secret")}>
            <select
              value={secretLifetime ?? ""}
              onChange={(e) => setSecretLifetime(e.target.value ? Number(e.target.value) : null)}
              className={inputClass}
            >
              {SECRET_LIFETIMES.map((m) => (
                <option key={m.label} value={m.days ?? ""}>
                  {t(m.label)}
                </option>
              ))}
            </select>
          </LabeledInput>
        )}
      </div>

      {initial ? null : (
        <label className="mb-3 flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-4 w-4" />
          {t("Aktif sejak dibuat")}
        </label>
      )}

      <ErrorNotice message={error} />
    </Dialog>
  );
}
