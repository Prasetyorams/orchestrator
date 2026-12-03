"use client";

import { CircleCheck, CircleStop, CircleX, Clock, Hand, Play } from "lucide-react";
import { DonutChart, type Slice } from "@/components/ui/DonutChart";
import { Card, CardHeader } from "@/components/ui/primitives";
import { describeRange, PeriodSelect } from "@/features/home/homePeriod";
import { useT } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";
import type { Dashboard, Period } from "@/types/api";

/**
 * Keadaan pekerjaan di donat, dalam URUTAN CINCINNYA.
 *
 * Urutan ini bukan urutan logis (aktif lalu selesai): urutan itu menaruh
 * Berhasil tepat di sebelah Gagal, hijau di sebelah merah, dan keduanya
 * nyaris sama bagi pembaca buta warna merah-hijau. Urutan di bawah dipilih
 * dengan validator palet: setiap pasangan yang bersebelahan — termasuk
 * sambungan akhir ke awal — terpisah ΔE ≥ 10,7 di bawah simulasi protan dan
 * deutan, dan ≥ 15,7 untuk penglihatan normal.
 *
 * Warnanya warna STATUS (baik, peringatan, serius, kritis), karena keadaan
 * pekerjaan memang berarti baik atau buruk; setiap irisan selalu berlabel.
 *
 * Tema gelap: warna status tidak berganti (paletnya memang dibuat untuk
 * kedua permukaan); hanya biru Berjalan yang memakai langkah gelapnya. Diuji
 * ulang di atas kartu gelap #171c23 — ΔE ≥ 10,7 buta warna, ≥ 15,7 normal,
 * semua ≥ 3:1 terhadap kartunya.
 */
const STATES = [
  { itemKey: "RUNNING", label: "Berjalan", color: "#2a78d6", darkColor: "#3987e5", icon: Play },
  { itemKey: "STOPPING", label: "Menghentikan", color: "#ec835a", icon: Hand },
  { itemKey: "FAULTED", label: "Gagal", color: "#d03b3b", icon: CircleX },
  { itemKey: "PENDING", label: "Menunggu", color: "#fab219", icon: Clock },
  { itemKey: "SUCCESSFUL", label: "Berhasil", color: "#0ca30c", icon: CircleCheck },
  { itemKey: "STOPPED", label: "Dihentikan", color: "#898781", icon: CircleStop },
] as const;

/**
 * Warna irisan per proses: lima slot pertama palet kategori, dalam urutan
 * tetap, dan abu-abu terang untuk "lainnya". Diperiksa dengan validator:
 * setiap pasangan bersebelahan di cincin ΔE ≥ 9,1 (buta warna) dan ≥ 15,5
 * (normal), untuk dua sampai enam irisan.
 *
 * Tema gelap memakai langkah gelap kelima slot yang sama — bukan palet lain —
 * dan diuji ulang di atas kartu gelap: ΔE ≥ 8,4 buta warna, ≥ 15,4 normal,
 * semua ≥ 3:1, untuk dua sampai enam irisan termasuk "lainnya". Abu-abu
 * "lainnya" sama di kedua tema: yang lebih gelap terlalu mirip magenta dan
 * hijau bagi pembaca buta warna.
 */
const PROCESS_COLORS = {
  light: ["#2a78d6", "#eb6834", "#1baf7a", "#eda100", "#e87ba4"],
  dark: ["#3987e5", "#d95926", "#199e70", "#c98500", "#d55181"],
};

const OTHERS_COLOR = "#c3c2b7";

// ---------------------------------------------------------------------
// Donat
// ---------------------------------------------------------------------

/**
 * Pekerjaan per keadaan: yang masih berjalan, menunggu, atau sedang dihentikan
 * — tanpa rentang, karena belum punya akhir — ditambah yang selesai di dalam
 * periodenya.
 */
export function JobsCard({
  data,
  period,
  onPeriodChange,
}: {
  data: Dashboard;
  period: Period;
  onPeriodChange: (p: Period) => void;
}) {
  const { t } = useT();
  const { dark } = useTheme();
  const figures = data.periods[period];

  const value: Record<(typeof STATES)[number]["itemKey"], number> = {
    RUNNING: data.jobs.running,
    STOPPING: data.jobs.stopping ?? 0,
    FAULTED: figures.faulted,
    PENDING: data.jobs.pending,
    SUCCESSFUL: figures.successful,
    STOPPED: figures.stopped ?? 0,
  };

  const slices: Slice[] = STATES.map((k) => ({
    itemKey: k.itemKey,
    label: t(k.label),
    value: value[k.itemKey],
    color: (dark && "darkColor" in k ? k.darkColor : undefined) ?? k.color,
    icon: k.icon,
  }));

  const total = slices.reduce((s, x) => s + x.value, 0);
  const isDone = figures.successful + figures.faulted;

  return (
    <Card>
      <CardHeader
        title={t("Jobs Pekerjaan")}
        subtitle={t("Pekerjaan per keadaan · {0}", describeRange(period, figures.start, t))}
        action={<PeriodSelect value={period} onChange={onPeriodChange} periodLabel={t("Jobs Pekerjaan")} />}
      />
      <div className="px-5 pb-5 pt-3">
        <DonutChart
          slices={slices}
          middle={total}
          centerCaption={t("pekerjaan")}
          title={t("Jobs Pekerjaan")}
          empty={t("Belum ada pekerjaan pada rentang ini.")}
        />

        <p className="mt-3 border-t border-line pt-3 text-sm text-muted">
          {isDone > 0
            ? t("Tingkat keberhasilan {0}% dari {1} pekerjaan yang selesai.", figures.successRate, isDone)
            : t("Belum ada pekerjaan yang selesai pada rentang ini.")}
        </p>
      </div>
    </Card>
  );
}

/**
 * Pekerjaan per proses. Warnanya mengikuti PROSESNYA — urutan irisannya sama
 * di keempat periode (lihat DashboardService.prosesTerpilih) — jadi berganti
 * dari Harian ke Tahunan tidak mewarnai ulang proses yang sama.
 */
export function ProcessDonut({ data, period }: { data: Dashboard; period: Period }) {
  const { t } = useT();
  const { dark } = useTheme();
  const list = data.processBreakdown?.[period] ?? [];
  const color = dark ? PROCESS_COLORS.dark : PROCESS_COLORS.light;

  const slices: Slice[] = list.map((p, i) => ({
    itemKey: p.other ? "__lainnya" : (p.name ?? String(i)),
    label: p.other ? t("Lainnya ({0} proses)", p.processes ?? 0) : (p.name ?? "-"),
    value: p.count,
    color: p.other ? OTHERS_COLOR : color[i % color.length],
  }));

  const total = slices.reduce((s, x) => s + x.value, 0);

  return (
    <DonutChart
      slices={slices}
      middle={total}
      centerCaption={t("pekerjaan")}
      title={t("Jobs History")}
      empty={t("Belum ada pekerjaan pada rentang ini.")}
    />
  );
}
