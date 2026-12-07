"use client";

import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import { Dialog, inputClass, LabeledInput } from "@/components/ui/Dialog";
import { PasswordRules } from "@/components/ui/PasswordRules";
import { Button, ErrorNotice } from "@/components/ui/primitives";
import { rolesOf } from "@/components/ui/RoleBadges";
import { useT } from "@/lib/i18n";
import { passwordProblem } from "@/lib/passwordPolicy";
import { dateTimeOf } from "@/lib/utils";
import { errorText } from "@/services/httpClient";
import { OpenOrchestratorApi } from "@/services/orchestratorApi";
import type { AdLookup, User } from "@/types/api";

export function UserDialog({
  initial,
  role,
  onClose,
  onDone,
}: {
  initial: User | null;
  role: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useT();

  // Apakah masuk Windows AD aktif di server, dan apakah akun bisa dicari (akun layanan).
  const ad = useQuery({ queryKey: ["ad-lookup"], queryFn: () => OpenOrchestratorApi.adLookup() });
  const adEnabled = !!ad.data?.enabled;
  const adLabel = ad.data?.label ?? "Windows AD";

  const [method, setMethod] = useState<"LOCAL" | "AD">(initial?.authProvider ?? "LOCAL");
  const [adName, setAdName] = useState(initial?.adUsername ?? "");
  const [searchResults, setSearchResults] = useState<AdLookup | null>(null);
  const [isLinked, setLinked] = useState(!!initial?.adObjectGuid);
  const toLocal = initial?.authProvider === "AD" && method === "LOCAL";

  const [username, setUsername] = useState(initial?.username ?? "");
  const [displayName, setDisplayName] = useState(initial?.displayName ?? "");
  const [email, setEmail] = useState(initial?.email ?? "");
  const [password, setPassword] = useState("");
  const showsRules = !initial || toLocal || password.length > 0;
  // V34: pengguna lokal baru bawaannya wajib mengganti sandi dari pengelola.
  const [mustChangePassword, setMustChangePassword] = useState(initial ? !!initial.mustChangePassword : true);
  // V35: seseorang bisa memegang beberapa peran; izinnya digabung.
  const [roleNames, setRoleNames] = useState<string[]>(initial ? rolesOf(initial) : ["Automation User"]);
  const [active, setActive] = useState(initial?.isActive ?? true);
  const [error, setError] = useState("");
  // Peran yang sudah terhapus tetap ditampilkan untuk pengguna yang masih
  // memegangnya, supaya pilihannya tidak diam-diam berganti.
  const roleChoices = [...role, ...roleNames.filter((p) => !role.includes(p))];

  const save = useMutation({
    mutationFn: OpenOrchestratorApi.saveUser,
    onSuccess: () => {
      onDone();
      onClose();
    },
    onError: (e) => setError(errorText(e)),
  });

  const searchText = useMutation({
    mutationFn: () => OpenOrchestratorApi.adLookup(adName.trim() || username.trim()),
    onSuccess: (r) => {
      setError("");
      setSearchResults(r);
      // Nama dan surel dari direktori, kalau belum diisi.
      if (r.found) {
        if (!displayName && r.displayName) setDisplayName(r.displayName);
        if (!email && r.email) setEmail(r.email);
        if (r.samAccountName) setAdName(r.samAccountName);
      }
    },
    onError: (e) => setError(errorText(e)),
  });

  const detach = useMutation({
    mutationFn: () => OpenOrchestratorApi.unlinkAd(initial!.username),
    onSuccess: () => {
      setLinked(false);
      onDone();
    },
    onError: (e) => setError(errorText(e)),
  });

  return (
    <Dialog
      title={initial ? `${t("Sunting")} — ${initial.username}` : t("Tambah pengguna")}
      expanded
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>{t("Batal")}</Button>
          <Button
            variant="primary"
            disabled={save.isPending}
            onClick={() => {
              if (!username.trim()) return setError(t("Nama pengguna wajib diisi."));
              if (method === "LOCAL" && (!initial || toLocal) && !password) {
                return setError(toLocal
                  ? t("Akun yang dikembalikan ke akun lokal butuh kata sandi.")
                  : t("Pengguna baru butuh kata sandi."));
              }
              const weakness = method === "LOCAL" && password ? passwordProblem(password, username) : null;
              if (weakness) return setError(t(weakness));
              if (roleNames.length === 0) return setError(t("Pilih paling sedikit satu peran."));

              // Kata sandi kosong TIDAK dikirim. Server memakai syarat "hanya
              // kalau dikirim", jadi menyunting surel tidak akan mengosongkan
              // sandinya — dan yang bersangkutan tidak gagal masuk besok pagi.
              // Pengguna Windows AD tidak pernah punya sandi di sini.
              save.mutate({
                username: username.trim(),
                displayName: displayName || undefined,
                email: email || undefined,
                // Urutan daftar di bawah; server menaruh Administrator di depan
                // sebagai peran utama.
                roles: roleChoices.filter((p) => roleNames.includes(p)),
                isActive: active,
                authProvider: method,
                ...(method === "AD" ? { adUsername: adName.trim() || username.trim() } : {}),
                ...(method === "LOCAL" && password ? { password: password } : {}),
                ...(method === "LOCAL" ? { mustChangePassword } : {}),
              });
            }}
          >
            {t("Simpan")}
          </Button>
        </>
      }
    >
      <LabeledInput label={t("Nama pengguna")}>
        <input value={username} onChange={(e) => setUsername(e.target.value)} disabled={!!initial} className={inputClass} />
      </LabeledInput>

      <LabeledInput label={t("Nama")}>
        <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} className={inputClass} />
      </LabeledInput>

      <LabeledInput label={t("Surel")}>
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
      </LabeledInput>

      {adEnabled || initial?.authProvider === "AD" ? (
        <LabeledInput label={t("Metode masuk")}>
          <select value={method} onChange={(e) => setMethod(e.target.value as "LOCAL" | "AD")} className={inputClass}>
            <option value="LOCAL">{t("Akun lokal")}</option>
            <option value="AD" disabled={!adEnabled && initial?.authProvider !== "AD"}>
              {adLabel}
            </option>
          </select>
        </LabeledInput>
      ) : null}

      {method === "AD" ? (
        <div className="mb-3 rounded-lg border border-line bg-slate-50 p-3">
          <LabeledInput
            label={t("Nama pengguna Windows AD")}
            hint={ad.data?.lookupAvailable
              ? t("Cari dulu untuk memastikan akunnya ada; identitasnya (objectGUID) disimpan saat disimpan.")
              : t("Tanpa akun layanan di server: identitas akun (objectGUID) ditautkan saat orang ini pertama kali masuk dengan akun Windows-nya.")}
          >
            <div className="flex gap-2">
              <input
                value={adName}
                onChange={(e) => {
                  setAdName(e.target.value);
                  setSearchResults(null);
                }}
                placeholder={username || t("nama.pengguna")}
                autoComplete="off"
                className={inputClass}
              />
              {ad.data?.lookupAvailable ? (
                <Button onClick={() => searchText.mutate()} disabled={searchText.isPending || !(adName.trim() || username.trim())}>
                  <Search size={14} className="mr-1.5" />
                  {t("Cari di AD")}
                </Button>
              ) : null}
            </div>
          </LabeledInput>

          {searchResults?.found === false ? (
            <p className="text-xs text-danger">{t("Akun tidak ditemukan di Windows AD.")}</p>
          ) : null}
          {searchResults?.found ? (
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
              <dt className="text-muted">{t("Nama")}</dt>
              <dd className="text-ink">{searchResults.displayName ?? "-"}</dd>
              <dt className="text-muted">{t("Surel")}</dt>
              <dd className="text-ink">{searchResults.email ?? "-"}</dd>
              <dt className="text-muted">{t("Status di AD")}</dt>
              <dd className={searchResults.accountEnabled ? "text-ok" : "text-danger"}>
                {searchResults.accountEnabled ? t("Aktif") : t("Dinonaktifkan")}
              </dd>
              {searchResults.linkedTo && searchResults.linkedTo !== initial?.username ? (
                <dd className="col-span-2 text-danger">{t("Sudah dipakai pengguna {0}.", searchResults.linkedTo)}</dd>
              ) : null}
            </dl>
          ) : null}

          {initial?.authProvider === "AD" ? (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-xs">
              <span className="text-muted">
                {isLinked
                  ? t("Tertaut ke objectGUID {0} sejak {1}.", initial.adObjectGuid ?? "", dateTimeOf(initial.adLinkedAt))
                  : t("Belum tertaut — ditautkan saat masuk berikutnya.")}
              </span>
              {isLinked ? (
                <Button
                  variant="ghost"
                  disabled={detach.isPending}
                  onClick={() => {
                    if (window.confirm(t("Lepas tautan akun Windows AD dari {0}? Sesinya berakhir; akun AD dengan nama itu ditautkan lagi saat masuk berikutnya.", initial.username))) {
                      detach.mutate();
                    }
                  }}
                >
                  {t("Lepas tautan AD")}
                </Button>
              ) : null}
            </div>
          ) : null}

          <p className="mt-2 text-xs text-muted">{t("Kata sandi Windows tidak pernah disimpan di Open Orchestrator.")}</p>
        </div>
      ) : (
        <>
          <LabeledInput
            label={t("Kata sandi")}
            hint={toLocal
              ? t("Wajib: akun ini kembali menjadi akun lokal.")
              : initial ? t("Kosongkan kalau tidak ingin menggantinya.") : undefined}
          >
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              aria-describedby={showsRules ? "user-password-rules" : undefined}
              className={inputClass}
            />
          </LabeledInput>
          {/* Saat menyunting, sandi kosong berarti tidak diganti: syaratnya baru tampil begitu diisi. */}
          {showsRules ? <PasswordRules id="user-password-rules" password={password} username={username} /> : null}

          <label className="mb-3 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={mustChangePassword}
              onChange={(e) => setMustChangePassword(e.target.checked)}
              aria-describedby="must-change-password-hint"
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-line"
            />
            <span>
              {t("Wajib ganti kata sandi saat masuk berikutnya")}
              <span id="must-change-password-hint" className="mt-0.5 block text-xs text-muted">
                {t("Sampai diganti, pengguna ini hanya bisa mengganti sandinya di dasbor; Studio dan Open Assistant belum bisa dipakai.")}
              </span>
            </span>
          </label>
        </>
      )}

      <fieldset className="mb-3">
        <legend className="mb-1 block text-xs font-medium text-muted">{t("Peran")}</legend>
        <div className="thin-scroll max-h-44 space-y-1 overflow-y-auto rounded-lg border border-line px-3 py-2">
          {roleChoices.map((p) => (
            <label key={p} className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={roleNames.includes(p)}
                onChange={(e) =>
                  setRoleNames((current) => (e.target.checked ? [...current, p] : current.filter((x) => x !== p)))
                }
                className="h-4 w-4 shrink-0 rounded border-line"
              />
              {p}
            </label>
          ))}
        </div>
        <span className="mt-1 block text-xs text-muted">
          {t("Bisa lebih dari satu; izinnya digabung. Izin setiap peran diatur di tab Peran.")}
        </span>
      </fieldset>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={active}
          onChange={(e) => setActive(e.target.checked)}
          className="h-4 w-4 rounded border-line"
        />
        {t("Aktif")}
      </label>

      {initial ? (
        <p className="mt-3 text-xs text-muted">
          {t("Dibuat {0}", dateTimeOf(initial.createdAt))}
          {initial.createdBy ? ` ${t("oleh {0}", initial.createdBy)}` : ""}
          {initial.updatedAt ? ` · ${t("diubah {0}", dateTimeOf(initial.updatedAt))}${initial.updatedBy ? ` ${t("oleh {0}", initial.updatedBy)}` : ""}` : ""}
          {" · "}
          {t("masuk terakhir {0}", dateTimeOf(initial.lastLoginAt))}
        </p>
      ) : null}

      <ErrorNotice message={error} className="mt-3" />
    </Dialog>
  );
}
