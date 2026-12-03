"use client";

import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from "react";
import { CheckCircle2, X } from "lucide-react";
import { useT } from "@/lib/i18n";

/**
 * Pemberitahuan singkat di pojok kanan bawah — "Job berhasil dijalankan." —
 * yang hilang sendiri.
 *
 * Untuk KABAR BAIK saja. Kegagalan tetap tampil di tempat kejadiannya (Galat
 * di dialog atau halamannya): pesan galat yang hilang sendiri sebelum selesai
 * dibaca adalah galat yang tidak pernah dibaca.
 */

type Toast = { id: number; text: string };

const NotificationContext = createContext<(text: string) => void>(() => {});

/** Berapa lama satu pemberitahuan terlihat. */
const DISPLAY_DURATION_MS = 4500;

/** Paling banyak sekian sekaligus; yang lama tergeser. */
const MAX_VISIBLE = 3;

export function NotificationProvider({ children }: { children: ReactNode }) {
  const { t } = useT();
  const [list, setList] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const close = useCallback((id: number) => setList((currentToasts) => currentToasts.filter((p) => p.id !== id)), []);

  const show = useCallback(
    (text: string) => {
      const id = ++nextId.current;
      setList((currentToasts) => [...currentToasts.slice(-(MAX_VISIBLE - 1)), { id, text }]);
      window.setTimeout(() => close(id), DISPLAY_DURATION_MS);
    },
    [close],
  );

  return (
    <NotificationContext.Provider value={show}>
      {children}

      {/* Wilayah aria-live selalu ada, kosong pun: pembaca layar hanya
          mengumumkan perubahan di wilayah yang sudah ada sebelumnya. */}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-[60] flex max-w-[calc(100vw-2rem)] flex-col items-end gap-2"
      >
        {list.map((p) => (
          <div
            key={p.id}
            className="pointer-events-auto flex items-center gap-2.5 rounded-lg border border-line bg-card py-2.5 pl-3.5 pr-2 text-sm text-ink shadow-lg"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-ok" aria-hidden="true" />
            <span>{p.text}</span>
            <button
              type="button"
              onClick={() => close(p.id)}
              aria-label={t("Tutup")}
              title={t("Tutup")}
              className="rounded p-1 text-muted transition hover:bg-slate-100 hover:text-ink"
            >
              <X size={14} />
            </button>
          </div>
        ))}
      </div>
    </NotificationContext.Provider>
  );
}

/** Tampilkan pemberitahuan singkat. Teksnya sudah diterjemahkan pemanggil. */
export function useNotify() {
  return useContext(NotificationContext);
}
