"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound } from "lucide-react";
import { Logo } from "@/components/layout/Logo";
import { inputClass, LabeledInput } from "@/components/ui/Dialog";
import { PasswordRules } from "@/components/ui/PasswordRules";
import { Button, Card, CardBody } from "@/components/ui/primitives";
import { signOut } from "@/features/session/session";
import { useT } from "@/lib/i18n";
import { passwordProblem } from "@/lib/passwordPolicy";
import { getSafeReturnPath, getToken } from "@/services/authSession";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";

/**
 * V34: layar wajib ganti kata sandi — berdiri sendiri, tanpa bilah dan folder.
 *
 * Pengelola yang membuat (atau mereset) akun lokal mengetahui sandinya; sampai
 * pemiliknya menggantinya, server menolak semua endpoint selain profil, ganti
 * sandi, dan keluar (PASSWORD_CHANGE_REQUIRED). Kerangka biasa memanggil
 * puluhan endpoint, jadi layar ini terpisah, seperti layar masuk.
 *
 * Dibuka dari layar masuk (mustChangePassword) atau dari pencegat HTTP saat
 * server menjawab PASSWORD_CHANGE_REQUIRED; ?next= membawa ke halaman yang tadi
 * dituju sesudah sandinya diganti.
 */
export function ChangePasswordPage() {
  const router = useRouter();
  const client = useQueryClient();
  const { t } = useT();

  const [isReady, setReady] = useState(false);
  useEffect(() => {
    // Tanpa token tidak ada yang bisa diganti: kembali ke layar masuk.
    if (!getToken()) window.location.href = "/login";
    else setReady(true);
  }, []);

  const me = useQuery({ queryKey: ["me"], queryFn: OpenOrchestratorApi.me, enabled: isReady });
  const username = me.data?.username;

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [repeatedPassword, setRepeatedPassword] = useState("");
  const [error, setError] = useState("");

  const change = useMutation({
    mutationFn: () => OpenOrchestratorApi.changePassword(oldPassword, newPassword),
    onSuccess: async () => {
      setOldPassword("");
      setNewPassword("");
      setRepeatedPassword("");
      await client.invalidateQueries({ queryKey: ["me"] });
      router.replace(getSafeReturnPath(new URLSearchParams(window.location.search).get("next")));
    },
    onError: (e) => setError(errorText(e)),
  });

  function send(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!oldPassword || !newPassword || !repeatedPassword) return setError(t("Semua isian wajib diisi."));
    const weakness = passwordProblem(newPassword, username);
    if (weakness) return setError(t(weakness));
    if (newPassword !== repeatedPassword) return setError(t("Ulangan kata sandi baru tidak sama."));
    if (newPassword === oldPassword) return setError(t("Kata sandi baru harus berbeda dari yang lama."));
    change.mutate();
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-6">
      <Card className="w-full max-w-md">
        <CardBody>
          <div className="mb-5 flex items-center gap-2.5">
            <Logo size={36} className="shrink-0" />
            <p className="text-lg font-semibold">Open Orchestrator</p>
          </div>

          <h1 className="flex items-center gap-2 text-sm font-semibold text-ink">
            <KeyRound size={16} className="text-brand" aria-hidden="true" />
            {t("Ganti kata sandi Anda")}
          </h1>
          <p className="mb-4 mt-1 text-xs text-muted">
            {username
              ? t("Kata sandi akun {0} dibuat oleh pengelola. Ganti dengan kata sandi yang hanya Anda ketahui sebelum melanjutkan.", username)
              : t("Kata sandi akun ini dibuat oleh pengelola. Ganti dengan kata sandi yang hanya Anda ketahui sebelum melanjutkan.")}
          </p>

          <form onSubmit={send}>
            {/* Nama pengguna untuk pengelola sandi di peramban; tidak tampil. */}
            <input type="text" autoComplete="username" value={username ?? ""} readOnly hidden />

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
                aria-describedby="forced-password-rules"
                className={inputClass}
              />
            </LabeledInput>
            <PasswordRules id="forced-password-rules" password={newPassword} username={username} />

            <LabeledInput label={t("Ulangi kata sandi baru")}>
              <input
                type="password"
                value={repeatedPassword}
                onChange={(e) => setRepeatedPassword(e.target.value)}
                autoComplete="new-password"
                className={inputClass}
              />
            </LabeledInput>

            {error ? (
              <p role="alert" className="mb-3 text-sm text-danger">
                {error}
              </p>
            ) : null}

            <div className="flex items-center justify-between gap-2">
              <Button type="button" onClick={() => void signOut("manual")}>
                {t("Keluar")}
              </Button>
              <Button type="submit" variant="primary" disabled={change.isPending || !isReady}>
                {change.isPending ? t("Menyimpan...") : t("Ganti kata sandi")}
              </Button>
            </div>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
