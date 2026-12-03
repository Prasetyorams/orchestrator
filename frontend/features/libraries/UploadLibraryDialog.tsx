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
import type { UploadLibraryResult } from "@/types/api";

const LIBRARY_PATTERN = /\.nupkg$/i;

/**
 * Unggah Library (V20): .nupkg hasil Terbitkan proyek Library di OpenStudio
 * masuk ke feed library. Id dan versinya dibaca server dari .nuspec-nya;
 * robot memasangnya sendiri sebelum menjalankan proses yang memakainya.
 */
export function UploadLibraryDialog({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { t } = useT();
  const abortController = useRef<AbortController | null>(null);

  const [file, setFile] = useState<File | null>(null);
  /** null: tidak sedang mengunggah; 0..1: bagian yang sudah terkirim. */
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<UploadLibraryResult | null>(null);

  const isUploading = progress !== null;
  const isChecking = isUploading && progress >= 1;

  function acceptFile(f: File | null | undefined) {
    if (isUploading || !f) return;
    setError("");
    setResult(null);

    if (!LIBRARY_PATTERN.test(f.name)) {
      setFile(null);
      setError(t("{0} bukan .nupkg. Pilih library OpenStudio atau paket activity (.nupkg).", f.name));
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
      const response = await OpenOrchestratorApi.uploadLibrary(file, {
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
    abortController.current?.abort();
    onClose();
  }

  return (
    <Dialog
      title={t("Unggah Library")}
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
          <li>{t(".nupkg hasil Terbitkan proyek Library di OpenStudio (tag OpenStudio Library, satu lib/net45/<Id>.dll).")}</li>
          <li>{t("Id dan versi dibaca dari .nuspec-nya; versi yang sudah ada ditolak.")}</li>
          <li>{t("Robot memasang library ini sendiri sebelum menjalankan proses yang memakainya.")}</li>
          <li>{t("Paket activity (.nupkg dengan DLL di lib/net4x/, mis. OpenStudio.Excel.Activities): Robot Agent mengunduhnya sendiri bila proses membutuhkannya dan mesinnya belum punya.")}</li>
        </ul>
      </div>

      <FilePicker
        accept=".nupkg"
        title={t("Seret berkas library ke sini")}
        hint={t("atau klik untuk memilih berkas .nupkg")}
        file={file}
        progress={progress}
        isChecking={t("Terkirim. Memeriksa dan menyimpan library...")}
        onSelect={acceptFile}
        onDelete={() => setFile(null)}
      />

      <ErrorNotice message={error} className="mt-3" />

      {result ? <UploadResult result={result} /> : null}
    </Dialog>
  );
}

function UploadResult({ result }: { result: UploadLibraryResult }) {
  const { t, tp } = useT();
  const dependencyList = Object.entries(result.dependencies).map(([id, version]) => `${id} ${version}`.trim());

  return (
    <div className="mt-3 rounded-lg border border-line px-3 py-2.5 text-sm">
      <p className="flex items-center gap-2 font-medium text-ok">
        <CheckCircle2 size={16} className="shrink-0" />
        {t("{0} versi {1} diunggah.", result.id, result.version)}
      </p>
      <ul className="mt-1.5 space-y-0.5 pl-6 text-xs text-muted">
        <li>
          {t("DLL")}: <span className="text-ink">{result.assemblyFile}</span> · {formatFileSize(result.sizeBytes)}
        </li>
        {result.kind === "Activity" ? <li>{t("Jenis: paket activity")}</li> : null}
        {dependencyList.length ? <li>{t("Dependensi: {0}", dependencyList.join(", "))}</li> : null}
        <li className="break-all">SHA-256: {result.sha256}</li>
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
