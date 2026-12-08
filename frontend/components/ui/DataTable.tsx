"use client";

import {
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { usePathname } from "next/navigation";
import { ChevronDown, ChevronsUpDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/** Lebar kolom yang diatur pengguna: { [kunci tabel]: { [judul kolom]: px } }. */
const WIDTHS_KEY = "openorchestrator.tabel.lebar";

/** Kolom tidak bisa disempitkan sampai hilang: judul dan pegangannya harus tetap terlihat. */
const MIN_WIDTH = 48;

/** Kolom centang: px-5 di kedua sisi ditambah kotak 16px. */
const SELECT_WIDTH = 56;

type SavedWidths = Record<string, Record<string, number>>;

function readAllWidths(): SavedWidths {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(WIDTHS_KEY) ?? "null");
    return value && typeof value === "object" && !Array.isArray(value) ? (value as SavedWidths) : {};
  } catch {
    return {};
  }
}

function readWidths(table: string): Record<string, number> {
  const saved: unknown = readAllWidths()[table];
  if (!saved || typeof saved !== "object") return {};

  // Hanya angka yang masuk akal: isi localStorage bisa diubah dengan tangan.
  return Object.fromEntries(
    Object.entries(saved).filter(([, w]) => typeof w === "number" && Number.isFinite(w) && w >= MIN_WIDTH),
  );
}

function writeWidths(table: string, widths: Record<string, number> | null) {
  try {
    const all = readAllWidths();
    if (widths) all[table] = widths;
    else delete all[table];
    window.localStorage.setItem(WIDTHS_KEY, JSON.stringify(all));
  } catch {
    // Tidak tersimpan: lebarnya tetap berlaku sampai halaman ditutup.
  }
}

/** Kunci simpanan lebar untuk tabel yang diberi `tableId`. */
const storageKeyOf = (tableId: string) => `#${tableId}`;

/** Kembalikan lebar kolom tabel bertanda `tableId` ke bawaan, mis. dari tombol "Kembalikan ke bawaan". */
export function resetColumnWidths(tableId: string) {
  writeWidths(storageKeyOf(tableId), null);
}

/**
 * Tabel yang bisa diurut, dihalaman, dan dipilih.
 *
 * Satu komponen untuk semua tabel di OpenOrchestrator, bukan tabel yang ditulis ulang
 * di tiap halaman. Alasannya bukan hemat baris: perilaku pengurutan dan
 * penomoran halaman yang ditulis ulang sembilan kali akan berbeda di sembilan
 * tempat, dan bedanya baru terasa oleh orang yang memakai keduanya.
 */

export type Column<T> = {
  /** Judul kolom. Diterjemahkan otomatis. */
  title: string;
  /** Isi selnya. */
  cells: (row: T) => ReactNode;
  /**
   * Nilai untuk PENGURUTAN, kalau kolomnya bisa diurut.
   *
   * Terpisah dari `cells` dengan sengaja: yang tampil bisa berupa lencana atau
   * waktu yang sudah diformat, sedangkan yang diurut harus nilai aslinya.
   * Mengurutkan berdasarkan teks yang sudah diformat menghasilkan "10 Sep"
   * sebelum "9 Sep".
   */
  sortValue?: (row: T) => string | number | null | undefined;
  /** Kelas tambahan untuk sel dan kepalanya. */
  cssClass?: string;
};

type Props<T> = {
  data: T[];
  columns: Column<T>[];
  itemKey: (row: T) => string;
  /** Ukuran halaman. 0 berarti tanpa penomoran halaman. */
  pageSize?: number;
  /** Kalau diberikan, baris bisa dipilih dan yang terpilih dilaporkan ke sini. */
  onSelect?: (selection: T[]) => void;
  /** Klik ganda pada baris. Dipakai untuk membuka detail. */
  onOpen?: (row: T) => void;
  empty?: string;
  /** Tombol di bawah teks kosong, mis. "Reset saringan" saat saringan membuat tabel kosong. */
  emptyAction?: ReactNode;
  /** Bilah aksi yang muncul HANYA saat ada baris terpilih. */
  selectionActions?: (selection: T[]) => ReactNode;
  /**
   * Sel lebih rapat, untuk tabel di dalam kartu setengah lebar di dasbor.
   * Kolom pertama dan terakhir tetap sejajar dengan tepi kartu.
   */
  isDense?: boolean;
  /**
   * Nama tetap untuk menyimpan lebar kolom. Tanpa ini lebar disimpan per
   * halaman dan susunan judul kolom; berikan untuk tabel yang kolomnya bisa
   * disembunyikan, supaya lebarnya tidak hilang saat kolom ditampilkan lagi.
   */
  tableId?: string;
};

export function DataTable<T>({
  data,
  columns,
  itemKey,
  pageSize = 25,
  onSelect,
  onOpen,
  empty,
  emptyAction,
  selectionActions,
  isDense = false,
  tableId,
}: Props<T>) {
  const { t } = useT();
  const pathname = usePathname();

  const cellSpacing = isDense ? "px-3 first:pl-5 last:pr-5" : "px-5";

  // ---- Lebar kolom ----
  //
  // Sebelum ada yang diatur, tabel memakai tata letak otomatis seperti biasa.
  // Begitu satu kolom diseret, SEMUA kolom mendapat lebar tetap yang diambil
  // dari layar saat itu, dan sisa ruang di kanan diisi kolom pengisi kosong:
  // hanya kolom yang diseret yang berubah, tidak ada kolom lain yang ikut
  // melebar atau menyempit, dan tabel yang lebih lebar dari kartunya bisa
  // digulir ke samping.
  const widthsKey = tableId
    ? storageKeyOf(tableId)
    : `${pathname}|${columns.map((k) => k.title).join(",")}`;
  const [widths, setWidths] = useState<Record<string, number>>({});
  const headers = useRef(new Map<string, HTMLTableCellElement>());
  const isResizeJustDone = useRef(false);

  // Dibaca sesudah dipasang, bukan saat render pertama: di server tidak ada
  // localStorage. Layout effect: lebar tersimpan terpasang sebelum dilukis.
  useLayoutEffect(() => setWidths(readWidths(widthsKey)), [widthsKey]);

  const hasWidths = columns.some((k) => widths[k.title] != null);
  const isFixed = columns.length > 0 && columns.every((k) => widths[k.title] != null);

  // Kolom yang belum punya lebar (mis. baru ditampilkan lagi lewat pilihan
  // Kolom) diukur dari tata letak otomatis, lalu tabel kembali ke lebar tetap.
  useLayoutEffect(() => {
    if (!hasWidths || isFixed) return;

    setWidths((current) => {
      const next = { ...current };
      for (const k of columns) next[k.title] ??= measure(k.title);
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasWidths, isFixed]);

  function measure(title: string) {
    const width = headers.current.get(title)?.getBoundingClientRect().width;
    // Dibulatkan ke bawah: jumlah yang dibulatkan ke atas bisa melebihi kartu
    // satu-dua piksel dan memunculkan penggulung samping tanpa alasan.
    return Math.max(MIN_WIDTH, Math.floor(width ?? 120));
  }

  function startResize(e: ReactPointerEvent<HTMLDivElement>, title: string) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const before = widths;
    const start: Record<string, number> = {};
    for (const k of columns) start[k.title] = measure(k.title);

    const startX = e.clientX;
    let latest = start;
    let isMoved = false;
    setWidths(start);

    // Gerakan didengar di window, bukan di pegangan selebar 8px: seretan tetap
    // jalan walau penunjuk keluar darinya. Penangkapan hanya tambahan (mis.
    // saat penunjuk lewat di atas iframe) dan boleh gagal.
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Tanpa penangkapan pun seretan tetap berjalan lewat window.
    }

    // Kursor tetap panah ubah-lebar walau penunjuk keluar dari pegangannya yang sempit.
    const previousCursor = document.body.style.cursor;
    document.body.style.cursor = "col-resize";

    const move = (ev: PointerEvent) => {
      isMoved = isMoved || ev.clientX !== startX;
      latest = { ...start, [title]: Math.max(MIN_WIDTH, Math.round(start[title] + ev.clientX - startX)) };
      setWidths(latest);
    };

    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      document.body.style.cursor = previousCursor;

      // Klik tanpa geser tidak menyimpan apa pun (dan klik ganda tetap sampai ke pegangannya).
      if (!isMoved) {
        setWidths(before);
        return;
      }

      writeWidths(widthsKey, latest);

      // Klik yang menyusul seretan jatuh di kepala kolom: itu bukan permintaan mengurutkan.
      isResizeJustDone.current = true;
      window.setTimeout(() => (isResizeJustDone.current = false), 0);
    };

    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  }

  function resetWidths(e: ReactMouseEvent) {
    e.stopPropagation();
    setWidths({});
    writeWidths(widthsKey, null);
  }

  // Di tabel rapat, padding kanan kolom terakhir datang dari `last:`; dengan
  // kolom pengisi, kolom terakhir yang sebenarnya bukan lagi anak terakhir.
  const lastColumnPadding = (i: number) => isFixed && isDense && i === columns.length - 1 && "pr-5";

  // Kolom yang diurut diingat lewat judulnya, bukan urutannya: di tabel yang
  // kolomnya bisa disembunyikan, urutan ke-3 bisa menjadi kolom lain.
  const [sortColumn, setSortColumn] = useState<string | null>(null);
  const [isAscending, setAscending] = useState(true);
  const [page, setPage] = useState(0);
  const [selection, setSelection] = useState<Set<string>>(new Set());

  const sorted = useMemo(() => {
    if (sortColumn === null) return data;

    const getSortValue = columns.find((k) => k.title === sortColumn)?.sortValue;
    if (!getSortValue) return data;

    // Salinan, bukan urut di tempat: data datang dari cache react-query, dan
    // mengurutnya langsung mengubah isi cache untuk pemakai lain di layar yang
    // sama tanpa ada yang memintanya.
    return [...data].sort((a, b) => {
      const x = getSortValue(a);
      const y = getSortValue(b);

      // Nilai kosong SELALU di bawah, ke arah mana pun urutannya. Robot tanpa
      // denyut terakhir tidak berguna di puncak daftar.
      if (x == null && y == null) return 0;
      if (x == null) return 1;
      if (y == null) return -1;

      const result =
        typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x).localeCompare(String(y), undefined, { numeric: true });

      return isAscending ? result : -result;
    });
  }, [data, columns, sortColumn, isAscending]);

  const pageCount = pageSize > 0 ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;

  // Halaman dijepit, bukan disimpan apa adanya: menyaring daftar sampai
  // tinggal satu halaman sementara pengguna ada di halaman lima akan
  // menampilkan tabel kosong yang terlihat seperti kegagalan memuat.
  const safePage = Math.min(page, pageCount - 1);

  const pageRows =
    pageSize > 0
      ? sorted.slice(safePage * pageSize, safePage * pageSize + pageSize)
      : sorted;

  function changeSort(k: Column<T>) {
    if (!k.sortValue) return;

    if (sortColumn === k.title) setAscending(!isAscending);
    else {
      setSortColumn(k.title);
      setAscending(true);
    }
  }

  function report(newKeys: Set<string>) {
    setSelection(newKeys);
    onSelect?.(data.filter((b) => newKeys.has(itemKey(b))));
  }

  function toggleOne(k: string) {
    const newValue = new Set(selection);
    if (newValue.has(k)) newValue.delete(k);
    else newValue.add(k);
    report(newValue);
  }

  // Centang di kepala hanya berlaku untuk HALAMAN INI. Memilih seluruh 2000
  // baris dengan satu klik yang tampak memilih 25 adalah cara paling mudah
  // menghapus sesuatu yang tidak dimaksud.
  const pageKeys = pageRows.map(itemKey);
  const areAllSelected = pageKeys.length > 0 && pageKeys.every((k) => selection.has(k));

  function togglePageSelection() {
    const newValue = new Set(selection);
    if (areAllSelected) pageKeys.forEach((k) => newValue.delete(k));
    else pageKeys.forEach((k) => newValue.add(k));
    report(newValue);
  }

  const selectedRows = data.filter((b) => selection.has(itemKey(b)));

  return (
    <div>
      {selectionActions && selectedRows.length > 0 ? (
        <div className="flex items-center gap-3 border-b border-line bg-slate-50 px-5 py-2.5 text-sm">
          <span className="font-medium text-ink">
            {selectedRows.length} {t("dipilih")}
          </span>
          {selectionActions(selectedRows)}
          <Button variant="ghost" className="ml-auto" onClick={() => report(new Set())}>
            {t("Batal")}
          </Button>
        </div>
      ) : null}

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm" style={isFixed ? { tableLayout: "fixed" } : undefined}>
          {isFixed ? (
            <colgroup>
              {onSelect ? <col style={{ width: SELECT_WIDTH }} /> : null}
              {columns.map((k) => (
                <col key={k.title} style={{ width: widths[k.title] }} />
              ))}
              {/* Pengisi: mengambil sisa lebar kartu, nol bila kolom lebih lebar dari kartu. */}
              <col />
            </colgroup>
          ) : null}

          <thead>
            <tr className="border-b border-line">
              {onSelect ? (
                <th className="w-10 px-5 py-2.5">
                  <input
                    type="checkbox"
                    checked={areAllSelected}
                    onChange={togglePageSelection}
                    aria-label={t("Pilih semua di halaman ini")}
                    className="h-4 w-4 rounded border-line"
                  />
                </th>
              ) : null}

              {columns.map((k, i) => (
                <th
                  key={k.title}
                  ref={(el) => {
                    if (el) headers.current.set(k.title, el);
                    else headers.current.delete(k.title);
                  }}
                  onClick={() => {
                    if (!isResizeJustDone.current) changeSort(k);
                  }}
                  className={cn(
                    "group/column relative py-2.5 text-xs font-medium uppercase tracking-wide text-muted",
                    cellSpacing,
                    k.sortValue && "cursor-pointer select-none hover:text-ink",
                    k.cssClass,
                    isFixed && "overflow-hidden",
                    lastColumnPadding(i),
                  )}
                >
                  <span className="inline-flex items-center gap-1">
                    {t(k.title)}
                    {k.sortValue ? (
                      sortColumn === k.title ? (
                        isAscending ? <ChevronUp size={13} /> : <ChevronDown size={13} />
                      ) : (
                        <ChevronsUpDown size={13} className="opacity-40" />
                      )
                    ) : null}
                  </span>

                  <div
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={t("Ubah lebar kolom {0}", t(k.title))}
                    title={t("Seret untuk mengubah lebar kolom. Klik ganda untuk mengembalikan lebar bawaan.")}
                    onPointerDown={(e) => startResize(e, k.title)}
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={resetWidths}
                    className="group/resize absolute inset-y-0 right-0 flex w-2 cursor-col-resize touch-none select-none justify-end"
                  >
                    <span className="my-auto h-1/2 w-px bg-line opacity-0 transition-opacity group-hover/column:opacity-100 group-hover/resize:bg-muted" />
                  </div>
                </th>
              ))}

              {isFixed ? <th aria-hidden="true" className="p-0" /> : null}
            </tr>
          </thead>

          <tbody>
            {pageRows.map((row) => {
              const k = itemKey(row);

              return (
                <tr
                  key={k}
                  onDoubleClick={() => onOpen?.(row)}
                  className={cn(
                    "border-b border-line/70 last:border-0 hover:bg-slate-50/60",
                    onOpen && "cursor-pointer",
                    selection.has(k) && "bg-blue-50/50",
                  )}
                >
                  {onSelect ? (
                    <td className="px-5 py-3">
                      <input
                        type="checkbox"
                        checked={selection.has(k)}
                        onChange={() => toggleOne(k)}
                        aria-label={t("Pilih baris")}
                        className="h-4 w-4 rounded border-line"
                      />
                    </td>
                  ) : null}

                  {columns.map((column, i) => (
                    <td
                      key={column.title}
                      className={cn(
                        "py-3 align-middle",
                        cellSpacing,
                        column.cssClass,
                        // Isi yang lebih lebar dari kolomnya dipotong, bukan menimpa kolom sebelahnya.
                        // Menu aksi tidak ikut terpotong: ia dipasang di <body> lewat portal.
                        isFixed && "overflow-hidden",
                        lastColumnPadding(i),
                      )}
                    >
                      {column.cells(row)}
                    </td>
                  ))}

                  {isFixed ? <td aria-hidden="true" className="p-0" /> : null}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {sorted.length === 0 ? (
        <div className="px-5 py-8 text-center">
          <p className="text-sm text-muted">{t(empty ?? "Belum ada data.")}</p>
          {emptyAction ? <div className="mt-3 flex justify-center">{emptyAction}</div> : null}
        </div>
      ) : null}

      {pageSize > 0 && pageCount > 1 ? (
        <div className="flex items-center justify-between border-t border-line px-5 py-2.5 text-sm text-muted">
          <span>
            {sorted.length} {t("baris")}
          </span>

          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              disabled={safePage === 0}
              onClick={() => setPage(safePage - 1)}
            >
              ‹
            </Button>

            <span className="tabular-nums">
              {t("Halaman")} {safePage + 1} {t("dari")} {pageCount}
            </span>

            <Button
              variant="ghost"
              disabled={safePage >= pageCount - 1}
              onClick={() => setPage(safePage + 1)}
            >
              ›
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
