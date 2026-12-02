"use client";

import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Check, Copy } from "lucide-react";
import {
  OpenOrchestratorApi,
  errorText,
  type ExternalApp,
  type ExternalAppDetails,
  type ExternalAppInput,
} from "@/lib/api";
import { useT } from "@/lib/i18n";
import { Button, Galat, IconButton } from "@/components/ui/primitives";
import { Dialog, Isian, kelasIsian } from "@/components/Dialog";

/** Sumber scope OR.* (V28) dan isinya di Open Orchestrator, untuk layar. */
const SUMBER_SCOPE: Record<string, string> = {
  Administration: "administrasi (kalender hari non-kerja)",
  Assets: "aset",
  Audit: "audit",
  Execution: "eksekusi (proses)",
  Folders: "folder",
  Jobs: "job dan pemicu",
  Machines: "mesin",
  Monitoring: "pemantauan (catatan)",
  Queues: "antrean",
  Robots: "robot",
};

/** Sumber yang punya akses tulis lewat API eksternal (OR.X.Write). */
const BISA_TULIS = new Set(["Assets", "Jobs", "Queues"]);

/** Arti satu scope, seperti daftar Application Scope(s) di UiPath. Kodenya tetap nama OAuth. */
export function artiScope(scope: string, t: (teks: string, ...nilai: (string | number)[]) => string): string {
  const [, sumber, akses] = scope.split(".");
  const nama = t(SUMBER_SCOPE[sumber] ?? sumber);
  if (akses === "Read") return t("Akses baca {0} di Orchestrator", nama);
  if (akses === "Write") return t("Akses tulis {0} di Orchestrator", nama);
  return BISA_TULIS.has(sumber)
    ? t("Akses baca dan tulis {0} di Orchestrator", nama)
    : t("Akses baca {0} di Orchestrator (tulis belum tersedia)", nama);
}

/** Pilihan masa berlaku client secret; null = tidak kedaluwarsa. */
const MASA_SECRET: { hari: number | null; label: string }[] = [
  { hari: null, label: "Tidak kedaluwarsa" },
  { hari: 90, label: "90 hari" },
  { hari: 180, label: "180 hari" },
  { hari: 365, label: "365 hari" },
];

export function labelStatusAplikasi(status: string | null | undefined): string {
  return status === "Active" ? "Aktif" : status === "Inactive" ? "Nonaktif" : (status ?? "-");
}

/** Tombol salin kecil dengan tanda "Tersalin". */
export function TombolSalin({ nilai, label }: { nilai: string; label: string }) {
  const { t } = useT();
  const [tersalin, setTersalin] = useState(false);

  return (
    <IconButton
      label={t(tersalin ? "Tersalin" : label)}
      onClick={() => {
        void navigator.clipboard?.writeText(nilai).then(() => setTersalin(true));
      }}
    >
      {tersalin ? <Check size={15} /> : <Copy size={15} />}
    </IconButton>
  );
}

/**
 * Formulir buat atau ubah aplikasi eksternal. Folder dan proses dipilih dari
 * yang sudah ada di Orchestrator; scope tidak ada yang dipilih otomatis.
 */
export function FormAplikasi({
  awal,
  onTutup,
  onSelesai,
}: {
  /** null = buat baru. */
  awal: ExternalAppDetails | null;
  onTutup: () => void;
  /** Jawaban server; berisi clientSecret kalau aplikasinya baru dibuat. */
  onSelesai: (hasil: ExternalAppDetails) => void;
}) {
  const { t } = useT();
  const setelan = useQuery({ queryKey: ["external-app-settings"], queryFn: OpenOrchestratorApi.externalAppSettings });
  const katalog = useQuery({ queryKey: ["external-app-catalog"], queryFn: OpenOrchestratorApi.externalAppCatalog });

  const [nama, setNama] = useState(awal?.name ?? "");
  const [keterangan, setKeterangan] = useState(awal?.description ?? "");
  const [scope, setScope] = useState<string[]>(awal?.scopes ?? []);
  const [folder, setFolder] = useState<string[]>(awal?.folders.map((f) => f.id) ?? []);
  const [proses, setProses] = useState<string[]>(awal?.processes.map((p) => p.id) ?? []);
  const [menit, setMenit] = useState<number | null>(awal ? Math.round(awal.tokenTtlSeconds / 60) : null);
  const [aktif, setAktif] = useState(true);
  const [masaSecret, setMasaSecret] = useState<number | null>(null);
  const [galat, setGalat] = useState("");
  const [cariScope, setCariScope] = useState("");

  const semuaScope = setelan.data?.scopes ?? [];
  const scopeTampil = semuaScope.filter(
    (s) => !cariScope.trim() || (s + " " + artiScope(s, t)).toLowerCase().includes(cariScope.trim().toLowerCase()),
  );

  const minMenit = Math.ceil((setelan.data?.tokenTtlMinSeconds ?? 300) / 60);
  const maksMenit = Math.floor((setelan.data?.tokenTtlMaxSeconds ?? 3600) / 60);
  const menitTerpakai = menit ?? Math.round((setelan.data?.tokenTtlDefaultSeconds ?? 900) / 60);

  // Proses hanya dari folder yang dipilih; tanpa folder, semua proses boleh dipilih satu per satu.
  const prosesTampil = useMemo(
    () => (katalog.data?.processes ?? []).filter((p) => !folder.length || folder.includes(p.folderId)),
    [katalog.data, folder],
  );

  const simpan = useMutation({
    mutationFn: (body: ExternalAppInput) =>
      awal ? OpenOrchestratorApi.updateExternalApp(awal.id, body) : OpenOrchestratorApi.createExternalApp(body),
    onSuccess: (hasil) => onSelesai(hasil),
    onError: (e) => setGalat(errorText(e)),
  });

  function alih(daftar: string[], nilai: string): string[] {
    return daftar.includes(nilai) ? daftar.filter((x) => x !== nilai) : [...daftar, nilai];
  }

  function kirim() {
    setGalat("");
    if (!nama.trim()) return setGalat(t("Nama aplikasi wajib diisi."));
    if (!scope.length) return setGalat(t("Pilih minimal satu scope."));
    if (!folder.length && !proses.length) return setGalat(t("Pilih minimal satu folder atau proses yang boleh diakses aplikasi ini."));
    if (menitTerpakai < minMenit || menitTerpakai > maksMenit) {
      return setGalat(t("Umur token harus {0} sampai {1} menit.", minMenit, maksMenit));
    }

    simpan.mutate({
      name: nama.trim(),
      description: keterangan.trim() || undefined,
      authenticationMethod: "OAuth 2.0 Client Credentials",
      scopes: scope,
      folderIds: folder,
      // Proses dari folder yang sudah tidak dipilih ikut dilepas.
      processIds: proses.filter((id) => prosesTampil.some((p) => p.id === id)),
      tokenTtlSeconds: menitTerpakai * 60,
      ...(awal ? {} : { status: aktif ? "Active" : "Inactive", secretLifetimeDays: masaSecret }),
    });
  }

  return (
    <Dialog
      judul={awal ? t("Ubah aplikasi eksternal") : t("Buat aplikasi eksternal")}
      terbuka
      onTutup={onTutup}
      lebar="max-w-2xl"
      aksi={
        <>
          <Button onClick={onTutup}>{t("Batal")}</Button>
          <Button variant="primary" onClick={kirim} disabled={simpan.isPending}>
            {awal ? t("Simpan") : t("Buat")}
          </Button>
        </>
      }
    >
      <Isian label={`${t("Nama aplikasi")} *`}>
        <input value={nama} onChange={(e) => setNama(e.target.value)} maxLength={120} placeholder="External Scheduler" className={kelasIsian} />
      </Isian>
      <Isian label={t("Keterangan")}>
        <textarea rows={2} value={keterangan} onChange={(e) => setKeterangan(e.target.value)} maxLength={400} className={kelasIsian} />
      </Isian>
      <Isian label={t("Metode autentikasi")} petunjuk={t("Mesin ke mesin: client ID dan client secret ditukar dengan access token berumur pendek.")}>
        <select value="OAuth 2.0 Client Credentials" disabled className={kelasIsian}>
          <option>OAuth 2.0 Client Credentials</option>
        </select>
      </Isian>

      <fieldset className="mb-3">
        <legend className="mb-1 text-xs font-medium text-muted">
          {t("Application Scope(s)")} * <span className="font-normal">({t("{0} dipilih", scope.length)})</span>
        </legend>
        <input
          type="search"
          value={cariScope}
          onChange={(e) => setCariScope(e.target.value)}
          placeholder={t("Cari scope...")}
          aria-label={t("Cari scope...")}
          className={`${kelasIsian} mb-2`}
        />
        <div className="max-h-64 overflow-y-auto rounded-lg border border-line p-2">
          <label className="flex items-center gap-2 border-b border-line px-1 pb-1.5 text-sm font-medium">
            <input
              type="checkbox"
              checked={scopeTampil.length > 0 && scopeTampil.every((s) => scope.includes(s))}
              onChange={(e) =>
                setScope(e.target.checked
                  ? [...new Set([...scope, ...scopeTampil])]
                  : scope.filter((s) => !scopeTampil.includes(s)))
              }
              className="h-4 w-4"
            />
            {t("Pilih semua")}
          </label>
          {scopeTampil.map((s) => (
            <label key={s} className="flex items-start gap-2 px-1 py-1 text-sm">
              <input type="checkbox" checked={scope.includes(s)} onChange={() => setScope(alih(scope, s))} className="mt-0.5 h-4 w-4" />
              <span>
                <code className="text-xs font-semibold text-ink">{s}</code>
                <span className="block text-xs text-muted">{artiScope(s, t)}</span>
              </span>
            </label>
          ))}
          {!scopeTampil.length && !setelan.isLoading ? <p className="px-1 text-xs text-muted">{t("Tidak ada scope yang cocok.")}</p> : null}
        </div>
        <p className="mt-1 text-xs text-muted">
          {t("OR.X = baca dan tulis; OR.X.Read = baca saja; OR.X.Write = tulis saja. Pilih yang paling sempit yang dibutuhkan.")}
        </p>
      </fieldset>

      <div className="grid gap-x-4 sm:grid-cols-2">
        <fieldset className="mb-3">
          <legend className="mb-1 text-xs font-medium text-muted">{t("Folder yang diizinkan")}</legend>
          <div className="max-h-48 overflow-y-auto rounded-lg border border-line p-2">
            {(katalog.data?.folders ?? []).map((f) => (
              <label key={f.id} className="flex items-center gap-2 px-1 py-0.5 text-sm">
                <input type="checkbox" checked={folder.includes(f.id)} onChange={() => setFolder(alih(folder, f.id))} className="h-4 w-4" />
                {f.name}
              </label>
            ))}
            {katalog.isLoading ? <p className="text-xs text-muted">{t("Memuat...")}</p> : null}
          </div>
        </fieldset>
        <fieldset className="mb-3">
          <legend className="mb-1 text-xs font-medium text-muted">{t("Proses yang diizinkan")}</legend>
          <div className="max-h-48 overflow-y-auto rounded-lg border border-line p-2">
            {prosesTampil.map((p) => (
              <label key={p.id} className="flex items-center gap-2 px-1 py-0.5 text-sm">
                <input type="checkbox" checked={proses.includes(p.id)} onChange={() => setProses(alih(proses, p.id))} className="h-4 w-4" />
                <span>
                  {p.name} <span className="text-xs text-muted">· {p.folderName}</span>
                </span>
              </label>
            ))}
            {!prosesTampil.length && !katalog.isLoading ? <p className="text-xs text-muted">{t("Belum ada proses.")}</p> : null}
          </div>
        </fieldset>
      </div>
      <p className="-mt-1 mb-3 text-xs text-muted">
        {t("Folder saja: semua proses di folder itu. Proses dipilih: hanya proses itu. Minimal salah satu harus dipilih.")}
      </p>

      <div className="grid gap-x-4 sm:grid-cols-2">
        <Isian label={t("Umur access token (menit)")} petunjuk={t("{0} sampai {1} menit, ditetapkan administrator server.", minMenit, maksMenit)}>
          <input type="number" min={minMenit} max={maksMenit} value={menitTerpakai} onChange={(e) => setMenit(Number(e.target.value))} className={kelasIsian} />
        </Isian>
        {awal ? null : (
          <Isian label={t("Masa berlaku client secret")}>
            <select
              value={masaSecret ?? ""}
              onChange={(e) => setMasaSecret(e.target.value ? Number(e.target.value) : null)}
              className={kelasIsian}
            >
              {MASA_SECRET.map((m) => (
                <option key={m.label} value={m.hari ?? ""}>
                  {t(m.label)}
                </option>
              ))}
            </select>
          </Isian>
        )}
      </div>

      {awal ? null : (
        <label className="mb-3 flex items-center gap-2 text-sm text-ink">
          <input type="checkbox" checked={aktif} onChange={(e) => setAktif(e.target.checked)} className="h-4 w-4" />
          {t("Aktif sejak dibuat")}
        </label>
      )}

      <Galat pesan={galat} />
    </Dialog>
  );
}

/** Client ID dan secret — SEKALI tampil, sesudah dibuat atau secret diganti. */
export function DialogSecret({ aplikasi, onTutup }: { aplikasi: ExternalAppDetails; onTutup: () => void }) {
  const { t } = useT();
  const secret = aplikasi.clientSecret ?? "";

  return (
    <Dialog
      judul={`${t("Kredensial aplikasi")} — ${aplikasi.name}`}
      terbuka
      onTutup={onTutup}
      aksi={
        <Button variant="primary" onClick={onTutup}>
          {t("Sudah saya simpan")}
        </Button>
      }
    >
      <div className="mb-3 flex gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-warn dark:bg-amber-500/10">
        <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
        {t("Salin client secret sekarang dan simpan di tempat rahasia (mis. secret store). Secret ini tidak akan ditampilkan lagi dan tidak bisa diambil dari server.")}
      </div>

      <p className="mb-1 text-xs font-medium text-muted">Client ID</p>
      <div className="mb-3 flex items-center gap-2">
        <code className="block flex-1 break-all rounded-lg bg-slate-100 px-3 py-2 text-xs text-ink">{aplikasi.clientId}</code>
        <TombolSalin nilai={aplikasi.clientId} label="Salin" />
      </div>

      <p className="mb-1 text-xs font-medium text-muted">Client Secret</p>
      <div className="mb-3 flex items-center gap-2">
        <code className="block flex-1 break-all rounded-lg bg-neutral-900 px-3 py-2 text-xs text-neutral-100 dark:bg-black/40">{secret}</code>
        <TombolSalin nilai={secret} label="Salin" />
      </div>

      <p className="text-xs text-muted">
        {t("Secret yang hilang tidak bisa ditampilkan ulang — buat secret baru, dan secret lama beserta token yang sudah terbit langsung berhenti berlaku.")}
      </p>
    </Dialog>
  );
}

/** Ganti secret: secret lama dan semua token yang sudah terbit langsung tidak berlaku. */
export function DialogGantiSecret({
  aplikasi,
  onTutup,
  onSelesai,
}: {
  aplikasi: ExternalApp;
  onTutup: () => void;
  onSelesai: (hasil: ExternalAppDetails) => void;
}) {
  const { t } = useT();
  const [masa, setMasa] = useState<number | null>(null);
  const [galat, setGalat] = useState("");
  const ganti = useMutation({
    mutationFn: () => OpenOrchestratorApi.regenerateExternalAppSecret(aplikasi.id, masa),
    onSuccess: onSelesai,
    onError: (e) => setGalat(errorText(e)),
  });

  return (
    <Dialog
      judul={`${t("Buat ulang client secret")} — ${aplikasi.name}`}
      terbuka
      onTutup={onTutup}
      aksi={
        <>
          <Button onClick={onTutup}>{t("Batal")}</Button>
          <Button variant="danger" onClick={() => ganti.mutate()} disabled={ganti.isPending}>
            {t("Buat ulang secret")}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm">
        {t("Secret lama dan semua access token yang sudah terbit langsung berhenti berlaku. Sistem yang memakainya harus diperbarui dengan secret baru.")}
      </p>
      <Isian label={t("Masa berlaku client secret")}>
        <select value={masa ?? ""} onChange={(e) => setMasa(e.target.value ? Number(e.target.value) : null)} className={kelasIsian}>
          {MASA_SECRET.map((m) => (
            <option key={m.label} value={m.hari ?? ""}>
              {t(m.label)}
            </option>
          ))}
        </select>
      </Isian>
      <Galat pesan={galat} />
    </Dialog>
  );
}

/** Hapus dengan mengetik namanya; server menolak selama job aplikasi ini belum selesai. */
export function DialogHapusAplikasi({
  aplikasi,
  onTutup,
  onSelesai,
}: {
  aplikasi: ExternalApp;
  onTutup: () => void;
  onSelesai: () => void;
}) {
  const { t } = useT();
  const [ketik, setKetik] = useState("");
  const [galat, setGalat] = useState("");
  const hapus = useMutation({
    mutationFn: () => OpenOrchestratorApi.deleteExternalApp(aplikasi.id),
    onSuccess: onSelesai,
    onError: (e) => setGalat(errorText(e)),
  });

  return (
    <Dialog
      judul={`${t("Hapus aplikasi eksternal")} — ${aplikasi.name}`}
      terbuka
      onTutup={onTutup}
      aksi={
        <>
          <Button onClick={onTutup}>{t("Batal")}</Button>
          <Button variant="danger" onClick={() => hapus.mutate()} disabled={ketik !== aplikasi.name || hapus.isPending}>
            {t("Hapus")}
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm">
        {t("Client secret dan semua access token-nya langsung berhenti berlaku. Jejak auditnya tetap disimpan. Aplikasi yang masih punya job belum selesai tidak bisa dihapus.")}
      </p>
      <Isian label={t("Ketik nama aplikasinya untuk memastikan: {0}", aplikasi.name)}>
        <input value={ketik} onChange={(e) => setKetik(e.target.value)} className={kelasIsian} />
      </Isian>
      <Galat pesan={galat} />
    </Dialog>
  );
}
