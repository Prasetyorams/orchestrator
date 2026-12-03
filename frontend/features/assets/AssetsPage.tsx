"use client";

import { useCallback, useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, EyeOff, FolderInput, KeyRound, Pencil, Trash2 } from "lucide-react";
import { FolderRequired, PageHeading } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { inputClass } from "@/components/ui/Dialog";
import { Badge, Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { AssetDialog } from "@/features/assets/AssetDialog";
import { MASK, TYPES } from "@/features/assets/assetTypes";
import { MoveDialog } from "@/features/folders/MoveDialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { cn, dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { Asset, FolderNode } from "@/types/api";

export function AssetsPage() {
  return <FolderRequired>{(folder) => <AssetsContent folder={folder} />}</FolderRequired>;
}

function AssetsContent({ folder }: { folder: FolderNode }) {
  const { t } = useT();
  const client = useQueryClient();
  const { can } = usePermissions();

  const [editing, setEditing] = useState<Asset | null>(null);
  const [newValue, setNewValue] = useState(false);
  const [moving, setMoving] = useState<Asset | null>(null);
  const [error, setError] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [expanded, setExpanded] = useState<Record<string, string>>({});

  // Alamat lama /robots/credentials meneruskan ke sini dengan ?tipe=Credential.
  // Dibaca sekali saat dipasang, lewat window — useSearchParams menuntut
  // pembungkus Suspense di seluruh halaman hanya untuk satu nilai awal ini.
  useEffect(() => {
    const type = new URLSearchParams(window.location.search).get("tipe");
    if (type && TYPES.includes(type)) setTypeFilter(type);
  }, []);

  const asset = useQuery({ queryKey: ["assets", folder.id], queryFn: () => OpenOrchestratorApi.assets(folder.id) });

  const refresh = useCallback(() => {
    client.invalidateQueries({ queryKey: ["assets"] });
    client.invalidateQueries({ queryKey: ["dashboard"] });
  }, [client]);

  const remove = useMutation({
    mutationFn: (name: string) => OpenOrchestratorApi.deleteAsset(name, folder.id),
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  /** Isi Secret diambil satu per satu, hanya saat diminta. */
  async function revealValue(name: string) {
    try {
      const r = await OpenOrchestratorApi.assetValue(name, folder.id);
      setExpanded((s) => ({ ...s, [name]: r.value ?? "" }));
    } catch (e) {
      setError(errorText(e));
    }
  }

  function hideValue(name: string) {
    setExpanded((s) => {
      const rest = { ...s };
      delete rest[name];
      return rest;
    });
  }

  const closeDialog = useCallback(() => {
    setNewValue(false);
    setEditing(null);
  }, []);

  const data = (asset.data ?? []).filter((a) => !typeFilter || a.type === typeFilter);

  return (
    <div>
      <PageHeading
        title={t("Assets")}
        actions={
          can("assets.create") ? (
            <Button variant="primary" onClick={() => setNewValue(true)}>
              {t("Tambah aset")}
            </Button>
          ) : null
        }
      >
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className={cn(inputClass, "w-40")}
          aria-label={t("Tipe")}
        >
          <option value="">{t("Semua tipe")}</option>
          {TYPES.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
      </PageHeading>

      <ErrorNotice message={error} className="mb-4" />

      <Card>
        <DataTable
          data={data}
          itemKey={(a) => a.name}
          onOpen={can("assets.update") ? setEditing : undefined}
          empty={asset.isLoading ? "Memuat..." : "Belum ada aset di folder ini."}
          columns={[
            { title: "Nama", cells: (a) => <span className="font-medium">{a.name}</span>, sortValue: (a) => a.name },
            { title: "Tipe", cells: (a) => <Badge value={a.type.toUpperCase()} />, sortValue: (a) => a.type },
            {
              title: "Nilai",
              cells: (a) => (
                <AssetValueCell
                  asset={a}
                  expanded={expanded[a.name]}
                  onView={() => revealValue(a.name)}
                  onClose={() => hideValue(a.name)}
                />
              ),
            },
            { title: "Keterangan", cells: (a) => <span className="text-muted">{a.description ?? "-"}</span> },
            {
              title: "Diubah",
              cells: (a) => <span className="text-muted">{dateTimeOf(a.updatedAt ?? a.createdAt)}</span>,
              sortValue: (a) => a.updatedAt ?? a.createdAt,
            },
            {
              title: "",
              cells: (a) => (
                <div className="flex justify-end gap-0.5">
                  {can("assets.update") ? (
                    <>
                      <IconButton label={t("Ubah")} onClick={() => setEditing(a)}>
                        <Pencil size={15} />
                      </IconButton>
                      <IconButton label={t("Pindahkan ke folder lain")} onClick={() => setMoving(a)}>
                        <FolderInput size={16} />
                      </IconButton>
                    </>
                  ) : null}
                  {can("assets.delete") ? (
                    <IconButton
                      label={t("Hapus")}
                      tone="danger"
                      onClick={() => {
                        if (window.confirm(`${t("Yakin menghapus")} "${a.name}"?`)) remove.mutate(a.name);
                      }}
                    >
                      <Trash2 size={16} />
                    </IconButton>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      </Card>

      <p className="mt-3 text-xs text-muted">
        {t(
          "Nilai yang dipakai bersama oleh banyak proses. Isi aset Secret dan kata sandi aset Credential tidak pernah tampil di daftar.",
        )}
      </p>

      {moving ? (
        <MoveDialog
          title={t("Pindahkan aset \"{0}\"", moving.name)}
          description={t("Sesudah dipindahkan, hanya pengguna dan robot di folder tujuan yang bisa membacanya.")}
          currentFolder={folder.id}
          onClose={() => setMoving(null)}
          onMove={async (destination) => {
            await OpenOrchestratorApi.moveAsset(moving.name, folder.id, destination);
            refresh();
          }}
        />
      ) : null}

      {newValue || editing ? (
        <AssetDialog
          key={editing?.name ?? "baru"}
          initial={editing}
          folder={folder}
          initialType={typeFilter || "Text"}
          onClose={closeDialog}
          onDone={() => {
            // Nilai Secret yang sedang terbuka mungkin baru saja diganti.
            if (editing) hideValue(editing.name);
            refresh();
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * Kolom nilai.
 *
 * - Text, Integer, Bool: nilainya apa adanya.
 * - Credential: nama pengguna, lalu kata sandi yang SELALU tersamar. Kata
 *   sandinya tidak pernah dikirim ke peramban — hanya robot yang memintanya
 *   lewat Get Credential yang menerimanya — jadi yang ada di layar memang
 *   bukan kata sandinya, hanya tanda bahwa kata sandinya ada.
 * - Secret: tersamar, dengan tombol mata untuk membukanya satu per satu dan
 *   menutupnya lagi.
 */
function AssetValueCell({
  asset,
  expanded,
  onView,
  onClose,
}: {
  asset: Asset;
  expanded: string | undefined;
  onView: () => void;
  onClose: () => void;
}) {
  const { t } = useT();

  if (asset.type === "Credential") {
    return (
      <span className="inline-flex items-center gap-2 text-xs">
        <KeyRound size={13} className="shrink-0 text-muted" />
        <span className="font-medium text-ink">{asset.username || t("(kosong)")}</span>
        <span className="text-muted">·</span>
        {asset.hasValue ? (
          <code className="font-mono tracking-wider text-muted" aria-label={t("Kata sandi")}>
            {MASK}
          </code>
        ) : (
          <span className="italic text-muted">{t("Tanpa kata sandi")}</span>
        )}
      </span>
    );
  }

  if (asset.type === "Secret") {
    if (!asset.hasValue) return <span className="text-xs italic text-muted">{t("(kosong)")}</span>;

    const isRevealed = expanded !== undefined;

    return (
      <span className="inline-flex items-center gap-1">
        <code className={cn("font-mono text-xs", !isRevealed && "tracking-wider text-muted")}>
          {isRevealed ? expanded || t("(kosong)") : MASK}
        </code>
        <IconButton label={isRevealed ? t("Sembunyikan") : t("Tampilkan")} onClick={isRevealed ? onClose : onView}>
          {isRevealed ? <EyeOff size={14} /> : <Eye size={14} />}
        </IconButton>
      </span>
    );
  }

  return <code className="font-mono text-xs">{asset.valueText ?? "-"}</code>;
}
