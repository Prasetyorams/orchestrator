"use client";

import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Button, ErrorNotice } from "@/components/ui/primitives";
import { FolderSelect } from "@/features/folders/FolderSelect";
import { collectSubtreeIds } from "@/features/folders/folderTree";
import { useFolder } from "@/lib/folderContext";
import { useT } from "@/lib/i18n";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode } from "@/types/api";

/**
 * Buat atau sunting folder bersama: nama, keterangan, dan induknya.
 *
 * Induk dipilih dari pohon yang sama dengan bilah folder. Saat menyunting,
 * folder itu sendiri dan seluruh keturunannya tidak ada di pilihan — memindah
 * folder ke dalam cabangnya sendiri akan memutusnya dari pohon, dan server
 * menolaknya juga.
 */
export function FolderDialog({
  initial,
  initialParent,
  onClose,
  onDone,
}: {
  /** Folder yang disunting; kosong berarti membuat folder baru. */
  initial?: FolderNode | null;
  initialParent?: string | null;
  onClose: () => void;
  onDone?: (id: string) => void;
}) {
  const { t } = useT();
  const client = useQueryClient();
  const { tree } = useFolder();

  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [parent, setParent] = useState(initial ? (initial.parentId ?? "") : (initialParent ?? ""));
  const [error, setError] = useState("");

  const hide = useMemo(
    () => (initial ? collectSubtreeIds(tree?.folders ?? [], initial.id) : undefined),
    [initial, tree?.folders],
  );

  const save = useMutation({
    mutationFn: async () => {
      const body = { name: name.trim(), description: description.trim(), parentId: parent || null };

      if (initial) {
        await OpenOrchestratorApi.updateFolder(initial.id, body);
        return initial.id;
      }

      return (await OpenOrchestratorApi.createFolder(body)).id;
    },
    onSuccess: async (id) => {
      await client.invalidateQueries({ queryKey: ["folders"] });
      onDone?.(id);
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  function send() {
    setError("");
    if (!name.trim()) return setError(t("Nama folder wajib diisi."));
    if (name.includes("/") || name.includes("\\")) return setError(t("Nama folder tidak boleh memuat garis miring."));

    save.mutate();
  }

  return (
    <Dialog
      title={initial ? `${t("Sunting folder")} — ${initial.name}` : t("Folder baru")}
      expanded
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button variant="primary" onClick={send} disabled={save.isPending}>
            {save.isPending ? t("Menyimpan...") : t("Simpan")}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <LabeledInput label={t("Nama")}>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={inputClass} />
        </LabeledInput>

        <LabeledInput label={t("Keterangan")}>
          <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={400} className={inputClass} />
        </LabeledInput>

        <LabeledInput
          label={t("Induk")}
          hint={
            initial?.isDefault
              ? t("Folder bawaan harus tetap di akar.")
              : initial
                ? undefined
                : t("Folder baru mewarisi pengguna dan robot induknya.")
          }
        >
          <FolderSelect
            value={parent}
            onChange={setParent}
            choices="parent"
            root={t("(Akar — tanpa induk)")}
            hide={hide}
            disabled={!!initial?.isDefault}
          />
        </LabeledInput>

        <ErrorNotice message={error} className="mt-2" />

        {/* Supaya Enter di isian mana pun ikut menyimpan. */}
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true" />
      </form>
    </Dialog>
  );
}
