"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Button, ErrorNotice } from "@/components/ui/primitives";
import { getSessionPolicyLabel, SESSION_HINTS, SESSION_OPTIONS } from "@/features/jobs/jobLabels";
import {
  PendingTimeoutField,
  pendingTimeoutFromMinutes,
  pendingTimeoutMinutes,
} from "@/features/jobs/PendingTimeoutField";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { FolderNode, Trigger } from "@/types/api";

/**
 * Contoh cron yang bisa diklik.
 *
 * Ada karena hampir tidak ada yang hafal urutan lima ruasnya, dan yang
 * mengarangnya sendiri biasanya menuliskan sesuatu yang sah tapi bukan yang
 * dimaksudnya — lalu baru tahu seminggu kemudian.
 */
const SAMPLE = [
  { cron: "*/15 * * * *", meaning: "Tiap 15 menit" },
  { cron: "0 * * * *", meaning: "Tiap jam, di menit ke-0" },
  { cron: "0 7 * * *", meaning: "Tiap hari pukul 07:00" },
  { cron: "0 7 * * 1-5", meaning: "Tiap hari kerja pukul 07:00" },
  { cron: "0 0 1 * *", meaning: "Tiap tanggal 1 tengah malam" },
  { cron: "30 22 * * 6", meaning: "Tiap Sabtu pukul 22:30" },
];

const TIME_ZONES = ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura", "UTC"];

export function TriggerDialog({
  initial,
  folder,
  onClose,
  onDone,
}: {
  initial: Trigger | null;
  folder: FolderNode;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();

  const process = useQuery({ queryKey: ["processes", folder.id], queryFn: () => OpenOrchestratorApi.processes(folder.id) });
  const { can } = usePermissions();
  const robot = useQuery({
    queryKey: ["robots", folder.id],
    queryFn: () => OpenOrchestratorApi.robots(folder.id),
    enabled: can("robots.read"),
  });

  const [name, setName] = useState(initial?.name ?? "");
  const [processName, setProcessName] = useState(initial?.processName ?? "");
  const [robotName, setRobotName] = useState(initial?.robotName ?? "");
  const [isCronTrigger, setCronTrigger] = useState(!!initial?.cron);
  // Pemicu antrean (V25): job dibuat menurut jumlah butir baru, bukan jadwal.
  const [isQueueTrigger, setQueueTrigger] = useState(initial?.type === "Queue");
  const [queue, setQueue] = useState(initial?.queueName ?? "");
  const [minItems, setMinItems] = useState(initial?.minNumberOfItems ?? 1);
  const [threshold, setThreshold] = useState(initial?.itemsActivationThreshold ?? 1);
  const [maxJobs, setMaxJobs] = useState(initial?.maxNumberOfPendingAndRunningJobsAllowed ?? 1);
  const [checkInterval, setCheckInterval] = useState(initial?.checkIntervalSeconds ?? 30);
  const queueList = useQuery({
    queryKey: ["queues", folder.id],
    queryFn: () => OpenOrchestratorApi.queues(folder.id),
    enabled: isQueueTrigger,
  });
  const [cron, setCron] = useState(initial?.cron ?? "0 7 * * 1-5");
  const [runIntervalMinutes, setRunIntervalMinutes] = useState(initial?.intervalMinutes || 60);
  const [timeZone, setTimeZone] = useState(initial?.timezone ?? "Asia/Jakarta");
  const [priority, setPriority] = useState(initial?.priority ?? "Normal");
  const [calendar, setCalendar] = useState(initial?.calendarId ?? "");
  const [session, setSession] = useState(initial?.sessionPolicy ?? "");
  // "Schedule ending of job execution" (V40), hanya pemicu waktu: pemicu antrean
  // sudah membatasi job menunggunya sendiri.
  const [pendingTimeout, setPendingTimeout] = useState(() => pendingTimeoutFromMinutes(initial?.pendingTimeoutMinutes));
  const [isSent, setSent] = useState(false);
  const [error, setError] = useState("");

  // Penyunting pemicu boleh membaca daftar kalender (triggers.read cukup).
  const calendarList = useQuery({ queryKey: ["calendars"], queryFn: OpenOrchestratorApi.calendars });

  const save = useMutation({
    mutationFn: OpenOrchestratorApi.saveTrigger,
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  function send() {
    setSent(true);
    const pendingLimit = pendingTimeoutMinutes(pendingTimeout);
    if (!name.trim()) return setError(t("Nama pemicu wajib diisi."));
    if (!processName) return setError(t("Pilih prosesnya dulu."));
    if (isQueueTrigger && !queue) return setError(t("Pilih antreannya dulu."));
    if (!isQueueTrigger && pendingLimit.error) return setError(t(pendingLimit.error));

    save.mutate({
      name: name.trim(),
      processName: processName,
      folderId: folder.id,
      robotName: robotName || undefined,
      timezone: timeZone,
      priority: priority,
      enabled: initial?.enabled ?? true,
      // Kosong berarti tanpa kalender — dikirim juga, supaya melepasnya tersimpan.
      calendarId: calendar,
      sessionPolicy: session || "Inherited",
      ...(isQueueTrigger
        ? {
            type: "Queue",
            queueName: queue,
            minNumberOfItems: Number(minItems) || 1,
            itemsActivationThreshold: Number(threshold) || 1,
            maxNumberOfPendingAndRunningJobsAllowed: Number(maxJobs) || 1,
            checkIntervalSeconds: Number(checkInterval) || 30,
          }
        : {
            ...(isCronTrigger ? { cron: cron.trim() } : { intervalMinutes: Number(runIntervalMinutes) || 60 }),
            // null juga dikirim: melepas batasnya harus tersimpan.
            pendingTimeoutMinutes: pendingLimit.minutes,
          }),
    });
  }

  // Proses pemicu yang disunting bisa saja sudah dipindah keluar folder ini;
  // tetap ditampilkan supaya pilihannya tidak diam-diam berganti.
  const processChoices = (process.data ?? []).map((p) => p.name);
  if (initial && !processChoices.includes(initial.processName)) processChoices.unshift(initial.processName);

  return (
    <Dialog
      title={initial ? `${t("Sunting")} — ${initial.name}` : t("Tambah pemicu")}
      expanded
      onClose={onClose}
      width="max-w-2xl"
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button variant="primary" onClick={send} disabled={save.isPending}>
            {t("Simpan")}
          </Button>
        </>
      }
    >
      <div className="grid gap-x-4 sm:grid-cols-2">
        <LabeledInput label={t("Nama")}>
          <input value={name} onChange={(e) => setName(e.target.value)} disabled={!!initial} className={inputClass} />
        </LabeledInput>

        <LabeledInput label={t("Proses|satu")}>
          <select value={processName} onChange={(e) => setProcessName(e.target.value)} className={inputClass}>
            <option value="">—</option>
            {processChoices.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </LabeledInput>
      </div>

      <LabeledInput label={t("Robot|satu")}>
        <select value={robotName} onChange={(e) => setRobotName(e.target.value)} className={inputClass}>
          <option value="">{t("Robot mana pun di folder ini")}</option>
          {(robot.data ?? []).map((r) => (
            <option key={r.name} value={r.name}>
              {r.name}
            </option>
          ))}
        </select>
      </LabeledInput>

      <div className="mb-3 flex gap-2 rounded-lg bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => {
            setCronTrigger(false);
            setQueueTrigger(false);
          }}
          className={`flex-1 rounded-md px-3 py-1.5 text-sm ${!isCronTrigger && !isQueueTrigger ? "bg-card font-medium shadow-sm" : "text-muted"}`}
        >
          {t("Selang waktu")}
        </button>
        <button
          type="button"
          onClick={() => {
            setCronTrigger(true);
            setQueueTrigger(false);
          }}
          className={`flex-1 rounded-md px-3 py-1.5 text-sm ${isCronTrigger && !isQueueTrigger ? "bg-card font-medium shadow-sm" : "text-muted"}`}
        >
          Cron
        </button>
        <button
          type="button"
          onClick={() => setQueueTrigger(true)}
          className={`flex-1 rounded-md px-3 py-1.5 text-sm ${isQueueTrigger ? "bg-card font-medium shadow-sm" : "text-muted"}`}
        >
          {t("Antrean")}
        </button>
      </div>

      {isQueueTrigger ? (
        <>
          <LabeledInput
            label={t("Antrean")}
            hint={t("Job dibuat saat butir baru masuk ke antrean ini, dan diperiksa lagi berkala.")}
          >
            <select value={queue} onChange={(e) => setQueue(e.target.value)} className={inputClass}>
              <option value="">{t("Pilih antrean...")}</option>
              {initial?.queueName && !(queueList.data ?? []).some((q) => q.name === initial.queueName) ? (
                <option value={initial.queueName}>{initial.queueName}</option>
              ) : null}
              {(queueList.data ?? []).map((q) => (
                <option key={q.id} value={q.name}>
                  {q.name}
                </option>
              ))}
            </select>
          </LabeledInput>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <LabeledInput label={t("Minimum butir untuk memicu")}>
              <input type="number" min={1} value={minItems} onChange={(e) => setMinItems(Number(e.target.value))} className={inputClass} />
            </LabeledInput>
            <LabeledInput label={t("Job tambahan tiap (butir)")}>
              <input type="number" min={1} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} className={inputClass} />
            </LabeledInput>
            <LabeledInput label={t("Maksimum job menunggu dan berjalan")}>
              <input type="number" min={1} value={maxJobs} onChange={(e) => setMaxJobs(Number(e.target.value))} className={inputClass} />
            </LabeledInput>
            <LabeledInput label={t("Periksa ulang tiap (detik)")}>
              <input type="number" min={5} max={3600} value={checkInterval} onChange={(e) => setCheckInterval(Number(e.target.value))} className={inputClass} />
            </LabeledInput>
          </div>
        </>
      ) : isCronTrigger ? (
        <>
          <LabeledInput
            label={t("Ekspresi cron")}
            hint={t("Lima ruas: menit jam tanggal bulan hari. Kalau tanggal DAN hari sama-sama diisi, cukup salah satu cocok.")}
          >
            <input value={cron} onChange={(e) => setCron(e.target.value)} className={`${inputClass} font-mono`} />
          </LabeledInput>

          <div className="mb-3 flex flex-wrap gap-1.5">
            {SAMPLE.map((c) => (
              <button
                key={c.cron}
                type="button"
                onClick={() => setCron(c.cron)}
                title={c.cron}
                className="rounded-full border border-line px-2.5 py-1 text-xs text-muted transition hover:border-brand hover:text-ink"
              >
                {t(c.meaning)}
              </button>
            ))}
          </div>
        </>
      ) : (
        <LabeledInput label={t("Jalankan tiap (menit)")}>
          <input
            type="number"
            min={1}
            value={runIntervalMinutes}
            onChange={(e) => setRunIntervalMinutes(Number(e.target.value))}
            className={inputClass}
          />
        </LabeledInput>
      )}

      <div className="grid gap-x-4 sm:grid-cols-2">
        <LabeledInput label={t("Zona Waktu")} hint={t("Jadwalnya dihitung menurut zona ini, bukan waktu server.")}>
          <select value={timeZone} onChange={(e) => setTimeZone(e.target.value)} className={inputClass}>
            {/* Zona tersimpan yang tidak ada di daftar pendek tetap ditawarkan,
                supaya menyunting pemicu lain tidak diam-diam mengganti zonanya. */}
            {(TIME_ZONES.includes(timeZone) ? TIME_ZONES : [timeZone, ...TIME_ZONES]).map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </LabeledInput>

        <LabeledInput label={t("Prioritas")}>
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className={inputClass}>
            <option>Low</option>
            <option>Normal</option>
            <option>High</option>
          </select>
        </LabeledInput>
      </div>

      <LabeledInput
        label={t("Kalender hari non-kerja")}
        hint={t("Pemicu tidak berjalan pada tanggal di kalender ini; tanggalnya dinilai menurut zona waktu di atas. Kalender diatur di Tenant › Setelan › Hari Non-Kerja.")}
      >
        <select value={calendar} onChange={(e) => setCalendar(e.target.value)} className={inputClass}>
          <option value="">{t("Tanpa kalender — jalan setiap hari")}</option>
          {/* Kalender tersimpan yang tidak ada di daftar (mis. belum termuat) tetap ditawarkan. */}
          {initial?.calendarId && !(calendarList.data ?? []).some((k) => k.id === initial.calendarId) ? (
            <option value={initial.calendarId}>{initial.calendarName ?? initial.calendarId}</option>
          ) : null}
          {(calendarList.data ?? []).map((k) => (
            <option key={k.id} value={k.id}>
              {k.name} ({t("{0} tanggal", k.dayCount)})
            </option>
          ))}
        </select>
      </LabeledInput>

      <LabeledInput label={t("Sesi sesudah job")} hint={t(SESSION_HINTS)}>
        <select value={session} onChange={(e) => setSession(e.target.value)} className={inputClass}>
          {SESSION_OPTIONS.map((p) => (
            <option key={p || "ikut"} value={p}>
              {t(getSessionPolicyLabel(p))}
            </option>
          ))}
        </select>
      </LabeledInput>

      {!isQueueTrigger ? (
        <section className="mb-3 rounded-lg border border-line px-3 pt-3">
          <h3 className="mb-2 text-xs font-medium text-muted">{t("Jadwalkan akhir eksekusi job")}</h3>
          <PendingTimeoutField id="pemicu-batas-menunggu" value={pendingTimeout} onChange={setPendingTimeout} showError={isSent} />
        </section>
      ) : null}

      <ErrorNotice message={error} />
    </Dialog>
  );
}
