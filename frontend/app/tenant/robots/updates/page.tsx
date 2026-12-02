"use client";

import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CloudUpload, Trash2 } from "lucide-react";
import { OpenOrchestratorApi, errorText, type AgentUpdateMachine, type AgentUpdateVersion } from "@/lib/api";
import { useT } from "@/lib/i18n";
import { useIzin } from "@/lib/izin";
import { dateTimeOf, ukuranBerkas } from "@/lib/utils";
import { Badge, Button, Card, CardHeader, Galat, IconButton } from "@/components/ui/primitives";
import { DataTable } from "@/components/DataTable";
import { Isian, kelasIsian } from "@/components/Dialog";

/**
 * Pembaruan otomatis Robot Agent (V26), ala UiPath: unggah pemasang per versi,
 * tetapkan versi sasaran untuk seluruh penyewa atau per mesin, lalu lihat
 * laporan agent (DOWNLOADING … SUCCEEDED/FAILED).
 */
export default function PembaruanAgent() {
  const { t } = useT();
  const { boleh } = useIzin();
  const klien = useQueryClient();
  const bolehUbah = boleh("machines.update");
  const [galat, setGalat] = useState("");

  const data = useQuery({ queryKey: ["agent-updates"], queryFn: OpenOrchestratorApi.agentUpdates, refetchInterval: 15_000 });
  const segarkan = () => klien.invalidateQueries({ queryKey: ["agent-updates"] });
  const versi = data.data?.versions ?? [];

  const hapus = useMutation({
    mutationFn: OpenOrchestratorApi.deleteAgentUpdate,
    onSuccess: segarkan,
    onError: (e) => setGalat(errorText(e)),
  });

  const patok = useMutation({
    mutationFn: ({ nama, nilai }: { nama: string; nilai: string }) =>
      OpenOrchestratorApi.setMachineAgentUpdate(nama, nilai || null),
    onSuccess: segarkan,
    onError: (e) => setGalat(errorText(e)),
  });

  return (
    <div className="space-y-5">
      <Galat pesan={galat || (data.error ? errorText(data.error) : "")} />

      <Sasaran
        versi={versi}
        sekarang={data.data?.target}
        bolehUbah={bolehUbah}
        onSelesai={segarkan}
        onGalat={setGalat}
      />

      <Card>
        <CardHeader
          title={t("Pemasang Robot Agent")}
          subtitle={t("OpenStudioSetup.exe per versi; agent mengunduhnya dari sini dan mencocokkan SHA-256-nya.")}
        />
        {bolehUbah ? <Unggah onSelesai={segarkan} onGalat={setGalat} /> : null}
        <DataTable<AgentUpdateVersion>
          data={versi}
          kunci={(v) => v.version}
          kosong={data.isLoading ? "Memuat..." : "Belum ada pemasang yang diunggah."}
          kolom={[
            { judul: "Versi", sel: (v) => <span className="font-medium tabular-nums">{v.version}</span> },
            { judul: "Berkas", sel: (v) => <span className="text-muted">{v.fileName ?? "-"}</span> },
            { judul: "Ukuran", sel: (v) => <span className="tabular-nums text-muted">{ukuranBerkas(v.sizeBytes)}</span> },
            { judul: "SHA-256", sel: (v) => <code className="text-xs text-muted">{v.sha256.slice(0, 16)}…</code> },
            { judul: "Catatan Rilis", sel: (v) => <span className="text-muted">{v.releaseNotes ?? "-"}</span> },
            { judul: "Diunggah", sel: (v) => <span className="whitespace-nowrap text-muted">{dateTimeOf(v.uploadedAt)}</span> },
            { judul: "Oleh", sel: (v) => <span className="text-muted">{v.uploadedBy ?? "-"}</span> },
            {
              judul: "",
              sel: (v) =>
                bolehUbah ? (
                  <IconButton
                    label={t("Hapus")}
                    onClick={() => {
                      if (window.confirm(t("Hapus pemasang Robot Agent {0}?", v.version))) hapus.mutate(v.version);
                    }}
                  >
                    <Trash2 size={15} />
                  </IconButton>
                ) : null,
            },
          ]}
        />
      </Card>

      <Card>
        <CardHeader
          title={t("Mesin")}
          subtitle={t("Patokan per mesin menimpa versi sasaran penyewa. Agent menunggu job-nya selesai sebelum memasang.")}
        />
        <DataTable<AgentUpdateMachine>
          data={data.data?.machines ?? []}
          kunci={(m) => m.name}
          kosong={data.isLoading ? "Memuat..." : "Belum ada mesin."}
          kolom={[
            { judul: "Mesin|satu", sel: (m) => <span className="font-medium">{m.name}</span>, urut: (m) => m.name },
            { judul: "Versi Agent", sel: (m) => <span className="tabular-nums">{m.agentVersion ?? "-"}</span> },
            {
              judul: "Patokan",
              sel: (m) => (
                <select
                  value={m.pinnedVersion ?? ""}
                  disabled={!bolehUbah || patok.isPending}
                  onChange={(e) => patok.mutate({ nama: m.name, nilai: e.target.value })}
                  aria-label={t("Patokan versi untuk {0}", m.name)}
                  className={`${kelasIsian} w-44 py-1`}
                >
                  <option value="">{t("Ikut sasaran penyewa")}</option>
                  <option value="none">{t("Jangan perbarui")}</option>
                  {m.pinnedVersion && m.pinnedVersion !== "none" && !versi.some((v) => v.version === m.pinnedVersion) ? (
                    <option value={m.pinnedVersion}>{m.pinnedVersion}</option>
                  ) : null}
                  {versi.map((v) => (
                    <option key={v.version} value={v.version}>
                      {v.version}
                    </option>
                  ))}
                </select>
              ),
            },
            {
              judul: "Pembaruan Terakhir",
              sel: (m) =>
                m.agentUpdateState ? (
                  <div className="text-xs">
                    <Badge value={m.agentUpdateState} />{" "}
                    <span className="tabular-nums text-muted">
                      {(m.agentUpdateFrom ?? "?") + " → " + (m.agentUpdateTarget ?? "?")}
                    </span>
                    {m.agentUpdateError || m.agentUpdateMessage ? (
                      <p className="mt-0.5 text-danger">
                        {[m.agentUpdateError, m.agentUpdateMessage].filter(Boolean).join(": ")}
                      </p>
                    ) : null}
                    <p className="mt-0.5 text-muted">{dateTimeOf(m.agentUpdateReportedAt)}</p>
                  </div>
                ) : (
                  <span className="text-muted">-</span>
                ),
            },
          ]}
        />
      </Card>
    </div>
  );
}

/** Versi sasaran seluruh penyewa, dengan pilihan paksa (juga ke versi yang lebih rendah). */
function Sasaran({
  versi,
  sekarang,
  bolehUbah,
  onSelesai,
  onGalat,
}: {
  versi: AgentUpdateVersion[];
  sekarang?: { version?: string | null; force?: boolean };
  bolehUbah: boolean;
  onSelesai: () => void;
  onGalat: (pesan: string) => void;
}) {
  const { t } = useT();
  const [pilihan, setPilihan] = useState<string | null>(null);
  const [paksa, setPaksa] = useState<boolean | null>(null);
  const nilai = pilihan ?? sekarang?.version ?? "";
  const paksaNilai = paksa ?? !!sekarang?.force;

  const simpan = useMutation({
    mutationFn: () => OpenOrchestratorApi.setAgentUpdateTarget(nilai || null, paksaNilai),
    onSuccess: () => {
      setPilihan(null);
      setPaksa(null);
      onSelesai();
    },
    onError: (e) => onGalat(errorText(e)),
  });

  return (
    <Card>
      <CardHeader
        title={t("Versi sasaran")}
        subtitle={t("Robot Agent yang versinya lebih rendah memasang versi ini sendiri saat sedang tidak menjalankan job.")}
      />
      <div className="flex flex-wrap items-end gap-4 px-5 py-4">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-muted">{t("Versi")}</span>
          <select
            value={nilai}
            disabled={!bolehUbah}
            onChange={(e) => setPilihan(e.target.value)}
            className={`${kelasIsian} w-56`}
          >
            <option value="">{t("Tidak ada pembaruan")}</option>
            {versi.map((v) => (
              <option key={v.version} value={v.version}>
                {v.version}
              </option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm text-ink">
          <input
            type="checkbox"
            checked={paksaNilai}
            disabled={!bolehUbah}
            onChange={(e) => setPaksa(e.target.checked)}
            className="h-4 w-4 rounded border-line"
          />
          {t("Paksa, juga untuk agent yang versinya lebih tinggi")}
        </label>
        {bolehUbah ? (
          <Button variant="primary" onClick={() => simpan.mutate()} disabled={simpan.isPending}>
            {t("Simpan")}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}

/** Unggah pemasang: versi, berkas .exe, dan catatan rilis opsional. */
function Unggah({ onSelesai, onGalat }: { onSelesai: () => void; onGalat: (pesan: string) => void }) {
  const { t } = useT();
  const [versi, setVersi] = useState("");
  const [catatan, setCatatan] = useState("");
  const [berkas, setBerkas] = useState<File | null>(null);
  const [kemajuan, setKemajuan] = useState(0);
  const masukan = useRef<HTMLInputElement>(null);

  const unggah = useMutation({
    mutationFn: () =>
      OpenOrchestratorApi.uploadAgentUpdate(berkas as File, versi.trim(), catatan.trim(), { onProgress: setKemajuan }),
    onSuccess: () => {
      setVersi("");
      setCatatan("");
      setBerkas(null);
      setKemajuan(0);
      if (masukan.current) masukan.current.value = "";
      onSelesai();
    },
    onError: (e) => {
      setKemajuan(0);
      onGalat(errorText(e));
    },
  });

  function kirim() {
    onGalat("");
    if (!versi.trim()) return onGalat(t("Isi versinya, mis. 1.1.0."));
    if (!berkas) return onGalat(t("Pilih berkas OpenStudioSetup.exe."));
    unggah.mutate();
  }

  return (
    <div className="grid gap-x-4 border-b border-line px-5 pt-4 sm:grid-cols-[10rem_1fr_1fr_auto] sm:items-end">
      <Isian label={t("Versi")}>
        <input value={versi} onChange={(e) => setVersi(e.target.value)} placeholder="1.1.0" className={kelasIsian} />
      </Isian>
      <Isian label={t("Berkas pemasang (.exe)")}>
        <input
          ref={masukan}
          type="file"
          accept=".exe"
          onChange={(e) => setBerkas(e.target.files?.[0] ?? null)}
          className={kelasIsian}
        />
      </Isian>
      <Isian label={t("Catatan rilis (opsional)")}>
        <input value={catatan} onChange={(e) => setCatatan(e.target.value)} maxLength={2000} className={kelasIsian} />
      </Isian>
      <div className="mb-3">
        <Button variant="primary" onClick={kirim} disabled={unggah.isPending}>
          <CloudUpload size={14} className="mr-1.5" />
          {unggah.isPending ? t("Mengunggah {0}%", Math.round(kemajuan * 100)) : t("Unggah")}
        </Button>
      </div>
    </div>
  );
}
