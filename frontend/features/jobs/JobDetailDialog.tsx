"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { DetailField } from "@/components/ui/DetailField";
import { Dialog } from "@/components/ui/Dialog";
import { getStateLabel } from "@/components/ui/primitives";
import { getPriorityLabel } from "@/features/jobs/jobLabels";
import { useT } from "@/lib/i18n";
import { cn, dateTimeOf, logTimeOf } from "@/lib/utils";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { Job, JobAttachment } from "@/types/api";

export function DetailDialog({ job: jobSummary, onClose }: { job: Job | null; onClose: () => void }) {
  const { t, tp } = useT();

  // Rincian lengkap — konteks eksekusi, paket, lampiran — hanya ada di
  // jawaban satu job; daftar membawa ringkasannya saja.
  const details = useQuery({
    queryKey: ["job", jobSummary?.id],
    queryFn: () => OpenOrchestratorApi.job(jobSummary!.id),
    enabled: !!jobSummary,
    refetchInterval: 5_000,
  });

  // Log pekerjaan ini diambil hanya saat dialognya terbuka: log berada DI
  // DALAM prosesnya, bukan di halaman terpisah yang harus disaring sendiri.
  const log = useQuery({
    queryKey: ["logs", "job", jobSummary?.id],
    queryFn: () => OpenOrchestratorApi.logs({ jobId: jobSummary!.id, limit: 500 }),
    enabled: !!jobSummary,
  });

  const attachment = useQuery({
    queryKey: ["job", jobSummary?.id, "lampiran"],
    queryFn: () => OpenOrchestratorApi.jobAttachments(jobSummary!.id),
    enabled: !!jobSummary && (details.data?.attachmentCount ?? 0) > 0,
  });

  if (!jobSummary) return null;

  const job = details.data ?? jobSummary;
  const stateTitle = job.state === "RUNNING" && job.paused ? t("Dijeda") : t(getStateLabel(job.state));

  return (
    <Dialog title={`${job.processName} — ${stateTitle}`} expanded onClose={onClose} width="max-w-3xl">
      <dl className="mb-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
        <DetailField fallback="-" label={t("Robot|satu")} value={job.robotName} />
        <DetailField fallback="-" label={t("Mesin|satu")} value={job.machineName} />
        <DetailField fallback="-" label={t("Tipe runtime")} value={job.isBackground ? "Background" : job.runtimeType ? t(job.runtimeType) : null} />
        <DetailField fallback="-" label={t("Akun yang diminta")} value={job.targetRobotName ?? t("Mana pun")} />
        <DetailField fallback="-" label={t("Mesin yang diminta")} value={job.targetMachineName ?? t("Mana pun")} />
        <DetailField fallback="-" label={t("Prioritas")} value={t(getPriorityLabel(job.priority))} />
        <DetailField fallback="-" label={t("Sumber")} value={job.source} />
        <DetailField fallback="-" label={t("Dimulai")} value={dateTimeOf(job.startedAt)} />
        <DetailField fallback="-" label={t("Selesai")} value={dateTimeOf(job.endedAt)} />
        <DetailField
          fallback="-"
          label={t("Batas waktu menunggu")}
          value={job.pendingExpiresAt ? t("Sampai {0}", dateTimeOf(job.pendingExpiresAt)) : t("Tanpa batas")}
        />
        {job.contractVersion !== 2 && job.errorCode ? (
          <DetailField fallback="-" label={t("Kode galat")} value={job.errorCode} />
        ) : null}
        {job.pausedSeconds ? <DetailField fallback="-" label={t("Lama dijeda")} value={t("{0} detik", job.pausedSeconds)} /> : null}
        {job.contractVersion === 2 ? (
          <>
            <DetailField fallback="-" label={t("Percobaan")} value={String(job.attempt ?? 1)} />
            <DetailField fallback="-" label={t("Sesi Windows")} value={job.sessionId != null ? `#${job.sessionId} · ${job.windowsUser ?? "-"}` : null} />
            <DetailField fallback="-" label={t("PID Executor")} value={job.executorPid != null ? String(job.executorPid) : null} />
            <DetailField fallback="-" label={t("Paket|satu")} value={job.packageName ? `${job.packageName} ${job.packageVersion ?? ""}` : null} />
            <DetailField
              fallback="-"
              label={t("Batas waktu")}
              value={job.timeoutSeconds ? t("{0} menit", Math.round(job.timeoutSeconds / 60)) : t("Tanpa batas")}
            />
            <DetailField fallback="-" label={t("Kode galat")} value={job.errorCode} />
          </>
        ) : null}
      </dl>

      {job.failureInferred ? (
        <p className="mb-3 text-xs text-warn">
          {t("Kegagalan ini disimpulkan Orchestrator karena robotnya tidak memberi kabar; laporan asli robot yang datang belakangan bisa menggantikannya.")}
        </p>
      ) : null}

      {job.retryOf ? <p className="mb-3 text-xs text-muted">{t("Percobaan ulang otomatis dari pekerjaan {0}.", job.retryOf)}</p> : null}
      {job.restartedFrom ? <p className="mb-3 text-xs text-muted">{t("Dijalankan ulang dari pekerjaan {0}.", job.restartedFrom)}</p> : null}

      {job.info ? <p className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-sm">{tp(job.info)}</p> : null}

      {job.inputJson ? <CodeBlock title="Input" content={job.inputJson} /> : null}
      {job.outputJson ? <CodeBlock title="Output" content={job.outputJson} /> : null}

      {attachment.data?.length ? (
        <>
          <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-muted">{t("Rekaman")}</h3>
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {attachment.data.map((a) => (
              <AttachmentImage key={a.id} jobId={job.id} attachment={a} />
            ))}
          </div>
        </>
      ) : null}

      <h3 className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-muted">{t("Catatan")}</h3>

      <div className="max-h-72 overflow-y-auto rounded-lg border border-line">
        {log.data?.length ? (
          log.data.map((l) => (
            <div key={l.id} className="flex gap-3 border-b border-line/70 px-3 py-1.5 text-xs last:border-0">
              <span className="shrink-0 whitespace-nowrap tabular-nums text-muted">{logTimeOf(l.loggedAt)}</span>
              <span className="w-14 shrink-0 font-medium">{l.level}</span>
              <span className="break-all">{tp(l.message)}</span>
            </div>
          ))
        ) : (
          <p className="px-3 py-6 text-center text-sm text-muted">
            {log.isFetching ? t("Memuat...") : t("Belum ada data.")}
          </p>
        )}
      </div>
    </Dialog>
  );
}

/**
 * Rekaman eksekusi job: tangkapan layar (dan video, kalau robot mengirimnya)
 * yang dilampirkan Robot Agent — terutama saat pekerjaan gagal.
 */
export function RecordingDialog({ job, onClose }: { job: Job; onClose: () => void }) {
  const { t } = useT();

  const attachment = useQuery({
    queryKey: ["job", job.id, "lampiran"],
    queryFn: () => OpenOrchestratorApi.jobAttachments(job.id),
  });

  return (
    <Dialog title={`${t("Rekaman")} — ${job.processName}`} expanded onClose={onClose} width="max-w-4xl">
      {attachment.isLoading ? (
        <p className="py-8 text-center text-sm text-muted">{t("Memuat...")}</p>
      ) : attachment.data?.length ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {attachment.data.map((a) => (
            <figure key={a.id} className="overflow-hidden rounded-lg border border-line">
              <AttachmentImage jobId={job.id} attachment={a} large />
              <figcaption className="border-t border-line px-3 py-1.5 text-xs text-muted">
                {a.fileName ?? a.kind} · {dateTimeOf(a.createdAt)}
              </figcaption>
            </figure>
          ))}
        </div>
      ) : (
        <p className="py-8 text-center text-sm text-muted">
          {t("Tidak ada rekaman untuk pekerjaan ini. Robot Agent menyimpan tangkapan layar saat pekerjaan gagal.")}
        </p>
      )}
    </Dialog>
  );
}

/**
 * Lampiran lewat axios, bukan <img src> langsung: gambar harus membawa token,
 * dan peramban tidak menyertakan header Authorization untuk <img>.
 */
function AttachmentImage({ jobId, attachment, large = false }: { jobId: string; attachment: JobAttachment; large?: boolean }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let createdUrl: string | null = null;
    let isCancelled = false;

    OpenOrchestratorApi.jobAttachmentBlob(jobId, attachment.id)
      .then((blob) => {
        if (isCancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setUrl(createdUrl);
      })
      .catch(() => setUrl(null));

    return () => {
      isCancelled = true;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [jobId, attachment.id]);

  const heightClass = large ? "h-64" : "h-32";

  if (attachment.contentType.startsWith("video/")) {
    return url ? (
      <video src={url} controls className={cn("w-full bg-black", heightClass)} />
    ) : (
      <span className={cn("block bg-slate-50", heightClass)} />
    );
  }

  return (
    <a
      href={url ?? undefined}
      target="_blank"
      rel="noreferrer"
      className={cn("block overflow-hidden bg-slate-50", !large && "rounded-lg border border-line")}
      title={`${attachment.fileName ?? attachment.kind} · ${dateTimeOf(attachment.createdAt)}`}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- blob: URL, bukan gambar yang bisa dioptimalkan Next
        <img src={url} alt={attachment.fileName ?? attachment.kind} className={cn("w-full object-cover object-top", heightClass)} />
      ) : (
        <span className={cn("block", heightClass)} />
      )}
    </a>
  );
}

function CodeBlock({ title, content }: { title: string; content: string }) {
  return (
    <div className="mb-3">
      <p className="mb-1 text-xs font-medium text-muted">{title}</p>
      <pre className="overflow-x-auto rounded-lg bg-neutral-900 px-3 py-2 text-xs text-neutral-100 dark:bg-black/40">{content}</pre>
    </div>
  );
}
