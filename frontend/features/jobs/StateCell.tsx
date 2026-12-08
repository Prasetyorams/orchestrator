"use client";

import type { ReactNode } from "react";
import { Badge } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import type { Job } from "@/types/api";

/**
 * Keadaan job, beserta yang sedang ditunggu dari robotnya: jeda, lanjut, atau mati paksa.
 * Kode galat tidak ditampilkan di sini; ia ada di rincian pekerjaan.
 */
export function StateCell({ job: j }: { job: Job }) {
  const { t } = useT();

  let note: ReactNode = null;

  if (j.state === "RUNNING" && j.pauseRequested && !j.paused) note = t("Menunggu robot menjeda…");
  else if (j.state === "RUNNING" && !j.pauseRequested && j.paused && j.pauseSource === "dashboard") note = t("Menunggu robot melanjutkan…");
  else if (j.state === "RUNNING" && j.paused && j.pauseSource === "local") note = t("Dijeda di PC robot");
  else if (j.state === "STOPPING" && j.killRequestedAt) note = t("Dimatikan paksa…");

  return (
    <span className="flex flex-col items-start gap-0.5">
      {j.state === "RUNNING" && j.paused ? <Badge value="PAUSED" /> : <Badge value={j.state} />}
      {note ? <span className="text-[11px] text-muted">{note}</span> : null}
    </span>
  );
}
