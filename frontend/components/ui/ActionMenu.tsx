"use client";

import { type KeyboardEvent, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { type LucideIcon, MoreVertical } from "lucide-react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/**
 * Menu tiga titik di ujung baris: daftar aksi untuk SATU baris, dengan ikon,
 * pemisah antarkelompok, dan aksi yang tidak berlaku tetap tampil tapi mati.
 *
 * Aksi yang mati tidak disembunyikan: menu yang berganti isi dari baris ke
 * baris membuat orang mencari-cari "Hentikan" yang tadi ada. Alasannya
 * ditampilkan saat kursor diam di atasnya, dan tetap bisa difokus lewat papan
 * ketik — itu cara WAI-ARIA untuk butir menu yang nonaktif.
 *
 * Menu dipasang di <body> lewat portal, bukan di dalam sel tabel: pembungkus
 * tabel menggulir ke samping (overflow-x-auto), dan menu di dalamnya akan
 * terpotong di tepi tabel.
 */

export type MenuItem =
  | {
      label: string;
      icon: LucideIcon;
      onSelect: () => void;
      /** Aksi ini tidak berlaku untuk baris ini. */
      disabled?: boolean;
      /** Petunjuk saat kursor diam di atasnya — terutama: mengapa nonaktif. */
      hint?: string;
      /** Aksi yang tidak bisa dibatalkan: tulisannya merah. */
      isDanger?: boolean;
    }
  | { separator: true };

const MENU_WIDTH = 272;
const GAP = 4;
const SCREEN_MARGIN = 8;

export function ActionMenu({ label, item }: { label: string; item: MenuItem[] }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<{ top: number; left: number } | null>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const enabledItems = item.filter((i): i is Extract<MenuItem, { label: string }> => !("separator" in i));

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    setPosition(null);
    if (restoreFocus) trigger.current?.focus();
  }, []);

  // Letak dihitung SESUDAH menunya tergambar (masih tak terlihat), karena
  // tingginya baru diketahui saat itu: menu di baris paling bawah dibuka ke
  // atas, bukan terpotong tepi jendela.
  useLayoutEffect(() => {
    if (!open || !trigger.current || !menu.current) return;

    const box = trigger.current.getBoundingClientRect();
    const height = menu.current.offsetHeight;

    const left = Math.max(SCREEN_MARGIN, Math.min(box.right - MENU_WIDTH, window.innerWidth - MENU_WIDTH - SCREEN_MARGIN));
    const fitsBelow = box.bottom + GAP + height <= window.innerHeight - SCREEN_MARGIN;
    const top = fitsBelow ? box.bottom + GAP : Math.max(SCREEN_MARGIN, box.top - GAP - height);

    setPosition({ top, left });
  }, [open]);

  // Fokus ke butir pertama begitu menunya terletak.
  useEffect(() => {
    if (open && position) menu.current?.querySelector<HTMLElement>("[role='menuitem']")?.focus();
  }, [open, position]);

  // Klik di luar, gulir, dan ubah ukuran jendela menutup menu: menu yang
  // tertinggal di tempatnya sementara barisnya bergeser menunjuk baris lain.
  useEffect(() => {
    if (!open) return;

    function handleClick(e: MouseEvent) {
      const target = e.target as Node;
      if (menu.current?.contains(target) || trigger.current?.contains(target)) return;
      close(false);
    }

    function handleScroll(e: Event) {
      if (menu.current?.contains(e.target as Node)) return;
      close(false);
    }

    const handleResize = () => close(false);

    document.addEventListener("mousedown", handleClick);
    window.addEventListener("scroll", handleScroll, true);
    window.addEventListener("resize", handleResize);

    return () => {
      document.removeEventListener("mousedown", handleClick);
      window.removeEventListener("scroll", handleScroll, true);
      window.removeEventListener("resize", handleResize);
    };
  }, [open, close]);

  function moveFocus(e: KeyboardEvent<HTMLDivElement>) {
    const entry = Array.from(menu.current?.querySelectorAll<HTMLElement>("[role='menuitem']") ?? []);
    const now = entry.indexOf(document.activeElement as HTMLElement);

    const destination = {
      ArrowDown: (now + 1) % entry.length,
      ArrowUp: (now - 1 + entry.length) % entry.length,
      Home: 0,
      End: entry.length - 1,
    }[e.key];

    if (destination !== undefined) {
      e.preventDefault();
      entry[destination]?.focus();
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === "Tab") {
      close(false);
    }
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? close(false) : setOpen(true))}
        onDoubleClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(
          "inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition hover:bg-slate-100 hover:text-ink",
          open && "bg-slate-100 text-ink",
        )}
      >
        <MoreVertical size={16} />
      </button>

      {open
        ? createPortal(
            <div
              ref={menu}
              id={menuId}
              role="menu"
              aria-label={label}
              onKeyDown={moveFocus}
              style={{
                top: position?.top ?? 0,
                left: position?.left ?? 0,
                width: MENU_WIDTH,
                visibility: position ? "visible" : "hidden",
              }}
              className="fixed z-50 rounded-lg border border-line bg-card py-1.5 text-sm shadow-xl"
            >
              {item.map((entry, i) =>
                "separator" in entry ? (
                  <div key={`p${i}`} role="separator" className="my-1.5 border-t border-line" />
                ) : (
                  <button
                    key={entry.label}
                    type="button"
                    role="menuitem"
                    tabIndex={-1}
                    aria-disabled={entry.disabled || undefined}
                    title={entry.hint}
                    onClick={() => {
                      if (entry.disabled) return;
                      close(false);
                      entry.onSelect();
                    }}
                    className={cn(
                      "flex w-full items-center gap-3 px-3.5 py-2 text-left outline-none transition",
                      "focus-visible:bg-slate-100",
                      entry.disabled
                        ? "cursor-not-allowed text-muted opacity-60"
                        : cn("hover:bg-slate-100", entry.isDanger ? "text-danger" : "text-ink"),
                    )}
                  >
                    <entry.icon size={16} className="shrink-0" aria-hidden="true" />
                    <span className="truncate">{entry.label}</span>
                  </button>
                ),
              )}
              {enabledItems.length === 0 ? <p className="px-3.5 py-2 text-muted">—</p> : null}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
