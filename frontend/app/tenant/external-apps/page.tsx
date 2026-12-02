"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, KeyRound, Pencil, Plus, Power, PowerOff, Trash2 } from "lucide-react";
import { OpenOrchestratorApi, errorText, type ExternalApp, type ExternalAppDetails } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useIzin } from "@/lib/izin";
import { cn, dateTimeOf } from "@/lib/utils";
import { Badge, Button, Card, Galat, IconButton } from "@/components/ui/primitives";
import { DataTable } from "@/components/DataTable";
import { JudulHalaman } from "@/components/HalamanFolder";
import { kelasIsian } from "@/components/Dialog";
import {
  DialogGantiSecret,
  DialogHapusAplikasi,
  DialogSecret,
  FormAplikasi,
  TombolSalin,
  labelStatusAplikasi,
} from "@/components/AplikasiEksternal";

/**
 * Aplikasi eksternal (V27), seperti External Applications di UiPath
 * Orchestrator: sistem lain memicu robot unattended lewat API dengan OAuth 2.0
 * Client Credentials. Client secret hanya tampil sekali, sesudah dibuat atau
 * diganti.
 */
export default function AplikasiEksternal() {
  const { t } = useT();
  const { boleh } = useIzin();
  const klien = useQueryClient();
  const [cari, setCari] = useState("");
  const [status, setStatus] = useState("");
  const [galat, setGalat] = useState("");
  const [form, setForm] = useState<{ awal: ExternalAppDetails | null } | null>(null);
  const [secret, setSecret] = useState<ExternalAppDetails | null>(null);
  const [ganti, setGanti] = useState<ExternalApp | null>(null);
  const [hapus, setHapus] = useState<ExternalApp | null>(null);

  const daftar = useQuery({
    queryKey: ["external-apps", cari.trim(), status],
    queryFn: () => OpenOrchestratorApi.externalApps(cari, status),
  });
  const segarkan = () => klien.invalidateQueries({ queryKey: ["external-apps"] });

  const alihStatus = useMutation({
    mutationFn: (a: ExternalApp) => OpenOrchestratorApi.setExternalAppActive(a.id, a.status !== "Active"),
    onSuccess: segarkan,
    onError: (e) => setGalat(errorText(e)),
  });

  async function ubah(a: ExternalApp) {
    setGalat("");
    try {
      setForm({ awal: await OpenOrchestratorApi.externalApp(a.id) });
    } catch (e) {
      setGalat(errorText(e));
    }
  }

  const bolehUbah = boleh("externalApps.update");
  const disaring = !!cari.trim() || !!status;

  return (
    <div>
      <JudulHalaman
        judul={t("Aplikasi Eksternal")}
        konteks="tenant"
        aksi={
          boleh("externalApps.create") ? (
            <Button variant="primary" onClick={() => setForm({ awal: null })}>
              <Plus size={16} className="mr-1" />
              {t("Buat aplikasi")}
            </Button>
          ) : undefined
        }
      >
        <input
          type="search"
          value={cari}
          onChange={(e) => setCari(e.target.value)}
          placeholder={t("Cari nama atau client ID...")}
          aria-label={t("Cari nama atau client ID...")}
          className={cn(kelasIsian, "w-64")}
        />
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value)}
          aria-label={t("Status")}
          className={cn(kelasIsian, "w-40")}
        >
          <option value="">{t("Semua status")}</option>
          <option value="Active">{t("Aktif")}</option>
          <option value="Inactive">{t("Nonaktif")}</option>
        </select>
      </JudulHalaman>

      <p className="-mt-2 mb-4 text-sm text-muted">
        {t("Sistem lain memicu robot unattended lewat API (OAuth 2.0 Client Credentials). Lihat EXTERNAL-API.md untuk contoh curl dan PowerShell.")}
      </p>

      <Galat pesan={galat || (daftar.error ? errorText(daftar.error) : "")} className="mb-4" />

      <Card>
        <DataTable<ExternalApp>
          data={daftar.data ?? []}
          kunci={(a) => a.id}
          perHalaman={20}
          kosong={
            daftar.isLoading
              ? "Memuat..."
              : disaring
                ? "Tidak ada aplikasi yang cocok dengan saringan."
                : "Belum ada aplikasi eksternal. Buat satu untuk memicu robot dari sistem lain lewat API."
          }
          aksiKosong={
            !disaring && !daftar.isLoading && boleh("externalApps.create") ? (
              <Button variant="primary" onClick={() => setForm({ awal: null })}>
                {t("Buat aplikasi")}
              </Button>
            ) : undefined
          }
          kolom={[
            {
              judul: "Nama Aplikasi",
              sel: (a) => (
                <Link href={`/tenant/external-apps/${a.id}`} className="font-medium text-ink hover:text-brand hover:underline">
                  {a.name}
                </Link>
              ),
              urut: (a) => a.name.toLowerCase(),
            },
            {
              judul: "Client ID",
              sel: (a) => (
                <span className="inline-flex items-center gap-1">
                  <code className="text-xs text-muted">{a.clientId}</code>
                  <TombolSalin nilai={a.clientId} label="Salin client ID" />
                </span>
              ),
            },
            { judul: "Metode Autentikasi", sel: (a) => <span className="text-muted">{a.authenticationMethod}</span> },
            {
              judul: "Status",
              sel: (a) => <Badge value={a.status} label={t(labelStatusAplikasi(a.status))} />,
              urut: (a) => a.status,
            },
            {
              judul: "Dibuat",
              sel: (a) => <span className="whitespace-nowrap text-muted">{dateTimeOf(a.createdAt)}</span>,
              urut: (a) => a.createdAt,
            },
            {
              judul: "Terakhir Dipakai",
              sel: (a) => <span className="whitespace-nowrap text-muted">{a.lastUsedAt ? dateTimeOf(a.lastUsedAt) : t("Belum pernah")}</span>,
              urut: (a) => a.lastUsedAt ?? "",
            },
            {
              judul: "Aksi",
              sel: (a) => (
                <span className="inline-flex items-center gap-0.5">
                  <Link href={`/tenant/external-apps/${a.id}`} aria-label={t("Lihat rincian")} title={t("Lihat rincian")}
                    className="rounded-md p-1.5 text-muted transition hover:bg-slate-100 hover:text-ink">
                    <Eye size={15} />
                  </Link>
                  {bolehUbah ? (
                    <>
                      <IconButton label={t("Ubah aplikasi")} onClick={() => void ubah(a)}>
                        <Pencil size={15} />
                      </IconButton>
                      <IconButton
                        label={t(a.status === "Active" ? "Nonaktifkan" : "Aktifkan")}
                        tone={a.status === "Active" ? "default" : "ok"}
                        onClick={() => alihStatus.mutate(a)}
                        disabled={alihStatus.isPending}
                      >
                        {a.status === "Active" ? <PowerOff size={15} /> : <Power size={15} />}
                      </IconButton>
                      <IconButton label={t("Buat ulang client secret")} onClick={() => setGanti(a)}>
                        <KeyRound size={15} />
                      </IconButton>
                    </>
                  ) : null}
                  {boleh("externalApps.delete") ? (
                    <IconButton label={t("Hapus aplikasi")} tone="danger" onClick={() => setHapus(a)}>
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
        <FormAplikasi
          awal={form.awal}
          onTutup={() => setForm(null)}
          onSelesai={(hasil) => {
            setForm(null);
            segarkan();
            if (hasil.clientSecret) setSecret(hasil);
          }}
        />
      ) : null}
      {secret ? <DialogSecret aplikasi={secret} onTutup={() => setSecret(null)} /> : null}
      {ganti ? (
        <DialogGantiSecret
          aplikasi={ganti}
          onTutup={() => setGanti(null)}
          onSelesai={(hasil) => {
            setGanti(null);
            segarkan();
            setSecret(hasil);
          }}
        />
      ) : null}
      {hapus ? (
        <DialogHapusAplikasi
          aplikasi={hapus}
          onTutup={() => setHapus(null)}
          onSelesai={() => {
            setHapus(null);
            segarkan();
          }}
        />
      ) : null}
    </div>
  );
}
