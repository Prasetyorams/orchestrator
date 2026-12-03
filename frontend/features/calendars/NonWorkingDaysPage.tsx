"use client";

import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { DataTable } from "@/components/ui/DataTable";
import { Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { CalendarDialog } from "@/features/calendars/CalendarDialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { dateOf, dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { Calendar } from "@/types/api";

/**
 * Setelan › Hari Non-Kerja (V16), seperti Non-Working Days di UiPath
 * Orchestrator: kalender berisi tanggal saat pemicu yang memakainya tidak
 * berjalan. Kalender milik penyewa; pemicu di folder mana pun boleh memakainya.
 */
export function NonWorkingDaysPage() {
  const { t } = useT();
  const client = useQueryClient();
  const { can } = usePermissions();

  const [editing, setEditing] = useState<Calendar | null>(null);
  const [newValue, setNewValue] = useState(false);
  const [error, setError] = useState("");

  const calendar = useQuery({ queryKey: ["calendars"], queryFn: OpenOrchestratorApi.calendars });

  const refresh = useCallback(() => {
    client.invalidateQueries({ queryKey: ["calendars"] });
    client.invalidateQueries({ queryKey: ["calendar"] });
    // Jalan berikutnya pemicu ikut berubah saat tanggal kalendernya berubah.
    client.invalidateQueries({ queryKey: ["triggers"] });
    client.invalidateQueries({ queryKey: ["dashboard"] });
  }, [client]);

  const remove = useMutation({
    mutationFn: (id: string) => OpenOrchestratorApi.deleteCalendar(id),
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  const close = useCallback(() => {
    setNewValue(false);
    setEditing(null);
  }, []);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-3xl text-sm text-muted">
          {t(
            "Pemicu yang memakai kalender tidak berjalan pada tanggal-tanggalnya: jadwalnya melompat ke hari kerja berikutnya. Tanggal dinilai menurut zona waktu pemicu, bukan waktu server.",
          )}
        </p>
        {can("calendars.create") ? (
          <Button variant="primary" onClick={() => setNewValue(true)}>
            {t("Tambah kalender")}
          </Button>
        ) : null}
      </div>

      <ErrorNotice message={error} className="mb-4" />

      <Card>
        <DataTable
          data={calendar.data ?? []}
          itemKey={(k) => k.id}
          onOpen={can("calendars.update") ? setEditing : undefined}
          empty={calendar.isLoading ? "Memuat..." : "Belum ada kalender hari non-kerja."}
          columns={[
            {
              title: "Nama",
              cells: (k) => (
                <div>
                  <div className="font-medium">{k.name}</div>
                  {k.description ? <div className="text-xs text-muted">{k.description}</div> : null}
                </div>
              ),
              sortValue: (k) => k.name,
            },
            { title: "Jumlah tanggal", cells: (k) => <span className="tabular-nums">{k.dayCount}</span>, sortValue: (k) => k.dayCount },
            {
              title: "Berikutnya",
              cells: (k) => (
                <span className="text-muted">
                  {k.nextDay ? dateOf(k.nextDay) : "-"}
                  {k.upcomingDayCount > 1 ? ` (+${k.upcomingDayCount - 1})` : ""}
                </span>
              ),
              sortValue: (k) => k.nextDay ?? "9999",
            },
            {
              title: "Dipakai pemicu",
              cells: (k) => <span className="tabular-nums">{k.triggerCount}</span>,
              sortValue: (k) => k.triggerCount,
            },
            { title: "Diubah", cells: (k) => <span className="text-muted">{dateTimeOf(k.updatedAt)}</span>, sortValue: (k) => k.updatedAt },
            {
              title: "",
              cells: (k) => (
                <div className="flex justify-end gap-0.5">
                  {can("calendars.update") ? (
                    <IconButton label={t("Ubah")} onClick={() => setEditing(k)}>
                      <Pencil size={15} />
                    </IconButton>
                  ) : null}
                  {can("calendars.delete") ? (
                    <IconButton
                      label={t("Hapus")}
                      tone="danger"
                      onClick={() => {
                        setError("");
                        if (window.confirm(`${t("Yakin menghapus")} "${k.name}"?`)) remove.mutate(k.id);
                      }}
                    >
                      <Trash2 size={16} />
                    </IconButton>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      </Card>

      {newValue || editing ? (
        <CalendarDialog key={editing?.id ?? "baru"} initial={editing} onClose={close} onDone={refresh} />
      ) : null}
    </div>
  );
}
