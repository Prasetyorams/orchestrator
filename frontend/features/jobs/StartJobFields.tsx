"use client";

import type { ReactNode } from "react";
import { ChevronDown, ChevronRight, Info } from "lucide-react";

/** Kelompok isian yang bisa dilipat, dengan kepala abu-abu seperti "Execution settings". */
export function CollapsibleSection({
  title,
  hint,
  open,
  onToggle,
  children,
}: {
  title: string;
  hint?: string;
  open: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <section className="mb-4 rounded-lg border border-line">
      <div className="flex items-center gap-2 rounded-t-lg bg-slate-50 px-3 py-2.5">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex items-center gap-2 text-sm font-medium text-ink"
        >
          {open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
          {title}
        </button>
        {hint ? (
          <span title={hint} aria-label={hint} className="inline-flex text-muted">
            <Info size={15} />
          </span>
        ) : null}
      </div>
      {open ? <div className="px-4 pb-1 pt-4">{children}</div> : null}
    </section>
  );
}

/** Isian dengan label di atas, petunjuk di bawah, dan tombol opsional di kanannya. */
export function LabeledControl({
  label,
  fieldId,
  hint,
  button,
  children,
}: {
  label: string;
  fieldId: string;
  hint?: string;
  button?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="mb-4">
      <label htmlFor={fieldId} className="mb-1 block text-sm font-medium text-ink">
        {label}
      </label>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">{children}</div>
        {button}
      </div>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function SideButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="inline-flex h-[38px] w-10 shrink-0 items-center justify-center rounded-lg text-brand transition hover:bg-brandSoft"
    >
      {children}
    </button>
  );
}
