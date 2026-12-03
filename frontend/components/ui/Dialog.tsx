"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Dialog dengan TIGA jalan keluar: tombol X, tombol Esc, dan klik di luar.
 *
 * Ketiganya ada karena orang mencari jalan keluar di tempat yang berbeda, dan
 * yang tidak menemukannya akan menekan tombol Kembali peramban — yang bukan
 * menutup dialog, melainkan meninggalkan halamannya.
 *
 * Fokus dipindahkan ke dalam saat dibuka dan DIKEMBALIKAN saat ditutup. Tanpa
 * itu, orang yang memakai papan ketik kehilangan tempatnya di halaman setiap
 * kali sebuah dialog lewat.
 */
export function Dialog({
  title,
  expanded,
  onClose,
  children,
  actions,
  width = "max-w-lg",
}: {
  title: string;
  expanded: boolean;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
  width?: string;
}) {
  const { t } = useT();
  const panel = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  // onClose dibaca lewat ref, bukan dijadikan syarat efek di bawah. Halaman
  // yang menyegarkan datanya tiap beberapa detik mengirim fungsi baru setiap
  // kali dirender ulang; kalau efeknya ikut berjalan ulang, kursor melompat
  // kembali ke isian pertama di tengah orang mengetik.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    if (!expanded) return;

    previousFocus.current = document.activeElement as HTMLElement | null;

    // Isian PERTAMA, bukan panelnya: orang yang membuka dialog isian
    // biasanya langsung mengetik. Isian dicari lebih dulu daripada tombol,
    // karena tombol tutup di kepala dialog letaknya paling atas.
    const fields =
      panel.current?.querySelector<HTMLElement>("input:not([disabled]), textarea, select:not([disabled])") ??
      panel.current?.querySelector<HTMLElement>("button, [tabindex]:not([tabindex='-1'])");
    fields?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    // Halaman di belakangnya tidak boleh ikut bergulir saat dialog terbuka:
    // menggulir yang terlihat bergerak bukan yang dimaksud pembacanya.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus.current?.focus();
    };
  }, [expanded]);

  if (!expanded) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 dark:bg-black/60"
      onMouseDown={(e) => {
        // onMouseDown, bukan onClick: menyeret teks dari dalam dialog dan
        // melepasnya di luar akan menghitung sebagai klik di luar, lalu
        // menutup dialog beserta isian yang belum tersimpan.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn(
          "w-full rounded-xl border border-line bg-card shadow-xl",
          "max-h-[90vh] overflow-y-auto",
          width,
        )}
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-3">
          <h2 className="text-sm font-semibold text-ink">{title}</h2>

          <button
            type="button"
            onClick={onClose}
            aria-label={t("Tutup")}
            title={t("Tutup")}
            className="rounded-lg p-1.5 text-muted transition hover:bg-slate-100 hover:text-ink"
          >
            <X size={16} />
          </button>
        </div>

        <div className="px-5 py-4">{children}</div>

        {actions ? (
          <div className="flex items-center justify-end gap-2 border-t border-line px-5 py-3">
            {actions}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/** Isian berlabel, dipakai di seluruh dialog supaya bentuknya seragam. */
export function LabeledInput({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <label className="mb-3 block">
      <span className="mb-1 block text-xs font-medium text-muted">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-muted">{hint}</span> : null}
    </label>
  );
}

export const inputClass =
  "w-full rounded-lg border border-line bg-card px-3 py-2 text-sm text-ink " +
  "outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20";
