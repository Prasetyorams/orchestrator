"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { DataTable } from "@/components/ui/DataTable";
import { inputClass } from "@/components/ui/Dialog";
import { useNotify } from "@/components/ui/Notifications";
import { Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { refreshFolderMachines } from "@/features/folders/folderMachines";
import { useT } from "@/lib/i18n";
import { cn, dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderMembers, FolderNode } from "@/types/api";

// ---------------------------------------------------------------------
// Robot
// ---------------------------------------------------------------------

export function RobotsTab({ folder, members }: { folder: FolderNode; members: FolderMembers }) {
  const { t } = useT();
  const client = useQueryClient();
  const notify = useNotify();

  const [choices, setChoices] = useState("");
  const [error, setError] = useState("");

  const all = useQuery({
    queryKey: ["robots", "semua"],
    queryFn: () => OpenOrchestratorApi.robots(),
    enabled: members.canManageRobots,
  });

  const assigned = new Set(members.robots.map((r) => r.name));
  const available = (all.data ?? []).filter((r) => !assigned.has(r.name));

  function refresh() {
    client.invalidateQueries({ queryKey: ["folderMembers", folder.id] });
    client.invalidateQueries({ queryKey: ["robots"] });
    client.invalidateQueries({ queryKey: ["dashboard"] });
  }

  const assign = useMutation({
    mutationFn: (name: string) => OpenOrchestratorApi.assignRobot(folder.id, name),
    onSuccess: () => {
      setChoices("");
      refresh();
    },
    onError: (e) => setError(errorText(e)),
  });

  const detach = useMutation({
    mutationFn: (name: string) => OpenOrchestratorApi.unassignRobot(folder.id, name),
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  // Robot yang mesinnya belum terdaftar tidak mengambil job folder ini (V12):
  // mendaftarkannya cukup satu klik dari sini.
  const register = useMutation({
    mutationFn: (machineId: string) => OpenOrchestratorApi.addFolderMachines(folder.id, [machineId]),
    onSuccess: () => {
      refreshFolderMachines(client, folder.id);
      notify(t("Machine berhasil ditambahkan ke Folder."));
    },
    onError: (e) => setError(errorText(e)),
  });

  return (
    <div className="space-y-4">
      {members.canManageRobots ? (
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={choices}
            onChange={(e) => setChoices(e.target.value)}
            aria-label={t("Robot|satu")}
            className={cn(inputClass, "w-64")}
          >
            <option value="">{t("Pilih robot...")}</option>
            {available.map((r) => (
              <option key={r.name} value={r.name}>
                {`${r.name}${r.machineName ? ` (${r.machineName})` : ""}`}
              </option>
            ))}
          </select>
          <Button variant="primary" disabled={!choices || assign.isPending} onClick={() => assign.mutate(choices)}>
            {t("Tugaskan robot")}
          </Button>
        </div>
      ) : null}

      <ErrorNotice message={error} />

      <Card>
        <DataTable
          data={members.robots}
          itemKey={(r) => r.name}
          pageSize={0}
          empty="Belum ada robot yang ditugaskan ke folder ini. Pekerjaannya akan menunggu sampai ada."
          columns={[
            { title: "Robot|satu", cells: (r) => <span className="font-medium">{r.name}</span>, sortValue: (r) => r.name },
            {
              title: "Mesin|satu",
              cells: (r) => (
                <div>
                  <span className="text-muted">{r.machineName ?? "-"}</span>
                  {r.machineId && r.machineRegistered === false ? (
                    <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-warn">
                      <span>{t("Mesin ini belum terdaftar di folder ini; robot ini tidak mengambil job folder ini.")}</span>
                      {members.canManageMachines ? (
                        <button
                          type="button"
                          disabled={register.isPending}
                          onClick={() => register.mutate(r.machineId!)}
                          className="font-medium text-brand underline underline-offset-2 disabled:opacity-60"
                        >
                          {t("Daftarkan mesin")}
                        </button>
                      ) : null}
                    </p>
                  ) : null}
                </div>
              ),
            },
            { title: "Tipe", cells: (r) => r.type },
            { title: "Ditugaskan", cells: (r) => <span className="text-muted">{dateTimeOf(r.assignedAt)}</span> },
            {
              title: "",
              cells: (r) =>
                members.canManageRobots ? (
                  <div className="flex justify-end">
                    <IconButton
                      label={t("Lepas dari folder ini")}
                      tone="danger"
                      onClick={() => {
                        if (window.confirm(t("Lepas robot \"{0}\" dari folder ini? Robot itu tidak akan mengambil pekerjaan folder ini lagi.", r.name))) {
                          detach.mutate(r.name);
                        }
                      }}
                    >
                      <X size={16} />
                    </IconButton>
                  </div>
                ) : null,
            },
          ]}
        />
      </Card>

      <p className="text-xs text-muted">
        {t("Robot baru yang tersambung untuk pertama kali selalu masuk ke folder Shared. Subfolder baru mewarisi robot induknya saat dibuat.")}
      </p>
    </div>
  );
}
