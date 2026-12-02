"use client";

import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Power, PowerOff, Trash2 } from "lucide-react";
import { OpenOrchestratorApi, errorText, type FolderNode, type Trigger } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useIzin } from "@/lib/izin";
import { dateTimeOf } from "@/lib/utils";
import { Badge, Button, Card, Galat, IconButton } from "@/components/ui/primitives";
import { DataTable } from "@/components/DataTable";
import { Dialog, Isian, kelasIsian } from "@/components/Dialog";
import { BilahAlat, PerluFolder } from "@/components/HalamanFolder";
import { PETUNJUK_SESI, PILIHAN_SESI, labelKebijakanSesi } from "@/components/MulaiJob";

/**
 * Contoh cron yang bisa diklik.
 *
 * Ada karena hampir tidak ada yang hafal urutan lima ruasnya, dan yang
 * mengarangnya sendiri biasanya menuliskan sesuatu yang sah tapi bukan yang
 * dimaksudnya — lalu baru tahu seminggu kemudian.
 */
const CONTOH = [
  { cron: "*/15 * * * *", arti: "Tiap 15 menit" },
  { cron: "0 * * * *", arti: "Tiap jam, di menit ke-0" },
  { cron: "0 7 * * *", arti: "Tiap hari pukul 07:00" },
  { cron: "0 7 * * 1-5", arti: "Tiap hari kerja pukul 07:00" },
  { cron: "0 0 1 * *", arti: "Tiap tanggal 1 tengah malam" },
  { cron: "30 22 * * 6", arti: "Tiap Sabtu pukul 22:30" },
];

const ZONA = ["Asia/Jakarta", "Asia/Makassar", "Asia/Jayapura", "UTC"];

export default function Pemicu() {
  return <PerluFolder>{(folder) => <IsiPemicu folder={folder} />}</PerluFolder>;
}

function IsiPemicu({ folder }: { folder: FolderNode }) {
  const { t } = useT();
  const klien = useQueryClient();
  const { boleh } = useIzin();

  const [sunting, setSunting] = useState<Trigger | null>(null);
  const [baru, setBaru] = useState(false);
  const [galat, setGalat] = useState("");

  const pemicu = useQuery({
    queryKey: ["triggers", folder.id],
    queryFn: () => OpenOrchestratorApi.triggers(folder.id),
    refetchInterval: 10_000,
  });

  const segarkan = useCallback(() => {
    klien.invalidateQueries({ queryKey: ["triggers"] });
    klien.invalidateQueries({ queryKey: ["dashboard"] });
  }, [klien]);

  const alihkan = useMutation({
    mutationFn: (nama: string) => OpenOrchestratorApi.toggleTrigger(nama, folder.id),
    onSuccess: segarkan,
    onError: (e) => setGalat(errorText(e)),
  });

  const hapus = useMutation({
    mutationFn: (nama: string) => OpenOrchestratorApi.deleteTrigger(nama, folder.id),
    onSuccess: segarkan,
    onError: (e) => setGalat(errorText(e)),
  });

  const tutup = useCallback(() => {
    setBaru(false);
    setSunting(null);
  }, []);

  return (
    <div>
      <BilahAlat
        aksi={
          boleh("triggers.create") ? (
            <Button variant="primary" onClick={() => setBaru(true)}>
              {t("Tambah pemicu")}
            </Button>
          ) : null
        }
      />

      <Galat pesan={galat} className="mb-4" />

      <Card>
        <DataTable
          data={pemicu.data ?? []}
          kunci={(p) => p.name}
          onBuka={boleh("triggers.update") ? setSunting : undefined}
          kosong={pemicu.isLoading ? "Memuat..." : "Belum ada pemicu di folder ini."}
          kolom={[
            { judul: "Nama", sel: (p) => <span className="font-medium">{p.name}</span>, urut: (p) => p.name },
            { judul: "Proses|satu", sel: (p) => p.processName, urut: (p) => p.processName },
            {
              judul: "Jadwal",
              sel: (p) =>
                p.type === "Queue" ? (
                  <span className="text-muted">
                    {t("Antrean {0} (min {1}, maks {2} job)", p.queueName ?? "?", p.minNumberOfItems ?? 1,
                      p.maxNumberOfPendingAndRunningJobsAllowed ?? 1)}
                  </span>
                ) : p.cron ? (
                  <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{p.cron}</code>
                ) : (
                  <span className="text-muted">{t("tiap {0} menit", p.intervalMinutes)}</span>
                ),
              urut: (p) => (p.type === "Queue" ? `q:${p.queueName}` : (p.cron ?? `${p.intervalMinutes}m`)),
            },
            { judul: "Zona Waktu", sel: (p) => <span className="text-muted">{p.timezone}</span>, urut: (p) => p.timezone },
            {
              judul: "Hari Non-Kerja",
              sel: (p) => <span className="text-muted">{p.calendarName ?? "-"}</span>,
              urut: (p) => p.calendarName ?? "",
            },
            {
              judul: "Status",
              sel: (p) => (
                <Badge value={p.enabled ? "AVAILABLE" : "STOPPED"} label={t(p.enabled ? "Aktif" : "Nonaktif")} />
              ),
              urut: (p) => String(p.enabled),
            },
            {
              judul: "Jalan Berikutnya",
              sel: (p) => <span className="text-muted">{dateTimeOf(p.nextRunAt)}</span>,
              urut: (p) => p.nextRunAt,
            },
            {
              judul: "Jalan Terakhir",
              sel: (p) => <span className="text-muted">{dateTimeOf(p.lastRunAt)}</span>,
              urut: (p) => p.lastRunAt,
            },
            {
              judul: "",
              sel: (p) => (
                <div className="flex justify-end gap-0.5">
                  {boleh("triggers.update") ? (
                    <>
                      <IconButton
                        label={p.enabled ? t("Matikan") : t("Nyalakan")}
                        tone={p.enabled ? "default" : "ok"}
                        onClick={() => alihkan.mutate(p.name)}
                      >
                        {p.enabled ? <PowerOff size={16} /> : <Power size={16} />}
                      </IconButton>
                      <IconButton label={t("Ubah")} onClick={() => setSunting(p)}>
                        <Pencil size={15} />
                      </IconButton>
                    </>
                  ) : null}
                  {boleh("triggers.delete") ? (
                    <IconButton
                      label={t("Hapus")}
                      tone="danger"
                      onClick={() => {
                        if (window.confirm(`${t("Yakin menghapus")} "${p.name}"?`)) hapus.mutate(p.name);
                      }}
                    >
                      <Trash2 size={16} />
                    </IconButton>
                  ) : null}
                </div>
              ),
            },
          ]}
        />
      </Card>

      <p className="mt-3 text-xs text-muted">
        {t("Pemicu tinggal di folder prosesnya: memindah proses ke folder lain ikut memindah pemicunya.")}
      </p>

      {baru || sunting ? (
        <DialogPemicu key={sunting?.name ?? "baru"} awal={sunting} folder={folder} onTutup={tutup} onSelesai={segarkan} />
      ) : null}
    </div>
  );
}

function DialogPemicu({
  awal,
  folder,
  onTutup,
  onSelesai,
}: {
  awal: Trigger | null;
  folder: FolderNode;
  onTutup: () => void;
  onSelesai: () => void;
}) {
  const { t } = useT();

  const proses = useQuery({ queryKey: ["processes", folder.id], queryFn: () => OpenOrchestratorApi.processes(folder.id) });
  const { boleh } = useIzin();
  const robot = useQuery({
    queryKey: ["robots", folder.id],
    queryFn: () => OpenOrchestratorApi.robots(folder.id),
    enabled: boleh("robots.read"),
  });

  const [nama, setNama] = useState(awal?.name ?? "");
  const [namaProses, setNamaProses] = useState(awal?.processName ?? "");
  const [namaRobot, setNamaRobot] = useState(awal?.robotName ?? "");
  const [pakaiCron, setPakaiCron] = useState(!!awal?.cron);
  // Pemicu antrean (V25): job dibuat menurut jumlah butir baru, bukan jadwal.
  const [pakaiAntrean, setPakaiAntrean] = useState(awal?.type === "Queue");
  const [antrean, setAntrean] = useState(awal?.queueName ?? "");
  const [minButir, setMinButir] = useState(awal?.minNumberOfItems ?? 1);
  const [ambang, setAmbang] = useState(awal?.itemsActivationThreshold ?? 1);
  const [maksJob, setMaksJob] = useState(awal?.maxNumberOfPendingAndRunningJobsAllowed ?? 1);
  const [selangCek, setSelangCek] = useState(awal?.checkIntervalSeconds ?? 30);
  const daftarAntrean = useQuery({
    queryKey: ["queues", folder.id],
    queryFn: () => OpenOrchestratorApi.queues(folder.id),
    enabled: pakaiAntrean,
  });
  const [cron, setCron] = useState(awal?.cron ?? "0 7 * * 1-5");
  const [selang, setSelang] = useState(awal?.intervalMinutes || 60);
  const [zona, setZona] = useState(awal?.timezone ?? "Asia/Jakarta");
  const [prioritas, setPrioritas] = useState(awal?.priority ?? "Normal");
  const [kalender, setKalender] = useState(awal?.calendarId ?? "");
  const [sesi, setSesi] = useState(awal?.sessionPolicy ?? "");
  const [galat, setGalat] = useState("");

  // Penyunting pemicu boleh membaca daftar kalender (triggers.read cukup).
  const daftarKalender = useQuery({ queryKey: ["calendars"], queryFn: OpenOrchestratorApi.calendars });

  const simpan = useMutation({
    mutationFn: OpenOrchestratorApi.saveTrigger,
    onSuccess: () => {
      onSelesai();
      onTutup();
    },
    onError: (e) => setGalat(errorText(e)),
  });

  function kirim() {
    if (!nama.trim()) return setGalat(t("Nama pemicu wajib diisi."));
    if (!namaProses) return setGalat(t("Pilih prosesnya dulu."));
    if (pakaiAntrean && !antrean) return setGalat(t("Pilih antreannya dulu."));

    simpan.mutate({
      name: nama.trim(),
      processName: namaProses,
      folderId: folder.id,
      robotName: namaRobot || undefined,
      timezone: zona,
      priority: prioritas,
      enabled: awal?.enabled ?? true,
      // Kosong berarti tanpa kalender — dikirim juga, supaya melepasnya tersimpan.
      calendarId: kalender,
      sessionPolicy: sesi || "Inherited",
      ...(pakaiAntrean
        ? {
            type: "Queue",
            queueName: antrean,
            minNumberOfItems: Number(minButir) || 1,
            itemsActivationThreshold: Number(ambang) || 1,
            maxNumberOfPendingAndRunningJobsAllowed: Number(maksJob) || 1,
            checkIntervalSeconds: Number(selangCek) || 30,
          }
        : pakaiCron
          ? { cron: cron.trim() }
          : { intervalMinutes: Number(selang) || 60 }),
    });
  }

  // Proses pemicu yang disunting bisa saja sudah dipindah keluar folder ini;
  // tetap ditampilkan supaya pilihannya tidak diam-diam berganti.
  const pilihanProses = (proses.data ?? []).map((p) => p.name);
  if (awal && !pilihanProses.includes(awal.processName)) pilihanProses.unshift(awal.processName);

  return (
    <Dialog
      judul={awal ? `${t("Sunting")} — ${awal.name}` : t("Tambah pemicu")}
      terbuka
      onTutup={onTutup}
      lebar="max-w-2xl"
      aksi={
        <>
          <Button onClick={onTutup}>{t("Batal")}</Button>
          <Button variant="primary" onClick={kirim} disabled={simpan.isPending}>
            {t("Simpan")}
          </Button>
        </>
      }
    >
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Isian label={t("Nama")}>
          <input value={nama} onChange={(e) => setNama(e.target.value)} disabled={!!awal} className={kelasIsian} />
        </Isian>

        <Isian label={t("Proses|satu")}>
          <select value={namaProses} onChange={(e) => setNamaProses(e.target.value)} className={kelasIsian}>
            <option value="">—</option>
            {pilihanProses.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </Isian>
      </div>

      <Isian label={t("Robot|satu")}>
        <select value={namaRobot} onChange={(e) => setNamaRobot(e.target.value)} className={kelasIsian}>
          <option value="">{t("Robot mana pun di folder ini")}</option>
          {(robot.data ?? []).map((r) => (
            <option key={r.name} value={r.name}>
              {r.name}
            </option>
          ))}
        </select>
      </Isian>

      <div className="mb-3 flex gap-2 rounded-lg bg-slate-100 p-1">
        <button
          type="button"
          onClick={() => {
            setPakaiCron(false);
            setPakaiAntrean(false);
          }}
          className={`flex-1 rounded-md px-3 py-1.5 text-sm ${!pakaiCron && !pakaiAntrean ? "bg-card font-medium shadow-sm" : "text-muted"}`}
        >
          {t("Selang waktu")}
        </button>
        <button
          type="button"
          onClick={() => {
            setPakaiCron(true);
            setPakaiAntrean(false);
          }}
          className={`flex-1 rounded-md px-3 py-1.5 text-sm ${pakaiCron && !pakaiAntrean ? "bg-card font-medium shadow-sm" : "text-muted"}`}
        >
          Cron
        </button>
        <button
          type="button"
          onClick={() => setPakaiAntrean(true)}
          className={`flex-1 rounded-md px-3 py-1.5 text-sm ${pakaiAntrean ? "bg-card font-medium shadow-sm" : "text-muted"}`}
        >
          {t("Antrean")}
        </button>
      </div>

      {pakaiAntrean ? (
        <>
          <Isian
            label={t("Antrean")}
            petunjuk={t("Job dibuat saat butir baru masuk ke antrean ini, dan diperiksa lagi berkala.")}
          >
            <select value={antrean} onChange={(e) => setAntrean(e.target.value)} className={kelasIsian}>
              <option value="">{t("Pilih antrean...")}</option>
              {awal?.queueName && !(daftarAntrean.data ?? []).some((q) => q.name === awal.queueName) ? (
                <option value={awal.queueName}>{awal.queueName}</option>
              ) : null}
              {(daftarAntrean.data ?? []).map((q) => (
                <option key={q.id} value={q.name}>
                  {q.name}
                </option>
              ))}
            </select>
          </Isian>
          <div className="grid gap-x-4 sm:grid-cols-2">
            <Isian label={t("Minimum butir untuk memicu")}>
              <input type="number" min={1} value={minButir} onChange={(e) => setMinButir(Number(e.target.value))} className={kelasIsian} />
            </Isian>
            <Isian label={t("Job tambahan tiap (butir)")}>
              <input type="number" min={1} value={ambang} onChange={(e) => setAmbang(Number(e.target.value))} className={kelasIsian} />
            </Isian>
            <Isian label={t("Maksimum job menunggu dan berjalan")}>
              <input type="number" min={1} value={maksJob} onChange={(e) => setMaksJob(Number(e.target.value))} className={kelasIsian} />
            </Isian>
            <Isian label={t("Periksa ulang tiap (detik)")}>
              <input type="number" min={5} max={3600} value={selangCek} onChange={(e) => setSelangCek(Number(e.target.value))} className={kelasIsian} />
            </Isian>
          </div>
        </>
      ) : pakaiCron ? (
        <>
          <Isian
            label={t("Ekspresi cron")}
            petunjuk={t("Lima ruas: menit jam tanggal bulan hari. Kalau tanggal DAN hari sama-sama diisi, cukup salah satu cocok.")}
          >
            <input value={cron} onChange={(e) => setCron(e.target.value)} className={`${kelasIsian} font-mono`} />
          </Isian>

          <div className="mb-3 flex flex-wrap gap-1.5">
            {CONTOH.map((c) => (
              <button
                key={c.cron}
                type="button"
                onClick={() => setCron(c.cron)}
                title={c.cron}
                className="rounded-full border border-line px-2.5 py-1 text-xs text-muted transition hover:border-brand hover:text-ink"
              >
                {t(c.arti)}
              </button>
            ))}
          </div>
        </>
      ) : (
        <Isian label={t("Jalankan tiap (menit)")}>
          <input
            type="number"
            min={1}
            value={selang}
            onChange={(e) => setSelang(Number(e.target.value))}
            className={kelasIsian}
          />
        </Isian>
      )}

      <div className="grid gap-x-4 sm:grid-cols-2">
        <Isian label={t("Zona Waktu")} petunjuk={t("Jadwalnya dihitung menurut zona ini, bukan waktu server.")}>
          <select value={zona} onChange={(e) => setZona(e.target.value)} className={kelasIsian}>
            {/* Zona tersimpan yang tidak ada di daftar pendek tetap ditawarkan,
                supaya menyunting pemicu lain tidak diam-diam mengganti zonanya. */}
            {(ZONA.includes(zona) ? ZONA : [zona, ...ZONA]).map((z) => (
              <option key={z}>{z}</option>
            ))}
          </select>
        </Isian>

        <Isian label={t("Prioritas")}>
          <select value={prioritas} onChange={(e) => setPrioritas(e.target.value)} className={kelasIsian}>
            <option>Low</option>
            <option>Normal</option>
            <option>High</option>
          </select>
        </Isian>
      </div>

      <Isian
        label={t("Kalender hari non-kerja")}
        petunjuk={t("Pemicu tidak berjalan pada tanggal di kalender ini; tanggalnya dinilai menurut zona waktu di atas. Kalender diatur di Tenant › Setelan › Hari Non-Kerja.")}
      >
        <select value={kalender} onChange={(e) => setKalender(e.target.value)} className={kelasIsian}>
          <option value="">{t("Tanpa kalender — jalan setiap hari")}</option>
          {/* Kalender tersimpan yang tidak ada di daftar (mis. belum termuat) tetap ditawarkan. */}
          {awal?.calendarId && !(daftarKalender.data ?? []).some((k) => k.id === awal.calendarId) ? (
            <option value={awal.calendarId}>{awal.calendarName ?? awal.calendarId}</option>
          ) : null}
          {(daftarKalender.data ?? []).map((k) => (
            <option key={k.id} value={k.id}>
              {k.name} ({t("{0} tanggal", k.dayCount)})
            </option>
          ))}
        </select>
      </Isian>

      <Isian label={t("Sesi sesudah job")} petunjuk={t(PETUNJUK_SESI)}>
        <select value={sesi} onChange={(e) => setSesi(e.target.value)} className={kelasIsian}>
          {PILIHAN_SESI.map((p) => (
            <option key={p || "ikut"} value={p}>
              {t(labelKebijakanSesi(p))}
            </option>
          ))}
        </select>
      </Isian>

      <Galat pesan={galat} />
    </Dialog>
  );
}
