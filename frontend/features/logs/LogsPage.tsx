"use client";

import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Columns3, Download, ListFilter, RotateCw, Search, X } from "lucide-react";
import { FolderRequired, Toolbar } from "@/components/layout/PageLayout";
import { type Column, DataTable } from "@/components/ui/DataTable";
import { inputClass } from "@/components/ui/Dialog";
import { CheckboxList, FilterPill, OptionList, Popover, SwitchList } from "@/components/ui/Filters";
import { LEVEL_COLORS } from "@/components/ui/LevelSelect";
import { Badge, Button, Card, ErrorNotice } from "@/components/ui/primitives";
import { RUN_TRIGGERS } from "@/constants/api";
import { getTriggerLabel } from "@/features/jobs/RobotJobs";
import { FieldFilterPanel, LogFields, TimePanel } from "@/features/logs/LogFilterPanels";
import {
  COLUMNS_KEY,
  type Filters,
  getTimeLabel,
  INITIAL_FILTERS,
  LEVELS,
  OPTIONAL_COLUMNS,
  padTwo,
  RANGES,
  retryUnlessFilterError,
  ROW_LIMIT,
} from "@/features/logs/logFilters";
import { useT } from "@/lib/i18n";
import { cn, dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode, LogFilters, LogLine, RunTrigger } from "@/types/api";

export function LogsPage() {
  return <FolderRequired>{(folder) => <LogsContent folder={folder} />}</FolderRequired>;
}

function LogsContent({ folder }: { folder: FolderNode }) {
  const { t, tp } = useT();

  const [filters, setFilters] = useState<Filters>(INITIAL_FILTERS);
  const [searchText, setSearchText] = useState("");
  const [q, setQ] = useState("");
  const [follow, setFollow] = useState(true);
  const [areFiltersShown, setAreFiltersShown] = useState(true);
  const [columns, setColumns] = useState<string[]>(OPTIONAL_COLUMNS);
  const [reloadKey, setReloadKey] = useState(0);
  const [isReady, setReady] = useState(false);
  const [error, setError] = useState("");
  const [isExporting, setExporting] = useState(false);

  // Saringan dibaca dari alamat halaman sekali saat dipasang — dari tautan
  // "Lihat Log Job Ini"/"Lihat Semua Log Proses", markah, atau muat ulang.
  // Lewat window: useSearchParams menuntut pembungkus Suspense di seluruh
  // halaman hanya untuk nilai awal ini.
  useEffect(() => {
    const urlParams = new URLSearchParams(window.location.search);
    // Kunci waktu dan tanggal yang tidak bisa dibaca dibuang, bukan dikirim:
    // tautan lama atau salah ketik cukup berarti "semua waktu", bukan halaman
    // yang gagal. Rentang siap pakai menang atas dari/sampai, seperti di server.
    const date = (s: string | null) => (s && !Number.isNaN(Date.parse(s)) ? s : "");
    const timeKey = (urlParams.get("time") ?? "").toLowerCase();
    const isPreset = RANGES.some((r) => r.itemKey !== "" && r.itemKey === timeKey);
    const from = isPreset ? "" : date(urlParams.get("from"));
    const until = isPreset ? "" : date(urlParams.get("to"));

    setFilters({
      time: isPreset ? timeKey : from || until ? "custom" : "",
      from,
      until,
      levels: LEVELS.filter((x) =>
        (urlParams.get("level") ?? "").toUpperCase().split(",").map((s) => s.trim()).includes(x),
      ),
      machine: urlParams.get("machine") ?? "",
      process: urlParams.get("process") ?? "",
      host: urlParams.get("host") ?? "",
      trigger: RUN_TRIGGERS.find((p) => p === urlParams.get("trigger")) ?? "",
      jobId: urlParams.get("jobId") ?? "",
      field: urlParams.get("field") ?? "",
      fieldValue: urlParams.get("field") ? (urlParams.get("fieldValue") ?? "") : "",
    });

    const keyword = urlParams.get("q") ?? "";
    setSearchText(keyword);
    setQ(keyword);

    try {
      const savedColumns = JSON.parse(window.localStorage.getItem(COLUMNS_KEY) ?? "null");
      if (Array.isArray(savedColumns)) setColumns(OPTIONAL_COLUMNS.filter((k) => savedColumns.includes(k)));
    } catch {
      // Penyimpanan peramban tidak bisa dibaca: pakai kolom bawaan.
    }

    setReady(true);
  }, []);

  // Pencarian dikirim sesudah orangnya berhenti mengetik, bukan setiap huruf.
  useEffect(() => {
    const id = setTimeout(() => setQ(searchText.trim()), 300);
    return () => clearTimeout(id);
  }, [searchText]);

  // Alamat halaman mengikuti saringan: muat ulang, markah, dan tautan yang
  // dibagikan menampilkan data yang sama dengan yang terlihat sekarang.
  useEffect(() => {
    if (!isReady) return;

    const urlParams = new URLSearchParams();
    if (filters.time) urlParams.set("time", filters.time);
    if (filters.time === "custom" && filters.from) urlParams.set("from", filters.from);
    if (filters.time === "custom" && filters.until) urlParams.set("to", filters.until);
    if (filters.levels.length) urlParams.set("level", filters.levels.join(","));
    if (filters.machine) urlParams.set("machine", filters.machine);
    if (filters.process) urlParams.set("process", filters.process);
    if (filters.host) urlParams.set("host", filters.host);
    if (filters.trigger) urlParams.set("trigger", filters.trigger);
    if (filters.jobId) urlParams.set("jobId", filters.jobId);
    if (filters.field) urlParams.set("field", filters.field);
    if (filters.field && filters.fieldValue) urlParams.set("fieldValue", filters.fieldValue);
    if (q) urlParams.set("q", q);

    const queryParams = urlParams.toString();
    window.history.replaceState(null, "", window.location.pathname + (queryParams ? `?${queryParams}` : ""));
  }, [isReady, filters, q]);

  const isCustom = filters.time === "custom";

  const parameter: LogFilters = {
    // Satu pekerjaan sudah cukup menyempitkan; foldernya folder pekerjaan itu.
    folderId: filters.jobId ? undefined : folder.id,
    jobId: filters.jobId,
    level: filters.levels,
    machine: filters.machine,
    process: filters.process,
    host: filters.host,
    trigger: filters.trigger,
    time: filters.time,
    from: isCustom ? filters.from : undefined,
    to: isCustom ? filters.until : undefined,
    q,
    field: filters.field,
    fieldValue: filters.fieldValue,
  };

  const log = useQuery({
    queryKey: ["logs", parameter],
    queryFn: () => OpenOrchestratorApi.logs({ ...parameter, limit: ROW_LIMIT }),
    enabled: isReady,
    // Hanya menyegarkan sendiri saat "ikuti" menyala. Tabel yang melompat ke
    // baris terbaru tiap tiga detik membuat orang yang sedang membaca satu
    // baris kehilangan tempatnya.
    refetchInterval: follow ? 3_000 : false,
    // Mengganti saringan tidak mengosongkan tabel lebih dulu.
    placeholderData: keepPreviousData,
    retry: retryUnlessFilterError,
  });

  // Pilihan Mesin, Proses, dan Host Identity: nilai yang ada di catatan
  // folder dan rentang waktu ini, dari server — bukan daftar tetap.
  const choices = useQuery({
    queryKey: ["logs-filters", parameter.folderId, parameter.jobId, parameter.time, parameter.from, parameter.to],
    queryFn: () =>
      OpenOrchestratorApi.logFilterOptions({
        folderId: parameter.folderId,
        jobId: parameter.jobId,
        time: parameter.time,
        from: parameter.from,
        to: parameter.to,
      }),
    enabled: isReady,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    retry: retryUnlessFilterError,
  });

  const job = useQuery({
    queryKey: ["job", filters.jobId],
    queryFn: () => OpenOrchestratorApi.job(filters.jobId),
    enabled: !!filters.jobId,
  });

  const activeCount =
    (filters.time ? 1 : 0) +
    (filters.levels.length ? 1 : 0) +
    (filters.machine ? 1 : 0) +
    (filters.process ? 1 : 0) +
    (filters.host ? 1 : 0) +
    (filters.trigger ? 1 : 0) +
    (filters.jobId ? 1 : 0) +
    (filters.field ? 1 : 0);
  const filtered = activeCount > 0 || !!q;

  function updateFilters(partial: Partial<Filters>) {
    setFilters((previous) => ({ ...previous, ...partial }));
  }

  function toggleColumn(newValue: string[]) {
    setColumns(newValue);
    try {
      window.localStorage.setItem(COLUMNS_KEY, JSON.stringify(newValue));
    } catch {
      // Tidak tersimpan: pilihan tetap berlaku sampai halaman ditutup.
    }
  }

  /** Semua kembali ke bawaan: saringan, pencarian, kolom, urutan, dan halaman tabel. */
  function reset() {
    setFilters(INITIAL_FILTERS);
    setSearchText("");
    setQ("");
    setColumns(OPTIONAL_COLUMNS);
    setReloadKey((n) => n + 1);
    try {
      window.localStorage.removeItem(COLUMNS_KEY);
    } catch {
      // Tidak apa-apa: kolom bawaan sudah dipasang.
    }
  }

  async function exportCsv() {
    setError("");
    setExporting(true);

    try {
      // Jam setempat, sama dengan waktu di tabel — bukan jam UTC dari toISOString.
      const d = new Date();
      const cap = `${d.getFullYear()}${padTwo(d.getMonth() + 1)}${padTwo(d.getDate())}-${padTwo(d.getHours())}${padTwo(d.getMinutes())}${padTwo(d.getSeconds())}`;
      await OpenOrchestratorApi.exportLogs(parameter, `catatan-${cap}.csv`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setExporting(false);
    }
  }

  // Tabel dipasang ulang saat saringan berubah: halamannya kembali ke yang
  // pertama — bukan tertinggal di halaman lima dari hasil yang kini hanya
  // punya satu halaman — dan urutan kolom kembali bawaan.
  const tableKey = JSON.stringify([filters, q, reloadKey]);

  const allColumns: (Column<LogLine> & { itemKey: string })[] = [
    {
      itemKey: "Waktu",
      title: "Waktu",
      cells: (l) => <span className="whitespace-nowrap tabular-nums text-muted">{dateTimeOf(l.loggedAt)}</span>,
      sortValue: (l) => l.id,
    },
    { itemKey: "Tingkat", title: "Tingkat", cells: (l) => <Badge value={l.level} />, sortValue: (l) => l.level },
    {
      itemKey: "Robot|satu",
      title: "Robot|satu",
      cells: (l) => <span className="text-muted">{l.robotName ?? "-"}</span>,
      sortValue: (l) => l.robotName,
    },
    {
      itemKey: "Mesin|satu",
      title: "Mesin|satu",
      cells: (l) => <span className="text-muted">{l.machineName ?? "-"}</span>,
      sortValue: (l) => l.machineName,
    },
    {
      itemKey: "Host Identity",
      title: "Host Identity",
      cells: (l) => <span className="whitespace-nowrap text-muted">{l.hostIdentity ?? "-"}</span>,
      sortValue: (l) => l.hostIdentity,
    },
    {
      itemKey: "Proses|satu",
      title: "Proses|satu",
      cells: (l) => <span className="text-muted">{l.processName ?? "-"}</span>,
      sortValue: (l) => l.processName,
    },
    {
      // Job Orchestrator, atau jalan lokal Open Assistant di PC attended (V14).
      itemKey: "Pemicu|jalan",
      title: "Pemicu|jalan",
      cells: (l) =>
        l.trigger === "manual" || l.trigger === "local-schedule" ? (
          <span className="whitespace-nowrap rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-warn">
            {t(getTriggerLabel(l.trigger))}
          </span>
        ) : (
          <span className="text-muted">{t(getTriggerLabel(l.trigger))}</span>
        ),
      sortValue: (l) => l.trigger,
    },
    {
      itemKey: "Pesan",
      title: "Pesan",
      cells: (l) => (
        <div>
          <span className="break-all">{tp(l.message)}</span>
          <LogFields fields={l.fields} onSelect={(field, fieldValue) => updateFilters({ field, fieldValue })} />
        </div>
      ),
    },
  ];

  const visibleColumns = allColumns.filter((k) => !OPTIONAL_COLUMNS.includes(k.itemKey) || columns.includes(k.itemKey));

  // Nilai yang sedang dipilih tetap ada di daftarnya walaupun tidak muncul di
  // rentang ini — supaya tetap terlihat dan bisa dilepas.
  const options = useMemo(() => {
    const withValue = (list: string[] | undefined, value: string) =>
      value && !(list ?? []).includes(value) ? [value, ...(list ?? [])] : (list ?? []);

    return {
      machine: withValue(choices.data?.machines, filters.machine),
      process: withValue(choices.data?.processes, filters.process),
      host: withValue(choices.data?.hostIdentities, filters.host),
    };
  }, [choices.data, filters.machine, filters.process, filters.host]);

  const hasNoValue = t("Belum ada nilai di catatan rentang ini.");

  return (
    <div>
      <Toolbar
        actions={
          <>
            <label className="flex items-center gap-2 text-sm text-muted">
              <input
                type="checkbox"
                checked={follow}
                onChange={(e) => setFollow(e.target.checked)}
                className="h-4 w-4 rounded border-line"
              />
              {t("Ikuti otomatis")}
            </label>
            <Button variant="ghost" onClick={() => log.refetch()} className="px-2.5">
              <span className="sr-only">{t("Muat ulang")}</span>
              <RotateCw size={16} aria-hidden="true" className={cn(log.isFetching && "animate-spin")} />
            </Button>
            <Button variant="primary" onClick={exportCsv} disabled={isExporting}>
              <Download size={16} className="mr-1.5" aria-hidden="true" />
              {isExporting ? t("Mengekspor...") : t("Ekspor")}
            </Button>
          </>
        }
      >
        <div className="relative w-full sm:w-64">
          <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder={t("Cari pesan...")}
            aria-label={t("Cari pesan...")}
            className={cn(inputClass, "pl-9")}
          />
        </div>

        <Popover
          label={t("Kolom")}
          width="w-56"
          buttonClass={(open) =>
            cn(
              "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-ink transition hover:bg-slate-100",
              open && "bg-slate-100",
            )
          }
          button={
            <>
              <Columns3 size={16} aria-hidden="true" />
              {t("Kolom")}
              <ChevronDown size={14} aria-hidden="true" className="text-muted" />
            </>
          }
        >
          {() => (
            <>
              <SwitchList
                choices={OPTIONAL_COLUMNS}
                selection={columns}
                listLabel={t("Kolom")}
                label={(k) => t(k)}
                onChange={toggleColumn}
              />
              <p className="mt-1 border-t border-line px-2.5 pb-1 pt-2 text-xs text-muted">
                {t("Waktu dan Pesan selalu tampil.")}
              </p>
            </>
          )}
        </Popover>

        <span className="hidden h-6 w-px bg-line sm:block" aria-hidden="true" />

        <button
          type="button"
          onClick={() => setAreFiltersShown(!areFiltersShown)}
          aria-expanded={areFiltersShown}
          className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-ink transition hover:bg-slate-100"
        >
          <ListFilter size={16} aria-hidden="true" />
          {t("Saringan")}
          {activeCount ? (
            <span className="rounded-full bg-brand px-1.5 text-[11px] font-semibold leading-5 text-white">{activeCount}</span>
          ) : null}
          {areFiltersShown ? (
            <ChevronUp size={14} aria-hidden="true" className="text-muted" />
          ) : (
            <ChevronDown size={14} aria-hidden="true" className="text-muted" />
          )}
        </button>

        <span className="hidden h-6 w-px bg-line sm:block" aria-hidden="true" />

        <button
          type="button"
          onClick={reset}
          className="rounded-lg px-2 py-2 text-sm font-medium text-brand transition hover:underline hover:underline-offset-2"
        >
          {t("Kembalikan ke bawaan")}
        </button>
      </Toolbar>

      {areFiltersShown ? (
        <div role="group" aria-label={t("Saringan")} className="-mt-1 mb-4 flex flex-wrap items-center gap-2">
          <FilterPill label={t("Waktu")} value={getTimeLabel(filters, t)} active={!!filters.time} width="w-80">
            {(close) => (
              <TimePanel
                filters={filters}
                onSelect={(time, from, until) => {
                  updateFilters({ time, from, until });
                  close();
                }}
              />
            )}
          </FilterPill>

          <FilterPill
            label={t("Tingkat")}
            value={filters.levels.length ? filters.levels.join(", ") : t("Semua")}
            active={filters.levels.length > 0}
            width="w-56"
          >
            {() => (
              <CheckboxList
                choices={LEVELS}
                selection={filters.levels}
                allLabel={t("Semua")}
                onChange={(levels) => updateFilters({ levels })}
                renderMark={(x) => <span aria-hidden="true" className={cn("h-2 w-2 rounded-full", LEVEL_COLORS[x] ?? "bg-slate-400")} />}
              />
            )}
          </FilterPill>

          <FilterPill label={t("Mesin|satu")} value={filters.machine || t("Semua")} active={!!filters.machine}>
            {(close) => (
              <OptionList
                choices={options.machine}
                value={filters.machine}
                allLabel={t("Semua")}
                empty={hasNoValue}
                onSelect={(machine) => {
                  updateFilters({ machine });
                  close();
                }}
              />
            )}
          </FilterPill>

          <FilterPill label={t("Proses|satu")} value={filters.process || t("Semua")} active={!!filters.process}>
            {(close) => (
              <OptionList
                choices={options.process}
                value={filters.process}
                allLabel={t("Semua")}
                empty={hasNoValue}
                onSelect={(process) => {
                  updateFilters({ process });
                  close();
                }}
              />
            )}
          </FilterPill>

          <FilterPill label={t("Host Identity")} value={filters.host || t("Semua")} active={!!filters.host}>
            {(close) => (
              <OptionList
                choices={options.host}
                value={filters.host}
                allLabel={t("Semua")}
                empty={hasNoValue}
                onSelect={(host) => {
                  updateFilters({ host });
                  close();
                }}
              />
            )}
          </FilterPill>

          <FilterPill
            label={t("Pemicu|jalan")}
            value={filters.trigger ? t(getTriggerLabel(filters.trigger)) : t("Semua")}
            active={!!filters.trigger}
          >
            {(close) => (
              <OptionList
                choices={RUN_TRIGGERS}
                value={filters.trigger}
                allLabel={t("Semua")}
                label={(x) => t(getTriggerLabel(x))}
                onSelect={(trigger) => {
                  updateFilters({ trigger: trigger as RunTrigger | "" });
                  close();
                }}
              />
            )}
          </FilterPill>

          <FilterPill
            label={t("Field log")}
            value={filters.field ? (filters.fieldValue ? `${filters.field} = ${filters.fieldValue}` : filters.field) : t("Semua")}
            active={!!filters.field}
            width="w-72"
          >
            {(close) => (
              <FieldFilterPanel
                filters={filters}
                onSelect={(field, fieldValue) => {
                  updateFilters({ field, fieldValue });
                  close();
                }}
              />
            )}
          </FilterPill>

          {filters.jobId ? (
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-brandLine bg-brandSoft py-1.5 pl-3 pr-1.5 text-sm text-ink">
              <span className="font-semibold">{t("Pekerjaan|satu")}:</span>
              <span className="font-medium text-brand">{job.data?.processName ?? "…"}</span>
              <code className="text-xs text-muted">{filters.jobId.slice(0, 8)}</code>
              <button
                type="button"
                onClick={() => updateFilters({ jobId: "" })}
                aria-label={t("Hapus saringan pekerjaan")}
                title={t("Hapus saringan pekerjaan")}
                className="rounded p-0.5 text-muted transition hover:bg-slate-100 hover:text-ink"
              >
                <X size={14} />
              </button>
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Galat saringan dari server — mis. rentang khusus dari alamat yang
          tidak bisa dibaca — tampil di sini, bukan sebagai tabel kosong. */}
      <ErrorNotice message={error || (log.error ? errorText(log.error) : "")} className="mb-4" />

      <Card className={cn("transition-opacity", log.isPlaceholderData && "opacity-60")}>
        <DataTable
          key={tableKey}
          data={log.data ?? []}
          itemKey={(l) => String(l.id)}
          pageSize={50}
          empty={
            log.isLoading || !isReady
              ? "Memuat..."
              : filtered
                ? "Tidak ada catatan yang cocok dengan saringan."
                : "Belum ada catatan di folder ini."
          }
          emptyAction={
            filtered && !log.isLoading ? <Button onClick={reset}>{t("Reset saringan")}</Button> : undefined
          }
          columns={visibleColumns}
        />
      </Card>

      <p className="mt-3 text-xs text-muted">
        {t("Paling banyak {0} baris terbaru yang cocok dengan saringan. Ekspor mengunduh sampai 50.000 baris dengan saringan yang sama.", ROW_LIMIT)}
      </p>
    </div>
  );
}
