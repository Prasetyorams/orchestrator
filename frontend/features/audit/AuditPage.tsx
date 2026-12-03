"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { PageHeading } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { inputClass } from "@/components/ui/Dialog";
import { Button, Card, ErrorNotice } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { cn, dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";

/**
 * Jejak audit: siapa mengubah apa, dan kapan.
 *
 * Hanya perubahan yang dilakukan orang — lalu lintas robot tidak tercatat di
 * sini. Tidak ada tombol hapus, dengan sengaja: jejak yang bisa dibersihkan
 * oleh orang yang jejaknya tercatat bukan lagi jejak.
 */
export function AuditPage() {
  const { t } = useT();

  const [component, setComponent] = useState("");
  const [keyword, setKeyword] = useState("");
  const [debouncedKeyword, setDebouncedKeyword] = useState("");

  // Ditunda seperti pencarian di bilah atas: mengetik satu nama tidak perlu
  // menjadi sepuluh permintaan.
  useEffect(() => {
    const id = setTimeout(() => setDebouncedKeyword(keyword.trim()), 300);
    return () => clearTimeout(id);
  }, [keyword]);

  const componentList = useQuery({
    queryKey: ["audit", "komponen"],
    queryFn: OpenOrchestratorApi.auditComponents,
    retry: false,
  });

  const auditTrail = useQuery({
    queryKey: ["audit", component, debouncedKeyword],
    queryFn: () => OpenOrchestratorApi.audit({ component: component, q: debouncedKeyword, limit: 500 }),
    refetchInterval: 30_000,
    placeholderData: keepPreviousData,
    retry: false,
  });

  return (
    <div>
      <PageHeading
        title={t("Audit")}
        context="tenant"
        actions={<Button onClick={() => auditTrail.refetch()}>{t("Muat ulang")}</Button>}
      >
        <select
          value={component}
          onChange={(e) => setComponent(e.target.value)}
          aria-label={t("Komponen")}
          className={cn(inputClass, "w-48")}
        >
          <option value="">{t("Semua komponen")}</option>
          {(componentList.data ?? []).map((k) => (
            <option key={k.component} value={k.component}>
              {`${t(k.component)} (${k.total})`}
            </option>
          ))}
        </select>

        <input
          type="search"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder={t("Cari pengguna atau sasaran...")}
          aria-label={t("Cari pengguna atau sasaran...")}
          className={cn(inputClass, "w-64")}
        />
      </PageHeading>

      <ErrorNotice message={auditTrail.isError ? errorText(auditTrail.error) : ""} className="mb-4" />

      <Card className={cn("transition-opacity", auditTrail.isPlaceholderData && "opacity-60")}>
        <DataTable
          data={auditTrail.data ?? []}
          itemKey={(a) => String(a.id)}
          pageSize={50}
          empty={auditTrail.isLoading ? "Memuat..." : "Belum ada perubahan yang tercatat."}
          columns={[
            {
              title: "Waktu",
              cells: (a) => <span className="whitespace-nowrap tabular-nums text-muted">{dateTimeOf(a.createdAt)}</span>,
              sortValue: (a) => a.id,
            },
            { title: "Pengguna", cells: (a) => <span className="font-medium">{a.username ?? "-"}</span>, sortValue: (a) => a.username },
            { title: "Komponen", cells: (a) => t(a.component), sortValue: (a) => a.component },
            { title: "Aksi", cells: (a) => t(a.action), sortValue: (a) => a.action },
            { title: "Sasaran", cells: (a) => <span className="break-all">{a.target ?? "-"}</span> },
            {
              title: "Rincian",
              cells: (a) => <code className="break-all text-[11px] text-muted">{a.detail ?? ""}</code>,
            },
          ]}
        />
      </Card>

      <p className="mt-3 text-xs text-muted">
        {t("Yang tercatat hanya perubahan yang berhasil dilakukan orang — denyut, catatan, dan laporan robot tidak.")}
      </p>
    </div>
  );
}
