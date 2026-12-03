"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { DetailField } from "@/components/ui/DetailField";
import { inputClass, LabeledInput } from "@/components/ui/Dialog";
import { useNotify } from "@/components/ui/Notifications";
import { Button, Card, CardHeader, ErrorNotice } from "@/components/ui/primitives";
import { usePermissions } from "@/hooks/usePermissions";
import { useT } from "@/lib/i18n";
import { cn, dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { SessionTimeoutSettings } from "@/types/api";

const OTHERS = "lainnya";

type SessionFormValues = { active: boolean; duration: string; otherMinutes: string; warning: number };

function fromServer(s: SessionTimeoutSettings): SessionFormValues {
  const choices = s.durationOptions.includes(s.idleTimeoutMinutes);
  return {
    active: s.idleTimeoutEnabled,
    duration: choices ? String(s.idleTimeoutMinutes) : OTHERS,
    otherMinutes: choices ? "" : String(s.idleTimeoutMinutes),
    warning: s.warningBeforeLogoutMinutes,
  };
}

/**
 * Tenant › Setelan › Sesi & Keamanan (V18): batas waktu sesi menganggur
 * dasbor. Server sumber kebenarannya dan yang menegakkannya; halaman ini
 * hanya menampilkan dan mengirim — semua isian diperiksa ulang di server.
 */
export function SessionSecurityPage() {
  const { t } = useT();
  const { can } = usePermissions();
  const client = useQueryClient();
  const notify = useNotify();
  const canUpdate = can("settings.update");

  const settings = useQuery({ queryKey: ["sesi-timeout"], queryFn: OpenOrchestratorApi.sessionTimeout });
  const [content, setContent] = useState<SessionFormValues | null>(null);
  const [error, setError] = useState("");

  // Isian mengikuti yang tersimpan setiap kali server menjawab (termasuk sesudah simpan).
  useEffect(() => {
    if (settings.data) setContent(fromServer(settings.data));
  }, [settings.data]);

  const s = settings.data;
  const minutes = content ? (content.duration === OTHERS ? Number(content.otherMinutes) : Number(content.duration)) : NaN;

  // Pemeriksaan yang sama dengan server, supaya kesalahan terlihat sebelum dikirim.
  const invalid = useMemo(() => {
    if (!s || !content) return "";
    if (!Number.isInteger(minutes) || minutes <= 0) return t("Batas waktu harus bilangan bulat menit.");
    if (minutes < s.minMinutes || minutes > s.maxMinutes) return t("Batas waktu harus {0}–{1} menit.", s.minMinutes, s.maxMinutes);
    if (content.warning >= minutes) return t("Peringatan harus lebih singkat daripada batas waktunya.");
    return "";
  }, [s, content, minutes, t]);

  const hasChanged =
    !!s && !!content && (content.active !== s.idleTimeoutEnabled || minutes !== s.idleTimeoutMinutes || content.warning !== s.warningBeforeLogoutMinutes);

  const save = useMutation({
    mutationFn: () =>
      OpenOrchestratorApi.saveSessionTimeout({
        idleTimeoutEnabled: content!.active,
        idleTimeoutMinutes: minutes,
        warningBeforeLogoutMinutes: content!.warning,
      }),
    onSuccess: (newValue) => {
      setError("");
      client.setQueryData(["sesi-timeout"], newValue);
      // Pengawas sesi tab ini memakai kebijakan baru sekarang; tab dan sesi lain
      // mendapatkannya dari server (paling lambat saat menyegarkan kebijakannya).
      client.invalidateQueries({ queryKey: ["sesi"] });
      notify(t("Batas waktu sesi disimpan. Berlaku untuk semua sesi dasbor penyewa ini."));
    },
    onError: (e) => setError(errorText(e)),
  });

  if (settings.isError) return <ErrorNotice message={errorText(settings.error)} />;
  if (!s || !content) return <p className="text-sm text-muted">{t("Memuat...")}</p>;

  const isLocked = !canUpdate || save.isPending;

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader
          title={t("Batas Waktu Sesi")}
          subtitle={t("Keluar otomatis dari dasbor kalau tidak ada aktivitas selama waktu yang ditentukan.")}
        />
        <div className="grid gap-x-8 gap-y-2 p-5 lg:grid-cols-[minmax(0,26rem)_1fr]">
          <div>
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-ink">{t("Aktifkan batas waktu menganggur")}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {s.required
                    ? t("Diwajibkan kebijakan keamanan server; tidak bisa dimatikan.")
                    : t("Dimatikan: sesi hanya berakhir saat umur tokennya habis ({0} jam).", Math.round(s.tokenLifetimeMinutes / 60))}
                </p>
              </div>
              <ToggleSwitch
                isOn={content.active}
                label={t("Aktifkan batas waktu menganggur")}
                isLocked={isLocked || s.required}
                onChange={(active) => setContent({ ...content, active })}
              />
            </div>

            <LabeledInput label={t("Batas waktu menganggur")}>
              <select
                value={content.duration}
                disabled={isLocked || !content.active}
                onChange={(e) => setContent({ ...content, duration: e.target.value, otherMinutes: e.target.value === OTHERS ? String(minutes || "") : "" })}
                className={inputClass}
              >
                {s.durationOptions.map((m) => (
                  <option key={m} value={m}>
                    {t("{0} menit", m)}
                  </option>
                ))}
                <option value={OTHERS}>{t("Lainnya...")}</option>
              </select>
            </LabeledInput>

            {content.duration === OTHERS ? (
              <LabeledInput label={t("Menit ({0}–{1})", s.minMinutes, s.maxMinutes)}>
                <input
                  type="number"
                  inputMode="numeric"
                  min={s.minMinutes}
                  max={s.maxMinutes}
                  step={1}
                  value={content.otherMinutes}
                  disabled={isLocked || !content.active}
                  onChange={(e) => setContent({ ...content, otherMinutes: e.target.value })}
                  className={inputClass}
                />
              </LabeledInput>
            ) : null}

            <LabeledInput
              label={t("Peringatan sebelum keluar")}
              hint={t("Hitung mundur dengan pilihan Tetap masuk atau Keluar.")}
            >
              <select
                value={content.warning}
                disabled={isLocked || !content.active}
                onChange={(e) => setContent({ ...content, warning: Number(e.target.value) })}
                className={inputClass}
              >
                {s.warningOptions.map((m) => (
                  <option key={m} value={m} disabled={Number.isFinite(minutes) && m >= minutes}>
                    {m === 0 ? t("Tanpa peringatan") : t("{0} menit sebelumnya", m)}
                  </option>
                ))}
              </select>
            </LabeledInput>

            <ErrorNotice message={invalid || error} className="mb-3" />

            {canUpdate ? (
              <div className="flex flex-wrap gap-2">
                <Button variant="primary" onClick={() => save.mutate()} disabled={!hasChanged || !!invalid || save.isPending}>
                  {save.isPending ? t("Menyimpan...") : t("Simpan Perubahan")}
                </Button>
                <Button
                  onClick={() => {
                    setContent(fromServer(s));
                    setError("");
                  }}
                  disabled={!hasChanged || save.isPending}
                >
                  {t("Batalkan Perubahan")}
                </Button>
              </div>
            ) : (
              <p className="text-xs text-muted">{t("Hanya peran dengan izin Setelan · Ubah yang bisa mengubahnya.")}</p>
            )}
          </div>

          <dl className="space-y-3 rounded-lg border border-line bg-slate-50 p-4 text-sm lg:self-start">
            <DetailField label={t("Status")} value={s.idleTimeoutEnabled ? t("Aktif") : t("Mati")} />
            <DetailField
              label={t("Batas yang berlaku")}
              value={s.idleTimeoutEnabled ? t("{0} menit menganggur", s.idleTimeoutMinutes) : "-"}
            />
            <DetailField
              label={t("Peringatan")}
              value={s.warningBeforeLogoutMinutes === 0 ? t("Tanpa peringatan") : t("{0} menit sebelumnya", s.warningBeforeLogoutMinutes)}
            />
            <DetailField
              label={t("Terakhir diubah")}
              value={s.updatedAt ? t("{0} oleh {1}", dateTimeOf(s.updatedAt), s.updatedBy ?? "-") : t("Belum pernah — nilai bawaan")}
            />
            <DetailField label={t("Batas mutlak (umur token)")} value={t("{0} jam sejak masuk", Math.round(s.tokenLifetimeMinutes / 60))} />
            <p className="border-t border-line pt-3 text-xs text-muted">
              {t("Berlaku untuk sesi dasbor (peramban) semua pengguna penyewa ini, dan ditegakkan server. OpenStudio, Open Assistant, dan robot tidak terkena.")}
            </p>
          </dl>
        </div>
      </Card>
    </div>
  );
}

function ToggleSwitch({ isOn, label, isLocked, onChange }: { isOn: boolean; label: string; isLocked: boolean; onChange: (isOn: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      aria-label={label}
      disabled={isLocked}
      onClick={() => onChange(!isOn)}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-50",
        isOn ? "bg-brand" : "bg-line",
      )}
    >
      <span className={cn("inline-block h-5 w-5 rounded-full bg-white shadow transition", isOn ? "translate-x-5" : "translate-x-0.5")} />
    </button>
  );
}
