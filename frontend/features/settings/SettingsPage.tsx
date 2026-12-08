"use client";

import { useQuery } from "@tanstack/react-query";
import { DataTable } from "@/components/ui/DataTable";
import { DetailField } from "@/components/ui/DetailField";
import { Card, CardHeader } from "@/components/ui/primitives";
import { StudioInstallerCard } from "@/features/settings/StudioInstallerCard";
import { useT } from "@/lib/i18n";
import { dateTimeOf } from "@/lib/utils";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";

/** Setelan › Umum: layanan, installer Open Studio, isi basis data, lisensi, dan daftar penyewa. Judul dan tabnya dari layout. */
export function SettingsPage() {
  const { t } = useT();

  const s = useQuery({ queryKey: ["settings"], queryFn: OpenOrchestratorApi.settings });
  const license = useQuery({ queryKey: ["licensing"], queryFn: OpenOrchestratorApi.licensing });
  const tenant = useQuery({ queryKey: ["tenants"], queryFn: OpenOrchestratorApi.tenants });

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title={t("Layanan")} />
        <dl className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
          <DetailField fallback="..." className="mt-0.5" label={t("Penyewa aktif")} value={s.data?.tenant} />
          <DetailField fallback="..." className="mt-0.5" label={t("Basis data")} value={s.data?.database} />
          <DetailField fallback="..." className="mt-0.5" label={t("Zona tampilan")} value={s.data?.displayTimezone} />
          <DetailField fallback="..." className="mt-0.5" label={t("Waktu server")} value={dateTimeOf(s.data?.serverTime)} />
          <DetailField fallback="..." className="mt-0.5" label={t("Robot dianggap putus setelah")} value={t("{0} detik", s.data?.robotOfflineAfterSeconds ?? "-")} />
          <DetailField fallback="..." className="mt-0.5" label={t("Masa berlaku token")} value={t("{0} jam", s.data?.tokenLifetimeHours ?? "-")} />
        </dl>
      </Card>

      <StudioInstallerCard />

      <Card>
        <CardHeader title={t("Isi basis data")} />
        <dl className="grid gap-4 p-5 sm:grid-cols-3 lg:grid-cols-5">
          <DetailField fallback="..." className="mt-0.5" label={t("Pengguna")} value={s.data?.counts.users} />
          <DetailField fallback="..." className="mt-0.5" label={t("Robot")} value={s.data?.counts.robots} />
          <DetailField fallback="..." className="mt-0.5" label={t("Proses")} value={s.data?.counts.processes} />
          <DetailField fallback="..." className="mt-0.5" label={t("Pekerjaan")} value={s.data?.counts.jobs} />
          <DetailField fallback="..." className="mt-0.5" label={t("Catatan")} value={s.data?.counts.logs} />
        </dl>
      </Card>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title={t("Lisensi")} />
          <DataTable
            data={license.data ?? []}
            itemKey={(l) => l.id}
            pageSize={0}
            columns={[
              { title: "Produk", cells: (l) => <span className="font-medium">{l.product}</span> },
              { title: "Terpakai", cells: (l) => <span className="tabular-nums">{l.used}</span> },
              {
                title: "Total",
                cells: (l) => <span className="tabular-nums text-muted">{l.total === 0 ? t("tanpa batas") : l.total}</span>,
              },
              {
                title: "Berlaku sampai",
                cells: (l) => <span className="text-muted">{l.expiresAt ? dateTimeOf(l.expiresAt) : "-"}</span>,
              },
            ]}
          />
        </Card>

        <Card>
          <CardHeader title={t("Penyewa")} />
          <DataTable
            data={tenant.data ?? []}
            itemKey={(p) => p.name}
            pageSize={0}
            columns={[
              { title: "Nama", cells: (p) => <span className="font-medium">{p.displayName}</span> },
              { title: "Kode", cells: (p) => <code className="text-xs text-muted">{p.name}</code> },
              { title: "Pengguna", cells: (p) => <span className="tabular-nums">{p.userCount}</span> },
              { title: "Robot", cells: (p) => <span className="tabular-nums">{p.robotCount}</span> },
              { title: "Dibuat", cells: (p) => <span className="text-muted">{dateTimeOf(p.createdAt)}</span> },
            ]}
          />
        </Card>
      </div>
    </div>
  );
}
