"use client";

import { useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Button, ErrorNotice } from "@/components/ui/primitives";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode } from "@/types/api";

/**
 * Tugaskan robot yang sudah ada ke folder ini, tanpa meninggalkan Start Job.
 * Robot baru dibuat di Tenant › Robot; yang di sini hanya penugasannya.
 */
export function AssignRobotDialog({
  folder,
  onClose,
  onDone,
}: {
  folder: FolderNode;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const { can } = usePermissions();
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  const members = useQuery({ queryKey: ["folder-members", folder.id], queryFn: () => OpenOrchestratorApi.folderMembers(folder.id) });
  const all = useQuery({ queryKey: ["robots", "semua"], queryFn: () => OpenOrchestratorApi.robots(), enabled: can("robots.read") });

  const assigned = new Set((members.data?.robots ?? []).map((r) => r.name));
  const candidates = (all.data ?? []).filter((r) => !assigned.has(r.name));
  const canConfigure = members.data?.canManageRobots ?? false;

  const save = useMutation({
    mutationFn: () => OpenOrchestratorApi.assignRobot(folder.id, name),
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  return (
    <Dialog
      title={t("Tugaskan akun robot ke folder ini")}
      expanded
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button
            variant="primary"
            onClick={() => (name ? save.mutate() : setError(t("Pilih robotnya dulu.")))}
            disabled={save.isPending || !canConfigure}
          >
            {save.isPending ? t("Menyimpan...") : t("Tugaskan")}
          </Button>
        </>
      }
    >
      {members.isSuccess && !canConfigure ? (
        <p className="mb-3 text-sm text-muted">{t("Anda tidak bisa mengatur robot folder ini. Minta pengelola folder menugaskannya.")}</p>
      ) : (
        <LabeledInput
          label={t("Robot|satu")}
          hint={t("Robot yang ditugaskan ke folder ini bisa mengambil job prosesnya, selama mesinnya juga terdaftar di folder ini.")}
        >
          <select value={name} onChange={(e) => setName(e.target.value)} className={inputClass} disabled={!canConfigure}>
            <option value="">—</option>
            {candidates.map((r) => (
              <option key={r.name} value={r.name}>
                {`${r.name} · ${r.type}${r.machineName ? ` · ${r.machineName}` : ""}`}
              </option>
            ))}
          </select>
        </LabeledInput>
      )}

      {all.isSuccess && candidates.length === 0 && canConfigure ? (
        <p className="mb-2 text-sm text-muted">{t("Semua robot sudah ditugaskan ke folder ini.")}</p>
      ) : null}

      {can("robots.create") ? (
        <Link href="/tenant/robots" className="text-sm font-medium text-brand underline underline-offset-2">
          {t("Buat robot baru")}
        </Link>
      ) : null}

      <ErrorNotice message={error} className="mt-3" />
    </Dialog>
  );
}
