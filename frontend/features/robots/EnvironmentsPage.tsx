"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Toolbar } from "@/components/layout/PageLayout";
import { DataTable } from "@/components/ui/DataTable";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Button, Card, ErrorNotice } from "@/components/ui/primitives";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";

export function EnvironmentsPage() {
  const { t, tp } = useT();
  const { can } = usePermissions();
  const client = useQueryClient();

  const [newValue, setNewValue] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");

  const environment = useQuery({ queryKey: ["environments"], queryFn: OpenOrchestratorApi.environments });
  const refresh = () => client.invalidateQueries({ queryKey: ["environments"] });

  const save = useMutation({
    mutationFn: OpenOrchestratorApi.saveEnvironment,
    onSuccess: () => {
      refresh();
      setNewValue(false);
      setName("");
      setDescription("");
    },
    onError: (e) => setError(errorText(e)),
  });

  const remove = useMutation({
    mutationFn: OpenOrchestratorApi.deleteEnvironment,
    onSuccess: refresh,
    onError: (e) => setError(errorText(e)),
  });

  return (
    <div>
      <Toolbar
        actions={
          can("environments.create") ? (
            <Button variant="primary" onClick={() => setNewValue(true)}>
              {t("Tambah lingkungan")}
            </Button>
          ) : null
        }
      />

      <ErrorNotice message={error} className="mb-4" />

      <Card>
        <DataTable
          data={environment.data ?? []}
          itemKey={(l) => l.name}
          columns={[
            { title: "Nama", cells: (l) => <span className="font-medium">{l.name}</span>, sortValue: (l) => l.name },
            { title: "Keterangan", cells: (l) => <span className="text-muted">{l.description ? tp(l.description) : "-"}</span> },
            { title: "Robot", cells: (l) => <span className="tabular-nums">{l.robotCount}</span>, sortValue: (l) => l.robotCount },
            { title: "Dibuat", cells: (l) => <span className="text-muted">{dateTimeOf(l.createdAt)}</span>, sortValue: (l) => l.createdAt },
            {
              title: "",
              cells: (l) =>
                can("environments.delete") ? (
                  <div className="flex justify-end">
                    <Button
                      variant="ghost"
                      onClick={() => {
                        if (window.confirm(`${t("Yakin menghapus")} "${l.name}"?`)) remove.mutate(l.name);
                      }}
                    >
                      {t("Hapus")}
                    </Button>
                  </div>
                ) : null,
            },
          ]}
        />
      </Card>

      <Dialog
        title={t("Tambah lingkungan")}
        expanded={newValue}
        onClose={() => setNewValue(false)}
        actions={
          <>
            <Button onClick={() => setNewValue(false)}>{t("Batal")}</Button>
            <Button
              variant="primary"
              disabled={save.isPending}
              onClick={() => {
                if (!name.trim()) return setError(t("Nama lingkungan wajib diisi."));
                save.mutate({ name: name.trim(), description: description });
              }}
            >
              {t("Simpan")}
            </Button>
          </>
        }
      >
        <LabeledInput label={t("Nama")}>
          <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </LabeledInput>
        <LabeledInput label={t("Keterangan")}>
          <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
        </LabeledInput>
      </Dialog>
    </div>
  );
}
