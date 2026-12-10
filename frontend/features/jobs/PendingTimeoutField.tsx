"use client";

import { inputClass } from "@/components/ui/Dialog";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * "Schedule ending of job execution" (V40): berapa lama job boleh MENUNGGU
 * (PENDING) robot. Lewat dari itu job tidak diambil lagi dan ditandai gagal
 * dengan kode PendingTimeout. Job yang sudah diambil robot tidak terpengaruh.
 *
 * Bawaan: tanpa batas waktu — job menunggu sampai ada robot, seperti sebelumnya.
 * Dipakai Start Job dan pemicu waktu (selang dan cron).
 */

/** Sama dengan PendingTimeouts.MAX_MINUTES di backend (30 hari). */
export const MAX_PENDING_TIMEOUT_MINUTES = 43_200;

export type PendingTimeoutValue = { enabled: boolean; days: string; hours: string; minutes: string };

/** Nilai awal dari yang tersimpan; null = tanpa batas waktu (isian awal 1 jam bila dinyalakan). */
export function pendingTimeoutFromMinutes(total: number | null | undefined): PendingTimeoutValue {
  if (!total) return { enabled: false, days: "0", hours: "1", minutes: "0" };
  return {
    enabled: true,
    days: String(Math.floor(total / 1440)),
    hours: String(Math.floor((total % 1440) / 60)),
    minutes: String(total % 60),
  };
}

/**
 * Menit yang dikirim (null = tanpa batas waktu) atau teks galat yang belum
 * diterjemahkan. Diperiksa di sini juga, bukan hanya di server, supaya isian
 * yang salah ketahuan sebelum laci/dialognya dikirim.
 */
export function pendingTimeoutMinutes(value: PendingTimeoutValue): { minutes: number | null; error: string } {
  if (!value.enabled) return { minutes: null, error: "" };

  const parts = [value.days, value.hours, value.minutes].map((p) => p.trim() || "0");
  if (parts.some((p) => !/^\d+$/.test(p))) {
    return { minutes: null, error: "Isi hari, jam, dan menit dengan bilangan bulat." };
  }

  const [days, hours, minutes] = parts.map(Number);
  const total = days * 1440 + hours * 60 + minutes;
  if (total < 1) return { minutes: null, error: "Batas waktu menunggu paling sedikit 1 menit." };
  if (total > MAX_PENDING_TIMEOUT_MINUTES) return { minutes: null, error: "Batas waktu menunggu paling lama 30 hari." };
  return { minutes: total, error: "" };
}

export function PendingTimeoutField({
  id,
  value,
  onChange,
  showError,
}: {
  id: string;
  value: PendingTimeoutValue;
  onChange: (value: PendingTimeoutValue) => void;
  /** Galat ditampilkan sesudah pengguna mencoba mengirim. */
  showError?: boolean;
}) {
  const { t } = useT();
  const { error } = pendingTimeoutMinutes(value);
  const invalid = !!showError && !!error;

  const unit = (field: "days" | "hours" | "minutes", label: string, max: number) => (
    <label className="flex items-center gap-1.5 text-sm text-muted">
      <input
        id={`${id}-${field}`}
        type="number"
        inputMode="numeric"
        min={0}
        max={max}
        step={1}
        value={value[field]}
        disabled={!value.enabled}
        onChange={(e) => onChange({ ...value, [field]: e.target.value })}
        // Pecahan dan tanda minus tidak pernah menghasilkan menit yang sah.
        onKeyDown={(e) => {
          if ([".", ",", "-", "+", "e", "E"].includes(e.key)) e.preventDefault();
        }}
        aria-invalid={invalid || undefined}
        aria-describedby={`${id}-hint`}
        className={cn(inputClass, "w-20", invalid && "border-danger")}
      />
      {label}
    </label>
  );

  return (
    <div className="mb-4">
      <label className="flex items-start gap-2 text-sm text-ink">
        <input
          id={id}
          type="checkbox"
          checked={value.enabled}
          onChange={(e) => onChange({ ...value, enabled: e.target.checked })}
          className="mt-0.5"
        />
        <span className="font-medium">{t("Hentikan job yang masih menunggu (pending) sesudah")}</span>
      </label>

      <div className={cn("mt-2 flex flex-wrap items-center gap-3 pl-6", !value.enabled && "opacity-60")}>
        {unit("days", t("hari"), 30)}
        {unit("hours", t("jam"), 23)}
        {unit("minutes", t("menit"), 59)}
      </div>

      <p id={`${id}-hint`} className={cn("mt-1 pl-6 text-xs", invalid ? "text-danger" : "text-muted")}>
        {invalid
          ? t(error)
          : value.enabled
            ? t("Dihitung sejak job dibuat. Job yang belum diambil robot sampai batas ini dihentikan dan dicatat gagal (PendingTimeout). Job yang sudah berjalan tidak terpengaruh.")
            : t("Tanpa batas waktu: job menunggu sampai ada robot yang tersedia.")}
      </p>
    </div>
  );
}
