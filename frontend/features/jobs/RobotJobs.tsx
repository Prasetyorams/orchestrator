"use client";

import { Badge } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { dateTimeOf } from "@/lib/utils";
import type { Robot } from "@/types/api";

/** Nama pemicu jalan (V14) untuk layar — belum diterjemahkan. */
export function getTriggerLabel(trigger: string | null | undefined): string {
  return ({ job: "Job", manual: "Manual", "local-schedule": "Jadwal lokal" } as Record<string, string>)[trigger ?? ""] ?? "-";
}

/**
 * Yang sedang dikerjakan robot: job Robot Agent-nya, atau automasi lokal Open
 * Assistant di PC attended (V14) — Play manual atau jadwal lokal, di luar
 * Orchestrator. Selama yang kedua berjalan, robot itu tidak diberi job.
 *
 * Robot v1 tidak melaporkan job-nya sendiri: "-".
 */
export function RobotJobs({ robot }: { robot: Robot }) {
  const { t } = useT();

  if (robot.currentJobProcess) {
    return (
      <span className="flex items-center gap-2">
        <span className="max-w-40 truncate">{robot.currentJobProcess}</span>
        {robot.currentJobState ? <Badge value={robot.currentJobState} /> : null}
        {robot.activeJobs && robot.activeJobs > 1 ? (
          <span className="text-xs tabular-nums text-muted" title={t("{0} job sedang berjalan di robot ini", robot.activeJobs)}>
            +{robot.activeJobs - 1}
          </span>
        ) : null}
      </span>
    );
  }

  // Robot yang terputus tidak sedang menjalankan apa pun yang bisa dipastikan.
  if (robot.busyLocalSince && robot.status !== "DISCONNECTED") {
    return (
      <span className="flex flex-col" title={t("Dijalankan di PC robot, di luar Orchestrator. Robot ini tidak diberi job sampai selesai.")}>
        <span className="flex items-center gap-2">
          <Badge value="BUSY" label={t("Sibuk (lokal)")} />
          <span className="max-w-40 truncate">{robot.busyLocalName ?? t("Automasi lokal")}</span>
        </span>
        <span className="mt-0.5 text-xs text-muted">
          {robot.busyLocalTrigger ? `${t(getTriggerLabel(robot.busyLocalTrigger))} · ` : ""}
          {t("sejak {0}", dateTimeOf(robot.busyLocalSince))}
        </span>
      </span>
    );
  }

  return <span className="text-muted">-</span>;
}
