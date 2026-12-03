"use client";

import { type ReactNode, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, KeyRound, Pencil, Power, PowerOff, Trash2 } from "lucide-react";
import { PageHeading } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { Badge, Button, Card, CardHeader, ErrorNotice } from "@/components/ui/primitives";
import { CopyButton, DeleteAppDialog, RotateSecretDialog, SecretDialog } from "@/features/external-apps/AppDialogs";
import { AppForm } from "@/features/external-apps/AppForm";
import { describeScope, getAppStatusLabel } from "@/features/external-apps/appLabels";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { ExternalAppDetails, ExternalAppEvent } from "@/types/api";

/**
 * Rincian satu aplikasi eksternal (V27): metadata, client ID, scope, batasan
 * folder/proses, penggunaan, masa berlaku secret, dan panggilan API terbaru.
 * Tidak pernah secret, token, atau header Authorization — server memang tidak
 * menyimpannya.
 */
export function ExternalAppDetailsPage() {
  const { t } = useT();
  const { can } = usePermissions();
  const router = useRouter();
  const client = useQueryClient();
  const { id } = useParams<{ id: string }>();
  const [error, setError] = useState("");
  const [isEditing, setEditing] = useState(false);
  const [secret, setSecret] = useState<ExternalAppDetails | null>(null);
  const [isRotating, setRotating] = useState(false);
  const [isDeleting, setDeleting] = useState(false);

  const app = useQuery({ queryKey: ["external-app", id], queryFn: () => OpenOrchestratorApi.externalApp(id), refetchInterval: 15_000 });
  const refresh = () => {
    client.invalidateQueries({ queryKey: ["external-app", id] });
    client.invalidateQueries({ queryKey: ["external-apps"] });
  };

  const toggleStatus = useMutation({
    mutationFn: (active: boolean) => OpenOrchestratorApi.setExternalAppActive(id, active),
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  const a = app.data;
  const canUpdate = can("externalApps.update");

  return (
    <div>
      <Link href="/tenant/external-apps" className="mb-2 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft size={14} /> {t("Aplikasi Eksternal")}
      </Link>
      <PageHeading
        title={a?.name ?? t("Memuat...")}
        context="tenant"
        actions={
          a ? (
            <span className="flex flex-wrap gap-2">
              {canUpdate ? (
                <>
                  <Button onClick={() => setEditing(true)}>
                    <Pencil size={14} className="mr-1" />
                    {t("Ubah")}
                  </Button>
                  <Button onClick={() => toggleStatus.mutate(a.status !== "Active")} disabled={toggleStatus.isPending}>
                    {a.status === "Active" ? <PowerOff size={14} className="mr-1" /> : <Power size={14} className="mr-1" />}
                    {t(a.status === "Active" ? "Nonaktifkan" : "Aktifkan")}
                  </Button>
                  <Button onClick={() => setRotating(true)}>
                    <KeyRound size={14} className="mr-1" />
                    {t("Buat ulang secret")}
                  </Button>
                </>
              ) : null}
              {can("externalApps.delete") ? (
                <Button variant="danger" onClick={() => setDeleting(true)}>
                  <Trash2 size={14} className="mr-1" />
                  {t("Hapus")}
                </Button>
              ) : null}
            </span>
          ) : undefined
        }
      />

      <ErrorNotice message={error || (app.error ? errorText(app.error) : "")} className="mb-4" />

      {a ? (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader title={t("Aplikasi")} />
              <dl className="divide-y divide-line px-5 text-sm">
                <DetailRow label={t("Status")}>
                  <Badge value={a.status} label={t(getAppStatusLabel(a.status))} />
                </DetailRow>
                <DetailRow label={t("Keterangan")}>{a.description ?? "-"}</DetailRow>
                <DetailRow label={t("Metode autentikasi")}>{a.authenticationMethod}</DetailRow>
                <DetailRow label="Client ID">
                  <span className="inline-flex items-center gap-1">
                    <code className="break-all text-xs">{a.clientId}</code>
                    <CopyButton value={a.clientId} label="Salin client ID" />
                  </span>
                </DetailRow>
                <DetailRow label={t("Umur access token")}>{t("{0} menit", Math.round(a.tokenTtlSeconds / 60))}</DetailRow>
                <DetailRow label={t("Dibuat")}>
                  {dateTimeOf(a.createdAt)} {a.createdBy ? t("oleh {0}", a.createdBy) : ""}
                </DetailRow>
                <DetailRow label={t("Diubah")}>{dateTimeOf(a.updatedAt)}</DetailRow>
              </dl>
            </Card>

            <Card>
              <CardHeader title={t("Penggunaan dan secret")} />
              <dl className="divide-y divide-line px-5 text-sm">
                <DetailRow label={t("Token terakhir diterbitkan")}>{a.lastTokenAt ? dateTimeOf(a.lastTokenAt) : t("Belum pernah")}</DetailRow>
                <DetailRow label={t("Panggilan API terakhir")}>{a.lastUsedAt ? dateTimeOf(a.lastUsedAt) : t("Belum pernah")}</DetailRow>
                <DetailRow label={t("Secret dibuat")}>{dateTimeOf(a.secretCreatedAt)}</DetailRow>
                <DetailRow label={t("Secret kedaluwarsa")}>{a.secretExpiresAt ? dateTimeOf(a.secretExpiresAt) : t("Tidak kedaluwarsa")}</DetailRow>
                <DetailRow label={t("Client secret")}>
                  <span className="text-muted">{t("Tersimpan sebagai hash; tidak bisa ditampilkan.")}</span>
                </DetailRow>
              </dl>
            </Card>
          </div>

          <Card>
            <CardHeader title={t("Akses")} subtitle={t("Scope, folder, dan proses yang boleh dipakai aplikasi ini.")} />
            <div className="grid gap-5 px-5 py-4 lg:grid-cols-3">
              <DetailList title={t("Scope")}>
                {a.scopes.map((s) => (
                  <li key={s}>
                    <code className="text-xs font-semibold">{s}</code>
                    <span className="block text-xs text-muted">{describeScope(s, t)}</span>
                  </li>
                ))}
              </DetailList>
              <DetailList title={t("Folder yang diizinkan")} empty={t("Tidak dibatasi per folder")}>
                {a.folders.map((f) => (
                  <li key={f.id}>{f.name}</li>
                ))}
              </DetailList>
              <DetailList title={t("Proses yang diizinkan")} empty={t("Semua proses di folder yang diizinkan")}>
                {a.processes.map((p) => (
                  <li key={p.id}>
                    {p.name} <span className="text-xs text-muted">· {p.folderName}</span>
                  </li>
                ))}
              </DetailList>
            </div>
          </Card>

          <Card>
            <CardHeader title={t("Peristiwa API terbaru")} subtitle={t("Tanpa secret, token, header, atau argumen proses.")} />
            <DataTable<ExternalAppEvent>
              data={a.recentEvents}
              itemKey={(e) => `${e.createdAt}-${e.correlationId ?? e.action}`}
              pageSize={10}
              empty="Belum ada panggilan."
              columns={[
                { title: "Waktu", cells: (e) => <span className="whitespace-nowrap tabular-nums text-muted">{dateTimeOf(e.createdAt)}</span> },
                { title: "Tindakan", cells: (e) => t(e.action) },
                { title: "Endpoint", cells: (e) => <code className="text-xs text-muted">{e.detail ?? "-"}</code> },
                {
                  title: "HTTP",
                  cells: (e) =>
                    e.httpStatus == null ? (
                      <span className="text-muted">-</span>
                    ) : (
                      <span className={e.httpStatus >= 400 ? "tabular-nums text-danger" : "tabular-nums text-ok"}>{e.httpStatus}</span>
                    ),
                },
                { title: "Kode galat", cells: (e) => <span className="text-muted">{e.errorCode ?? "-"}</span> },
                { title: "Sumber daya", cells: (e) => <code className="text-xs text-muted">{e.resourceId ?? "-"}</code> },
                { title: "Correlation ID", cells: (e) => <code className="text-xs text-muted">{e.correlationId ?? "-"}</code> },
              ]}
            />
          </Card>
        </div>
      ) : null}

      {isEditing && a ? (
        <AppForm
          initial={a}
          onClose={() => setEditing(false)}
          onDone={() => {
            setEditing(false);
            refresh();
          }}
        />
      ) : null}
      {secret ? <SecretDialog app={secret} onClose={() => setSecret(null)} /> : null}
      {isRotating && a ? (
        <RotateSecretDialog
          app={a}
          onClose={() => setRotating(false)}
          onDone={(result) => {
            setRotating(false);
            refresh();
            setSecret(result);
          }}
        />
      ) : null}
      {isDeleting && a ? (
        <DeleteAppDialog
          app={a}
          onClose={() => setDeleting(false)}
          onDone={() => {
            client.invalidateQueries({ queryKey: ["external-apps"] });
            router.push("/tenant/external-apps");
          }}
        />
      ) : null}
    </div>
  );
}

function DetailRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:gap-4">
      <dt className="w-48 shrink-0 text-xs font-medium text-muted sm:pt-0.5">{label}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </div>
  );
}

function DetailList({ title, empty, children }: { title: string; empty?: string; children: ReactNode[] }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-muted">{title}</p>
      {children.length ? <ul className="space-y-1 text-sm">{children}</ul> : <p className="text-sm text-muted">{empty ?? "-"}</p>}
    </div>
  );
}
