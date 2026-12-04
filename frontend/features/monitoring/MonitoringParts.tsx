"use client";

import type { ReactNode } from "react";
import { Toolbar } from "@/components/layout/PageLayout";
import { LineChart, type Series } from "@/components/ui/LineChart";
import { Card, CardHeader } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { getDateLocale } from "@/lib/language";
import { useTheme } from "@/lib/theme";
import type { JobStateCounts, MonitoringInterval, Timeline } from "@/types/api";

/** Bahan bersama halaman Pemantauan: saringan, petak keadaan, dan grafik. */

/** Warna status yang sama dengan donat Beranda; selalu bersama label. */
export const STATUS_COLORS = {
  blue: "#2a78d6",
  orange: "#ec835a",
  red: "#d03b3b",
  yellow: "#fab219",
  green: "#0ca30c",
  violet: "#9085e9",
  gray: "#898781",
  lightGray: "#c3c2b7",
};

const INTERVALS: { code: MonitoringInterval; label: string }[] = [
  { code: "1h", label: "1 jam terakhir" },
  { code: "1d", label: "1 hari terakhir" },
  { code: "7d", label: "7 hari terakhir" },
  { code: "30d", label: "30 hari terakhir" },
];

// ---------------------------------------------------------------------
// Saringan
// ---------------------------------------------------------------------

export function MonitoringFilters({
  subfolders,
  onSubfoldersChange,
  interval,
  onIntervalChange,
}: {
  subfolders: boolean;
  onSubfoldersChange: (value: boolean) => void;
  /** Tanpa ini pilihan rentang tidak ditampilkan. */
  interval?: MonitoringInterval;
  onIntervalChange?: (value: MonitoringInterval) => void;
}) {
  const { t } = useT();

  return (
    <Toolbar>
      <label className="flex items-center gap-2 text-sm text-ink">
        <input
          type="checkbox"
          checked={subfolders}
          onChange={(e) => onSubfoldersChange(e.target.checked)}
          className="h-4 w-4 rounded border-line"
        />
        {t("Sertakan subfolder")}
      </label>

      {interval && onIntervalChange ? (
        <label className="flex items-center gap-2 text-sm text-muted">
          {t("Rentang")}
          <select
            value={interval}
            onChange={(e) => onIntervalChange(e.target.value as MonitoringInterval)}
            className="cursor-pointer rounded-md border border-line bg-card py-1.5 pl-2 pr-1 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20"
          >
            {INTERVALS.map((x) => (
              <option key={x.code} value={x.code}>
                {t(x.label)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </Toolbar>
  );
}

// ---------------------------------------------------------------------
// Petak keadaan
// ---------------------------------------------------------------------

export type StatusStyle = {
  status: string;
  /** Belum diterjemahkan. */
  label: string;
  color: string;
};

export type Block = {
  itemKey: string;
  title: string;
  /** Keterangan kecil di bawah namanya, mis. foldernya. */
  detail?: string;
  status: string;
};

/**
 * Satu petak berwarna per proses, antrean, atau runtime, dengan keterangan
 * berangka. Keadaannya juga tertulis di petaknya: warna tidak pernah menjadi
 * satu-satunya penanda.
 */
export function StatusBlocks({
  blocks,
  styles,
  empty,
  isGrouped = false,
}: {
  blocks: Block[];
  styles: StatusStyle[];
  empty: string;
  /** Kumpulkan petak yang namanya sama di bawah satu judul. */
  isGrouped?: boolean;
}) {
  const { t } = useT();
  const groups = isGrouped ? [...new Set(blocks.map((b) => b.title))] : [""];

  return (
    <div className="p-5">
      {blocks.length === 0 ? (
        <p className="py-8 text-center text-sm text-muted">{empty}</p>
      ) : (
        <div className="max-h-80 space-y-4 overflow-y-auto">
          {groups.map((group) => (
            <div key={group}>
              {isGrouped ? <h3 className="mb-1.5 truncate text-sm font-medium text-ink">{group}</h3> : null}
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))] gap-2">
                {blocks
                  .filter((b) => !isGrouped || b.title === group)
                  .map((b) => {
                    const style = styles.find((s) => s.status === b.status) ?? styles[0];

                    return (
                      <li key={b.itemKey} title={`${b.title} · ${t(style.label)}`} className="overflow-hidden rounded-md border border-line">
                        <div className="h-6" style={{ background: style.color }} />
                        <div className="px-2.5 py-2">
                          {isGrouped ? null : <p className="truncate text-sm font-medium text-ink">{b.title}</p>}
                          <p className="truncate text-xs text-muted">{b.detail ? `${t(style.label)} · ${b.detail}` : t(style.label)}</p>
                        </div>
                      </li>
                    );
                  })}
              </ul>
            </div>
          ))}
        </div>
      )}

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 border-t border-line pt-3 text-xs text-muted">
        {styles.map((s) => (
          <li key={s.status} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: s.color }} aria-hidden="true" />
            {t(s.label)}
            <span className="font-medium tabular-nums text-ink">{blocks.filter((b) => b.status === s.status).length}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------
// Angka
// ---------------------------------------------------------------------

export function StatTiles({ items }: { items: { label: string; value: number; color: string }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 p-5 sm:grid-cols-3">
      {items.map((x) => (
        <div key={x.label} className="rounded-md border border-line px-3 py-3">
          <dt className="flex items-center gap-1.5 text-xs text-muted">
            <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: x.color }} aria-hidden="true" />
            <span className="truncate">{x.label}</span>
          </dt>
          <dd className="mt-1 text-2xl font-semibold tabular-nums text-ink">{x.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Pekerjaan yang belum selesai, per keadaan — sama di Ikhtisar dan Proses. */
export function JobStateTiles({ counts }: { counts: JobStateCounts }) {
  const { t } = useT();

  return (
    <StatTiles
      items={[
        { label: t("Berjalan"), value: counts.running, color: STATUS_COLORS.blue },
        { label: t("Menunggu"), value: counts.pending, color: STATUS_COLORS.yellow },
        { label: t("Menghentikan"), value: counts.stopping, color: STATUS_COLORS.orange },
        { label: t("Dimatikan paksa"), value: counts.terminating, color: STATUS_COLORS.red },
        { label: t("Dijeda"), value: counts.suspended, color: STATUS_COLORS.violet },
        { label: t("Dilanjutkan"), value: counts.resumed, color: STATUS_COLORS.green },
      ]}
    />
  );
}

// ---------------------------------------------------------------------
// Grafik
// ---------------------------------------------------------------------

const JOB_SERIES = [
  { itemKey: "successful", label: "Berhasil", color: STATUS_COLORS.green },
  { itemKey: "faulted", label: "Gagal", color: STATUS_COLORS.red, dash: "7 4" },
  { itemKey: "stopped", label: "Dihentikan", color: STATUS_COLORS.gray, dash: "2 4" },
];

const TRANSACTION_SERIES = [
  { itemKey: "successful", label: "Berhasil", color: STATUS_COLORS.green },
  { itemKey: "failed", label: "Gagal", color: STATUS_COLORS.red, dash: "7 4" },
  { itemKey: "abandoned", label: "Ditinggalkan", color: STATUS_COLORS.gray, dash: "2 4" },
];

/** "18.00" untuk titik per jam; tanggalnya ikut kalau rentangnya lebih dari sehari. */
function formatPoint(iso: string, timeline: Timeline) {
  const start = new Date(iso);
  const spanHours = (new Date(timeline.until).getTime() - new Date(timeline.from).getTime()) / 3_600_000;
  const stepHours = spanHours / timeline.points.length;

  return start.toLocaleString(getDateLocale(), {
    ...(spanHours > 24 ? { day: "numeric", month: "short" } : {}),
    ...(stepHours < 24 ? { hour: "2-digit", minute: "2-digit", hour12: false } : {}),
  });
}

export function TimelineChart({ timeline, kind, title, empty }: { timeline: Timeline; kind: "jobs" | "transactions"; title: string; empty: string }) {
  const { t } = useT();
  const series: Series[] = (kind === "jobs" ? JOB_SERIES : TRANSACTION_SERIES).map((s) => ({ ...s, label: t(s.label) }));

  return (
    <div className="px-5 pb-4 pt-4">
      <LineChart
        title={title}
        series={series}
        points={timeline.points.map(({ start, ...values }) => ({ label: formatPoint(start, timeline), values: values as Record<string, number> }))}
        empty={empty}
      />
    </div>
  );
}

/** Batang mendatar, satu deret: yang paling lama di atas. */
export function DurationBars({ rows, empty }: { rows: { itemKey: string; label: string; seconds: number }[]; empty: string }) {
  const { t } = useT();
  const { dark } = useTheme();
  const max = Math.max(1, ...rows.map((r) => r.seconds));

  if (rows.length === 0) return <p className="px-5 py-12 text-center text-sm text-muted">{empty}</p>;

  return (
    <ul className="space-y-2.5 p-5">
      {rows.map((r) => (
        <li key={r.itemKey} title={`${r.label}: ${formatDuration(r.seconds, t)}`} className="grid grid-cols-[minmax(0,11rem)_1fr_5.5rem] items-center gap-3 text-sm">
          <span className="truncate text-ink">{r.label}</span>
          <span className="h-4 rounded-r" style={{ width: `${Math.max(1, (r.seconds / max) * 100)}%`, background: dark ? "#3987e5" : STATUS_COLORS.blue }} />
          <span className="text-right text-xs tabular-nums text-muted">{formatDuration(r.seconds, t)}</span>
        </li>
      ))}
    </ul>
  );
}

export function formatDuration(seconds: number, t: ReturnType<typeof useT>["t"]) {
  if (seconds < 60) return t("{0} dtk", Math.round(seconds));
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t("{0} mnt", minutes);
  return t("{0} j {1} mnt", Math.floor(minutes / 60), minutes % 60);
}

// ---------------------------------------------------------------------

export function Section({ title, subtitle, action, children }: { title: string; subtitle?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <Card className="min-w-0">
      <CardHeader title={title} subtitle={subtitle} action={action} />
      {children}
    </Card>
  );
}
