"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useT } from "@/lib/i18n";

/**
 * Laci: panel isian yang keluar dari tepi kanan, setinggi layar — untuk isian
 * yang terlalu panjang bagi dialog di tengah, seperti Start Job.
 *
 * Perilakunya sama dengan Dialog: keluar lewat X, Esc, atau klik di luar;
 * fokus pindah ke isian pertama saat dibuka dan kembali ke tempat semula saat
 * ditutup; halaman di belakangnya tidak ikut bergulir. Kepala dan kaki laci
 * tetap di tempatnya — tombol Jalankan tidak ikut hilang digulir.
 */
export function Drawer({
  title,
  header,
  onClose,
  children,
  actions,
}: {
  /** Nama laci untuk pembaca layar. */
  title: string;
  /** Isi kepala laci, mis. remah roti. Tanpa ini, judulnya yang tampil. */
  header?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const { t } = useT();
  const panel = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  // onClose lewat ref: halaman yang menyegarkan datanya tiap beberapa detik
  // mengirim fungsi baru di setiap render, dan efek di bawah tidak boleh
  // berjalan ulang — kursor akan melompat ke isian pertama di tengah mengetik.
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    previousFocus.current = document.activeElement as HTMLElement | null;

    const fields =
      panel.current?.querySelector<HTMLElement>("input:not([disabled]), textarea, select:not([disabled])") ??
      panel.current?.querySelector<HTMLElement>("button");
    fields?.focus();

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.stopPropagation();
        close.current();
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = previousOverflow;
      previousFocus.current?.focus();
    };
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 dark:bg-black/60"
      onMouseDown={(e) => {
        // onMouseDown, bukan onClick: menyeret teks dari dalam laci lalu
        // melepasnya di luar tidak boleh menutup laci beserta isiannya.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="flex h-full w-full max-w-2xl flex-col border-l border-line bg-card shadow-2xl"
      >
        <div className="flex items-center justify-between gap-3 border-b border-line px-6 py-3.5">
          <div className="min-w-0 text-sm">{header ?? <h2 className="font-semibold text-ink">{title}</h2>}</div>

          <button
            type="button"
            onClick={onClose}
            aria-label={t("Tutup")}
            title={t("Tutup")}
            className="rounded-lg p-1.5 text-muted transition hover:bg-slate-100 hover:text-ink"
          >
            <X size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">{children}</div>

        {actions ? (
          <div className="flex items-center justify-end gap-2 border-t border-line px-6 py-3.5">{actions}</div>
        ) : null}
      </div>
    </div>
  );
}
