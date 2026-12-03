"use client";

import { useCallback, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Eye, Lock, Pencil, Trash2 } from "lucide-react";
import { Toolbar } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { Button, Card, ErrorNotice, IconButton } from "@/components/ui/primitives";
import { expandPatterns, rolePatterns } from "@/features/users/permissionGroups";
import { RoleDialog } from "@/features/users/RoleDialog";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { Role } from "@/types/api";

export function RolesPage() {
  const { t, tp } = useT();
  const client = useQueryClient();
  const { can } = usePermissions();

  const [editing, setEditing] = useState<Role | null>(null);
  const [newValue, setNewValue] = useState(false);
  const [error, setError] = useState("");

  const role = useQuery({ queryKey: ["roles"], queryFn: OpenOrchestratorApi.roles });
  const catalog = useQuery({ queryKey: ["permissions"], queryFn: OpenOrchestratorApi.permissionCatalog, staleTime: Infinity });

  const total = useMemo(() => (catalog.data ?? []).reduce((n, s) => n + s.actions.length, 0), [catalog.data]);

  const refresh = useCallback(() => {
    client.invalidateQueries({ queryKey: ["roles"] });
    client.invalidateQueries({ queryKey: ["users"] });
    // Peran sendiri bisa saja yang baru diubah: menu dan tombol menyesuaikan.
    client.invalidateQueries({ queryKey: ["me"] });
  }, [client]);

  const remove = useMutation({
    mutationFn: OpenOrchestratorApi.deleteRole,
    onSuccess: refresh,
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
          can("roles.create") ? (
            <Button variant="primary" onClick={() => setNewValue(true)} disabled={!catalog.isSuccess}>
              {t("Tambah peran")}
            </Button>
          ) : null
        }
      >
        <p className="text-sm text-muted">
          {t("Setiap pengguna memegang satu peran. Izinnya berlaku di semua folder tempat ia ditugaskan.")}
        </p>
      </Toolbar>

      <ErrorNotice message={error} className="mb-4" />

      <Card>
        <DataTable
          data={role.data ?? []}
          itemKey={(p) => p.name}
          pageSize={0}
          onOpen={setEditing}
          empty={role.isLoading ? "Memuat..." : "Belum ada data."}
          columns={[
            {
              title: "Nama",
              cells: (p) => (
                <span className="flex items-center gap-1.5 font-medium">
                  {p.locked ? <Lock className="h-3.5 w-3.5 shrink-0 text-muted" aria-label={t("Bawaan")} /> : null}
                  {p.name}
                </span>
              ),
              sortValue: (p) => p.name,
            },
            {
              title: "Keterangan",
              cells: (p) => <span className="text-muted">{p.description ? tp(p.description) : "-"}</span>,
            },
            {
              title: "Izin",
              cells: (p) => {
                const n = catalog.data ? expandPatterns(rolePatterns(p), catalog.data).size : 0;

                return (
                  <span className="whitespace-nowrap tabular-nums text-muted">
                    {n === total && total > 0 ? t("Semua izin") : t("{0} dari {1} izin", n, total)}
                  </span>
                );
              },
            },
            {
              title: "Pengguna",
              cells: (p) => <span className="tabular-nums">{p.userCount}</span>,
              sortValue: (p) => p.userCount,
            },
            {
              title: "",
              cells: (p) => {
                const canEdit = !p.locked && can("roles.update");

                return (
                  <div className="flex justify-end gap-0.5">
                    <IconButton label={canEdit ? t("Ubah") : t("Lihat izin")} onClick={() => setEditing(p)}>
                      {canEdit ? <Pencil size={15} /> : <Eye size={16} />}
                    </IconButton>
                    {can("roles.delete") ? (
                      <IconButton
                        label={
                          p.locked
                            ? t("Peran Administrator tidak bisa dihapus.")
                            : p.userCount > 0
                              ? t("Masih dipakai {0} pengguna. Ganti peran mereka dulu.", p.userCount)
                              : t("Hapus")
                        }
                        tone="danger"
                        disabled={p.locked || p.userCount > 0 || remove.isPending}
                        onClick={() => {
                          setError("");
                          if (window.confirm(t("Hapus peran \"{0}\"?", p.name))) remove.mutate(p.name);
                        }}
                      >
                        <Trash2 size={16} />
                      </IconButton>
                    ) : null}
                  </div>
                );
              },
            },
          ]}
        />
      </Card>

      <p className="mt-3 text-xs text-muted">
        {t("Akun robot (Open Assistant) sebaiknya memakai peran Robot: izinnya persis yang dibutuhkan robot, tidak lebih.")}
      </p>

      {(newValue || editing) && catalog.data ? (
        <RoleDialog
          key={editing?.name ?? "baru"}
          initial={editing}
          catalog={catalog.data}
          allRoles={role.data ?? []}
          onClose={close}
          onDone={refresh}
        />
      ) : null}
    </div>
  );
}
