"use client";

import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Download, Plus, Upload, X } from "lucide-react";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Button, ErrorNotice, IconButton } from "@/components/ui/primitives";
import {
  createSampleCsv,
  CSV_MAX_BYTES,
  type InvalidRow,
  isValidDate,
  mergeDays,
  parseCsv,
  parsePastedText,
  readText,
} from "@/features/calendars/nonWorkingDays";
import { useT } from "@/lib/i18n";
import { dateOf, saveBlob } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { Calendar, CalendarDay } from "@/types/api";

export function CalendarDialog({
  initial,
  onClose,
  onDone,
}: {
  initial: Calendar | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();

  const detailQuery = useQuery({
    queryKey: ["calendar", initial?.id],
    queryFn: () => OpenOrchestratorApi.calendar(initial!.id),
    enabled: !!initial,
  });

  // Isian baru diisi sesudah rinciannya datang; sampai itu dialognya menunggu.
  if (initial && !detailQuery.data) {
    return (
      <Dialog title={`${t("Sunting")} — ${initial.name}`} expanded onClose={onClose} width="max-w-3xl">
        {detailQuery.isError ? <ErrorNotice message={errorText(detailQuery.error)} /> : <p className="text-sm text-muted">{t("Memuat...")}</p>}
      </Dialog>
    );
  }

  return (
    <CalendarDialogContent
      initial={initial}
      initialDays={detailQuery.data?.days ?? []}
      trigger={detailQuery.data?.triggers ?? []}
      onClose={onClose}
      onDone={onDone}
    />
  );
}

function CalendarDialogContent({
  initial,
  initialDays,
  trigger,
  onClose,
  onDone,
}: {
  initial: Calendar | null;
  initialDays: CalendarDay[];
  trigger: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();

  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [days, setDays] = useState<CalendarDay[]>(initialDays);
  const [newDate, setNewDate] = useState("");
  const [newNote, setNewNote] = useState("");
  const [pastedText, setPastedText] = useState("");
  const [info, setInfo] = useState("");
  const csvFile = useRef<HTMLInputElement>(null);
  const [year, setYear] = useState<string>(() => {
    const thisYear = String(new Date().getFullYear());
    return initialDays.some((h) => h.date.startsWith(thisYear)) || initialDays.length === 0 ? thisYear : "semua";
  });
  const [error, setError] = useState("");

  const yearList = useMemo(() => {
    const set = new Set(days.map((h) => h.date.slice(0, 4)));
    set.add(String(new Date().getFullYear()));
    return [...set].sort();
  }, [days]);

  const shown = year === "semua" ? days : days.filter((h) => h.date.startsWith(year));

  const save = useMutation({
    mutationFn: () => {
      const content = { name: name.trim(), description: description.trim() || undefined, days: days };
      return initial ? OpenOrchestratorApi.updateCalendar(initial.id, content) : OpenOrchestratorApi.createCalendar(content);
    },
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  /** "baris 3: tanggal tidak dikenali (2026-02-30)"; paling banyak lima. */
  function errorList(invalid: InvalidRow[]) {
    const topFive = invalid.slice(0, 5).map((x) => t("baris {0}: {1} ({2})", x.row, t(x.reason), x.content));
    if (invalid.length > 5) topFive.push(t("dan {0} baris lain", invalid.length - 5));
    return topFive.join("; ");
  }

  function addOne() {
    setError("");
    setInfo("");
    if (!isValidDate(newDate)) return setError(t("Pilih tanggalnya dulu."));
    setDays((previous) => mergeDays(previous, [{ date: newDate, note: newNote.trim() || null }]));
    setYear(newDate.slice(0, 4));
    setNewDate("");
    setNewNote("");
  }

  function addPasted() {
    setError("");
    setInfo("");
    const { days: newValue, invalid } = parsePastedText(pastedText);
    if (invalid.length) return setError(t("Belum ditambahkan, ada baris yang salah: {0}", errorList(invalid)));
    if (!newValue.length) return;
    setDays((previous) => mergeDays(previous, newValue));
    setYear("semua");
    setPastedText("");
  }

  /**
   * CSV dibaca di peramban dan digabung ke daftar; yang tersimpan tetap
   * lewat Simpan, sama seperti tanggal yang ditambah satu per satu. Satu
   * baris salah menolak seluruh berkas: daftar setengah masuk lebih sulit
   * diperiksa daripada berkas yang diperbaiki lalu diunggah ulang.
   */
  async function uploadCsv(file: File) {
    setError("");
    setInfo("");
    if (file.size > CSV_MAX_BYTES) return setError(t("Berkas {0} terlalu besar; paling besar 1 MB.", file.name));

    let result;
    try {
      result = parseCsv(readText(new Uint8Array(await file.arrayBuffer())));
    } catch {
      return setError(t("Berkas {0} tidak bisa dibaca.", file.name));
    }

    if (result.problem) return setError(`${file.name}: ${t(result.problem)}`);
    if (result.invalid.length) {
      return setError(t("{0} belum ditambahkan, ada baris yang salah: {1}", file.name, errorList(result.invalid)));
    }

    const alreadyExists = new Set(days.map((h) => h.date));
    const newValue = result.days.filter((h) => !alreadyExists.has(h.date)).length;
    setDays((previous) => mergeDays(previous, result.days));
    setYear("semua");
    setInfo(t("{0} tanggal dibaca dari {1}, {2} di antaranya baru. Klik Simpan untuk menyimpannya.", result.days.length, file.name, newValue));
  }

  /** Contoh untuk tahun yang sedang dilihat, atau tahun ini. */
  function downloadSample() {
    const y = Number(year) || new Date().getFullYear();
    saveBlob(new Blob([createSampleCsv(y)], { type: "text/csv;charset=utf-8" }), `contoh-hari-non-kerja-${y}.csv`);
  }

  function send() {
    setError("");
    setInfo("");
    if (!name.trim()) return setError(t("Nama kalender wajib diisi."));
    save.mutate();
  }

  return (
    <Dialog
      title={initial ? `${t("Sunting")} — ${initial.name}` : t("Tambah kalender")}
      expanded
      onClose={onClose}
      width="max-w-3xl"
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
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={inputClass} placeholder={t("mis. Libur Nasional 2026")} />
        </LabeledInput>
        <LabeledInput label={t("Keterangan")}>
          <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={400} className={inputClass} />
        </LabeledInput>
      </div>

      <div className="mb-3 grid gap-2 sm:grid-cols-[10rem_1fr_auto] sm:items-end">
        <LabeledInput label={t("Tanggal")}>
          <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} className={inputClass} />
        </LabeledInput>
        <LabeledInput label={t("Catatan|tanggal")}>
          <input
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            maxLength={200}
            onKeyDown={(e) => {
              if (e.key === "Enter") addOne();
            }}
            className={inputClass}
            placeholder={t("mis. Hari Raya Idulfitri")}
          />
        </LabeledInput>
        <div className="mb-3">
          <Button onClick={addOne}>
            <Plus size={14} className="mr-1.5" />
            {t("Tambah")}
          </Button>
        </div>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Button onClick={() => csvFile.current?.click()}>
          <Upload size={14} className="mr-1.5" />
          {t("Unggah CSV")}
        </Button>
        <Button variant="ghost" onClick={downloadSample}>
          <Download size={14} className="mr-1.5" />
          {t("Unduh contoh CSV")}
        </Button>
        <input
          ref={csvFile}
          type="file"
          accept=".csv,.txt,text/csv"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void uploadCsv(file);

            // Dikosongkan supaya berkas yang SAMA, sesudah diperbaiki, bisa dipilih lagi.
            e.target.value = "";
          }}
        />
        <span className="text-xs text-muted">
          {t("Kolom: tanggal, sampai (boleh kosong), catatan. Tanggal 2026-12-25 atau 25/12/2026.")}
        </span>
      </div>
      {info ? <p className="mb-3 text-xs text-ok">{info}</p> : null}

      <details className="mb-3 rounded-lg border border-line px-3 py-2">
        <summary className="cursor-pointer text-sm text-muted">{t("Tempel daftar tanggal")}</summary>
        <p className="mt-2 text-xs text-muted">
          {t("Satu baris per tanggal atau rentang, catatan sesudahnya. Contoh:")}
        </p>
        <pre className="mt-1 rounded bg-slate-100 px-2 py-1 text-xs">{"2026-12-25 Natal\n2026-12-24..2026-12-26 Cuti bersama"}</pre>
        <textarea
          value={pastedText}
          onChange={(e) => setPastedText(e.target.value)}
          rows={4}
          className={`${inputClass} mt-2 font-mono`}
        />
        <div className="mt-2">
          <Button onClick={addPasted} disabled={!pastedText.trim()}>
            {t("Tambahkan ke kalender")}
          </Button>
        </div>
      </details>

      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">{t("{0} tanggal", days.length)}</span>
        <select value={year} onChange={(e) => setYear(e.target.value)} className={`${inputClass} w-auto`}>
          <option value="semua">{t("Semua tahun")}</option>
          {yearList.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </div>

      <div className="max-h-72 overflow-y-auto rounded-lg border border-line">
        {shown.length === 0 ? (
          <p className="px-3 py-4 text-sm text-muted">{t("Belum ada tanggal di tahun ini.")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {shown.map((h) => (
              <li key={h.date} className="flex items-center gap-3 px-3 py-1.5">
                <span className="w-40 shrink-0 text-sm tabular-nums">{dateOf(h.date)}</span>
                <input
                  value={h.note ?? ""}
                  onChange={(e) =>
                    setDays((previous) => previous.map((x) => (x.date === h.date ? { ...x, note: e.target.value || null } : x)))
                  }
                  maxLength={200}
                  className={`${inputClass} py-1`}
                  placeholder={t("Catatan|tanggal")}
                />
                <IconButton label={t("Hapus")} tone="danger" onClick={() => setDays((previous) => previous.filter((x) => x.date !== h.date))}>
                  <X size={15} />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </div>

      {trigger.length ? (
        <p className="mt-3 text-xs text-muted">
          {t("Dipakai pemicu: {0}. Jalan berikutnya pemicu itu dihitung ulang saat disimpan.", trigger.join(", "))}
        </p>
      ) : null}

      <ErrorNotice message={error} className="mt-3" />
    </Dialog>
  );
}
