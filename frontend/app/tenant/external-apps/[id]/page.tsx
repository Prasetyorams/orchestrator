"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, KeyRound, Pencil, Power, PowerOff, Trash2 } from "lucide-react";
import { OpenOrchestratorApi, errorText, type ExternalAppDetails, type ExternalAppEvent } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useIzin } from "@/lib/izin";
import { dateTimeOf } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, Galat } from "@/components/ui/primitives";
import { DataTable } from "@/components/DataTable";
import { JudulHalaman } from "@/components/HalamanFolder";
import {
  ARTI_SCOPE,
  DialogGantiSecret,
  DialogHapusAplikasi,
  DialogSecret,
  FormAplikasi,
  TombolSalin,
  labelStatusAplikasi,
} from "@/components/AplikasiEksternal";

/**
 * Rincian satu aplikasi eksternal (V27): metadata, client ID, scope, batasan
 * folder/proses, penggunaan, masa berlaku secret, dan panggilan API terbaru.
 * Tidak pernah secret, token, atau header Authorization — server memang tidak
 * menyimpannya.
 */
export default function RincianAplikasiEksternal() {
  const { t } = useT();
  const { boleh } = useIzin();
  const router = useRouter();
  const klien = useQueryClient();
  const { id } = useParams<{ id: string }>();
  const [galat, setGalat] = useState("");
  const [ubah, setUbah] = useState(false);
  const [secret, setSecret] = useState<ExternalAppDetails | null>(null);
  const [ganti, setGanti] = useState(false);
  const [hapus, setHapus] = useState(false);

  const aplikasi = useQuery({ queryKey: ["external-app", id], queryFn: () => OpenOrchestratorApi.externalApp(id), refetchInterval: 15_000 });
  const segarkan = () => {
    klien.invalidateQueries({ queryKey: ["external-app", id] });
    klien.invalidateQueries({ queryKey: ["external-apps"] });
  };

  const alihStatus = useMutation({
    mutationFn: (aktif: boolean) => OpenOrchestratorApi.setExternalAppActive(id, aktif),
    onSuccess: segarkan,
    onError: (e) => setGalat(errorText(e)),
  });

  const a = aplikasi.data;
  const bolehUbah = boleh("externalApps.update");

  return (
    <div>
      <Link href="/tenant/external-apps" className="mb-2 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
        <ArrowLeft size={14} /> {t("Aplikasi Eksternal")}
      </Link>
      <JudulHalaman
        judul={a?.name ?? t("Memuat...")}
        konteks="tenant"
        aksi={
          a ? (
            <span className="flex flex-wrap gap-2">
              {bolehUbah ? (
                <>
                  <Button onClick={() => setUbah(true)}>
                    <Pencil size={14} className="mr-1" />
                    {t("Ubah")}
                  </Button>
                  <Button onClick={() => alihStatus.mutate(a.status !== "Active")} disabled={alihStatus.isPending}>
                    {a.status === "Active" ? <PowerOff size={14} className="mr-1" /> : <Power size={14} className="mr-1" />}
                    {t(a.status === "Active" ? "Nonaktifkan" : "Aktifkan")}
                  </Button>
                  <Button onClick={() => setGanti(true)}>
                    <KeyRound size={14} className="mr-1" />
                    {t("Buat ulang secret")}
                  </Button>
                </>
              ) : null}
              {boleh("externalApps.delete") ? (
                <Button variant="danger" onClick={() => setHapus(true)}>
                  <Trash2 size={14} className="mr-1" />
                  {t("Hapus")}
                </Button>
              ) : null}
            </span>
          ) : undefined
        }
      />

      <Galat pesan={galat || (aplikasi.error ? errorText(aplikasi.error) : "")} className="mb-4" />

      {a ? (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader title={t("Aplikasi")} />
              <dl className="divide-y divide-line px-5 text-sm">
                <Baris label={t("Status")}>
                  <Badge value={a.status} label={t(labelStatusAplikasi(a.status))} />
                </Baris>
                <Baris label={t("Keterangan")}>{a.description ?? "-"}</Baris>
                <Baris label={t("Metode autentikasi")}>{a.authenticationMethod}</Baris>
                <Baris label="Client ID">
                  <span className="inline-flex items-center gap-1">
                    <code className="break-all text-xs">{a.clientId}</code>
                    <TombolSalin nilai={a.clientId} label="Salin client ID" />
                  </span>
                </Baris>
                <Baris label={t("Umur access token")}>{t("{0} menit", Math.round(a.tokenTtlSeconds / 60))}</Baris>
                <Baris label={t("Dibuat")}>
                  {dateTimeOf(a.createdAt)} {a.createdBy ? t("oleh {0}", a.createdBy) : ""}
                </Baris>
                <Baris label={t("Diubah")}>{dateTimeOf(a.updatedAt)}</Baris>
              </dl>
            </Card>

            <Card>
              <CardHeader title={t("Penggunaan dan secret")} />
              <dl className="divide-y divide-line px-5 text-sm">
                <Baris label={t("Token terakhir diterbitkan")}>{a.lastTokenAt ? dateTimeOf(a.lastTokenAt) : t("Belum pernah")}</Baris>
                <Baris label={t("Panggilan API terakhir")}>{a.lastUsedAt ? dateTimeOf(a.lastUsedAt) : t("Belum pernah")}</Baris>
                <Baris label={t("Secret dibuat")}>{dateTimeOf(a.secretCreatedAt)}</Baris>
                <Baris label={t("Secret kedaluwarsa")}>{a.secretExpiresAt ? dateTimeOf(a.secretExpiresAt) : t("Tidak kedaluwarsa")}</Baris>
                <Baris label={t("Client secret")}>
                  <span className="text-muted">{t("Tersimpan sebagai hash; tidak bisa ditampilkan.")}</span>
                </Baris>
              </dl>
            </Card>
          </div>

          <Card>
            <CardHeader title={t("Akses")} subtitle={t("Scope, folder, dan proses yang boleh dipakai aplikasi ini.")} />
            <div className="grid gap-5 px-5 py-4 lg:grid-cols-3">
              <Daftar judul={t("Scope")}>
                {a.scopes.map((s) => (
                  <li key={s}>
                    <code className="text-xs font-semibold">{s}</code>
                    <span className="block text-xs text-muted">{t(ARTI_SCOPE[s] ?? s)}</span>
                  </li>
                ))}
              </Daftar>
              <Daftar judul={t("Folder yang diizinkan")} kosong={t("Tidak dibatasi per folder")}>
                {a.folders.map((f) => (
                  <li key={f.id}>{f.name}</li>
                ))}
              </Daftar>
              <Daftar judul={t("Proses yang diizinkan")} kosong={t("Semua proses di folder yang diizinkan")}>
                {a.processes.map((p) => (
                  <li key={p.id}>
                    {p.name} <span className="text-xs text-muted">· {p.folderName}</span>
                  </li>
                ))}
              </Daftar>
            </div>
          </Card>

          <Card>
            <CardHeader title={t("Peristiwa API terbaru")} subtitle={t("Tanpa secret, token, header, atau argumen proses.")} />
            <DataTable<ExternalAppEvent>
              data={a.recentEvents}
              kunci={(e) => `${e.createdAt}-${e.correlationId ?? e.action}`}
              perHalaman={10}
              kosong="Belum ada panggilan."
              kolom={[
                { judul: "Waktu", sel: (e) => <span className="whitespace-nowrap tabular-nums text-muted">{dateTimeOf(e.createdAt)}</span> },
                { judul: "Tindakan", sel: (e) => t(e.action) },
                { judul: "Endpoint", sel: (e) => <code className="text-xs text-muted">{e.detail ?? "-"}</code> },
                {
                  judul: "HTTP",
                  sel: (e) =>
                    e.httpStatus == null ? (
                      <span className="text-muted">-</span>
                    ) : (
                      <span className={e.httpStatus >= 400 ? "tabular-nums text-danger" : "tabular-nums text-ok"}>{e.httpStatus}</span>
                    ),
                },
                { judul: "Kode galat", sel: (e) => <span className="text-muted">{e.errorCode ?? "-"}</span> },
                { judul: "Sumber daya", sel: (e) => <code className="text-xs text-muted">{e.resourceId ?? "-"}</code> },
                { judul: "Correlation ID", sel: (e) => <code className="text-xs text-muted">{e.correlationId ?? "-"}</code> },
              ]}
            />
          </Card>
        </div>
      ) : null}

      {ubah && a ? (
        <FormAplikasi
          awal={a}
          onTutup={() => setUbah(false)}
          onSelesai={() => {
            setUbah(false);
            segarkan();
          }}
        />
      ) : null}
      {secret ? <DialogSecret aplikasi={secret} onTutup={() => setSecret(null)} /> : null}
      {ganti && a ? (
        <DialogGantiSecret
          aplikasi={a}
          onTutup={() => setGanti(false)}
          onSelesai={(hasil) => {
            setGanti(false);
            segarkan();
            setSecret(hasil);
          }}
        />
      ) : null}
      {hapus && a ? (
        <DialogHapusAplikasi
          aplikasi={a}
          onTutup={() => setHapus(false)}
          onSelesai={() => {
            klien.invalidateQueries({ queryKey: ["external-apps"] });
            router.push("/tenant/external-apps");
          }}
        />
      ) : null}
    </div>
  );
}

function Baris({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 sm:flex-row sm:gap-4">
      <dt className="w-48 shrink-0 text-xs font-medium text-muted sm:pt-0.5">{label}</dt>
      <dd className="min-w-0 text-ink">{children}</dd>
    </div>
  );
}

function Daftar({ judul, kosong, children }: { judul: string; kosong?: string; children: ReactNode[] }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-medium text-muted">{judul}</p>
      {children.length ? <ul className="space-y-1 text-sm">{children}</ul> : <p className="text-sm text-muted">{kosong ?? "-"}</p>}
    </div>
  );
}
