"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Laptop, ShieldAlert, XCircle } from "lucide-react";
import { Logo } from "@/components/layout/Logo";
import { Button, Card, CardBody, ErrorNotice } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { matchesPermission } from "@/lib/permissions";
import { getLoginUrl, getToken, setToken } from "@/services/authSession";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";

/**
 * Persetujuan "Sambungkan Open Assistant" — masuk lewat dasbor, seperti UiPath
 * Assistant (ROBOT-API.md bagian 5).
 *
 * Open Assistant membuka halaman ini dengan state dan code_challenge (PKCE).
 * Orang yang sudah masuk MENEKAN "Buka Open Assistant" — tidak pernah
 * diteruskan otomatis, supaya situs lain tidak bisa memicu sambungan diam-diam
 * — lalu peramban membuka openassistant://signin?code=…&state=…, dan Open
 * Assistant menukar kodenya sendiri. Tidak ada sandi yang diketik di Open
 * Assistant, dan tidak ada token di alamat.
 */

const CLIENT = "open-assistant";
const REDIRECT_URI = "openassistant://signin";
const CHALLENGE_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const STATE_PATTERN = /^[A-Za-z0-9._~=-]{8,512}$/;

type ConnectRequest = { state: string; codeChallenge: string; machine: string };

type ConnectStep =
  | { kind: "checking" }
  | { kind: "invalid" }
  | { kind: "waiting" }
  | { kind: "opened"; link: string }
  | { kind: "cancelled" };

/**
 * Serahkan tautan openassistant:// ke peramban lewat klik tautan — cara yang
 * sama dengan tombol "Coba buka lagi" — supaya peramban menanyakan izinnya
 * dengan dialog biasa, dan halaman ini tetap terbuka di belakangnya.
 */
function openApp(link: string) {
  const a = document.createElement("a");
  a.href = link;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Parameter dari Open Assistant, diperiksa sama ketatnya dengan server. Null kalau rusak. */
function parseRequest(): ConnectRequest | null {
  const p = new URLSearchParams(window.location.search);
  const state = p.get("state") ?? "";
  const codeChallenge = p.get("code_challenge") ?? "";

  const isValid =
    p.get("client") === CLIENT &&
    p.get("redirect_uri") === REDIRECT_URI &&
    p.get("code_challenge_method") === "S256" &&
    CHALLENGE_PATTERN.test(codeChallenge) &&
    STATE_PATTERN.test(state);

  return isValid ? { state, codeChallenge, machine: (p.get("machine") ?? "").trim().slice(0, 160) } : null;
}

export function ConnectAssistantPage() {
  const { t } = useT();
  const [request, setRequest] = useState<ConnectRequest | null>(null);
  const [step, setStep] = useState<ConnectStep>({ kind: "checking" });
  const [error, setError] = useState("");
  const [isSending, setSending] = useState(false);

  // Dibaca sekali lewat window, seperti halaman lain di dasbor ini. Belum
  // masuk: ke layar masuk, yang mengembalikan ke sini dengan parameter yang
  // sama.
  useEffect(() => {
    const p = parseRequest();

    if (!p) return setStep({ kind: "invalid" });
    if (!getToken()) {
      window.location.replace(getLoginUrl());
      return;
    }

    setRequest(p);
    setStep({ kind: "waiting" });
  }, []);

  // Hanya sesudah parameternya sah dan ada token: tautan rusak tidak perlu
  // mengirim orang ke layar masuk lebih dulu.
  const me = useQuery({
    queryKey: ["me"],
    queryFn: OpenOrchestratorApi.me,
    enabled: step.kind === "waiting",
  });
  const isReady = me.isSuccess;

  async function open() {
    if (!request || isSending) return;

    setError("");
    setSending(true);

    try {
      const result = await OpenOrchestratorApi.assistantCode({
        client: CLIENT,
        redirectUri: REDIRECT_URI,
        codeChallenge: request.codeChallenge,
        codeChallengeMethod: "S256",
        state: request.state,
        machine: request.machine || null,
      });

      setStep({ kind: "opened", link: result.redirectUrl });
      openApp(result.redirectUrl);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSending(false);
    }
  }

  function cancel() {
    if (!request) return;

    setStep({ kind: "cancelled" });
    openApp(`${REDIRECT_URI}?error=access_denied&state=${encodeURIComponent(request.state)}`);
  }

  function switchAccount() {
    setToken(null);
    window.location.replace(getLoginUrl());
  }

  const name = me.data?.displayName || me.data?.username || "…";
  const machine = request?.machine || t("komputer ini");
  // Server lama tanpa daftar izin: dianggap boleh, server tetap yang menjaga.
  const canRunRobot = !me.data?.permissions || matchesPermission(me.data.permissions, "robots.update");

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4 sm:p-6">
      <Card className="w-full max-w-md">
        <CardBody>
          <div className="mb-5 flex items-center gap-2.5">
            <Logo size={32} className="shrink-0" />
            <p className="text-base font-semibold text-ink">Open Orchestrator</p>
          </div>

          {step.kind === "checking" ? <p className="text-sm text-muted">{t("Memuat...")}</p> : null}

          {step.kind === "invalid" ? (
            <NoticePanel icon={<XCircle className="h-6 w-6 text-danger" />} title={t("Tautan sambungan tidak sah")}>
              {t("Tautan ini tidak lengkap atau sudah diubah. Mulai lagi dari tombol Masuk lewat dasbor di Open Assistant.")}
            </NoticePanel>
          ) : null}

          {step.kind === "waiting" ? (
            <div>
              <div className="mb-4 flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brandSoft text-brand">
                  <Laptop className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <h1 className="text-lg font-semibold text-ink">{t("Sambungkan Open Assistant?")}</h1>
                  <p className="mt-1 text-sm text-muted">
                    {t("Open Assistant di {0} akan tersambung ke Open Orchestrator sebagai {1}.", machine, name)}
                  </p>
                </div>
              </div>

              <ul className="mb-4 space-y-1.5 rounded-lg border border-line bg-slate-50 px-4 py-3 text-sm text-ink">
                <li>{t("Robot attended Anda di komputer itu boleh mengambil dan menjalankan pekerjaan.")}</li>
                <li>{t("Open Assistant menampilkan proses dan jadwal yang boleh Anda lihat.")}</li>
                <li>{t("Sambungan bisa dicabut kapan saja dari menu profil › Open Assistant tersambung.")}</li>
              </ul>

              {isReady && !canRunRobot ? (
                <div className="mb-4 flex gap-2 rounded-lg bg-amber-50 px-4 py-3 text-sm text-warn">
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    {t("Peran Anda tidak boleh menjalankan robot (izin robots.update), jadi Open Assistant tidak bisa disambungkan atas nama Anda. Minta pengelola penyewa mengubah peran Anda.")}
                  </span>
                </div>
              ) : null}

              <ErrorNotice message={error} className="mb-4" />

              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                <Button onClick={cancel}>{t("Batal")}</Button>
                <Button variant="primary" onClick={open} disabled={isSending || !me.isSuccess || (isReady && !canRunRobot)}>
                  {isSending ? t("Menyambungkan...") : t("Buka Open Assistant")}
                </Button>
              </div>

              <p className="mt-4 text-xs text-muted">
                {t("Bukan {0}?", name)}{" "}
                <button type="button" onClick={switchAccount} className="font-medium text-brand hover:underline">
                  {t("Masuk dengan akun lain")}
                </button>
              </p>
            </div>
          ) : null}

          {step.kind === "opened" ? (
            <NoticePanel icon={<CheckCircle2 className="h-6 w-6 text-ok" />} title={t("Membuka Open Assistant…")}>
              <p>
                {t("Kalau peramban bertanya, pilih Buka. Sesudah Open Assistant tersambung, tab ini boleh ditutup.")}
              </p>
              <p className="mt-3">
                {t("Open Assistant tidak terbuka?")}{" "}
                <a href={step.link} className="font-medium text-brand hover:underline">
                  {t("Coba buka lagi")}
                </a>
                {" · "}
                {t("tautan ini berlaku satu menit.")}
              </p>
            </NoticePanel>
          ) : null}

          {step.kind === "cancelled" ? (
            <NoticePanel icon={<XCircle className="h-6 w-6 text-muted" />} title={t("Sambungan dibatalkan")}>
              {t("Open Assistant tidak disambungkan. Tab ini boleh ditutup.")}
            </NoticePanel>
          ) : null}
        </CardBody>
      </Card>
    </div>
  );
}

function NoticePanel({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0">
        <h1 className="text-lg font-semibold text-ink">{title}</h1>
        <div className="mt-1 text-sm text-muted">{children}</div>
      </div>
    </div>
  );
}
