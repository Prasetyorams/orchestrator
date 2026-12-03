"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { getDateLocale } from "@/lib/language";
import { cn } from "@/lib/utils";
import type { Period } from "@/types/api";

/**
 * Rentang yang bisa dipilih di setiap donat. Semuanya rentang KALENDER, sama
 * dengan yang dihitung server: "Mingguan" berarti minggu ini sejak Senin,
 * "Bulanan" bulan ini sejak tanggal 1 — bukan tujuh atau tiga puluh hari
 * terakhir.
 */
const PERIODS: { code: Period; label: string }[] = [
  { code: "today", label: "Harian" },
  { code: "week", label: "Mingguan" },
  { code: "month", label: "Bulanan" },
  { code: "year", label: "Tahunan" },
];

/** Awalan kunci penyimpanan pilihan periode; setiap donat menambahkan namanya. */
const PERIOD_KEY = "openorchestrator.dasbor.periode";

// ---------------------------------------------------------------------
// Pilihan periode
// ---------------------------------------------------------------------

/**
 * Rentang yang dipilih untuk SATU donat, diingat per peramban.
 *
 * Dibaca SESUDAH dipasang, alasannya sama dengan pilihan bahasa di
 * I18nProvider: di server tidak ada localStorage, dan membacanya saat render
 * pertama membuat isi dari server dan dari peramban tidak sama.
 */
export function usePeriod(metric: string): [Period, (p: Period) => void] {
  const itemKey = `${PERIOD_KEY}.${metric}`;
  const [period, setPeriodState] = useState<Period>("today");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(itemKey);
      if (PERIODS.some((p) => p.code === saved)) setPeriodState(saved as Period);
    } catch {
      /* tanpa penyimpanan: mulai dari hari ini */
    }
  }, [itemKey]);

  function setPeriod(p: Period) {
    setPeriodState(p);
    try {
      window.localStorage.setItem(itemKey, p);
    } catch {
      /* diabaikan */
    }
  }

  return [period, setPeriod];
}

/**
 * Pilihan rentang untuk satu kartu.
 *
 * <select> biasa, bukan menu buatan sendiri: papan ketik, pembaca layar, dan
 * layar sentuh sudah diurus peramban, dan pilihannya hanya empat.
 */
export function PeriodSelect({
  value,
  onChange,
  periodLabel,
}: {
  value: Period;
  onChange: (p: Period) => void;
  /** Nama kartunya, untuk pembaca layar: "Rentang waktu: Jobs History". */
  periodLabel: string;
}) {
  const { t } = useT();

  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value as Period)}
      aria-label={t("Rentang waktu: {0}", periodLabel)}
      className={cn(
        "shrink-0 cursor-pointer rounded-md border border-line bg-card py-1 pl-2 pr-1 text-xs text-ink",
        "outline-none transition hover:border-slate-300 focus:border-brand focus:ring-2 focus:ring-brand/20",
      )}
    >
      {PERIODS.map((p) => (
        <option key={p.code} value={p.code}>
          {t(p.label)}
        </option>
      ))}
    </select>
  );
}

/**
 * Keterangan rentang: "Hari ini", atau sejak kapan periodenya dimulai. Itu
 * menjawab "mingguan itu tujuh hari terakhir, atau sejak Senin?" tanpa orang
 * perlu bertanya.
 */
export function describeRange(code: Period, initial: string, t: ReturnType<typeof useT>["t"]): string {
  if (code === "today") return t("Hari ini");

  const dateFormat: Intl.DateTimeFormatOptions =
    code === "week"
      ? { weekday: "short", day: "numeric", month: "short" }
      : code === "month"
        ? { day: "numeric", month: "short" }
        : { day: "numeric", month: "short", year: "numeric" };

  // "YYYY-MM-DD" dari server adalah tanggal SETEMPAT server; sengaja tanpa
  // zona, karena yang dibutuhkan hanya nama hari dan bulannya.
  return t("Sejak {0}", new Date(`${initial}T00:00:00`).toLocaleDateString(getDateLocale(), dateFormat));
}
