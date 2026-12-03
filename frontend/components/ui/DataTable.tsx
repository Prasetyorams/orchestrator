"use client";

import { type ReactNode, useMemo, useState } from "react";
import { ChevronDown, ChevronsUpDown, ChevronUp } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";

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
}: Props<T>) {
  const { t } = useT();

  const cellSpacing = isDense ? "px-3 first:pl-5 last:pr-5" : "px-5";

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
        <table className="w-full text-left text-sm">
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

              {columns.map((k) => (
                <th
                  key={k.title}
                  onClick={() => changeSort(k)}
                  className={cn(
                    "py-2.5 text-xs font-medium uppercase tracking-wide text-muted",
                    cellSpacing,
                    k.sortValue && "cursor-pointer select-none hover:text-ink",
                    k.cssClass,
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
                </th>
              ))}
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

                  {columns.map((column) => (
                    <td key={column.title} className={cn("py-3 align-middle", cellSpacing, column.cssClass)}>
                      {column.cells(row)}
                    </td>
                  ))}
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
