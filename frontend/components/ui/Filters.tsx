"use client";

import { type KeyboardEvent, type ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Check, ChevronDown, Columns3, Search } from "lucide-react";
import { inputClass } from "@/components/ui/Dialog";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Bahan saringan halaman tabel: tombol yang membuka panel kecil di bawahnya
 * (Munculan), pil "Label: Nilai" (FilterPill), dan daftar pilihan dengan
 * pencarian (OptionList, CheckboxList).
 *
 * Panelnya menempel pada tombolnya (bukan portal): baris saringan tidak
 * berada di dalam wadah yang menggulir ke samping, jadi panel tidak
 * terpotong — dan kalau terlalu dekat tepi kanan layar, ia rata kanan.
 */

export function Popover({
  label,
  button,
  buttonClass,
  width = "w-72",
  children,
}: {
  /** Nama panel untuk pembaca layar. */
  label: string;
  /** Isi tombol pembukanya. */
  button: ReactNode;
  buttonClass: (open: boolean) => string;
  width?: string;
  /** Isi panel; {@code tutup} menutupnya — dipanggil sesudah memilih. */
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [alignRight, setAlignRight] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  function close(restoreFocus = true) {
    setOpen(false);
    if (restoreFocus) trigger.current?.focus();
  }

  // Panel yang akan melewati tepi kanan layar dibuka rata kanan. Diukur
  // sesudah tergambar rata kiri (lihat onClick), sebelum terlihat.
  useLayoutEffect(() => {
    if (!open || !panel.current) return;
    if (panel.current.getBoundingClientRect().right > window.innerWidth - 8) setAlignRight(true);
  }, [open]);

  // Isian pertama di panel — kotak cari, kalau ada — langsung bisa diketik.
  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLElement>("input, [role='option'], button")?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;

    function handleClick(e: MouseEvent) {
      if (!container.current?.contains(e.target as Node)) setOpen(false);
    }

    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  return (
    <div ref={container} className="relative">
      <button
        ref={trigger}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => {
          setAlignRight(false);
          setOpen(!open);
        }}
        className={buttonClass(open)}
      >
        {button}
      </button>

      {open ? (
        <div
          ref={panel}
          id={panelId}
          role="dialog"
          aria-label={label}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              close();
            }
          }}
          className={cn(
            "absolute top-full z-40 mt-1.5 rounded-lg border border-line bg-card p-1.5 shadow-xl",
            alignRight ? "right-0" : "left-0",
            width,
          )}
        >
          {children(() => close())}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Pil saringan: "Label: Nilai" dengan panah. Saringan yang aktif (bukan
 * "Semua") diberi latar biru muda, supaya terlihat sekilas bahwa data sedang
 * disaring.
 */
export function FilterPill({
  label,
  value,
  active,
  width,
  children,
}: {
  label: string;
  value: string;
  active: boolean;
  width?: string;
  children: (close: () => void) => ReactNode;
}) {
  return (
    <Popover
      label={label}
      width={width}
      buttonClass={(open) =>
        cn(
          "inline-flex max-w-[20rem] items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm transition",
          active
            ? "border-brandLine bg-brandSoft text-ink"
            : "border-transparent bg-slate-50 text-ink hover:bg-slate-100",
          open && "ring-2 ring-brand/20",
        )
      }
      button={
        <>
          <span className="shrink-0 font-semibold">{label}:</span>
          <span className={cn("truncate", active ? "font-medium text-brand" : "text-muted")}>{value}</span>
          <ChevronDown size={14} className="shrink-0 text-muted" aria-hidden="true" />
        </>
      }
    >
      {children}
    </Popover>
  );
}

/** Kotak cari tampil hanya kalau pilihannya cukup banyak untuk perlu dicari. */
const SEARCH_THRESHOLD = 7;

/**
 * Satu pilihan dari daftar, dengan "Semua" di atas. Nilai kosong ("") berarti
 * Semua. Panah atas/bawah berpindah pilihan, Enter memilih.
 */
export function OptionList({
  choices,
  value,
  allLabel,
  onSelect,
  label = (x) => x,
  empty,
}: {
  choices: string[];
  value: string;
  allLabel: string;
  onSelect: (value: string) => void;
  label?: (x: string) => string;
  /** Teks saat belum ada pilihan sama sekali. */
  empty?: string;
}) {
  const { t } = useT();
  const [searchText, setSearchText] = useState("");
  const list = useRef<HTMLDivElement>(null);

  const keyword = searchText.trim().toLowerCase();
  const matches = choices.filter((p) => !keyword || label(p).toLowerCase().includes(keyword));
  const visibleOptions = keyword ? matches : ["", ...matches];

  return (
    <div>
      {choices.length > SEARCH_THRESHOLD ? (
        <SearchBox
          value={searchText}
          onChange={setSearchText}
          onDowngrade={() => list.current?.querySelector<HTMLElement>("[role='option']")?.focus()}
        />
      ) : null}

      <div
        ref={list}
        role="listbox"
        aria-label={allLabel}
        onKeyDown={moveFocus}
        className="max-h-64 overflow-y-auto"
      >
        {visibleOptions.map((p) => (
          <OptionPicker key={p || "(semua)"} selection={p === value} onSelect={() => onSelect(p)}>
            {p ? label(p) : allLabel}
          </OptionPicker>
        ))}

        {keyword && matches.length === 0 ? <p className="px-2.5 py-2 text-sm text-muted">{t("Tidak ada yang cocok.")}</p> : null}
        {!keyword && choices.length === 0 && empty ? <p className="px-2.5 py-2 text-xs text-muted">{empty}</p> : null}
      </div>
    </div>
  );
}

/**
 * Beberapa pilihan sekaligus, dengan "Semua" di atas. Tidak memilih apa pun
 * berarti Semua; memilih semuanya satu per satu juga kembali ke Semua —
 * aturan yang sama dengan LevelSelect.
 */
export function CheckboxList({
  choices,
  selection,
  allLabel,
  onChange,
  label = (x) => x,
  renderMark,
}: {
  choices: string[];
  selection: string[];
  allLabel: string;
  onChange: (selection: string[]) => void;
  label?: (x: string) => string;
  /** Tanda kecil di depan tiap pilihan, mis. titik warna tingkat. */
  renderMark?: (x: string) => ReactNode;
}) {
  function toggle(x: string) {
    const newValue = selection.includes(x) ? selection.filter((y) => y !== x) : [...selection, x];

    // Urutan pilihan, bukan urutan klik: kunci kueri yang sama untuk pilihan
    // yang sama berarti cache-nya terpakai ulang.
    const sortValue = choices.filter((y) => newValue.includes(y));
    onChange(sortValue.length === choices.length ? [] : sortValue);
  }

  return (
    <div role="listbox" aria-multiselectable="true" aria-label={allLabel} onKeyDown={moveFocus}>
      <OptionPicker selection={selection.length === 0} onSelect={() => onChange([])}>
        {allLabel}
      </OptionPicker>
      {choices.map((p) => (
        <OptionPicker key={p} selection={selection.includes(p)} checked onSelect={() => toggle(p)}>
          {renderMark ? renderMark(p) : null}
          {label(p)}
        </OptionPicker>
      ))}
    </div>
  );
}

/**
 * Kotak centang biasa: tiap pilihan menyala dan mati sendiri, tanpa "Semua".
 * Untuk memilih kolom — di sana mengeklik satu kolom berarti menyembunyikan
 * kolom itu, bukan menyisakan kolom itu saja seperti di CheckboxList.
 */
export function SwitchList({
  choices,
  selection,
  listLabel,
  onChange,
  label = (x) => x,
}: {
  choices: string[];
  selection: string[];
  listLabel: string;
  onChange: (selection: string[]) => void;
  label?: (x: string) => string;
}) {
  return (
    <div role="listbox" aria-multiselectable="true" aria-label={listLabel} onKeyDown={moveFocus}>
      {choices.map((p) => (
        <OptionPicker
          key={p}
          checked
          selection={selection.includes(p)}
          onSelect={() => onChange(choices.filter((y) => (y === p ? !selection.includes(p) : selection.includes(y))))}
        >
          {label(p)}
        </OptionPicker>
      ))}
    </div>
  );
}

/** Tombol "Kolom" di atas tabel: kolom mana yang tampil. */
export function ColumnPicker({
  choices,
  selection,
  onChange,
  hint,
}: {
  /** Judul kolom yang boleh disembunyikan, belum diterjemahkan. */
  choices: string[];
  selection: string[];
  onChange: (selection: string[]) => void;
  hint?: string;
}) {
  const { t } = useT();

  return (
    <Popover
      label={t("Kolom")}
      width="w-56"
      buttonClass={(open) =>
        cn(
          "inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium text-ink transition hover:bg-slate-100",
          open && "bg-slate-100",
        )
      }
      button={
        <>
          <Columns3 size={16} aria-hidden="true" />
          {t("Kolom")}
          <ChevronDown size={14} aria-hidden="true" className="text-muted" />
        </>
      }
    >
      {() => (
        <>
          <SwitchList choices={choices} selection={selection} listLabel={t("Kolom")} label={(k) => t(k)} onChange={onChange} />
          {hint ? <p className="mt-1 border-t border-line px-2.5 pb-1 pt-2 text-xs text-muted">{hint}</p> : null}
        </>
      )}
    </Popover>
  );
}

export function SearchBox({
  value,
  onChange,
  onDowngrade,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  /** Panah bawah dari kotak cari: pindah ke pilihan pertama. */
  onDowngrade?: () => void;
  placeholder?: string;
}) {
  const { t } = useT();

  return (
    <div className="relative mb-1.5">
      <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" aria-hidden="true" />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && onDowngrade) {
            e.preventDefault();
            onDowngrade();
          }
        }}
        placeholder={placeholder ?? t("Cari...")}
        aria-label={placeholder ?? t("Cari...")}
        className={cn(inputClass, "py-1.5 pl-8 text-sm")}
      />
    </div>
  );
}

export function OptionPicker({
  selection,
  checked = false,
  onSelect,
  children,
}: {
  selection: boolean;
  /** Tampil sebagai kotak centang (pilihan jamak), bukan tanda terpilih. */
  checked?: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="option"
      aria-selected={selection}
      onClick={onSelect}
      className={cn(
        "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm outline-none transition",
        "hover:bg-slate-100 focus-visible:bg-slate-100",
        selection ? "font-medium text-ink" : "text-ink",
      )}
    >
      {checked ? (
        <span
          aria-hidden="true"
          className={cn(
            "flex h-4 w-4 shrink-0 items-center justify-center rounded border",
            selection ? "border-brand bg-brand text-white" : "border-line bg-card",
          )}
        >
          {selection ? <Check size={12} strokeWidth={3} /> : null}
        </span>
      ) : (
        <Check size={14} aria-hidden="true" className={cn("shrink-0 text-brand", !selection && "invisible")} />
      )}
      <span className="flex min-w-0 items-center gap-1.5 truncate">{children}</span>
    </button>
  );
}

/** Panah atas/bawah, Home, End di antara pilihan sebuah daftar. */
function moveFocus(e: KeyboardEvent<HTMLDivElement>) {
  const entry = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[role='option']"));
  const now = entry.indexOf(document.activeElement as HTMLElement);

  const destination = {
    ArrowDown: Math.min(now + 1, entry.length - 1),
    ArrowUp: Math.max(now - 1, 0),
    Home: 0,
    End: entry.length - 1,
  }[e.key];

  if (destination !== undefined && entry.length) {
    e.preventDefault();
    entry[destination]?.focus();
  }
}
