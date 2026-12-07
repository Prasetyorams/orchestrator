"use client";

import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { Toolbar } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { Badge, Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { RoleBadges, rolesOf } from "@/components/ui/RoleBadges";
import { UserDialog } from "@/features/users/UserDialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { User } from "@/types/api";

export function UsersPage() {
  const { t } = useT();
  const { can } = usePermissions();
  const client = useQueryClient();

  const [editing, setEditing] = useState<User | null>(null);
  const [newValue, setNewValue] = useState(false);
  const [error, setError] = useState("");

  const user = useQuery({ queryKey: ["users"], queryFn: OpenOrchestratorApi.users });
  const role = useQuery({ queryKey: ["roles"], queryFn: OpenOrchestratorApi.roles });

  const remove = useMutation({
    mutationFn: OpenOrchestratorApi.deleteUser,
    onSuccess: () => client.invalidateQueries({ queryKey: ["users"] }),
    onError: (e) => setError(errorText(e)),
  });

  const close = useCallback(() => {
    setNewValue(false);
    setEditing(null);
  }, []);

  return (
    <div>
      <Toolbar
        actions={
          can("users.create") ? (
            <Button variant="primary" onClick={() => setNewValue(true)}>
              {t("Tambah pengguna")}
            </Button>
          ) : null
        }
      >
        <p className="text-sm text-muted">
          {t("Pengguna baru langsung ditugaskan ke folder Shared. Atur folder lainnya di Setelan setiap folder.")}
        </p>
      </Toolbar>

      <ErrorNotice message={error} className="mb-4" />

      <Card>
        <DataTable
          data={user.data ?? []}
          itemKey={(u) => u.username}
          onOpen={can("users.update") ? setEditing : undefined}
          empty={user.isLoading ? "Memuat..." : "Belum ada data."}
          columns={[
            {
              title: "Nama pengguna",
              cells: (u) => <span className="font-medium">{u.username}</span>,
              sortValue: (u) => u.username,
            },
            { title: "Nama", cells: (u) => u.displayName, sortValue: (u) => u.displayName },
            { title: "Peran", cells: (u) => <RoleBadges user={u} />, sortValue: (u) => rolesOf(u).join(", ") },
            {
              title: "Metode masuk",
              cells: (u) =>
                u.authProvider === "AD" ? (
                  <span title={u.adObjectGuid ? `objectGUID ${u.adObjectGuid}` : undefined}>
                    <span className="font-medium">{t("Windows AD")}</span>
                    <span className="text-muted"> · {u.adUsername}</span>
                    {!u.adObjectGuid ? <span className="ml-1 text-xs text-warn">({t("belum tertaut")})</span> : null}
                  </span>
                ) : (
                  <span className="text-muted">{t("Akun lokal")}</span>
                ),
              sortValue: (u) => u.authProvider ?? "LOCAL",
            },
            {
              title: "Folder",
              cells: (u) =>
                u.folders?.length ? (
                  <span className="text-muted" title={u.folders.join(", ")}>
                    {u.folders.length > 3 ? `${u.folders.slice(0, 3).join(", ")} +${u.folders.length - 3}` : u.folders.join(", ")}
                  </span>
                ) : (
                  <span className="text-muted">-</span>
                ),
            },
            {
              title: "Status",
              cells: (u) => (
                <span className="inline-flex flex-wrap items-center gap-1">
                  <Badge value={u.isActive ? "AVAILABLE" : "STOPPED"} label={t(u.isActive ? "Aktif" : "Nonaktif")} />
                  {u.mustChangePassword ? <Badge value="PENDING" label={t("Wajib ganti sandi")} /> : null}
                </span>
              ),
              sortValue: (u) => String(u.isActive),
            },
            {
              title: "Masuk terakhir",
              cells: (u) => <span className="text-muted">{dateTimeOf(u.lastLoginAt)}</span>,
              sortValue: (u) => u.lastLoginAt,
            },
            {
              title: "",
              cells: (u) => (
                <div className="flex justify-end gap-0.5">
                  {can("users.update") ? (
                    <IconButton label={t("Ubah")} onClick={() => setEditing(u)}>
                      <Pencil size={15} />
                    </IconButton>
                  ) : null}
                  {can("users.delete") ? (
                    <IconButton
                      label={t("Hapus")}
                      tone="danger"
                      onClick={() => {
                        if (window.confirm(`${t("Yakin menghapus")} "${u.username}"?`)) remove.mutate(u.username);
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

      {newValue || editing ? (
        <UserDialog
          key={editing?.username ?? "baru"}
          initial={editing}
          role={(role.data ?? []).map((p) => p.name)}
          onClose={close}
          onDone={() => client.invalidateQueries({ queryKey: ["users"] })}
        />
      ) : null}
    </div>
  );
}
