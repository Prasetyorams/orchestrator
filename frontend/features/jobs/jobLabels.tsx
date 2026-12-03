"use client";

import { ArrowDown, ArrowUp, Equal } from "lucide-react";
import { cn } from "@/lib/utils";

/** Kebijakan sesi sesudah job (V23); "" = ikut setelan robot (Inherited). */
export const SESSION_OPTIONS = ["", "Logoff", "KeepLoggedIn"];

export const SESSION_HINTS =
  "Hanya untuk Robot Agent unattended. Sesi konsol dan sesi yang sudah ada sebelum job tidak pernah di-log off.";

export function getSessionPolicyLabel(p: string | null | undefined): string {
  if (p === "Logoff") return "Log off sesi buatan robot sesudah job";
  if (p === "KeepLoggedIn") return "Biarkan sesi tetap login";
  return "Ikuti setelan robot";
}

/** Nama prioritas untuk layar; nilainya tetap nama Inggris yang dikirim ke server. */
export function getPriorityLabel(p: string | null | undefined): string {
  return ({ Inherited: "Diwarisi", Low: "Rendah", Normal: "Normal", High: "Tinggi" } as Record<string, string>)[p ?? ""] ?? p ?? "-";
}

/** Tanda prioritas seperti di Orchestrator: panah naik merah, sama dengan jingga, panah turun biru. */
export function PriorityIcon({ priority, className }: { priority: string | null | undefined; className?: string }) {
  if (priority === "High") return <ArrowUp size={16} className={cn("text-danger", className)} aria-hidden="true" />;
  if (priority === "Low") return <ArrowDown size={16} className={cn("text-info", className)} aria-hidden="true" />;
  return <Equal size={16} className={cn("text-warn", className)} aria-hidden="true" />;
}
