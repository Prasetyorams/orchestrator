"use client";

import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Eye, EyeOff } from "lucide-react";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Button, ErrorNotice } from "@/components/ui/primitives";
import { MASK, SECRET_TYPES, TYPES } from "@/features/assets/assetTypes";
import { useT } from "@/lib/i18n";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { Asset, FolderNode } from "@/types/api";

export function AssetDialog({
  initial,
  folder,
  initialType,
  onClose,
  onDone,
}: {
  initial: Asset | null;
  folder: FolderNode;
  initialType: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();

  const [name, setName] = useState(initial?.name ?? "");
  const [type, setType] = useState(initial?.type ?? initialType);
  const [user, setUser] = useState(initial?.username ?? "");
  // Rahasia tidak pernah dikirim ke peramban, jadi isiannya selalu mulai
  // kosong — dan kosong saat disimpan berarti "biarkan yang lama".
  const [value, setValue] = useState(initial && !SECRET_TYPES.has(initial.type) ? (initial.valueText ?? "") : "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [isVisible, setVisible] = useState(false);
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: OpenOrchestratorApi.saveAsset,
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  const isSecret = SECRET_TYPES.has(type);
  const credentials = type === "Credential";

  // "Biarkan yang lama" hanya berlaku kalau tipenya tidak berganti — sama
  // persis dengan aturan di server (VaultService.tulisAset).
  const allowEmpty = !!initial && initial.type === type && isSecret;

  function send() {
    setError("");
    if (!name.trim()) return setError(t("Nama aset wajib diisi."));

    save.mutate({
      name: name.trim(),
      type: type,
      username: credentials ? user.trim() : undefined,
      value: value,
      description: description,
      folderId: folder.id,
    });
  }

  return (
    <Dialog
      title={initial ? `${t("Sunting")} — ${initial.name}` : t("Tambah aset")}
      expanded
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button variant="primary" disabled={save.isPending} onClick={send}>
            {save.isPending ? t("Menyimpan...") : t("Simpan")}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <LabeledInput label={t("Nama")}>
          <input value={name} onChange={(e) => setName(e.target.value)} disabled={!!initial} className={inputClass} />
        </LabeledInput>

        <LabeledInput label={t("Tipe")}>
          <select
            value={type}
            onChange={(e) => {
              const newValue = e.target.value;

              // Berpindah antara nilai biasa dan rahasia mengosongkan isiannya:
              // teks lama yang tiba-tiba menjadi kata sandi hampir pasti
              // bukan yang dimaksud.
              if (SECRET_TYPES.has(newValue) !== SECRET_TYPES.has(type)) setValue("");
              setType(newValue);
            }}
            className={inputClass}
          >
            {TYPES.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </LabeledInput>

        {credentials ? (
          <LabeledInput label={t("Nama pengguna")}>
            <input
              value={user}
              onChange={(e) => setUser(e.target.value)}
              autoComplete="off"
              className={inputClass}
            />
          </LabeledInput>
        ) : null}

        <LabeledInput
          label={credentials ? t("Kata sandi") : t("Nilai")}
          hint={
            allowEmpty
              ? t("Kosongkan kalau tidak ingin menggantinya.")
              : credentials
                ? t(
                    "Kata sandi aset Credential tidak pernah dikirim ke layar ini — hanya robot yang memintanya lewat activity Get Credential yang menerimanya.",
                  )
                : isSecret
                  ? t("Disandikan sebelum disimpan, dan tidak pernah muncul di daftar.")
                  : undefined
          }
        >
          {isSecret ? (
            <div className="relative">
              <input
                type={isVisible ? "text" : "password"}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={allowEmpty && initial?.hasValue ? MASK : undefined}
                // new-password: pengelola sandi peramban tidak boleh mengisi
                // kata sandi OpenOrchestrator milik orang yang sedang masuk ke sini.
                autoComplete="new-password"
                className={`${inputClass} pr-10`}
              />
              {/* Hanya untuk yang sedang diketik; nilai tersimpan tidak pernah ada di sini. */}
              <button
                type="button"
                onClick={() => setVisible((x) => !x)}
                aria-label={isVisible ? t("Sembunyikan kata sandi") : t("Tampilkan kata sandi")}
                title={isVisible ? t("Sembunyikan kata sandi") : t("Tampilkan kata sandi")}
                className="absolute inset-y-0 right-0 flex w-10 items-center justify-center text-muted hover:text-ink"
              >
                {isVisible ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          ) : (
            <input value={value} onChange={(e) => setValue(e.target.value)} className={inputClass} />
          )}
        </LabeledInput>

        <LabeledInput label={t("Keterangan")}>
          <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
        </LabeledInput>

        <ErrorNotice message={error} />

        {/* Supaya Enter di isian mana pun ikut menyimpan. */}
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true" />
      </form>
    </Dialog>
  );
}
