"use client";

import type { ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Warna titik tiap tingkat; sama dengan warna lencananya di tabel. */
export const LEVEL_COLORS: Record<string, string> = {
  INFO: "bg-info",
  WARN: "bg-warn",
  WARNING: "bg-warn",
  ERROR: "bg-danger",
  FATAL: "bg-red-800",
};

/**
 * Penyaring tingkat: satu tombol per tingkat, dan boleh memilih LEBIH DARI
 * SATU — WARN dan ERROR sekaligus adalah pertanyaan yang paling sering
 * diajukan orang yang sedang mencari masalah.
 *
 * Tidak memilih apa pun berarti SEMUA tingkat. Memilih semuanya satu per
 * satu juga dikembalikan ke keadaan itu, supaya tombol "Semua" tidak tampak
 * mati padahal yang terlihat memang semuanya.
 */
export function LevelSelect({
  choices,
  selection,
  onChange,
}: {
  choices: string[];
  selection: string[];
  onChange: (selection: string[]) => void;
}) {
  const { t } = useT();

  function toggle(x: string) {
    const newValue = selection.includes(x) ? selection.filter((y) => y !== x) : [...selection, x];

    // Urutannya selalu urutan pilihan, bukan urutan klik: kunci kueri yang
    // sama untuk pilihan yang sama berarti cache-nya terpakai ulang.
    const sortValue = choices.filter((y) => newValue.includes(y));

    onChange(sortValue.length === choices.length ? [] : sortValue);
  }

  return (
    <div role="group" aria-label={t("Tingkat")} className="flex flex-wrap items-center gap-1">
      <Chip active={selection.length === 0} onClick={() => onChange([])}>
        {t("Semua tingkat")}
      </Chip>

      {choices.map((x) => (
        <Chip key={x} active={selection.includes(x)} onClick={() => toggle(x)}>
          <span className={cn("h-2 w-2 rounded-full", LEVEL_COLORS[x.toUpperCase()] ?? "bg-slate-400")} />
          {x}
        </Chip>
      ))}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition",
        active
          ? "border-brand bg-brand text-white"
          : "border-line bg-card text-muted hover:border-slate-300 hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}
