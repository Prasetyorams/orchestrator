"use client";

import { useState } from "react";
import { inputClass } from "@/components/ui/Dialog";
import { OptionPicker } from "@/components/ui/Filters";
import { Button } from "@/components/ui/primitives";
import { type Filters, isoToLocal, RANGES, REFRAMEWORK_FIELDS } from "@/features/logs/logFilters";
import { useT } from "@/lib/i18n";

/**
 * Field log baris itu (V22) sebagai label kecil di bawah pesan. Yang kosong
 * tidak ditampilkan — REFramework selalu mengirim TransactionField1/2 kosong.
 * Mengeklik label menyaring dengan field dan nilai itu.
 */
export function LogFields({
  fields,
  onSelect,
}: {
  fields?: Record<string, string> | null;
  onSelect: (field: string, value: string) => void;
}) {
  const { t } = useT();
  const content = Object.entries(fields ?? {}).filter(([, value]) => value !== "");

  if (!content.length) return null;

  return (
    <span className="mt-1 flex flex-wrap gap-1">
      {content.map(([name, value]) => (
        <button
          key={name}
          type="button"
          onClick={() => onSelect(name, value)}
          title={t("Saring dengan field ini")}
          className="break-all rounded-md bg-slate-100 px-1.5 py-0.5 text-left text-[11px] text-muted transition hover:bg-slate-200 hover:text-ink"
        >
          <span className="font-medium">{name}</span>: {value}
        </button>
      ))}
    </span>
  );
}

/** Isian saringan field log: nama (dengan usulan REFramework) dan nilai yang boleh kosong. */
export function FieldFilterPanel({ filters, onSelect }: { filters: Filters; onSelect: (field: string, value: string) => void }) {
  const { t } = useT();
  const [name, setName] = useState(filters.field);
  const [value, setValue] = useState(filters.fieldValue);

  return (
    <form
      className="space-y-2 px-1 pb-1 pt-1"
      onSubmit={(e) => {
        e.preventDefault();
        onSelect(name.trim(), name.trim() ? value.trim() : "");
      }}
    >
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-muted">{t("Nama field")}</span>
        <input
          list="field-log-reframework"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={100}
          placeholder="logF_TransactionStatus"
          className={inputClass}
        />
        <datalist id="field-log-reframework">
          {REFRAMEWORK_FIELDS.map((f) => (
            <option key={f} value={f} />
          ))}
        </datalist>
      </label>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-muted">{t("Nilai")}</span>
        <input value={value} onChange={(e) => setValue(e.target.value)} maxLength={200} className={inputClass} />
      </label>
      <p className="text-xs text-muted">{t("Nilai kosong: semua baris yang membawa field itu.")}</p>
      <div className="flex justify-end gap-2">
        {filters.field ? <Button onClick={() => onSelect("", "")}>{t("Hapus")}</Button> : null}
        <Button variant="primary" type="submit">
          {t("Terapkan")}
        </Button>
      </div>
    </form>
  );
}

/**
 * Pilihan waktu: rentang siap pakai, atau rentang khusus dengan dua isian.
 *
 * Isian datetime-local berarti waktu setempat PERAMBAN — sama dengan waktu
 * yang tampil di tabel — dan dikirim ke server sebagai ISO dengan zona.
 */
export function TimePanel({
  filters,
  onSelect,
}: {
  filters: Filters;
  onSelect: (time: string, from: string, until: string) => void;
}) {
  const { t } = useT();
  const [isCustom, setCustom] = useState(filters.time === "custom");
  const [from, setFrom] = useState(isoToLocal(filters.from));
  const [until, setUntil] = useState(isoToLocal(filters.until));
  const [error, setError] = useState("");

  function apply() {
    if (!from && !until) return setError(t("Isi waktu awal, waktu akhir, atau keduanya."));

    const initial = from ? new Date(from).toISOString() : "";
    const end = until ? new Date(until).toISOString() : "";

    if (initial && end && initial >= end) return setError(t("Waktu awal harus sebelum waktu akhir."));

    onSelect("custom", initial, end);
  }

  return (
    <div>
      <div role="listbox" aria-label={t("Waktu")}>
        {RANGES.map((r) => (
          <OptionPicker key={r.itemKey || "semua"} selection={!isCustom && filters.time === r.itemKey} onSelect={() => onSelect(r.itemKey, "", "")}>
            {t(r.label)}
          </OptionPicker>
        ))}
        <OptionPicker selection={isCustom} onSelect={() => setCustom(true)}>
          {t("Rentang khusus")}…
        </OptionPicker>
      </div>

      {isCustom ? (
        <div className="mt-1.5 space-y-2 border-t border-line px-1 pb-1 pt-2.5">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted">{t("Dari")}</span>
            <input type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} className={inputClass} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-muted">{t("Sampai")}</span>
            <input type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} className={inputClass} />
          </label>
          {error ? <p className="text-xs text-danger">{error}</p> : null}
          <div className="flex justify-end">
            <Button variant="primary" onClick={apply}>
              {t("Terapkan")}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
