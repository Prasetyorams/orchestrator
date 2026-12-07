"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Laptop } from "lucide-react";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { PasswordRules } from "@/components/ui/PasswordRules";
import { Button } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { passwordProblem } from "@/lib/passwordPolicy";
import { dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { Profile } from "@/types/api";

// ---------------------------------------------------------------------
// Dialog
// ---------------------------------------------------------------------

export function ProfileDialog({ initial, onClose }: { initial: Profile; onClose: () => void }) {
  const { t } = useT();
  const client = useQueryClient();

  const [name, setName] = useState(initial.displayName ?? "");
  const [email, setEmail] = useState(initial.email ?? "");
  const [error, setError] = useState("");

  const save = useMutation({
    mutationFn: OpenOrchestratorApi.updateProfile,
    onSuccess: (profile) => {
      // Jawaban server langsung menjadi data "me": bilah atas berganti nama
      // saat itu juga, tanpa menunggu penarikan berikutnya.
      client.setQueryData(["me"], profile);
      client.invalidateQueries({ queryKey: ["users"] });
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  function send() {
    setError("");
    if (!name.trim()) return setError(t("Nama tampilan wajib diisi."));

    save.mutate({ displayName: name.trim(), email: email.trim() });
  }

  return (
    <Dialog
      title={t("Ubah profil")}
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
        {/* Teks biasa, bukan isian nonaktif: Dialog memfokuskan isian
            PERTAMA, dan isian nonaktif tidak bisa difokus. */}
        <div className="mb-3 rounded-lg bg-canvas px-3 py-2">
          <p className="text-xs font-medium text-muted">{t("Nama pengguna")}</p>
          <p className="text-sm font-medium text-ink">{initial.username}</p>
          <p className="mt-1 text-xs text-muted">
            {t("Nama pengguna dipakai untuk masuk dan hanya bisa diubah Administrator.")}
          </p>
        </div>

        <LabeledInput label={t("Nama tampilan")}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={200}
            autoComplete="name"
            className={inputClass}
          />
        </LabeledInput>

        <LabeledInput label={t("Surel")} hint={t("Kosongkan untuk menghapus.")}>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            maxLength={160}
            autoComplete="email"
            className={inputClass}
          />
        </LabeledInput>

        {error ? <p className="text-sm text-danger">{error}</p> : null}

        {/* Supaya Enter di isian mana pun ikut menyimpan. */}
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true" />
      </form>
    </Dialog>
  );
}

export function PasswordDialog({ username, onClose }: { username?: string; onClose: () => void }) {
  const { t } = useT();

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [repeatedPassword, setRepeatedPassword] = useState("");
  const [error, setError] = useState("");
  const [isDone, setDone] = useState(false);

  const changePassword = useMutation({
    mutationFn: () => OpenOrchestratorApi.changePassword(oldPassword, newPassword),
    onSuccess: () => {
      // Isian dikosongkan begitu tidak dibutuhkan: kata sandi tidak perlu
      // tinggal di memori halaman lebih lama dari satu permintaan.
      setOldPassword("");
      setNewPassword("");
      setRepeatedPassword("");
      setDone(true);
    },
    onError: (e) => setError(errorText(e)),
  });

  function send() {
    setError("");
    if (!oldPassword || !newPassword || !repeatedPassword) return setError(t("Semua isian wajib diisi."));
    const weakness = passwordProblem(newPassword, username);
    if (weakness) return setError(t(weakness));
    if (newPassword !== repeatedPassword) return setError(t("Ulangan kata sandi baru tidak sama."));
    if (newPassword === oldPassword) return setError(t("Kata sandi baru harus berbeda dari yang lama."));

    changePassword.mutate();
  }

  if (isDone) {
    return (
      <Dialog
        title={t("Ubah kata sandi")}
        expanded
        onClose={onClose}
        actions={
          <Button variant="primary" onClick={onClose}>
            {t("Tutup")}
          </Button>
        }
      >
        <p className="text-sm text-ink">{t("Kata sandi berhasil diganti.")}</p>
        <p className="mt-2 text-sm text-muted">
          {t("Open Assistant yang tersambung atas nama Anda ikut terputus dan perlu disambungkan lagi.")}
        </p>
      </Dialog>
    );
  }

  return (
    <Dialog
      title={t("Ubah kata sandi")}
      expanded
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button variant="primary" disabled={changePassword.isPending} onClick={send}>
            {changePassword.isPending ? t("Menyimpan...") : t("Simpan")}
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
        <LabeledInput label={t("Kata sandi saat ini")}>
          <input
            type="password"
            value={oldPassword}
            onChange={(e) => setOldPassword(e.target.value)}
            autoComplete="current-password"
            className={inputClass}
          />
        </LabeledInput>

        <LabeledInput label={t("Kata sandi baru")}>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
            aria-describedby="new-password-rules"
            className={inputClass}
          />
        </LabeledInput>
        <PasswordRules id="new-password-rules" password={newPassword} username={username} />

        <LabeledInput label={t("Ulangi kata sandi baru")}>
          <input
            type="password"
            value={repeatedPassword}
            onChange={(e) => setRepeatedPassword(e.target.value)}
            autoComplete="new-password"
            className={inputClass}
          />
        </LabeledInput>

        {error ? <p className="text-sm text-danger">{error}</p> : null}

        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true" />
      </form>
    </Dialog>
  );
}

/**
 * Open Assistant yang tersambung atas nama orang ini ("masuk lewat dasbor"),
 * dengan tombol Cabut: token di PC itu berhenti saat itu juga, bukan saat
 * kedaluwarsa satu jam lagi.
 */
export function AssistantDialog({ onClose }: { onClose: () => void }) {
  const { t } = useT();
  const client = useQueryClient();
  const [error, setError] = useState("");

  const list = useQuery({ queryKey: ["assistant-sessions"], queryFn: OpenOrchestratorApi.assistantSessions });

  const revoke = useMutation({
    mutationFn: OpenOrchestratorApi.revokeAssistantSession,
    onSuccess: () => client.invalidateQueries({ queryKey: ["assistant-sessions"] }),
    onError: (e) => setError(errorText(e)),
  });

  return (
    <Dialog
      title={t("Open Assistant tersambung")}
      expanded
      onClose={onClose}
      width="max-w-xl"
      actions={
        <Button variant="primary" onClick={onClose}>
          {t("Tutup")}
        </Button>
      }
    >
      <p className="mb-3 text-sm text-muted">
        {t("Open Assistant yang masuk lewat dasbor atas nama Anda. Mencabut sambungan langsung menghentikannya; Open Assistant itu perlu disambungkan lagi.")}
      </p>

      {list.isLoading ? <p className="text-sm text-muted">{t("Memuat...")}</p> : null}

      {list.isSuccess && list.data.length === 0 ? (
        <p className="rounded-lg bg-canvas px-3 py-4 text-center text-sm text-muted">
          {t("Belum ada Open Assistant yang tersambung.")}
        </p>
      ) : null}

      <ul className="divide-y divide-line">
        {(list.data ?? []).map((s) => (
          <li key={s.id} className="flex items-center gap-3 py-3">
            <Laptop className="h-5 w-5 shrink-0 text-muted" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-ink">{s.machineName}</p>
              <p className="truncate text-xs text-muted">
                {t("Robot {0} · terakhir aktif {1}", s.robotName, dateTimeOf(s.lastUsedAt))}
              </p>
              <p className="truncate text-xs text-muted">
                {t("Tersambung sejak {0}", dateTimeOf(s.createdAt))}
                {s.clientVersion ? ` · v${s.clientVersion}` : ""}
              </p>
            </div>
            <Button
              className="text-danger"
              disabled={revoke.isPending}
              onClick={() => {
                if (window.confirm(t("Putuskan Open Assistant di {0}? Ia perlu disambungkan lagi.", s.machineName))) {
                  setError("");
                  revoke.mutate(s.id);
                }
              }}
            >
              {t("Cabut")}
            </Button>
          </li>
        ))}
      </ul>

      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
    </Dialog>
  );
}
