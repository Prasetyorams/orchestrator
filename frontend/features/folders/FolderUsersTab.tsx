"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { UserMinus } from "lucide-react";
import { DataTable } from "@/components/ui/DataTable";
import { inputClass } from "@/components/ui/Dialog";
import { Badge, Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { RoleBadges } from "@/components/ui/RoleBadges";
import { useT } from "@/lib/i18n";
import { cn, dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderMembers, FolderNode } from "@/types/api";

// ---------------------------------------------------------------------
// Pengguna
// ---------------------------------------------------------------------

export function UsersTab({ folder, members }: { folder: FolderNode; members: FolderMembers }) {
  const { t } = useT();
  const client = useQueryClient();

  const [choices, setChoices] = useState("");
  const [error, setError] = useState("");

  const all = useQuery({ queryKey: ["users"], queryFn: OpenOrchestratorApi.users, enabled: members.canManageUsers });

  const assigned = new Set(members.users.map((u) => u.username));
  const available = (all.data ?? []).filter((u) => !assigned.has(u.username));

  function refresh() {
    client.invalidateQueries({ queryKey: ["folderMembers", folder.id] });
    client.invalidateQueries({ queryKey: ["users"] });
    client.invalidateQueries({ queryKey: ["dashboard"] });
  }

  const assign = useMutation({
    mutationFn: (username: string) => OpenOrchestratorApi.assignUser(folder.id, username),
    onSuccess: () => {
      setChoices("");
      refresh();
    },
    onError: (e) => setError(errorText(e)),
  });

  const detach = useMutation({
    mutationFn: (username: string) => OpenOrchestratorApi.unassignUser(folder.id, username),
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  return (
    <div className="space-y-4">
      {members.canManageUsers ? (
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={choices}
            onChange={(e) => setChoices(e.target.value)}
            aria-label={t("Pengguna")}
            className={cn(inputClass, "w-64")}
          >
            <option value="">{t("Pilih pengguna...")}</option>
            {available.map((u) => (
              <option key={u.username} value={u.username}>
                {`${u.displayName} (@${u.username})`}
              </option>
            ))}
          </select>
          <Button variant="primary" disabled={!choices || assign.isPending} onClick={() => assign.mutate(choices)}>
            {t("Tugaskan pengguna")}
          </Button>
        </div>
      ) : null}

      <ErrorNotice message={error} />

      <Card>
        <DataTable
          data={members.users}
          itemKey={(u) => u.username}
          pageSize={0}
          empty="Belum ada pengguna yang ditugaskan ke folder ini."
          columns={[
            {
              title: "Nama pengguna",
              cells: (u) => <span className="font-medium">{u.username}</span>,
              sortValue: (u) => u.username,
            },
            { title: "Nama", cells: (u) => u.displayName, sortValue: (u) => u.displayName },
            { title: "Peran", cells: (u) => <RoleBadges user={u} /> },
            {
              title: "Status",
              cells: (u) => (
                <Badge value={u.isActive ? "AVAILABLE" : "STOPPED"} label={t(u.isActive ? "Aktif" : "Nonaktif")} />
              ),
            },
            { title: "Ditugaskan", cells: (u) => <span className="text-muted">{dateTimeOf(u.assignedAt)}</span> },
            {
              title: "",
              cells: (u) =>
                members.canManageUsers ? (
                  <div className="flex justify-end">
                    <IconButton
                      label={t("Lepas dari folder ini")}
                      tone="danger"
                      onClick={() => {
                        if (window.confirm(t("Lepas \"{0}\" dari folder ini? Ia tidak akan melihat folder ini lagi.", u.username))) {
                          detach.mutate(u.username);
                        }
                      }}
                    >
                      <UserMinus size={16} />
                    </IconButton>
                  </div>
                ) : null,
            },
          ]}
        />
      </Card>

      <p className="text-xs text-muted">
        {t("Administrator selalu bisa membuka semua folder bersama. Pengguna lain hanya melihat folder tempat ia ditugaskan.")}
      </p>
    </div>
  );
}
