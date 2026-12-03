"use client";

import { useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { PageHeading } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { LevelSelect } from "@/components/ui/LevelSelect";
import { Badge, Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { cn, dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";

const LEVELS = ["Info", "Warning", "Error"];

/**
 * Semua peringatan penyewa. Peringatan tidak tinggal di folder: robot yang
 * terputus atau paket yang baru terbit perlu diketahui dari folder mana pun.
 */
export function AlertsPage() {
  const { t, tp } = useT();
  const { can } = usePermissions();
  const client = useQueryClient();

  const [levels, setLevels] = useState<string[]>([]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [error, setError] = useState("");

  const warning = useQuery({
    queryKey: ["alerts", "semua", levels, unreadOnly],
    queryFn: () => OpenOrchestratorApi.alerts({ severity: levels, unread: unreadOnly ? "1" : undefined, limit: 500 }),
    refetchInterval: 15_000,
    placeholderData: keepPreviousData,
  });

  const refresh = () => client.invalidateQueries({ queryKey: ["alerts"] });

  const markRead = useMutation({
    mutationFn: OpenOrchestratorApi.readAlert,
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  const markAllRead = useMutation({
    mutationFn: OpenOrchestratorApi.readAllAlerts,
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  return (
    <div>
      <PageHeading
        title={t("Peringatan")}
        context="tenant"
        actions={
          can("alerts.update") ? (
            <Button onClick={() => markAllRead.mutate()} disabled={markAllRead.isPending}>
              {t("Tandai semua dibaca")}
            </Button>
          ) : null
        }
      >
        <LevelSelect choices={LEVELS} selection={levels} onChange={setLevels} />
        <label className="flex items-center gap-2 text-sm text-muted">
          <input
            type="checkbox"
            checked={unreadOnly}
            onChange={(e) => setUnreadOnly(e.target.checked)}
            className="h-4 w-4 rounded border-line"
          />
          {t("Hanya yang belum dibaca")}
        </label>
      </PageHeading>

      <ErrorNotice message={error} className="mb-4" />

      <Card className={cn("transition-opacity", warning.isPlaceholderData && "opacity-60")}>
        <DataTable
          data={warning.data ?? []}
          itemKey={(a) => String(a.id)}
          pageSize={50}
          empty={
            warning.isLoading
              ? "Memuat..."
              : levels.length || unreadOnly
                ? "Tidak ada peringatan pada tingkat ini."
                : "Belum ada peringatan."
          }
          columns={[
            { title: "Tingkat", cells: (a) => <Badge value={a.severity.toUpperCase()} />, sortValue: (a) => a.severity },
            {
              title: "Pesan",
              cells: (a) => (
                <div className={cn(!a.isRead && "border-l-2 border-brand pl-2")}>
                  <p className={cn("text-ink", !a.isRead && "font-semibold")}>{tp(a.title)}</p>
                  {a.message ? <p className="text-xs text-muted">{tp(a.message)}</p> : null}
                </div>
              ),
            },
            { title: "Sumber", cells: (a) => <span className="text-muted">{a.source ?? "-"}</span>, sortValue: (a) => a.source },
            {
              title: "Waktu",
              cells: (a) => <span className="whitespace-nowrap text-muted">{dateTimeOf(a.createdAt)}</span>,
              sortValue: (a) => a.id,
            },
            {
              title: "",
              cells: (a) =>
                a.isRead || !can("alerts.update") ? null : (
                  <div className="flex justify-end">
                    <IconButton label={t("Tandai dibaca")} onClick={() => markRead.mutate(a.id)}>
                      <Check size={16} />
                    </IconButton>
                  </div>
                ),
            },
          ]}
        />
      </Card>
    </div>
  );
}
