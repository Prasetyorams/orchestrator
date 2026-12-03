"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Clock } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { Button, ErrorNotice } from "@/components/ui/primitives";
import { signOut } from "@/features/session/session";
import {
  ACTIVITY_KEY,
  FALLBACK_POLICY,
  type SessionEnvironment,
  SessionMonitor,
} from "@/features/session/sessionMonitor";
import { useT } from "@/lib/i18n";
import { getLastSignOutReason, getLoginUrl, TOKEN_KEY } from "@/services/authSession";
import { getErrorStatus } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";

/**
 * Event yang menandakan ORANG sedang memakai halaman. Penarikan data tidak
 * pernah termasuk. Gerakan mouse sengaja TIDAK: mouse yang tersenggol, atau
 * kursor yang kebetulan melintas di atas jendela, bukan tanda orangnya ada.
 */
const INSTANT_EVENTS = ["mousedown", "keydown", "wheel", "touchstart", "pointerdown"] as const;
/** Sering sekali — dibatasi sekali per detik sebelum diteruskan. */
const FREQUENT_EVENTS = ["touchmove", "scroll"] as const;
const FREQUENT_EVENT_THROTTLE_MS = 1000;

/**
 * Batas waktu sesi menganggur di dasbor (V18): satu SessionMonitor per tab,
 * dibuat sekali, dengan event peramban sebagai sumber aktivitas. Dipasang di
 * kerangka halaman, jadi berlaku di semua halaman sesudah masuk.
 *
 * Yang menegakkan tetap server; ini peringatan, hitung mundur, dan keluar
 * tepat waktu — juga di tab lain (event storage).
 */
export function SessionGuard() {
  const path = usePathname();
  const monitor = useRef<SessionMonitor | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);

  // Kebijakan dari server (sumber kebenarannya), disegarkan berkala — juga
  // memeriksa sesinya: yang sudah berakhir dijawab 401 dan keluar. Tidak
  // dihitung aktivitas.
  const session = useQuery({
    queryKey: ["sesi"],
    queryFn: OpenOrchestratorApi.session,
    refetchInterval: 120_000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    const isRejectedByServer = (e: unknown) => {
      if (getErrorStatus(e) === 401) return false;
      throw e;
    };

    const env: SessionEnvironment = {
      now: () => Date.now(),
      every: (fn, ms) => window.setInterval(fn, ms),
      cancelEvery: (h) => window.clearInterval(h as number),
      later: (fn, ms) => window.setTimeout(fn, ms),
      cancelLater: (h) => window.clearTimeout(h as number),
      read: (itemKey) => {
        try {
          return window.localStorage.getItem(itemKey);
        } catch {
          return null;
        }
      },
      write: (itemKey, value) => {
        try {
          window.localStorage.setItem(itemKey, value);
        } catch {
          /* penyimpanan dilarang: tab ini mengawasi dirinya sendiri */
        }
      },
      report: () => OpenOrchestratorApi.sessionActivity().then(() => true, isRejectedByServer),
      check: () => OpenOrchestratorApi.session().then(() => true, isRejectedByServer),
      warning: setRemainingSeconds,
      onExpired: () => void signOut("idle"),
    };

    const p = new SessionMonitor(env, FALLBACK_POLICY);
    monitor.current = p;
    p.start();

    const onInstantEvent = () => p.recordActivity();
    let lastFrequentEvent = 0;
    const onFrequentEvent = () => {
      const now = Date.now();
      if (now - lastFrequentEvent < FREQUENT_EVENT_THROTTLE_MS) return;
      lastFrequentEvent = now;
      p.recordActivity();
    };
    // capture: gulir di <main> yang menggulir sendiri tidak menggelembung ke window.
    const options: AddEventListenerOptions = { passive: true, capture: true };
    for (const e of INSTANT_EVENTS) window.addEventListener(e, onInstantEvent, options);
    for (const e of FREQUENT_EVENTS) window.addEventListener(e, onFrequentEvent, options);

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") p.onVisible();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const storage = (e: StorageEvent) => {
      if (e.key === ACTIVITY_KEY && e.newValue) p.onOtherTabActivity(Number(e.newValue));

      // Tab lain keluar (tombol Keluar, menganggur, atau 401): tab ini ikut.
      if (e.key === TOKEN_KEY && !e.newValue) {
        p.stop();
        window.location.href = getLoginUrl(getLastSignOutReason() === "idle" ? "idle" : undefined);
      }
    };
    window.addEventListener("storage", storage);

    return () => {
      for (const e of INSTANT_EVENTS) window.removeEventListener(e, onInstantEvent, options);
      for (const e of FREQUENT_EVENTS) window.removeEventListener(e, onFrequentEvent, options);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("storage", storage);
      p.stop();
      monitor.current = null;
    };
  }, []);

  useEffect(() => {
    if (!session.data) return;
    monitor.current?.updatePolicy({
      active: session.data.idleTimeoutEnabled,
      minutes: session.data.idleTimeoutMinutes,
      warningMinutes: session.data.warningBeforeLogoutMinutes,
    });
  }, [session.data]);

  // Pindah halaman di dasbor (termasuk tombol kembali/maju) = aktivitas orang.
  const isFirst = useRef(true);
  useEffect(() => {
    if (isFirst.current) {
      isFirst.current = false;
      return;
    }
    monitor.current?.recordActivity();
  }, [path]);

  if (remainingSeconds === null) return null;

  return <SessionWarning remainingSeconds={remainingSeconds} monitor={monitor} />;
}

function SessionWarning({ remainingSeconds, monitor }: { remainingSeconds: number; monitor: React.RefObject<SessionMonitor | null> }) {
  const { t } = useT();
  const [isChecking, setChecking] = useState(false);
  const [error, setError] = useState("");

  const staySignedIn = useCallback(async () => {
    if (isChecking) return;
    setChecking(true);
    setError("");
    const extended = await monitor.current?.staySignedIn();
    // Sesi yang sudah berakhir di server dikeluarkan pengawas; yang tersisa hanya kegagalan jaringan.
    if (extended === false) setError(t("Server tidak terjangkau. Coba lagi."));
    setChecking(false);
  }, [isChecking, monitor, t]);

  const minutes = Math.floor(remainingSeconds / 60);
  const seconds = String(remainingSeconds % 60).padStart(2, "0");

  return (
    <Dialog
      title={t("Sesi Anda akan berakhir")}
      expanded
      // Tutup lewat X, Esc, atau klik di luar = orangnya ada: sama dengan Tetap masuk.
      onClose={staySignedIn}
      width="max-w-md"
      actions={
        <>
          <Button onClick={() => void signOut("manual")}>{t("Keluar")}</Button>
          <Button variant="primary" onClick={staySignedIn} disabled={isChecking}>
            {isChecking ? t("Memeriksa...") : t("Tetap masuk")}
          </Button>
        </>
      }
    >
      <div className="flex items-start gap-3">
        <Clock size={22} className="mt-0.5 shrink-0 text-warn" />
        <div>
          <p className="text-sm text-ink">{t("Anda tidak aktif beberapa saat. Sesi akan segera berakhir.")}</p>
          <p className="mt-2 text-sm text-muted" role="timer">
            {t("Keluar otomatis dalam")}{" "}
            <span className="font-semibold tabular-nums text-ink">
              {minutes}:{seconds}
            </span>
          </p>
        </div>
      </div>
      <ErrorNotice message={error} className="mt-3" />
    </Dialog>
  );
}
