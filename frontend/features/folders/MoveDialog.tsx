"use client";

import { useMemo, useState } from "react";
import { Dialog, LabeledInput } from "@/components/ui/Dialog";
import { Button, ErrorNotice } from "@/components/ui/primitives";
import { FolderSelect } from "@/features/folders/FolderSelect";
import { useFolder } from "@/lib/folderContext";
import { useT } from "@/lib/i18n";
import { errorText } from "@/services/httpClient";

/**
 * Pindahkan satu barang — proses, antrean, aset, ember — ke folder lain.
 *
 * Folder asalnya tidak ada di pilihan: memindah ke tempat yang sama bukan
 * pindahan, dan tombol yang tidak melakukan apa-apa membuat orang mengira
 * ada yang rusak.
 */
export function MoveDialog({
  title,
  description,
  currentFolder,
  onMove,
  onClose,
}: {
  title: string;
  /** Akibat yang perlu diketahui sebelum memindah, mis. "Pemicu dan riwayatnya ikut pindah." */
  description?: string;
  currentFolder: string | null;
  onMove: (folderId: string) => Promise<unknown>;
  onClose: () => void;
}) {
  const { t } = useT();
  const { accessibleFolders } = useFolder();

  const hide = useMemo(() => new Set(currentFolder ? [currentFolder] : []), [currentFolder]);
  const isFirst = accessibleFolders.find((f) => f.id !== currentFolder)?.id ?? "";

  const [destination, setDestination] = useState(isFirst);
  const [error, setError] = useState("");
  const [isBusy, setBusy] = useState(false);

  async function send() {
    if (!destination) return setError(t("Pilih folder tujuannya dulu."));

    setBusy(true);
    setError("");

    try {
      await onMove(destination);
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      title={title}
      expanded
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button variant="primary" onClick={send} disabled={isBusy || !destination}>
            {t("Pindahkan")}
          </Button>
        </>
      }
    >
      {isFirst ? (
        <LabeledInput label={t("Folder tujuan")} hint={description}>
          <FolderSelect value={destination} onChange={setDestination} choices="open" hide={hide} />
        </LabeledInput>
      ) : (
        <p className="text-sm text-muted">{t("Tidak ada folder lain yang bisa Anda buka.")}</p>
      )}

      <ErrorNotice message={error} className="mt-2" />
    </Dialog>
  );
}
