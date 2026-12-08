"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { inputClass, LabeledInput } from "@/components/ui/Dialog";
import { useNotify } from "@/components/ui/Notifications";
import { Button, Card, CardHeader, ErrorNotice } from "@/components/ui/primitives";
import { installerUrlProblem, safeInstallerUrl, STUDIO_INSTALLER_KEY } from "@/features/settings/studioInstaller";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";

/**
 * Tenant › Setelan › Umum: tautan unduh installer Open Studio (V37).
 *
 * Hanya URL — berkasnya di tempat lain (GitHub Release, server berkas). Semua
 * pengguna yang sudah masuk melihat tautannya di menu profil; hanya peran
 * dengan settings.update yang bisa mengubahnya di sini.
 */
export function StudioInstallerCard() {
  const { t } = useT();
  const { can } = usePermissions();
  const client = useQueryClient();
  const notify = useNotify();
  const canUpdate = can("settings.update");

  const link = useQuery({ queryKey: STUDIO_INSTALLER_KEY, queryFn: OpenOrchestratorApi.studioInstaller });
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  // Isian mengikuti yang tersimpan setiap kali server menjawab (termasuk sesudah simpan).
  useEffect(() => {
    if (link.data) setDraft(link.data.url ?? "");
  }, [link.data]);

  const saved = link.data?.url ?? "";
  const current = safeInstallerUrl(link.data?.url);
  const problem = installerUrlProblem(draft);
  const hasChanged = draft.trim() !== saved;

  const save = useMutation({
    mutationFn: () => OpenOrchestratorApi.saveStudioInstaller(draft.trim() || null),
    onSuccess: (newValue) => {
      setError("");
      client.setQueryData(STUDIO_INSTALLER_KEY, newValue);
      notify(newValue.url ? t("Tautan installer Open Studio disimpan.") : t("Tautan installer Open Studio dihapus."));
    },
    onError: (e) => setError(errorText(e)),
  });

  return (
    <Card>
      <CardHeader
        title={t("Installer Open Studio")}
        subtitle={t("Tautan unduh yang tampil untuk semua pengguna di menu profil.")}
      />
      <div className="space-y-4 p-5">
        {link.isError ? (
          <ErrorNotice message={errorText(link.error)} />
        ) : !link.data ? (
          <p className="text-sm text-muted">{t("Memuat...")}</p>
        ) : current ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <a
              href={current}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-lg bg-brand px-3.5 py-2 text-sm font-medium text-white transition hover:bg-brandHover"
            >
              <Download className="h-4 w-4" />
              {t("Unduh Installer Open Studio")}
            </a>
            <span className="min-w-0 break-all text-xs text-muted">{current}</span>
          </div>
        ) : (
          <p className="text-sm text-muted">{t("Belum ada tautan installer.")}</p>
        )}

        {canUpdate && link.data ? (
          <div className="max-w-2xl">
            <LabeledInput
              label={t("Tautan installer (URL)")}
              hint={t("Mis. tautan GitHub Release atau server berkas. Kosongkan lalu simpan untuk menghapus tautannya.")}
            >
              <input
                type="url"
                inputMode="url"
                spellCheck={false}
                autoComplete="off"
                placeholder="https://"
                value={draft}
                disabled={save.isPending}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setError("");
                }}
                className={inputClass}
              />
            </LabeledInput>

            {!problem && /^http:\/\//i.test(draft.trim()) ? (
              <p className="mb-3 text-xs text-warn">{t("Tautan http tidak terenkripsi; pakai https bila tersedia.")}</p>
            ) : null}

            <ErrorNotice message={(problem && t(problem)) || error} className="mb-3" />

            <div className="flex flex-wrap gap-2">
              <Button variant="primary" onClick={() => save.mutate()} disabled={!hasChanged || !!problem || save.isPending}>
                {save.isPending ? t("Menyimpan...") : t("Simpan Perubahan")}
              </Button>
              <Button
                onClick={() => {
                  setDraft(saved);
                  setError("");
                }}
                disabled={!hasChanged || save.isPending}
              >
                {t("Batalkan Perubahan")}
              </Button>
            </div>
          </div>
        ) : null}

        {link.data?.updatedAt ? (
          <p className="text-xs text-muted">
            {t("Terakhir diubah")}: {t("{0} oleh {1}", dateTimeOf(link.data.updatedAt), link.data.updatedBy ?? "-")}
          </p>
        ) : null}
      </div>
    </Card>
  );
}
