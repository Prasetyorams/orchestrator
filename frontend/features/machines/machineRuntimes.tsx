"use client";

import { inputClass } from "@/components/ui/Dialog";
import { RUNTIME_TYPES } from "@/constants/api";
import { useT } from "@/lib/i18n";
import type { Machine } from "@/types/api";

/** Slot yang benar-benar berlaku: Windows 10/11 hanya mengizinkan satu sesi interaktif. */
function effectiveSlots(m: Machine): number {
  const slot = m.slots ?? 1;
  return m.maxInteractiveSessions && m.maxInteractiveSessions > 0 ? Math.min(slot, m.maxInteractiveSessions) : slot;
}

/** "Production 2 · Testing 1", dan job Robot Agent yang sedang berjalan dari slot yang berlaku. */
export function RuntimeSummary({ machine: m }: { machine: Machine }) {
  const { t } = useT();
  const list = Object.entries(m.runtimes ?? {});

  if (list.length === 0) return <span className="text-danger">{t("Tanpa runtime")}</span>;

  return (
    <span className="flex flex-col">
      <span>{list.map(([type, n]) => `${t(type)} ${n}`).join(" · ")}</span>
      <span className="text-[11px] tabular-nums text-muted" title={t("Job Robot Agent berjalan / slot yang berlaku")}>
        {t("{0} dari {1} slot terpakai", m.activeJobs ?? 0, effectiveSlots(m))}
      </span>
      {m.agentMaxBackgroundJobs != null ? (
        <span className="text-[11px] tabular-nums text-muted" title={t("Job background berjalan / batas yang berlaku")}>
          {t("{0} dari {1} job background", m.activeBackgroundJobs ?? 0, Math.min(m.maxBackgroundJobs ?? 8, m.agentMaxBackgroundJobs))}
        </span>
      ) : null}
    </span>
  );
}

/**
 * Jumlah runtime per tipe. Jumlahnya adalah slot mesin: job tipe itu yang
 * boleh berjalan bersamaan di sana.
 */
export function RuntimeInputs({ value, onChange }: { value: Record<string, string>; onChange: (n: Record<string, string>) => void }) {
  const { t } = useT();

  return (
    <fieldset className="mb-3">
      <legend className="mb-1 text-xs font-medium text-muted">{t("Runtime")}</legend>
      <div className="grid grid-cols-3 gap-3">
        {RUNTIME_TYPES.map((type) => (
          <label key={type} className="block">
            <span className="mb-1 block text-xs text-muted">{t(type)}</span>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={50}
              step={1}
              value={value[type] ?? "0"}
              onChange={(e) => onChange({ ...value, [type]: e.target.value })}
              className={inputClass}
            />
          </label>
        ))}
      </div>
      <span className="mt-1 block text-xs text-muted">
        {t("Berapa job tiap tipe yang boleh berjalan bersamaan di mesin ini. Start Job hanya menawarkan tipe yang dimiliki mesin di folder itu. Windows 10/11 hanya mengizinkan satu sesi; lebih dari satu butuh Windows Server dengan RDS.")}
      </span>
    </fieldset>
  );
}

/** Isian runtime → yang dikirim ke server; null kalau ada yang bukan bilangan bulat 0–50. */
export function parseRuntimeInputs(value: Record<string, string>): Record<string, number> | null {
  const result: Record<string, number> = {};

  for (const type of RUNTIME_TYPES) {
    const text = (value[type] ?? "0").trim() || "0";
    if (!/^\d+$/.test(text) || Number(text) > 50) return null;
    result[type] = Number(text);
  }

  return result;
}

/** Mesin baru: satu runtime Production, sama dengan bawaan server. */
export function initialForm(m?: Machine): Record<string, string> {
  return Object.fromEntries(
    RUNTIME_TYPES.map((type) => [type, String(m ? (m.runtimes?.[type] ?? 0) : type === "Production" ? 1 : 0)]),
  );
}
