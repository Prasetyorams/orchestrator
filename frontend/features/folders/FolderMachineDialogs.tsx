"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DetailField } from "@/components/ui/DetailField";
import { Dialog, inputClass } from "@/components/ui/Dialog";
import { useNotify } from "@/components/ui/Notifications";
import { Badge, Button, ErrorNotice, getMachineStateLabel } from "@/components/ui/primitives";
import { describeRuntimes, getTotalRuntimes, refreshFolderMachines } from "@/features/folders/folderMachines";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { cn, dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderMachine, FolderNode } from "@/types/api";

/**
 * Daftarkan mesin ke folder ini — satu atau beberapa sekaligus. Yang
 * ditawarkan hanya mesin yang belum terdaftar dan tidak dinonaktifkan; di
 * Folder Saya, hanya mesin tempat robot pemiliknya bekerja (aturan server).
 */
export function AddMachineDialog({ folder, onClose }: { folder: FolderNode; onClose: () => void }) {
  const { t } = useT();
  const client = useQueryClient();
  const notify = useNotify();
  const { can } = usePermissions();

  const [searchText, setSearchText] = useState("");
  const [select, setSelect] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");

  const available = useQuery({
    queryKey: ["folderAvailableMachines", folder.id],
    queryFn: () => OpenOrchestratorApi.availableFolderMachines(folder.id),
  });

  const keyword = searchText.trim().toLowerCase();
  const list = (available.data ?? []).filter(
    (m) => !keyword || m.name.toLowerCase().includes(keyword) || (m.hostname ?? "").toLowerCase().includes(keyword),
  );
  // Yang terpilih tapi sudah tidak ditawarkan (data disegarkan) tidak ikut dikirim.
  const selection = (available.data ?? []).filter((m) => select.has(m.id)).map((m) => m.id);
  const areAllSelected = list.length > 0 && list.every((m) => select.has(m.id));

  const save = useMutation({
    mutationFn: () => OpenOrchestratorApi.addFolderMachines(folder.id, selection),
    onSuccess: () => {
      refreshFolderMachines(client, folder.id);
      notify(t("Machine berhasil ditambahkan ke Folder."));
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  function toggle(id: string) {
    const newValue = new Set(select);
    if (newValue.has(id)) newValue.delete(id);
    else newValue.add(id);
    setSelect(newValue);
  }

  function toggleAll() {
    const newValue = new Set(select);
    for (const m of list) {
      if (areAllSelected) newValue.delete(m.id);
      else newValue.add(m.id);
    }
    setSelect(newValue);
  }

  return (
    <Dialog
      title={t("Tambah Mesin ke Folder")}
      expanded
      onClose={onClose}
      width="max-w-2xl"
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button variant="primary" disabled={selection.length === 0 || save.isPending} onClick={() => save.mutate()}>
            {save.isPending
              ? t("Menyimpan...")
              : selection.length > 1
                ? t("Tambah {0} Mesin", selection.length)
                : t("Tambah Mesin")}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-muted">
        {t("Folder: {0}", folder.personal ? t("Folder Saya") : folder.name)}
      </p>

      {(available.data?.length ?? 0) > 6 ? (
        <input
          type="search"
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
          placeholder={t("Cari mesin...")}
          aria-label={t("Cari mesin...")}
          className={cn(inputClass, "mb-3")}
        />
      ) : null}

      {available.isLoading ? <p className="text-sm text-muted">{t("Memuat...")}</p> : null}
      <ErrorNotice message={available.isError ? errorText(available.error) : ""} className="mb-3" />

      {available.isSuccess && available.data.length === 0 ? (
        <p className="text-sm text-muted">
          {folder.personal
            ? t("Tidak ada mesin yang bisa ditambahkan. Di Folder Saya hanya bisa didaftarkan mesin tempat robot Anda sendiri bekerja.")
            : t("Tidak ada mesin yang bisa ditambahkan: semua mesin sudah terdaftar di folder ini atau dinonaktifkan.")}
        </p>
      ) : null}

      {list.length > 0 ? (
        <fieldset>
          <legend className="sr-only">{t("Mesin yang tersedia")}</legend>
          <label className="mb-1 flex cursor-pointer items-center gap-3 border-b border-line px-1 pb-2 text-sm text-muted">
            <input
              type="checkbox"
              checked={areAllSelected}
              onChange={toggleAll}
              aria-label={t("Pilih semua ({0})", list.length)}
              className="h-4 w-4 accent-brand"
            />
            {t("Pilih semua ({0})", list.length)}
          </label>
          <ul className="max-h-80 overflow-y-auto">
            {list.map((m) => {
              const details = describeRuntimes(m.runtimes, t);
              return (
                <li key={m.id}>
                  <label className="flex cursor-pointer items-start gap-3 rounded-lg px-1 py-2 hover:bg-slate-50">
                    <input
                      type="checkbox"
                      checked={select.has(m.id)}
                      onChange={() => toggle(m.id)}
                      aria-label={m.name}
                      className="mt-0.5 h-4 w-4 shrink-0 accent-brand"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-ink">{m.name}</span>
                        <Badge value={m.status} />
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {[m.hostname, m.type, details || t("Tanpa runtime"),
                          m.folderRobots > 0 ? t("{0} robot folder ini", m.folderRobots) : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </fieldset>
      ) : null}

      {available.isSuccess && available.data.length > 0 && list.length === 0 ? (
        <p className="text-sm text-muted">{t("Tidak ada mesin yang cocok.")}</p>
      ) : null}

      {can("machines.create") ? (
        <Link href="/tenant/robots/machines" className="mt-3 inline-block text-sm font-medium text-brand underline underline-offset-2">
          {t("Buat mesin baru")}
        </Link>
      ) : null}

      <ErrorNotice message={error} className="mt-3" />
    </Dialog>
  );
}

/** Rincian satu mesin folder ini — untuk semua yang boleh membuka folder, tanpa izin halaman Mesin. */
export function MachineDetailsDialog({ machine, onClose }: { machine: FolderMachine; onClose: () => void }) {
  const { t } = useT();
  const { can } = usePermissions();
  const details = describeRuntimes(machine.runtimes, t);

  return (
    <Dialog
      title={machine.name}
      expanded
      onClose={onClose}
      actions={<Button onClick={onClose}>{t("Tutup")}</Button>}
    >
      <dl className="grid gap-4 sm:grid-cols-2">
        <DetailField className="mt-0.5 break-words" label={t("Nama Host")} value={machine.hostname ?? "-"} />
        <DetailField className="mt-0.5 break-words" label={t("Tipe")} value={machine.type} />
        <div>
          <dt className="text-xs text-muted">{t("Status|mesin")}</dt>
          <dd className="mt-1">
            <Badge value={machine.status} />
          </dd>
        </div>
        <DetailField className="mt-0.5 break-words" label={t("Keadaan")} value={t(getMachineStateLabel(machine.state))} />
        <DetailField className="mt-0.5 break-words" label={t("Runtime")} value={details ? `${getTotalRuntimes(machine.runtimes)} · ${details}` : t("Tanpa runtime")} />
        <DetailField className="mt-0.5 break-words" label={t("Robot folder ini di mesin ini")} value={String(machine.folderRobots)} />
        <DetailField
          className="mt-0.5 break-words"
          label={t("Didaftarkan")}
          value={machine.assignedAt ? `${dateTimeOf(machine.assignedAt)}${machine.assignedBy ? ` · ${machine.assignedBy}` : ""}` : "-"}
        />
      </dl>

      {can("machines.read") ? (
        <Link
          href={`/tenant/robots/machines?ubah=${encodeURIComponent(machine.name)}`}
          className="mt-4 inline-block text-sm font-medium text-brand underline underline-offset-2"
        >
          {t("Buka konfigurasi mesin ini")}
        </Link>
      ) : null}
    </Dialog>
  );
}
