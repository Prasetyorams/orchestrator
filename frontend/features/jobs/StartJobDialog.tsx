"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, CircleAlert, Monitor, Plus } from "lucide-react";
import { inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Drawer } from "@/components/ui/Drawer";
import { useNotify } from "@/components/ui/Notifications";
import { Button, ErrorNotice, getStateLabel } from "@/components/ui/primitives";
import { JOB_PRIORITIES } from "@/constants/api";
import { AssignRobotDialog } from "@/features/jobs/AssignRobotDialog";
import {
  getPriorityLabel,
  getSessionPolicyLabel,
  PriorityIcon,
  SESSION_HINTS,
  SESSION_OPTIONS,
} from "@/features/jobs/jobLabels";
import {
  PendingTimeoutField,
  pendingTimeoutFromMinutes,
  pendingTimeoutMinutes,
} from "@/features/jobs/PendingTimeoutField";
import { CollapsibleSection, LabeledControl, SideButton } from "@/features/jobs/StartJobFields";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode, StartOptions } from "@/types/api";

/**
 * Start Job: pilih proses, lalu DI MANA dan SEBAGAI SIAPA ia dijalankan —
 * tipe runtime, akun, mesin — berapa kali, dan dengan prioritas apa.
 *
 * Pilihan runtime dan akun datang dari server (GET /api/jobs/start-options),
 * mesinnya dari folder PROSES yang dipilih (GET /api/processes/{id}/available-machines):
 * hanya mesin yang terdaftar di sana. Pilihan-pilihan itu saling menyaring:
 * runtime menyaring mesin dan akun, akun menyaring mesin, mesin menyaring
 * akun. Server memeriksa kombinasi yang sama saat job dibuat, jadi yang bisa
 * dipilih di sini adalah yang akan diterima di sana.
 */

/** Sama dengan JobService.MAX_JOBS_PER_REQUEST. */
const MAX_RUNS = 100;

type RobotOption = StartOptions["robots"][number];

export function StartJobDialog({
  folder,
  initialProcess,
  onClose,
}: {
  folder: FolderNode;
  /** Proses yang sudah dipilih — dari tombol Jalankan di halaman Proses. */
  initialProcess?: string;
  onClose: () => void;
}) {
  const { t } = useT();
  const client = useQueryClient();
  const notify = useNotify();
  const router = useRouter();
  const { can } = usePermissions();

  const process = useQuery({ queryKey: ["processes", folder.id], queryFn: () => OpenOrchestratorApi.processes(folder.id) });
  const choices = useQuery({
    queryKey: ["start-options", folder.id],
    queryFn: () => OpenOrchestratorApi.startOptions(folder.id),
    // Robot yang baru menyambung atau baru ditugaskan harus bisa dipilih
    // tanpa menutup laci.
    refetchInterval: 15_000,
  });

  const [processName, setProcessName] = useState(initialProcess ?? "");
  const [runtime, setRuntime] = useState("");
  const [account, setAccount] = useState("");
  const [machine, setMachine] = useState("");
  const [runCount, setRunCount] = useState("1");
  const [priority, setPriority] = useState<string>("Inherited");
  const [session, setSession] = useState("");
  const [inputText, setInputText] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(true);
  const [argumentsOpen, setArgumentsOpen] = useState(false);
  // "Schedule ending of job execution" (V40): bawaannya tanpa batas waktu menunggu.
  const [pendingTimeout, setPendingTimeout] = useState(() => pendingTimeoutFromMinutes(null));
  const [endingOpen, setEndingOpen] = useState(false);
  const [isSent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [assign, setAssign] = useState(false);

  const data = choices.data;

  // Tipe runtime yang dimiliki mesin folder ini, beserta jumlahnya. Mesin
  // yang dinonaktifkan tidak dihitung — sama dengan pemeriksaan server.
  const availableRuntimes = useMemo(() => {
    const total = new Map<string, number>();
    for (const m of data?.machines ?? []) {
      if (m.status === "DISABLED") continue;
      for (const [type, n] of Object.entries(m.runtimes)) total.set(type, (total.get(type) ?? 0) + n);
    }
    return (data?.runtimeTypes ?? []).filter((type) => total.has(type)).map((type) => ({ type, count: total.get(type)! }));
  }, [data]);

  // Pilihan yang sudah tidak berlaku — karena pilihan lain berubah atau
  // datanya disegarkan — kembali ke "mana pun", bukan dikirim lalu ditolak.
  const selectedRuntime = availableRuntimes.some((r) => r.type === runtime) ? runtime : (availableRuntimes[0]?.type ?? "");
  const machineOf = (name: string) => data?.machines.find((m) => m.name === name);

  const selectedProcess = (process.data ?? []).find((p) => p.name === processName);

  // Mesin dari folder PROSESNYA, bukan semua mesin penyewa (V12). Yang tidak
  // online tetap datang — tampil tidak aktif beserta statusnya.
  const processMachine = useQuery({
    queryKey: ["process-machines", selectedProcess?.id ?? "", selectedRuntime],
    queryFn: () => OpenOrchestratorApi.processMachines(selectedProcess!.id, selectedRuntime),
    enabled: !!selectedProcess && !!selectedRuntime,
    refetchInterval: 15_000,
  });

  const matchingRobots = (data?.robots ?? []).filter(
    (r) => (machineOf(r.machineName)?.runtimes[selectedRuntime] ?? 0) > 0 && (!machine || r.machineName === machine),
  );
  const selectedAccount = matchingRobots.some((r) => r.name === account) ? account : "";
  const accountRobot = matchingRobots.find((r) => r.name === selectedAccount);

  const matchingMachines = (processMachine.data?.machines ?? []).filter(
    (m) => (m.runtimes[selectedRuntime] ?? 0) > 0 && (!accountRobot || accountRobot.machineName === m.name),
  );
  // Hanya mesin yang bisa dipilih (ONLINE): yang lain dikirim pun ditolak server.
  const chosenMachine = matchingMachines.find((m) => m.name === machine && m.available);
  const selectedMachine = chosenMachine ? machine : "";

  // Akun pengguna: robot attended — robot di PC seseorang, termasuk milik
  // yang sedang membuka dasbor ("jalankan sebagai diri sendiri"), di atas.
  // Akun robot: robot unattended.
  const userAccounts = matchingRobots
    .filter((r) => r.type === "Attended")
    .sort((a, b) => Number(b.self) - Number(a.self) || a.name.localeCompare(b.name));
  const robotAccounts = matchingRobots.filter((r) => r.type !== "Attended");

  const processPriority = selectedProcess?.priority ?? "Normal";
  const effectivePriority = priority === "Inherited" ? processPriority : priority;

  const countError = validateCount(runCount);
  const pendingLimit = pendingTimeoutMinutes(pendingTimeout);
  const withoutRuntime = choices.isSuccess && availableRuntimes.length === 0;

  // Penjaga klik ganda yang berlaku SEKETIKA. isPending dan tombol yang mati
  // baru berlaku sesudah React menggambar ulang; dua klik yang tiba sebelum
  // itu sama-sama melihat isPending = false dan membuat job dua kali lipat.
  const isSubmitting = useRef(false);

  const runProcess = useMutation({
    mutationFn: () =>
      OpenOrchestratorApi.startJob({
        processName: processName,
        processId: selectedProcess?.id,
        folderId: folder.id,
        runtimeType: selectedRuntime,
        robotName: selectedAccount || undefined,
        machineId: chosenMachine?.id,
        count: Number(runCount),
        priority: priority,
        sessionPolicy: session || undefined,
        pendingTimeoutMinutes: pendingLimit.minutes ?? undefined,
        inputJson: inputText.trim() || undefined,
        source: "Dashboard",
      }),
    onSuccess: (result) => {
      client.invalidateQueries({ queryKey: ["jobs"] });
      client.invalidateQueries({ queryKey: ["processes"] });
      client.invalidateQueries({ queryKey: ["dashboard"] });
      notify(result.ids.length > 1 ? t("{0} job berhasil dijalankan.", result.ids.length) : t("Job berhasil dijalankan."));
      onClose();
    },
    // Laci TIDAK ditutup: yang sudah diisi tetap ada untuk dibetulkan. Mesin
    // yang baru saja offline atau dikeluarkan dari folder ditolak server
    // (409) — daftarnya disegarkan supaya statusnya yang baru terlihat.
    onError: (e) => {
      setError(errorText(e));
      client.invalidateQueries({ queryKey: ["process-machines"] });
      client.invalidateQueries({ queryKey: ["start-options", folder.id] });
    },
    onSettled: () => {
      isSubmitting.current = false;
    },
  });

  function validateCount(text: string): string {
    const cleaned = text.trim();
    if (!cleaned) return t("Jumlah jalan wajib diisi.");
    if (!/^\d+$/.test(cleaned)) return t("Isi bilangan bulat, tanpa koma atau tanda minus.");
    const n = Number(cleaned);
    if (n < 1) return t("Paling sedikit 1 kali.");
    if (n > MAX_RUNS) return t("Paling banyak {0} kali.", MAX_RUNS);
    return "";
  }

  function send() {
    // Klik kedua selama permintaan pertama berjalan tidak membuat job kedua.
    if (isSubmitting.current || runProcess.isPending) return;

    setSent(true);
    setError("");

    if (!processName) return setError(t("Pilih prosesnya dulu."));
    if (!selectedRuntime) return setError(t("Tidak ada runtime yang tersedia. Untuk menjalankan job, daftarkan mesin ke folder ini dan pastikan mesinnya punya runtime."));
    if (countError) return setSettingsOpen(true);
    if (pendingLimit.error) return setEndingOpen(true);

    // JSON diperiksa DI SINI. Dikirim apa adanya, yang gagal justru robotnya
    // saat sudah mulai berjalan — dan kegagalan di sana terlihat sebagai
    // automasi yang rusak, bukan sebagai salah ketik.
    if (inputText.trim()) {
      try {
        JSON.parse(inputText);
      } catch {
        setArgumentsOpen(true);
        return setError(t("Argumen masukan bukan JSON yang sah."));
      }
    }

    isSubmitting.current = true;
    runProcess.mutate();
  }

  const accountLabel = (r: RobotOption) => {
    const owner = r.userDisplayName ?? r.username;
    const name = r.type === "Attended" && owner ? `${owner} · ${r.name}` : r.name;
    return `${name}${r.self ? ` (${t("Anda")})` : ""} — ${t(getStateLabel(r.status))}`;
  };

  return (
    <Drawer
      title={t("Jalankan job")}
      onClose={onClose}
      header={
        <nav aria-label={t("Remah roti")} className="flex min-w-0 items-center gap-1.5 text-muted">
          <span className="truncate">{folder.name}</span>
          <ChevronRight size={14} className="shrink-0" />
          <span>{t("Automations")}</span>
          <ChevronRight size={14} className="shrink-0" />
          <span>{t("Proses")}</span>
          <ChevronRight size={14} className="shrink-0" />
          <h2 className="truncate font-semibold text-ink">{t("Jalankan job")}</h2>
        </nav>
      }
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button variant="primary" onClick={send} disabled={runProcess.isPending || !choices.isSuccess || withoutRuntime}>
            {runProcess.isPending ? t("Menjalankan...") : t("Mulai")}
          </Button>
        </>
      }
    >
      <LabeledInput label={`${t("Proses|satu")} *`}>
        <select value={processName} onChange={(e) => setProcessName(e.target.value)} className={inputClass}>
          <option value="">—</option>
          {(process.data ?? []).map((p) => (
            <option key={p.name} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>
      </LabeledInput>

      <CollapsibleSection
        title={t("Pengaturan eksekusi")}
        hint={t("Di mesin mana, sebagai akun siapa, berapa kali, dan dengan prioritas apa proses ini dijalankan.")}
        open={settingsOpen}
        onToggle={() => setSettingsOpen(!settingsOpen)}
      >
        <h3 className="mb-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{t("Runtime & alokasi")}</h3>

        {/* A. Tipe runtime */}
        <LabeledControl label={`${t("Tipe runtime")} *`} fieldId="mulai-runtime">
          <select
            id="mulai-runtime"
            value={selectedRuntime}
            onChange={(e) => setRuntime(e.target.value)}
            disabled={!choices.isSuccess || withoutRuntime}
            aria-invalid={withoutRuntime || undefined}
            aria-describedby={withoutRuntime ? "mulai-runtime-galat" : undefined}
            className={cn(inputClass, withoutRuntime && "border-danger text-muted")}
          >
            {choices.isLoading ? <option value="">{t("Memuat...")}</option> : null}
            {withoutRuntime ? <option value="">{t("Tidak ada runtime yang tersedia")}</option> : null}
            {availableRuntimes.map((r) => (
              <option key={r.type} value={r.type}>
                {`${t(r.type)} (${r.count})`}
              </option>
            ))}
          </select>
          {withoutRuntime ? (
            <p id="mulai-runtime-galat" className="mt-1.5 flex items-start gap-1.5 text-xs text-danger">
              <CircleAlert size={14} className="mt-px shrink-0" />
              <span>
                {t("Tidak ada runtime yang tersedia. Untuk menjalankan job, daftarkan mesin ke folder ini dan pastikan mesinnya punya runtime.")}{" "}
                <Link href="/folder-settings?tab=mesin" className="font-medium underline underline-offset-2">
                  {t("Atur mesin folder")}
                </Link>
                {can("machines.update") ? (
                  <>
                    {" "}
                    <Link href="/tenant/robots/machines" className="font-medium underline underline-offset-2">
                      {t("Atur runtime mesin")}
                    </Link>
                  </>
                ) : null}
              </span>
            </p>
          ) : null}
          {choices.isError ? <p className="mt-1.5 text-xs text-danger">{errorText(choices.error)}</p> : null}
        </LabeledControl>

        {/* B. Akun */}
        <LabeledControl
          label={t("Akun")}
          fieldId="mulai-akun"
          hint={t("Cari akun robot atau pengguna dengan robot unattended yang ditugaskan ke folder ini, atau jalankan otomasi sebagai diri sendiri.")}
          button={
            <SideButton
              label={t("Tugaskan akun robot ke folder ini")}
              onClick={() => setAssign(true)}
            >
              <Plus size={18} />
            </SideButton>
          }
        >
          <select
            id="mulai-akun"
            value={selectedAccount}
            onChange={(e) => setAccount(e.target.value)}
            disabled={!choices.isSuccess || withoutRuntime}
            className={inputClass}
          >
            <option value="">{t("Akun pengguna/robot mana pun")}</option>
            {userAccounts.length ? (
              <optgroup label={t("Akun pengguna")}>
                {userAccounts.map((r) => (
                  <option key={r.name} value={r.name}>
                    {accountLabel(r)}
                  </option>
                ))}
              </optgroup>
            ) : null}
            {robotAccounts.length ? (
              <optgroup label={t("Akun robot")}>
                {robotAccounts.map((r) => (
                  <option key={r.name} value={r.name}>
                    {accountLabel(r)}
                  </option>
                ))}
              </optgroup>
            ) : null}
          </select>
        </LabeledControl>

        {/* C. Mesin */}
        <LabeledControl
          label={t("Mesin|satu")}
          fieldId="mulai-mesin"
          hint={
            selectedProcess
              ? t("Hanya mesin yang terdaftar di folder proses ini. Mesin yang tidak online tampil, tapi tidak bisa dipilih.")
              : t("Pilih proses dulu untuk melihat mesin folder prosesnya.")
          }
          button={
            can("machines.read") ? (
              <SideButton
                label={t(selectedMachine ? "Buka konfigurasi mesin ini" : "Buka konfigurasi mesin")}
                onClick={() =>
                  router.push(`/tenant/robots/machines${selectedMachine ? `?ubah=${encodeURIComponent(selectedMachine)}` : ""}`)
                }
              >
                <Monitor size={18} />
              </SideButton>
            ) : undefined
          }
        >
          <select
            id="mulai-mesin"
            value={selectedMachine}
            onChange={(e) => setMachine(e.target.value)}
            disabled={!choices.isSuccess || withoutRuntime || !selectedProcess}
            className={inputClass}
          >
            <option value="">{t("Mesin mana pun")}</option>
            {matchingMachines.map((m) => (
              <option key={m.id} value={m.name} disabled={!m.available}>
                {`${m.available ? "✓" : "○"} ${m.name}${m.type && m.type !== "Standard" ? ` · ${m.type}` : ""} — ${t(getStateLabel(m.status))}`}
              </option>
            ))}
          </select>
          {processMachine.isError ? <p className="mt-1.5 text-xs text-danger">{errorText(processMachine.error)}</p> : null}
        </LabeledControl>

        {/* D. Berapa kali */}
        <LabeledControl label={`${t("Jalankan proses")} *`} fieldId="mulai-jumlah">
          <div className={cn("flex w-44 items-center rounded-lg border bg-card focus-within:ring-2 focus-within:ring-brand/20",
            isSent && countError ? "border-danger" : "border-line focus-within:border-brand")}>
            <input
              id="mulai-jumlah"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_RUNS}
              step={1}
              value={runCount}
              onChange={(e) => setRunCount(e.target.value)}
              // Koma, titik, minus, dan eksponen tidak pernah menghasilkan
              // bilangan bulat positif — ditolak sebelum masuk isian.
              onKeyDown={(e) => {
                if ([".", ",", "-", "+", "e", "E"].includes(e.key)) e.preventDefault();
              }}
              aria-invalid={(isSent && !!countError) || undefined}
              aria-describedby="mulai-jumlah-galat"
              className="w-full rounded-lg bg-transparent px-3 py-2 text-sm text-ink outline-none"
            />
            <span className="pr-3 text-sm text-muted">{t("kali")}</span>
          </div>
          <p id="mulai-jumlah-galat" className="mt-1 min-h-4 text-xs text-danger">
            {countError && (isSent || runCount !== "1") ? countError : ""}
          </p>
        </LabeledControl>

        {/* E. Prioritas */}
        <LabeledControl
          label={`${t("Prioritas job")} *`}
          fieldId="mulai-prioritas"
          hint={priority === "Inherited" ? t("Mengikuti prioritas proses: {0}.", t(getPriorityLabel(processPriority))) : undefined}
        >
          <div className="relative">
            <PriorityIcon priority={effectivePriority} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2" />
            <select
              id="mulai-prioritas"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className={cn(inputClass, "pl-9")}
            >
              {JOB_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {t(getPriorityLabel(p))}
                </option>
              ))}
            </select>
          </div>
        </LabeledControl>

        {/* F. Sesi Windows sesudah job (V23) */}
        <LabeledControl label={t("Sesi sesudah job")} fieldId="mulai-sesi" hint={t(SESSION_HINTS)}>
          <select id="mulai-sesi" value={session} onChange={(e) => setSession(e.target.value)} className={inputClass}>
            {SESSION_OPTIONS.map((p) => (
              <option key={p || "ikut"} value={p}>
                {t(getSessionPolicyLabel(p))}
              </option>
            ))}
          </select>
        </LabeledControl>
      </CollapsibleSection>

      <CollapsibleSection
        title={t("Jadwalkan akhir eksekusi job")}
        hint={t("Batas waktu job menunggu robot. Job yang belum diambil robot sampai batas ini dihentikan dan dicatat gagal.")}
        open={endingOpen}
        onToggle={() => setEndingOpen(!endingOpen)}
      >
        <PendingTimeoutField id="mulai-batas-menunggu" value={pendingTimeout} onChange={setPendingTimeout} showError={isSent} />
      </CollapsibleSection>

      <CollapsibleSection title={t("Argumen masukan")} open={argumentsOpen} onToggle={() => setArgumentsOpen(!argumentsOpen)}>
        <LabeledInput label="Input JSON" hint={t('Contoh: {"in_Nama":"Budi"}')}>
          <textarea rows={5} value={inputText} onChange={(e) => setInputText(e.target.value)} className={`${inputClass} font-mono`} />
        </LabeledInput>
      </CollapsibleSection>

      <ErrorNotice message={error} className="mt-4" />

      {assign ? (
        <AssignRobotDialog
          folder={folder}
          onClose={() => setAssign(false)}
          onDone={() => client.invalidateQueries({ queryKey: ["start-options", folder.id] })}
        />
      ) : null}
    </Drawer>
  );
}
