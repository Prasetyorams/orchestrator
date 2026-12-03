/** Sumber scope OR.* (V28) dan isinya di Open Orchestrator, untuk layar. */
const SCOPE_RESOURCES: Record<string, string> = {
  Administration: "administrasi (kalender hari non-kerja)",
  Assets: "aset",
  Audit: "audit",
  Execution: "eksekusi (proses)",
  Folders: "folder",
  Jobs: "job dan pemicu",
  Machines: "mesin",
  Monitoring: "pemantauan (catatan)",
  Queues: "antrean",
  Robots: "robot",
};

/** Sumber yang punya akses tulis lewat API eksternal (OR.X.Write). */
const WRITABLE_RESOURCES = new Set(["Assets", "Jobs", "Queues"]);

/** Arti satu scope, seperti daftar Application Scope(s) di UiPath. Kodenya tetap nama OAuth. */
export function describeScope(scope: string, t: (text: string, ...value: (string | number)[]) => string): string {
  const [, resource, access] = scope.split(".");
  const name = t(SCOPE_RESOURCES[resource] ?? resource);
  if (access === "Read") return t("Akses baca {0} di Orchestrator", name);
  if (access === "Write") return t("Akses tulis {0} di Orchestrator", name);
  return WRITABLE_RESOURCES.has(resource)
    ? t("Akses baca dan tulis {0} di Orchestrator", name)
    : t("Akses baca {0} di Orchestrator (tulis belum tersedia)", name);
}

export function getAppStatusLabel(status: string | null | undefined): string {
  return status === "Active" ? "Aktif" : status === "Inactive" ? "Nonaktif" : (status ?? "-");
}
