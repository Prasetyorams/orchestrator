"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Button, ErrorNotice } from "@/components/ui/primitives";
import {
  ACTIONS,
  expandPatterns,
  GROUPS,
  RESOURCE_LABELS,
  RESOURCE_NOTES,
  rolePatterns,
} from "@/features/users/permissionGroups";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { PermissionResource, Role } from "@/types/api";

export function RoleDialog({
  initial,
  catalog,
  allRoles,
  onClose,
  onDone,
}: {
  initial: Role | null;
  catalog: PermissionResource[];
  allRoles: Role[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();
  const { can } = usePermissions();

  const readOnly = !!initial && (initial.locked || !can("roles.update"));

  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [selected, setSelected] = useState<Set<string>>(() => expandPatterns(rolePatterns(initial), catalog));
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: () => {
      const body = { name: name.trim(), description: description.trim(), permissions: [...selected] };
      return initial ? OpenOrchestratorApi.updateRole(initial.name, body) : OpenOrchestratorApi.createRole(body);
    },
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  // Izin yang tidak dimiliki penyusunnya sendiri tidak bisa diberikan (server
  // juga menolaknya); kotaknya dimatikan supaya itu terlihat sebelum Simpan.
  const canGrant = (permission: string) => !readOnly && can(permission);

  function toggle(permission: string) {
    setSelected((current) => {
      const newValue = new Set(current);
      if (newValue.has(permission)) newValue.delete(permission);
      else newValue.add(permission);
      return newValue;
    });
  }

  /** Nyalakan atau matikan sekumpulan izin sekaligus — satu baris atau satu kolom. */
  function setAllPermissions(list: string[], isOn: boolean) {
    setSelected((current) => {
      const newValue = new Set(current);
      for (const permission of list) {
        if (!canGrant(permission)) continue;
        if (isOn) newValue.add(permission);
        else newValue.delete(permission);
      }
      return newValue;
    });
  }

  function send() {
    setError("");
    if (!name.trim()) return setError(t("Nama peran wajib diisi."));

    save.mutate();
  }

  const byResource = new Map(catalog.map((s) => [s.resource, s]));
  const known = new Set(GROUPS.flatMap((k) => k.resource));
  const groups = [
    ...GROUPS.map((k) => ({ ...k, resource: k.resource.filter((s) => byResource.has(s)) })),
    // Sumber baru dari server yang belum dikenal layar ini tetap tampil.
    { title: "Lainnya", resource: catalog.map((s) => s.resource).filter((s) => !known.has(s)) },
  ].filter((k) => k.resource.length > 0);

  const columnPermissions = (actions: string) =>
    catalog.filter((s) => s.actions.includes(actions)).map((s) => `${s.resource}.${actions}`);

  return (
    <Dialog
      title={initial ? (readOnly ? initial.name : `${t("Ubah peran")} — ${initial.name}`) : t("Tambah peran")}
      expanded
      onClose={onClose}
      width="max-w-3xl"
      actions={
        readOnly ? (
          <Button onClick={onClose}>{t("Tutup")}</Button>
        ) : (
          <>
            <Button onClick={onClose}>{t("Batal")}</Button>
            <Button variant="primary" onClick={send} disabled={save.isPending}>
              {save.isPending ? t("Menyimpan...") : t("Simpan")}
            </Button>
          </>
        )
      }
    >
      {initial?.locked ? (
        <p className="mb-3 flex items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-sm text-muted">
          <Lock className="h-4 w-4 shrink-0" />
          {t("Peran bawaan dengan semua izin. Tidak bisa diubah atau dihapus, supaya selalu ada yang bisa mengurus OpenOrchestrator.")}
        </p>
      ) : null}

      <div className="grid gap-x-4 sm:grid-cols-2">
        <LabeledInput label={t("Nama")}>
          <input value={name} onChange={(e) => setName(e.target.value)} disabled={readOnly} maxLength={48} className={inputClass} />
        </LabeledInput>

        <LabeledInput label={t("Keterangan")}>
          <input value={description} onChange={(e) => setDescription(e.target.value)} disabled={readOnly} maxLength={400} className={inputClass} />
        </LabeledInput>
      </div>

      {!initial ? (
        <LabeledInput label={t("Salin izin dari")} hint={t("Mulai dari izin peran lain, lalu ubah seperlunya.")}>
          <select
            defaultValue=""
            onChange={(e) => {
              const resource = allRoles.find((r) => r.name === e.target.value);
              if (resource) setSelected(new Set([...expandPatterns(rolePatterns(resource), catalog)].filter((i) => can(i))));
            }}
            className={inputClass}
          >
            <option value="">—</option>
            {allRoles.map((r) => (
              <option key={r.name} value={r.name}>
                {r.name}
              </option>
            ))}
          </select>
        </LabeledInput>
      ) : null}

      <div className="mt-1 overflow-x-auto rounded-lg border border-line">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-b border-line bg-slate-50/60 text-xs text-muted">
              <th className="px-3 py-2 text-left font-medium">{t("Izin")}</th>
              {ACTIONS.map((a) => {
                const list = columnPermissions(a.code);
                const all = list.length > 0 && list.every((i) => selected.has(i));

                return (
                  <th key={a.code} className="w-20 px-2 py-2 text-center font-medium">
                    <label className="inline-flex cursor-pointer flex-col items-center gap-1">
                      <span>{t(a.label)}</span>
                      <input
                        type="checkbox"
                        checked={all}
                        disabled={readOnly}
                        onChange={(e) => setAllPermissions(list, e.target.checked)}
                        aria-label={t("Semua: {0}", t(a.label))}
                        className="h-4 w-4 rounded border-line"
                      />
                    </label>
                  </th>
                );
              })}
              <th className="w-16 px-2 py-2 text-center font-medium">{t("Semua")}</th>
            </tr>
          </thead>

          <tbody>
            {groups.map((k) => (
              <RowGroup
                key={k.title}
                title={t(k.title)}
                resource={k.resource.map((s) => byResource.get(s)!)}
                selected={selected}
                canGrant={canGrant}
                onToggle={toggle}
                onToggleRow={setAllPermissions}
              />
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-2 text-xs text-muted">
        {t("{0} izin dipilih.", selected.size)}{" "}
        {!readOnly ? t("Kotak yang mati adalah izin yang tidak dimiliki peran Anda sendiri.") : null}
      </p>

      <ErrorNotice message={error} className="mt-3" />
    </Dialog>
  );
}

function RowGroup({
  title,
  resource,
  selected,
  canGrant,
  onToggle,
  onToggleRow,
}: {
  title: string;
  resource: PermissionResource[];
  selected: Set<string>;
  canGrant: (permission: string) => boolean;
  onToggle: (permission: string) => void;
  onToggleRow: (list: string[], isOn: boolean) => void;
}) {
  const { t } = useT();

  return (
    <>
      <tr className="border-b border-line bg-slate-50/60">
        <td colSpan={ACTIONS.length + 2} className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted">
          {title}
        </td>
      </tr>

      {resource.map((s) => {
        const list = s.actions.map((a) => `${s.resource}.${a}`);
        const count = list.filter((i) => selected.has(i)).length;
        const note = RESOURCE_NOTES[s.resource];

        return (
          <tr key={s.resource} className="border-b border-line/70 last:border-0 hover:bg-slate-50">
            <td className="px-3 py-2">
              <span className="font-medium text-ink">{t(RESOURCE_LABELS[s.resource] ?? s.resource)}</span>
              {note ? <span className="block text-xs text-muted">{t(note)}</span> : null}
            </td>

            {ACTIONS.map((a) => {
              const permission = `${s.resource}.${a.code}`;

              if (!s.actions.includes(a.code)) {
                return (
                  <td key={a.code} className="px-2 py-2 text-center text-muted/60" aria-hidden="true">
                    —
                  </td>
                );
              }

              const isGrantable = canGrant(permission);

              return (
                <td key={a.code} className="px-2 py-2 text-center">
                  <input
                    type="checkbox"
                    checked={selected.has(permission)}
                    disabled={!isGrantable}
                    onChange={() => onToggle(permission)}
                    aria-label={`${t(RESOURCE_LABELS[s.resource] ?? s.resource)} · ${t(a.label)}`}
                    title={!isGrantable ? t("Peran Anda tidak punya izin ini.") : undefined}
                    className={cn("h-4 w-4 rounded border-line", isGrantable ? "cursor-pointer" : "cursor-not-allowed")}
                  />
                </td>
              );
            })}

            <td className="px-2 py-2 text-center">
              <input
                type="checkbox"
                checked={count === list.length}
                ref={(el) => {
                  if (el) el.indeterminate = count > 0 && count < list.length;
                }}
                disabled={!list.some(canGrant)}
                onChange={(e) => onToggleRow(list, e.target.checked)}
                aria-label={t("Semua: {0}", t(RESOURCE_LABELS[s.resource] ?? s.resource))}
                className="h-4 w-4 cursor-pointer rounded border-line"
              />
            </td>
          </tr>
        );
      })}
    </>
  );
}
