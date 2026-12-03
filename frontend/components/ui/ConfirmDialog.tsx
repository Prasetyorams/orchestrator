"use client";

import type { ReactNode } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Button, ErrorNotice } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";

/**
 * "Yakin?" untuk aksi yang tidak bisa dibatalkan — dengan penjelasan APA
 * yang akan terjadi, bukan hanya pertanyaannya.
 *
 * window.confirm tidak cukup di sini: teksnya tidak bisa diformat, tombolnya
 * selalu "OK", dan galat dari server tidak punya tempat untuk tampil — dialog
 * tertutup dan kegagalannya hilang.
 */
export function ConfirmDialog({
  title,
  children,
  label,
  isDanger = false,
  isBusy = false,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  children: ReactNode;
  /** Tulisan tombol yang menjalankan aksinya, mis. "Matikan". */
  label: string;
  isDanger?: boolean;
  isBusy?: boolean;
  error?: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const { t } = useT();

  return (
    <Dialog
      title={title}
      expanded
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button variant={isDanger ? "danger" : "primary"} onClick={onConfirm} disabled={isBusy}>
            {isBusy ? t("Memproses...") : label}
          </Button>
        </>
      }
    >
      <div className="space-y-2 text-sm text-ink">{children}</div>
      <ErrorNotice message={error} className="mt-3" />
    </Dialog>
  );
}
