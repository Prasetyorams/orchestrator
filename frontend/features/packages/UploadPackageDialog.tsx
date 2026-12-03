"use client";

import { useRef, useState } from "react";
import { CheckCircle2, CloudUpload, TriangleAlert } from "lucide-react";
import { Dialog } from "@/components/ui/Dialog";
import { FilePicker } from "@/components/ui/FilePicker";
import { Button, ErrorNotice } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { formatFileSize } from "@/lib/utils";
import { errorText, isCancelled } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { UploadPackageResult } from "@/types/api";

const PACKAGE_PATTERN = /\.(nupkg|zip)$/i;

/**
 * Unggah Paket (V17): memasukkan paket yang sudah jadi ke umpan tanpa
 * OpenStudio. Pasangan Terbitkan dari Studio — hasilnya masuk ke umpan,
 * proses, dan riwayat versi yang sama.
 *
 * Nama, versi, dan titik masuk TIDAK diketik di sini: server membacanya dari
 * paketnya (.nuspec, project.json, nama berkas) dan memeriksanya dengan cara
 * yang sama dengan robot. Yang tampil sesudahnya adalah yang benar-benar
 * tersimpan, termasuk peringatan yang tidak bisa dipastikan server.
 */
export function UploadPackageDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { t } = useT();
  const abortController = useRef<AbortController | null>(null);

  const [file, setFile] = useState<File | null>(null);
  /** null: tidak sedang mengunggah; 0..1: bagian yang sudah terkirim. */
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<UploadPackageResult | null>(null);

  const isUploading = progress !== null;
  // Seluruh berkas sudah terkirim; server sedang membaca dan menyimpannya.
  const isChecking = isUploading && progress >= 1;

  function acceptFile(f: File | null | undefined) {
    if (isUploading || !f) return;
    setError("");
    setResult(null);

    if (!PACKAGE_PATTERN.test(f.name)) {
      setFile(null);
      setError(t("{0} bukan paket. Pilih berkas .nupkg atau .zip.", f.name));
      return;
    }
    setFile(f);
  }

  async function upload() {
    if (!file || isUploading) return;

    setError("");
    setProgress(0);
    const controller = new AbortController();
    abortController.current = controller;

    try {
      const response = await OpenOrchestratorApi.uploadPackage(file, {
        signal: controller.signal,
        onProgress: (part) => setProgress(Math.min(part, 1)),
      });
      setResult(response);
      setFile(null);
      onDone();
    } catch (e) {
      if (!isCancelled(e)) setError(errorText(e));
    } finally {
      abortController.current = null;
      setProgress(null);
    }
  }

  function close() {
    // Membatalkan kiriman yang belum selesai: server tidak menyimpan apa pun
    // dari unggahan yang terputus.
    abortController.current?.abort();
    onClose();
  }

  return (
    <Dialog
      title={t("Unggah Paket")}
      expanded
      onClose={close}
      width="max-w-xl"
      actions={
        <>
          <Button onClick={close} disabled={isChecking}>
            {result && !file ? t("Tutup") : t("Batal")}
          </Button>
          <Button variant="primary" onClick={upload} disabled={!file || isUploading}>
            <CloudUpload size={14} className="mr-1.5" />
            {t("Unggah")}
          </Button>
        </>
      }
    >
      <div className="mb-3 rounded-lg border border-line bg-slate-50 px-3 py-2 text-xs text-muted">
        <p className="mb-1 font-medium text-ink">{t("Format yang diterima")}</p>
        <ul className="list-disc space-y-0.5 pl-4">
          <li>{t(".nupkg dari OpenStudio (Terbitkan → Folder lokal).")}</li>
          <li>{t(".zip proyek OpenStudio, mis. yang diunduh dari halaman ini.")}</li>
          <li>{t("Nama, versi, dan titik masuk dibaca dari paketnya; versi yang sudah ada ditolak.")}</li>
        </ul>
      </div>

      <FilePicker
        accept=".nupkg,.zip"
        title={t("Seret berkas paket ke sini")}
        hint={t("atau klik untuk memilih berkas .nupkg / .zip")}
        file={file}
        progress={progress}
        isChecking={t("Terkirim. Memeriksa dan menyimpan paket...")}
        onSelect={acceptFile}
        onDelete={() => setFile(null)}
      />

      <ErrorNotice message={error} className="mt-3" />

      {result ? <UploadResult result={result} /> : null}
    </Dialog>
  );
}

/** Yang benar-benar tersimpan, dengan peringatan dari server (sudah diterjemahkan). */
function UploadResult({ result }: { result: UploadPackageResult }) {
  const { t, tp } = useT();

  const process = {
    CREATED: t("Proses {0} dibuat di folder bawaan.", result.processName),
    UPDATED: t("Proses {0} kini memakai versi ini.", result.processName),
    UNCHANGED: t("Proses {0} tetap di versinya sekarang, yang lebih baru.", result.processName),
  }[result.processChange];

  return (
    <div className="mt-3 rounded-lg border border-line px-3 py-2.5 text-sm">
      <p className="flex items-center gap-2 font-medium text-ok">
        <CheckCircle2 size={16} className="shrink-0" />
        {t("{0} versi {1} diunggah.", result.name, result.version)}
      </p>
      <ul className="mt-1.5 space-y-0.5 pl-6 text-xs text-muted">
        <li>
          {t("Titik Masuk")}: <span className="text-ink">{result.entryPoint}</span> · {formatFileSize(result.sizeBytes)}
        </li>
        <li>{process}</li>
        {result.libraries?.length ? (
          <li>{t("Library dari feed yang dipasang robot sendiri: {0}", result.libraries.join(", "))}</li>
        ) : null}
        {result.layout === "NUPKG" ? (
          <li>{t("Isi lib/net45/ disimpan di akar paket, sama dengan hasil Terbitkan dari Studio, supaya terbaca robot.")}</li>
        ) : result.layout === "ZIP_IN_FOLDER" ? (
          <li>{t("Isi folder di dalam zip dipindah ke akar paket, supaya terbaca robot.")}</li>
        ) : null}
      </ul>
      {result.warnings.length ? (
        <ul className="mt-2 space-y-1">
          {result.warnings.map((w) => (
            <li key={w} className="flex gap-2 text-xs text-warn">
              <TriangleAlert size={14} className="mt-0.5 shrink-0" />
              <span>{tp(w)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
