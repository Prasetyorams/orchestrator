"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Trash2 } from "lucide-react";
import { DataTable } from "@/components/ui/DataTable";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Button, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { dateTimeOf, formatFileSize } from "@/lib/utils";
import { download, errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { Bucket, FolderNode } from "@/types/api";

export function BucketDialog({ folder, onClose, onDone }: { folder: FolderNode; onClose: () => void; onDone: () => void }) {
  const { t } = useT();

  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: () =>
      OpenOrchestratorApi.saveBucket({ name: name.trim(), description: description.trim() || undefined, folderId: folder.id }),
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  function send() {
    setError("");
    if (!name.trim()) return setError(t("Nama ember wajib diisi."));

    save.mutate();
  }

  return (
    <Dialog
      title={t("Tambah ember")}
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
      <LabeledInput label={t("Nama")} hint={t("Nama ember unik untuk seluruh penyewa: robot memanggilnya lewat nama.")}>
        <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
      </LabeledInput>

      <LabeledInput label={t("Keterangan")}>
        <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
      </LabeledInput>

      <ErrorNotice message={error} />
    </Dialog>
  );
}

export function FilesDialog({ bucket, onClose }: { bucket: Bucket | null; onClose: () => void }) {
  const { t } = useT();
  const { can } = usePermissions();
  const client = useQueryClient();
  const [error, setError] = useState("");

  const file = useQuery({
    queryKey: ["bucketFiles", bucket?.name],
    queryFn: () => OpenOrchestratorApi.bucketFiles(bucket!.name),
    enabled: !!bucket,
  });

  function refresh() {
    client.invalidateQueries({ queryKey: ["bucketFiles", bucket?.name] });
    client.invalidateQueries({ queryKey: ["buckets"] });
  }

  const remove = useMutation({
    mutationFn: (id: string) => OpenOrchestratorApi.deleteBucketFile(bucket!.name, id),
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  const upload = useMutation({
    mutationFn: (f: File) =>
      new Promise<void>((resolve, reject) => {
        const reader = new FileReader();

        reader.onerror = () => reject(new Error(t("Berkasnya tidak bisa dibaca.")));

        reader.onload = async () => {
          // Hasilnya berbentuk data URL; yang dikirim hanya bagian sesudah
          // koma, karena awalannya bukan bagian dari isi berkasnya.
          const b64 = String(reader.result).split(",")[1] ?? "";

          try {
            await OpenOrchestratorApi.uploadBucketFile(bucket!.name, {
              fileName: f.name,
              contentBase64: b64,
              contentType: f.type || "application/octet-stream",
            });
            resolve();
          } catch (e) {
            reject(e);
          }
        };

        reader.readAsDataURL(f);
      }),
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  if (!bucket) return null;

  return (
    <Dialog
      title={bucket.name}
      expanded
      onClose={onClose}
      width="max-w-3xl"
      actions={
        can("buckets.update") ? (
          <label className="inline-flex cursor-pointer items-center justify-center rounded-lg bg-brand px-3.5 py-2 text-sm font-medium text-white hover:bg-brandHover">
            {upload.isPending ? t("Memuat...") : t("Unggah")}
            <input
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) upload.mutate(f);

                // Dikosongkan supaya memilih berkas yang SAMA dua kali tetap
                // memicu onChange; tanpa ini unggah ulang terlihat tidak bekerja.
                e.target.value = "";
              }}
            />
          </label>
        ) : undefined
      }
    >
      <ErrorNotice message={error} className="mb-3" />

      <DataTable
        data={file.data ?? []}
        itemKey={(b) => b.id}
        pageSize={20}
        empty={file.isFetching ? "Memuat..." : "Ember ini masih kosong."}
        columns={[
          { title: "Nama", cells: (b) => <span className="font-medium">{b.fileName}</span>, sortValue: (b) => b.fileName },
          {
            title: "Ukuran",
            cells: (b) => <span className="tabular-nums text-muted">{formatFileSize(b.sizeBytes)}</span>,
            sortValue: (b) => b.sizeBytes,
          },
          {
            title: "Diunggah",
            cells: (b) => <span className="text-muted">{dateTimeOf(b.uploadedAt)}</span>,
            sortValue: (b) => b.uploadedAt,
          },
          { title: "Oleh", cells: (b) => <span className="text-muted">{b.uploadedBy ?? "-"}</span> },
          {
            title: "",
            cells: (b) => (
              <div className="flex justify-end gap-0.5">
                <IconButton
                  label={t("Unduh")}
                  onClick={() =>
                    // Alamat penuh ke API, bukan jalur relatif: unduh() tidak
                    // memakai baseURL, dan jalur relatif akan mendarat di
                    // server dasbor, bukan di OpenOrchestrator.
                    download(OpenOrchestratorApi.bucketFileUrl(bucket.name, b.id), b.fileName).catch((e) => setError(errorText(e)))
                  }
                >
                  <Download size={16} />
                </IconButton>
                {can("buckets.delete") ? (
                  <IconButton
                    label={t("Hapus")}
                    tone="danger"
                    onClick={() => {
                      if (window.confirm(`${t("Yakin menghapus")} "${b.fileName}"?`)) remove.mutate(b.id);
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
    </Dialog>
  );
}
