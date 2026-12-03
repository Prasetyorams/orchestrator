"use client";

import { useRef, useState } from "react";
import { CloudUpload, FileArchive, X } from "lucide-react";
import { IconButton } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { cn, formatFileSize } from "@/lib/utils";

/**
 * Pilih satu berkas untuk diunggah: seret ke kotaknya atau klik untuk
 * memilih, lalu berkas yang terpilih dan kemajuan kirimannya. Dipakai Unggah
 * Paket (V17) dan Unggah Library (V20).
 *
 * @param progress null: tidak sedang mengunggah; 0..1: bagian yang sudah terkirim
 * @param isChecking teks sesudah seluruh berkas terkirim, selagi server membaca dan menyimpannya
 */
export function FilePicker({
  accept,
  title,
  hint,
  file,
  progress,
  isChecking,
  onSelect,
  onDelete,
}: {
  accept: string;
  title: string;
  hint: string;
  file: File | null;
  progress: number | null;
  isChecking: string;
  onSelect: (f: File | null | undefined) => void;
  onDelete: () => void;
}) {
  const { t } = useT();
  const fileInput = useRef<HTMLInputElement>(null);
  const [isDragging, setDragging] = useState(false);

  const isUploading = progress !== null;
  const percent = Math.round((progress ?? 0) * 100);

  return (
    <>
      <div
        role="button"
        tabIndex={0}
        aria-disabled={isUploading}
        onClick={() => !isUploading && fileInput.current?.click()}
        onKeyDown={(e) => {
          if ((e.key === "Enter" || e.key === " ") && !isUploading) {
            e.preventDefault();
            fileInput.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!isUploading) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!isUploading) onSelect(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          "flex flex-col items-center justify-center rounded-lg border-2 border-dashed px-4 py-7 text-center transition",
          isDragging ? "border-brand bg-brandSoft" : "border-line hover:border-brandLine",
          isUploading ? "cursor-not-allowed opacity-60" : "cursor-pointer",
        )}
      >
        <CloudUpload size={28} className="mb-2 text-muted" />
        <p className="text-sm font-medium text-ink">{title}</p>
        <p className="text-xs text-muted">{hint}</p>
        <input
          ref={fileInput}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => {
            onSelect(e.target.files?.[0]);
            // Dikosongkan supaya berkas yang SAMA bisa dipilih lagi sesudah diperbaiki.
            e.target.value = "";
          }}
        />
      </div>

      {file ? (
        <div className="mt-3 flex items-center gap-3 rounded-lg border border-line px-3 py-2">
          <FileArchive size={18} className="shrink-0 text-muted" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-ink" title={file.name}>
              {file.name}
            </p>
            <p className="text-xs tabular-nums text-muted">{formatFileSize(file.size)}</p>
          </div>
          {!isUploading ? (
            <IconButton label={t("Hapus pilihan")} onClick={onDelete}>
              <X size={15} />
            </IconButton>
          ) : null}
        </div>
      ) : null}

      {isUploading ? (
        <div className="mt-3">
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-2 overflow-hidden rounded-full bg-line"
          >
            <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${percent}%` }} />
          </div>
          <p className="mt-1 text-xs text-muted">
            {progress >= 1 ? isChecking : t("Mengunggah... {0}%", percent)}
          </p>
        </div>
      ) : null}
    </>
  );
}
