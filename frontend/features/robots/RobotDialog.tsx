"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { Button, ErrorNotice } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { BackgroundSessionMode, Robot, RobotSettings } from "@/types/api";

/** Kedalaman warna sesi RDP; 0 = bawaan klien RDP. */
const COLOR_DEPTHS = [0, 32, 24, 16, 15];

/** Lebar dan tinggi berpasangan: dua-duanya 0 (bawaan), atau dua-duanya 200–8192 — sama dengan server. */
function validateResolution(width: string, height: string): boolean {
  const l = Number(width.trim() || "0");
  const g = Number(height.trim() || "0");
  const isValid = (n: number) => Number.isInteger(n) && n >= 200 && n <= 8192;
  return (l === 0 && g === 0) || (isValid(l) && isValid(g));
}

const ROBOT_TYPES = ["Unattended", "Attended", "NonProduction"];

export function RobotDialog({ robot, onClose, onDone }: { robot: Robot | null; onClose: () => void; onDone: () => void }) {
  const { t } = useT();
  const machine = useQuery({ queryKey: ["machines"], queryFn: OpenOrchestratorApi.machines });

  const [name, setName] = useState(robot?.name ?? "");
  const [type, setType] = useState(robot?.type ?? "Unattended");
  const [machineName, setMachineName] = useState(robot?.machineName ?? "");
  const [account, setAccount] = useState(robot?.windowsUsername ?? "");
  const [password, setPassword] = useState("");
  const [isPasswordLocal, setPasswordLocal] = useState(robot?.windowsPasswordLocal ?? false);
  const [policy, setPolicy] = useState<"Logoff" | "KeepLoggedIn">(robot?.sessionPolicy ?? "Logoff");
  const [backgroundMode, setBackgroundMode] = useState<BackgroundSessionMode>(robot?.backgroundSessionMode ?? "UserSession");
  const [width, setWidth] = useState(robot?.resolutionWidth ? String(robot.resolutionWidth) : "");
  const [height, setHeight] = useState(robot?.resolutionHeight ? String(robot.resolutionHeight) : "");
  const [depth, setDepth] = useState(robot?.resolutionDepth ?? 0);
  const [description, setDescription] = useState(robot?.description ?? "");
  const [error, setError] = useState("");

  const unattended = type !== "Attended";

  const save = useMutation({
    mutationFn: () => {
      const settings: RobotSettings = {
        type: type,
        machineName: machineName,
        description: description,
        ...(unattended
          ? {
              windowsUsername: account,
              windowsPassword: isPasswordLocal ? undefined : password || undefined,
              windowsPasswordLocal: isPasswordLocal,
              sessionPolicy: policy,
              backgroundSessionMode: backgroundMode,
              resolutionWidth: Number(width.trim() || "0"),
              resolutionHeight: Number(height.trim() || "0"),
              resolutionDepth: depth,
            }
          : {}),
      };

      return robot ? OpenOrchestratorApi.updateRobot(robot.name, settings) : OpenOrchestratorApi.saveRobot({ name: name.trim(), ...settings });
    },
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  function send() {
    setError("");
    if (!robot && !name.trim()) return setError(t("Nama robot wajib diisi."));
    if (unattended && machineName && account && !/[\\@]/.test(account)) {
      return setError(t("Tulis akun Windows sebagai DOMAIN\\nama, atau .\\nama untuk akun lokal."));
    }
    if (unattended && !validateResolution(width, height)) {
      return setError(t("Resolusi layar: lebar dan tinggi diisi berpasangan, masing-masing 200 sampai 8192 — atau keduanya 0 untuk bawaan agent (1024x768)."));
    }
    save.mutate();
  }

  return (
    <Dialog
      title={robot ? `${t("Ubah robot")} — ${robot.name}` : t("Tambah robot")}
      expanded
      onClose={onClose}
      width="max-w-xl"
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button variant="primary" onClick={send} disabled={save.isPending}>
            {save.isPending ? t("Menyimpan...") : t("Simpan")}
          </Button>
        </>
      }
    >
      <div className="grid gap-x-4 sm:grid-cols-2">
        <LabeledInput label={t("Nama")}>
          <input value={name} onChange={(e) => setName(e.target.value)} disabled={!!robot} className={inputClass} />
        </LabeledInput>
        <LabeledInput label={t("Tipe")}>
          <select value={type} onChange={(e) => setType(e.target.value)} className={inputClass}>
            {ROBOT_TYPES.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </LabeledInput>
      </div>

      <LabeledInput
        label={t("Mesin|satu")}
        hint={unattended ? t("Robot Agent di mesin ini yang menjalankan job robot ini.") : undefined}
      >
        <select value={machineName} onChange={(e) => setMachineName(e.target.value)} className={inputClass}>
          <option value="">—</option>
          {(machine.data ?? []).map((m) => (
            <option key={m.name} value={m.name}>
              {m.name}
              {m.hasKey ? "" : ` (${t("belum ada machine key")})`}
            </option>
          ))}
        </select>
      </LabeledInput>

      {unattended ? (
        <>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <LabeledInput label={t("Akun Windows")} hint={t("DOMAIN\\nama, atau .\\nama untuk akun lokal.")}>
              <input value={account} onChange={(e) => setAccount(e.target.value)} autoComplete="off" className={inputClass} />
            </LabeledInput>
            <LabeledInput
              label={t("Sandi Windows")}
              hint={
                robot?.hasWindowsPassword ? t("Sudah tersimpan. Biarkan kosong untuk tetap memakai yang lama.") : undefined
              }
            >
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isPasswordLocal}
                autoComplete="new-password"
                className={inputClass}
              />
            </LabeledInput>
          </div>

          <label className="mb-3 flex items-start gap-2 text-sm">
            <input type="checkbox" checked={isPasswordLocal} onChange={(e) => setPasswordLocal(e.target.checked)} className="mt-0.5" />
            <span>
              {t("Sandi disimpan di mesin robot, bukan di Orchestrator")}
              <span className="block text-xs text-muted">
                {t("Orchestrator hanya menyimpan nama akunnya; sandinya diisi saat memasang Robot Agent.")}
              </span>
            </span>
          </label>

          <LabeledInput label={t("Sesudah job selesai")}>
            <select value={policy} onChange={(e) => setPolicy(e.target.value as "Logoff" | "KeepLoggedIn")} className={inputClass}>
              <option value="Logoff">{t("Logoff — tidak ada jendela sisa untuk job berikutnya")}</option>
              <option value="KeepLoggedIn">{t("Tetap login — untuk aplikasi yang harus terus terbuka")}</option>
            </select>
          </LabeledInput>

          <LabeledInput
            label={t("Proses background berjalan di")}
            hint={
              backgroundMode === "UserSession"
                ? undefined
                : t("Berjalan tanpa sesi Windows, jadi tidak menunggu akun robot login. Tidak ada layar sama sekali, dan aplikasi Office bisa tidak bekerja. Butuh Robot Agent versi baru.")
            }
          >
            <select
              value={backgroundMode}
              onChange={(e) => setBackgroundMode(e.target.value as BackgroundSessionMode)}
              className={inputClass}
            >
              <option value="UserSession">{t("Sesi Windows akun robot (bawaan)")}</option>
              <option value="Session0RobotAccount">{t("Session 0, sebagai akun robot — sandinya disimpan di Orchestrator")}</option>
              <option value="Session0LocalService">{t("Session 0, sebagai Local Service — tanpa akses jaringan akun robot")}</option>
            </select>
          </LabeledInput>

          <fieldset className="mb-3">
            <legend className="mb-1 text-sm font-medium text-ink">{t("Resolusi layar (unattended)")}</legend>
            <div className="grid grid-cols-3 gap-3">
              <label className="block">
                <span className="mb-1 block text-xs text-muted">{t("Lebar")}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={8192}
                  step={1}
                  value={width}
                  placeholder="0"
                  onChange={(e) => setWidth(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-muted">{t("Tinggi")}</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={8192}
                  step={1}
                  value={height}
                  placeholder="0"
                  onChange={(e) => setHeight(e.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs text-muted">{t("Kedalaman warna")}</span>
                <select value={depth} onChange={(e) => setDepth(Number(e.target.value))} className={inputClass}>
                  {COLOR_DEPTHS.map((k) => (
                    <option key={k} value={k}>
                      {k === 0 ? t("Bawaan") : `${k}-bit`}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <span className="mt-1 block text-xs text-muted">
              {t("0 = bawaan agent (1024x768). Hanya berlaku untuk robot yang sesinya dibuat agent (sandi Windows disimpan di Orchestrator). Sesi konsol/auto-logon memakai resolusi layar mesin.")}
            </span>
            {isPasswordLocal && (Number(width) > 0 || Number(height) > 0) ? (
              <span className="mt-1 block text-xs text-warn">
                {t("Sandi robot ini disimpan di mesin robot, jadi sesinya bukan buatan agent dan resolusi ini tidak diterapkan.")}
              </span>
            ) : null}
          </fieldset>
        </>
      ) : null}

      <LabeledInput label={t("Keterangan")}>
        <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
      </LabeledInput>

      <ErrorNotice message={error} />
    </Dialog>
  );
}
