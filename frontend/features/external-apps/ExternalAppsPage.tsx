"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, KeyRound, Pencil, Plus, Power, PowerOff, Trash2 } from "lucide-react";
import { PageHeading } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { inputClass } from "@/components/ui/Dialog";
import { Badge, Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { CopyButton, DeleteAppDialog, RotateSecretDialog, SecretDialog } from "@/features/external-apps/AppDialogs";
import { AppForm } from "@/features/external-apps/AppForm";
import { getAppStatusLabel } from "@/features/external-apps/appLabels";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { cn, dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { ExternalApp, ExternalAppDetails } from "@/types/api";

/**
 * Aplikasi eksternal (V27), seperti External Applications di UiPath
 * Orchestrator: sistem lain memicu robot unattended lewat API dengan OAuth 2.0
 * Client Credentials. Client secret hanya tampil sekali, sesudah dibuat atau
 * diganti.
 */
export function ExternalAppsPage() {
  const { t } = useT();
  const { can } = usePermissions();
  const client = useQueryClient();
  const [searchText, setSearchText] = useState("");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [form, setForm] = useState<{ initial: ExternalAppDetails | null } | null>(null);
  const [secret, setSecret] = useState<ExternalAppDetails | null>(null);
  const [rotateTarget, setRotateTarget] = useState<ExternalApp | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ExternalApp | null>(null);

  const list = useQuery({
    queryKey: ["external-apps", searchText.trim(), status],
    queryFn: () => OpenOrchestratorApi.externalApps(searchText, status),
  });
  const refresh = () => client.invalidateQueries({ queryKey: ["external-apps"] });

  const toggleStatus = useMutation({
    mutationFn: (a: ExternalApp) => OpenOrchestratorApi.setExternalAppActive(a.id, a.status !== "Active"),
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  async function edit(a: ExternalApp) {
    setError("");
    try {
      setForm({ initial: await OpenOrchestratorApi.externalApp(a.id) });
    } catch (e) {
      setError(errorText(e));
    }
  }

  const canUpdate = can("externalApps.update");
  const filtered = !!searchText.trim() || !!status;

  return (
    <div>
      <PageHeading
        title={t("Aplikasi Eksternal")}
        context="tenant"
        actions={
          can("externalApps.create") ? (
            <Button variant="primary" onClick={() => setForm({ initial: null })}>
              <Plus size={16} className="mr-1" />
              {t("Buat aplikasi")}
            </Button>
          ) : undefined
        }
      >
        <input
          type="search"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder={t("Cari nama atau client ID...")}
          aria-label={t("Cari nama atau client ID...")}
          className={cn(inputClass, "w-64")}
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label={t("Status")}
          className={cn(inputClass, "w-40")}
        >
          <option value="">{t("Semua status")}</option>
          <option value="Active">{t("Aktif")}</option>
          <option value="Inactive">{t("Nonaktif")}</option>
        </select>
      </PageHeading>

      <p className="-mt-2 mb-4 text-sm text-muted">
        {t("Sistem lain memicu robot unattended lewat API (OAuth 2.0 Client Credentials). Lihat EXTERNAL-API.md untuk contoh curl dan PowerShell.")}
      </p>

      <ErrorNotice message={error || (list.error ? errorText(list.error) : "")} className="mb-4" />

      <Card>
        <DataTable<ExternalApp>
          data={list.data ?? []}
          itemKey={(a) => a.id}
          pageSize={20}
          empty={
            list.isLoading
              ? "Memuat..."
              : filtered
                ? "Tidak ada aplikasi yang cocok dengan saringan."
                : "Belum ada aplikasi eksternal. Buat satu untuk memicu robot dari sistem lain lewat API."
          }
          emptyAction={
            !filtered && !list.isLoading && can("externalApps.create") ? (
              <Button variant="primary" onClick={() => setForm({ initial: null })}>
                {t("Buat aplikasi")}
              </Button>
            ) : undefined
          }
          columns={[
            {
              title: "Nama Aplikasi",
              cells: (a) => (
                <Link href={`/tenant/external-apps/${a.id}`} className="font-medium text-ink hover:text-brand hover:underline">
                  {a.name}
                </Link>
              ),
              sortValue: (a) => a.name.toLowerCase(),
            },
            {
              title: "Client ID",
              cells: (a) => (
                <span className="inline-flex items-center gap-1">
                  <code className="text-xs text-muted">{a.clientId}</code>
                  <CopyButton value={a.clientId} label="Salin client ID" />
                </span>
              ),
            },
            { title: "Metode Autentikasi", cells: (a) => <span className="text-muted">{a.authenticationMethod}</span> },
            {
              title: "Status",
              cells: (a) => <Badge value={a.status} label={t(getAppStatusLabel(a.status))} />,
              sortValue: (a) => a.status,
            },
            {
              title: "Dibuat",
              cells: (a) => <span className="whitespace-nowrap text-muted">{dateTimeOf(a.createdAt)}</span>,
              sortValue: (a) => a.createdAt,
            },
            {
              title: "Terakhir Dipakai",
              cells: (a) => <span className="whitespace-nowrap text-muted">{a.lastUsedAt ? dateTimeOf(a.lastUsedAt) : t("Belum pernah")}</span>,
              sortValue: (a) => a.lastUsedAt ?? "",
            },
            {
              title: "Aksi",
              cells: (a) => (
                <span className="inline-flex items-center gap-0.5">
                  <Link href={`/tenant/external-apps/${a.id}`} aria-label={t("Lihat rincian")} title={t("Lihat rincian")}
                    className="rounded-md p-1.5 text-muted transition hover:bg-slate-100 hover:text-ink">
                    <Eye size={15} />
                  </Link>
                  {canUpdate ? (
                    <>
                      <IconButton label={t("Ubah aplikasi")} onClick={() => void edit(a)}>
                        <Pencil size={15} />
                      </IconButton>
                      <IconButton
                        label={t(a.status === "Active" ? "Nonaktifkan" : "Aktifkan")}
                        tone={a.status === "Active" ? "default" : "ok"}
                        onClick={() => toggleStatus.mutate(a)}
                        disabled={toggleStatus.isPending}
                      >
                        {a.status === "Active" ? <PowerOff size={15} /> : <Power size={15} />}
                      </IconButton>
                      <IconButton label={t("Buat ulang client secret")} onClick={() => setRotateTarget(a)}>
                        <KeyRound size={15} />
                      </IconButton>
                    </>
                  ) : null}
                  {can("externalApps.delete") ? (
                    <IconButton label={t("Hapus aplikasi")} tone="danger" onClick={() => setDeleteTarget(a)}>
                      <Trash2 size={15} />
                    </IconButton>
                  ) : null}
                </span>
              ),
            },
          ]}
        />
      </Card>

      {form ? (
        <AppForm
          initial={form.initial}
          onClose={() => setForm(null)}
          onDone={(result) => {
            setForm(null);
            refresh();
            if (result.clientSecret) setSecret(result);
          }}
        />
      ) : null}
      {secret ? <SecretDialog app={secret} onClose={() => setSecret(null)} /> : null}
      {rotateTarget ? (
        <RotateSecretDialog
          app={rotateTarget}
          onClose={() => setRotateTarget(null)}
          onDone={(result) => {
            setRotateTarget(null);
            refresh();
            setSecret(result);
          }}
        />
      ) : null}
      {deleteTarget ? (
        <DeleteAppDialog
          app={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onDone={() => {
            setDeleteTarget(null);
            refresh();
          }}
        />
      ) : null}
    </div>
  );
}
