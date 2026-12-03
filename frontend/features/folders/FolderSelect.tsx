"use client";

import { inputClass } from "@/components/ui/Dialog";
import { flattenTree } from "@/features/folders/folderTree";
import { useFolder } from "@/lib/folderContext";
import { useT } from "@/lib/i18n";

/**
 * Pilihan folder berbentuk pohon, dengan &lt;select&gt; biasa.
 *
 * - "open": folder yang boleh dibuka, termasuk Folder Saya — tujuan
 *   memindahkan proses, aset, antrean, atau ember.
 * - "parent": semua folder bersama — induk sebuah folder. Folder Saya tidak
 *   pernah bisa menjadi induk.
 */
export function FolderSelect({
  value,
  onChange,
  choices,
  root,
  hide,
  disabled,
  id,
}: {
  value: string;
  onChange: (id: string) => void;
  choices: "open" | "parent";
  /** Teks untuk pilihan kosong, mis. "(akar)". Tanpa ini tidak ada pilihan kosong. */
  root?: string;
  /** Folder yang tidak boleh dipilih. */
  hide?: Set<string>;
  disabled?: boolean;
  id?: string;
}) {
  const { t } = useT();
  const { tree, accessibleFolders } = useFolder();

  const sharedFolders = choices === "parent" ? (tree?.folders ?? []) : accessibleFolders.filter((f) => !f.personal);
  const row = flattenTree(sharedFolders).filter((b) => !hide?.has(b.node.id));
  const personalFolder = choices === "open" ? accessibleFolders.find((f) => f.personal) : undefined;

  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className={inputClass}>
      {root !== undefined ? <option value="">{root}</option> : null}

      {row.map(({ node, depth }) => (
        // Spasi tak-putus: spasi biasa di awal teks <option> dibuang peramban.
        <option key={node.id} value={node.id} disabled={node.accessible === false}>
          {`${"\u00a0".repeat(depth * 3)}${node.name}`}
        </option>
      ))}

      {personalFolder && !hide?.has(personalFolder.id) ? <option value={personalFolder.id}>{t("Folder Saya")}</option> : null}
    </select>
  );
}
