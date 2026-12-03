import { ACTIVITY_KEY } from "@/features/session/sessionMonitor";
import { getLoginUrl, recordSignOut, setToken, SIGN_OUT_KEY } from "@/services/authSession";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { SignOutReason } from "@/types/api";

/**
 * Keluar dari dasbor (V18): sesi dicabut DI SERVER — bukan hanya token yang
 * dibuang dari peramban, yang salinannya tetap berlaku — lalu tab lain diberi
 * tahu lewat event storage (alasan + token yang hilang) dan layar masuk
 * menyebut alasannya.
 */
export async function signOut(reason: Extract<SignOutReason, "idle" | "manual">) {
  try {
    await OpenOrchestratorApi.logout();
  } catch {
    // Sudah berakhir di server (mis. menganggur): tidak ada yang perlu dicabut lagi.
  }

  recordSignOut(reason);
  try {
    window.localStorage.removeItem(ACTIVITY_KEY);
  } catch {
    /* diabaikan */
  }
  setToken(null);
  window.location.href = reason === "idle" ? getLoginUrl("idle") : "/login";
}

/**
 * Sesudah masuk: jam menganggur mulai dari sekarang. Tanpa ini, stempel
 * aktivitas dari sesi sebelumnya (kemarin) membuat sesi baru langsung habis.
 */
export function startNewSession() {
  try {
    window.localStorage.setItem(ACTIVITY_KEY, String(Date.now()));
    window.localStorage.removeItem(SIGN_OUT_KEY);
  } catch {
    /* penyimpanan dilarang: setiap tab mengawasi dirinya sendiri */
  }
}
