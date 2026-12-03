import type { JobState, MachineState, RunTrigger } from "@/types/api";

/** Keadaan job yang belum selesai dan bisa dihentikan. */
export const RUNNING_STATES: JobState[] = ["PENDING", "ASSIGNED", "PREPARING_SESSION", "RUNNING", "UNRESPONSIVE"];

/** Tipe runtime mesin — katalog tetap, sama dengan server. */
export const RUNTIME_TYPES = ["Production", "Testing", "Development"] as const;

/** Prioritas job. Inherited = ikut prioritas bawaan prosesnya. */
export const JOB_PRIORITIES = ["Inherited", "Low", "Normal", "High"] as const;

export const MACHINE_STATES: MachineState[] = ["Active", "Maintenance", "Disabled"];
export const RUN_TRIGGERS: RunTrigger[] = ["job", "manual", "local-schedule"];
