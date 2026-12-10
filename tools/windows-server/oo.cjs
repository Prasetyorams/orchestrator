// OpenOrchestrator di Windows Server tanpa Docker — alat bantu di balik oo.cmd.
//
// Ditulis untuk Node bawaan saja: tanpa paket npm, tanpa PowerShell. Server
// perusahaan sering membatasi PowerShell (ExecutionPolicy, Constrained
// Language Mode), sedangkan Node toh harus ada untuk dasbor.
//
//   oo pasang [--dump <berkas.dump>] [--superuser <nama>]
//                       sekali, sebagai Administrator: berkas .env, basis data,
//                       firewall, tugas Task Scheduler, lalu menyalakan semuanya
//   oo setelan          hanya membuat data\backend.env dan dasbor.env, untuk diperiksa
//                       atau diubah (mis. CORS_ORIGINS) sebelum 'oo pasang'
//   oo mulai            menyalakan kedua tugas
//   oo hentikan         mematikan backend dan dasbor
//   oo periksa          apakah backend dan dasbor menjawab
//   oo pulihkan <berkas.dump>
//                       memulihkan cadangan pg_dump ke basis data yang masih kosong
//   oo https <berkas.pfx> [--port 8443] [--nama oo.kantor.local,10.1.2.3]
//                       HTTPS lewat gerbang: satu port HTTPS untuk dasbor dan API;
//                       backend dan dasbor hanya menerima dari server ini sendiri
//   oo https --lepas    kembali ke HTTP biasa (3000 dan 8080)
//   oo jalan backend|dasbor|gerbang
//                       penjaga yang dijalankan tugas: menyalakan proses, menulis
//                       catatannya ke log\, dan menyalakannya ulang kalau mati
//
// Tata letak folder (semua relatif terhadap folder berkas ini):
//   backend\openorchestrator-*.jar
//   dasbor\server.js (+ .next\, node_modules\, public\)
//   data\backend.env, data\dasbor.env, data\signing.key   ← hanya Administrator & SYSTEM
//   data\https.env, data\oo.pfx                           ← hanya kalau HTTPS dipasang
//   log\backend.log, log\dasbor.log, log\gerbang.log
//   runtime\java, runtime\node, runtime\pgsql             ← opsional, versi ZIP portabel

"use strict";

const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");
const http = require("node:http");
const https = require("node:https");
const tls = require("node:tls");
const net = require("node:net");
const { spawn, spawnSync } = require("node:child_process");

const ROOT = __dirname;
const DATA = path.join(ROOT, "data");
const LOG = path.join(ROOT, "log");
const BACKEND_ENV = path.join(DATA, "backend.env");
const DASHBOARD_ENV = path.join(DATA, "dasbor.env");
const HTTPS_ENV = path.join(DATA, "https.env");

const TASKS = {
  backend: "OpenOrchestrator\\Backend",
  dasbor: "OpenOrchestrator\\Dasbor",
  gerbang: "OpenOrchestrator\\Gerbang",
};

// Gerbang hanya ikut kalau HTTPS dipasang ('oo https').
function hasHttps() {
  return fs.existsSync(HTTPS_ENV);
}

function isTaskActive() {
  return Object.keys(TASKS).filter((n) => n !== "gerbang" || hasHttps());
}

// SID, bukan nama: "Administrators" bernama lain di Windows berbahasa lain.
const SID_ADMIN = "*S-1-5-32-544";
const SID_SYSTEM = "*S-1-5-18";

function failed(message) {
  console.error("\nGAGAL: " + message);
  process.exit(1);
}

function info(message) {
  console.log(message);
}

// ---------------------------------------------------------------- berkas .env

// Format KUNCI=nilai, satu per baris, # untuk komentar. Sengaja sesederhana
// ini: berkas yang sama dibaca Spring Boot sebagai .properties dan Node lewat
// --env-file, jadi nilai tidak boleh diberi tanda kutip dan tidak boleh
// memuat garis miring terbalik.
function readEnv(file) {
  const result = {};
  for (const row of fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const t = row.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i > 0) result[t.slice(0, i).trim()] = t.slice(i + 1).trim();
  }
  return result;
}

// Mengganti nilai satu kunci (atau menambahkannya di akhir); komentar dan
// baris lain dibiarkan. nilai null menghapus barisnya.
function updateEnv(file, itemKey, value) {
  const row = fs.readFileSync(file, "utf8").replace(/^﻿/, "").split(/\r?\n/);
  const i = row.findIndex((b) => b.trim().startsWith(itemKey + "="));
  if (value === null) {
    if (i >= 0) row.splice(i, 1);
  } else if (i >= 0) {
    row[i] = itemKey + "=" + value;
  } else {
    while (row.length && row[row.length - 1].trim() === "") row.pop();
    row.push(itemKey + "=" + value, "");
  }
  fs.writeFileSync(file, row.join("\r\n"));
}

function randomSecret(byte) {
  // base64url: aman di SQL, di .properties, dan di baris perintah.
  return crypto.randomBytes(byte).toString("base64url");
}

function toForwardSlashes(p) {
  return p.replace(/\\/g, "/");
}

function prepareEnv() {
  fs.mkdirSync(DATA, { recursive: true });
  fs.mkdirSync(LOG, { recursive: true });

  if (!fs.existsSync(BACKEND_ENV)) {
    const content = [
      "# Setelan backend OpenOrchestrator di server ini. Dibuat oleh 'oo pasang'",
      "# pada " + new Date().toISOString().slice(0, 10) + ".",
      "#",
      "# RAHASIA: DB_PASSWORD dan JWT_SECRET. Folder data\\ hanya bisa dibaca",
      "# Administrator dan SYSTEM; jangan salin berkas ini ke chat, email, atau git.",
      "#",
      "# Dibaca Spring Boot sebagai .properties: tanpa tanda kutip, dan jalur",
      "# ditulis dengan garis miring biasa (C:/...), bukan garis miring terbalik.",
      "",
      "DB_URL=jdbc:postgresql://localhost:5432/openorchestrator",
      "DB_USER=openorchestrator",
      "DB_PASSWORD=" + randomSecret(24),
      "",
      "# Penanda tangan token login. Mengubahnya mengeluarkan semua yang sedang masuk.",
      "JWT_SECRET=" + randomSecret(48),
      "",
      "# Alamat dasbor seperti yang diketik pengguna di peramban. Asal pertama juga",
      "# dipakai untuk mengalihkan / dan /assistant/connect ke dasbor. Beberapa",
      "# alamat dipisah koma, mis. http://oo-server:3000,http://oo-server.kantor.local:3000",
      "CORS_ORIGINS=http://" + os.hostname().toLowerCase() + ":3000",
      "",
      "# Kunci penyandian kredensial. Kalau membawa data dari mesin lain, kunci",
      "# dari mesin itu HARUS disalin ke sini sebelum backend pertama kali menyala;",
      "# kalau tidak ada, backend membuat kunci baru dan kredensial lama tak terbaca.",
      "OPENORCHESTRATOR_SIGNING_KEY=" + toForwardSlashes(path.join(DATA, "signing.key")),
      "",
      "OPENORCHESTRATOR_TZ=Asia/Jakarta",
      "SERVER_PORT=8080",
      "",
    ].join("\r\n");
    fs.writeFileSync(BACKEND_ENV, content);
    info("  dibuat   data\\backend.env (sandi basis data dan JWT_SECRET acak)");
  } else {
    info("  ada      data\\backend.env — dipakai apa adanya");
  }

  // Pemasang Robot Agent untuk pembaruan otomatis (V26): berkas di folder data,
  // bukan di basis data. backend.env lama belum menyebutnya.
  if (!readEnv(BACKEND_ENV).OPENORCHESTRATOR_UPDATES_DIR) {
    updateEnv(BACKEND_ENV, "OPENORCHESTRATOR_UPDATES_DIR", toForwardSlashes(path.join(DATA, "agent-updates")));
    info("  diisi    OPENORCHESTRATOR_UPDATES_DIR=data\\agent-updates (pemasang Robot Agent)");
  }

  const be = readEnv(BACKEND_ENV);
  if (!fs.existsSync(DASHBOARD_ENV)) {
    const content = [
      "# Setelan dasbor OpenOrchestrator (node --env-file). Tidak berisi rahasia.",
      "",
      "PORT=3000",
      "# 0.0.0.0 = menerima dari jaringan, bukan hanya dari server ini sendiri.",
      "HOSTNAME=0.0.0.0",
      "# Ke mana dasbor meneruskan /api. Backend di server yang sama.",
      "API_INTERNAL_URL=http://localhost:" + (be.SERVER_PORT || "8080"),
      "NODE_ENV=production",
      "",
    ].join("\r\n");
    fs.writeFileSync(DASHBOARD_ENV, content);
    info("  dibuat   data\\dasbor.env");
  } else {
    info("  ada      data\\dasbor.env — dipakai apa adanya");
  }

  if (!fs.existsSync(path.join(DATA, "signing.key"))) {
    info("  catatan  data\\signing.key belum ada: backend akan membuat kunci baru.");
    info("           Kalau membawa data dari laptop, hentikan di sini, salin signing.key");
    info("           laptop ke data\\, lalu jalankan 'oo pasang' lagi.");
  }
}

function lockDataFolder() {
  // Hanya Administrator dan SYSTEM (akun yang menjalankan tugas). Warisan izin
  // dari C:\ diputus; kalau tidak, grup Users ikut bisa membaca sandinya.
  //
  // Hanya foldernya, tanpa /T: hak (OI)(CI) di folder diturunkan Windows sendiri
  // ke isinya. Dengan /T, icacls juga memutus warisan di tiap berkas tetapi tidak
  // memberi berkas hak (OI)(CI) itu, sehingga ACL berkas kosong dan tak terbaca
  // siapa pun, termasuk Administrator dan tugas SYSTEM (EPERM saat 'oo pasang').
  fs.mkdirSync(DATA, { recursive: true });
  const r = spawnSync("icacls", [DATA, "/inheritance:r", "/grant:r",
    SID_ADMIN + ":(OI)(CI)F", SID_SYSTEM + ":(OI)(CI)F", "/Q"], { encoding: "utf8" });
  if (r.status !== 0) failed("icacls tidak bisa membatasi izin folder data:\n" + (r.stdout || "") + (r.stderr || ""));
  // Isi yang sudah ada kembali hanya mewarisi dari data\: berkas yang dibawa dari
  // laptop (signing.key) dan berkas yang ACL-nya terlanjur kosong oleh 'oo' lama.
  if (fs.readdirSync(DATA).length) {
    const reset = spawnSync("icacls", [path.join(DATA, "*"), "/reset", "/T", "/Q"], { encoding: "utf8" });
    if (reset.status !== 0) failed("icacls tidak bisa memulihkan izin isi folder data:\n" + (reset.stdout || "") + (reset.stderr || ""));
  }
  info("  izin     data\\ hanya untuk Administrators dan SYSTEM");
}

// ------------------------------------------------------------ alamat program

function findProgram(name, options) {
  for (const k of options) if (k && fs.existsSync(k)) return k;
  const r = spawnSync("where", [name], { encoding: "utf8" });
  if (r.status === 0) return r.stdout.split(/\r?\n/)[0].trim();
  return null;
}

function javaExe() {
  return findProgram("java.exe", [
    path.join(ROOT, "runtime", "java", "bin", "java.exe"),
    process.env.JAVA_HOME && path.join(process.env.JAVA_HOME, "bin", "java.exe"),
  ]);
}

function nodeExe() {
  const isPortable = path.join(ROOT, "runtime", "node", "node.exe");
  return fs.existsSync(isPortable) ? isPortable : process.execPath;
}

function pgBin(name) {
  const pf = process.env.ProgramFiles || "C:\\Program Files";
  return findProgram(name + ".exe", [
    path.join(ROOT, "runtime", "pgsql", "bin", name + ".exe"),
    path.join(pf, "PostgreSQL", "17", "bin", name + ".exe"),
  ]);
}

function backendJar() {
  const folder = path.join(ROOT, "backend");
  const jar = fs.existsSync(folder) && fs.readdirSync(folder).find((f) => /^openorchestrator-.*\.jar$/.test(f));
  return jar ? path.join(folder, jar) : null;
}

function parseDatabaseUrl(url) {
  const m = /^jdbc:postgresql:\/\/([^/:?]+)(?::(\d+))?\/([^?]+)/.exec(url || "");
  if (!m) failed("DB_URL di data\\backend.env tidak berbentuk jdbc:postgresql://host:port/nama: " + url);
  return { host: m[1], port: m[2] || "5432", nama: m[3] };
}

// ------------------------------------------------------------ pemeriksaan awal

function checkPrerequisites() {
  const java = javaExe();
  if (!java) failed("Java tidak ditemukan. Pasang Eclipse Temurin JDK 25 (centang 'Add to PATH'),\n"
    + "atau ekstrak versi ZIP-nya ke runtime\\java.");
  const v = spawnSync(java, ["-version"], { encoding: "utf8" });
  const m = /version "(\d+)/.exec((v.stderr || "") + (v.stdout || ""));
  if (!m || Number(m[1]) < 25) failed("Backend butuh Java 25 atau lebih baru; yang ditemukan: "
    + (m ? m[1] : "tidak diketahui") + " (" + java + ")");
  info("  java     " + m[1] + "  " + java);

  const [major] = process.versions.node.split(".").map(Number);
  if (major < 22) failed("Butuh Node.js 22 atau lebih baru; yang berjalan: " + process.versions.node);
  info("  node     " + process.versions.node + "  " + nodeExe());

  const jar = backendJar();
  if (!jar) failed("Tidak ada openorchestrator-*.jar di folder backend\\.");
  info("  backend  " + path.relative(ROOT, jar));

  for (const p of ["dasbor\\server.js", "dasbor\\.next\\static", "dasbor\\public"]) {
    if (!fs.existsSync(path.join(ROOT, p))) failed("Folder dasbor tidak lengkap: " + p + " tidak ada.\n"
      + "Susun ulang paketnya di laptop dengan build-package.mjs.");
  }
  info("  dasbor   dasbor\\server.js");
}

function requireAdmin() {
  if (spawnSync("net", ["session"], { stdio: "ignore" }).status !== 0) {
    failed("Jalankan dari Command Prompt 'Run as administrator'.");
  }
}

// ---------------------------------------------------------------- basis data

function createDatabase(superuser) {
  const env = readEnv(BACKEND_ENV);
  const db = parseDatabaseUrl(env.DB_URL);
  const user = env.DB_USER || "openorchestrator";
  for (const [k, v] of [["DB_USER", user], ["nama basis data", db.nama]]) {
    if (!/^[a-z_][a-z0-9_]*$/.test(v)) failed(k + " hanya boleh huruf kecil, angka, dan _: " + v);
  }
  const password = (env.DB_PASSWORD || "").replace(/'/g, "''");
  if (!password) failed("DB_PASSWORD kosong di data\\backend.env.");

  const psql = pgBin("psql");
  if (!psql) failed("psql tidak ditemukan. Pasang PostgreSQL 17, atau ekstrak versi ZIP-nya ke runtime\\pgsql.");

  // Sementara, di folder yang izinnya sudah dibatasi, dan dihapus begitu
  // selesai: sandinya tidak lewat baris perintah, yang bisa dibaca proses lain.
  const sql = path.join(DATA, "buat-db.sql");
  fs.writeFileSync(sql, [
    "\\set ON_ERROR_STOP on",
    `SELECT 'CREATE ROLE ${user} LOGIN' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${user}')\\gexec`,
    `ALTER ROLE ${user} WITH LOGIN PASSWORD '${password}';`,
    `SELECT 'CREATE DATABASE ${db.nama} OWNER ${user} ENCODING ''UTF8'' TEMPLATE template0'`
      + ` WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = '${db.nama}')\\gexec`,
    "",
  ].join("\n"));

  info(`\n  Basis data: psql meminta sandi superuser PostgreSQL '${superuser}'`);
  info("  (yang dibuat saat memasang PostgreSQL).");
  try {
    const r = spawnSync(psql, ["-h", db.host, "-p", db.port, "-U", superuser, "-d", "postgres", "-q", "-f", sql],
      { stdio: "inherit" });
    if (r.status !== 0) failed("psql gagal membuat user/basis data (kode " + r.status + ").");
  } finally {
    fs.rmSync(sql, { force: true });
  }
  info(`  siap     user '${user}' dan basis data '${db.nama}' di ${db.host}:${db.port}`);
}

function psqlUser() {
  const env = readEnv(BACKEND_ENV);
  const db = parseDatabaseUrl(env.DB_URL);
  // PGPASSWORD lewat lingkungan proses anak, bukan argumen.
  return {
    db,
    env: { ...process.env, PGPASSWORD: env.DB_PASSWORD },
    dasar: ["-h", db.host, "-p", db.port, "-U", env.DB_USER || "openorchestrator", "-d", db.nama],
  };
}

function restore(dump) {
  if (!dump || !fs.existsSync(dump)) failed("Berkas cadangan tidak ditemukan: " + (dump || "(kosong)"));
  if (isRunning("backend")) failed("Backend sedang berjalan. Jalankan 'oo hentikan' dulu.");

  const psql = pgBin("psql");
  const pgRestore = pgBin("pg_restore");
  if (!psql || !pgRestore) failed("psql/pg_restore tidak ditemukan.");
  const k = psqlUser();

  // Hanya ke basis data kosong. Kalau backend sudah pernah menyala, Flyway
  // sudah membuat tabelnya dan pemulihan akan bentrok di tengah jalan.
  const n = spawnSync(psql, [...k.dasar, "-tAc",
    "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'"], { env: k.env, encoding: "utf8" });
  if (n.status !== 0) failed("Tidak bisa masuk ke basis data dengan setelan di data\\backend.env:\n" + n.stderr);
  if (Number(n.stdout.trim()) > 0) {
    failed(`Basis data '${k.db.nama}' sudah berisi ${n.stdout.trim()} tabel. Pemulihan hanya ke basis data kosong:\n`
      + `hapus dan buat ulang dulu (DROP DATABASE ${k.db.nama}; lalu 'oo pasang' lagi), atau pakai basis data lain.`);
  }

  if (!fs.existsSync(path.join(DATA, "signing.key"))) {
    failed("data\\signing.key belum ada. Salin signing.key dari mesin asal cadangan ini dulu —\n"
      + "tanpa kunci yang sama, semua kredensial di cadangan tidak bisa dibuka.");
  }

  info("  memulihkan " + dump + " …");
  const r = spawnSync(pgRestore, [...k.dasar, "--no-owner", "--no-privileges", "--exit-on-error", dump],
    { env: k.env, stdio: "inherit" });
  if (r.status !== 0) failed("pg_restore gagal (kode " + r.status + ").");
  info("  pulih    backend akan menjalankan migrasi yang belum ada saat menyala");
}

// ---------------------------------------------------------------- Windows

function firewall() {
  const be = readEnv(BACKEND_ENV);
  const da = readEnv(DASHBOARD_ENV);
  const all = [["OpenOrchestrator API", be.SERVER_PORT || "8080"], ["OpenOrchestrator Dasbor", da.PORT || "3000"],
    ["OpenOrchestrator HTTPS", hasHttps() ? readEnv(HTTPS_ENV).HTTPS_PORT || "8443" : ""]];
  // Dengan HTTPS hanya port gerbang yang dibuka; backend dan dasbor cuma
  // mendengar di 127.0.0.1, dan aturan lamanya dihapus.
  const open = hasHttps() ? all.slice(2) : all.slice(0, 2);
  for (const [name] of all.filter((a) => !open.includes(a))) {
    spawnSync("netsh", ["advfirewall", "firewall", "delete", "rule", "name=" + name], { stdio: "ignore" });
  }
  for (const [name, port] of open) {
    const existing = spawnSync("netsh", ["advfirewall", "firewall", "show", "rule", "name=" + name], { stdio: "ignore" }).status === 0;
    if (existing) {
      spawnSync("netsh", ["advfirewall", "firewall", "set", "rule", "name=" + name, "new", "localport=" + port], { stdio: "ignore" });
    } else {
      const r = spawnSync("netsh", ["advfirewall", "firewall", "add", "rule", "name=" + name, "dir=in", "action=allow",
        "protocol=TCP", "localport=" + port], { encoding: "utf8" });
      if (r.status !== 0) {
        info(`  PERINGATAN firewall: aturan '${name}' (TCP ${port}) tidak bisa dibuat — mungkin diatur GPO.`);
        info("             Minta tim IT membuka port masuk TCP " + port + ".");
        continue;
      }
    }
    info(`  firewall TCP ${port} masuk diizinkan (${name})`);
  }
}

function xml(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function registerTasks() {
  const node = nodeExe();
  if (!hasHttps()) spawnSync("schtasks", ["/Delete", "/TN", TASKS.gerbang, "/F"], { stdio: "ignore" });
  for (const name of isTaskActive()) {
    const tn = TASKS[name];
    // Lewat XML karena dua setelan bawaan schtasks /Create merusak layanan
    // yang berjalan terus: batas waktu 72 jam (lalu dimatikan) dan prioritas 7
    // (di bawah normal). Menyalakan ulang proses yang mati diurus penjaga
    // ('oo jalan'), bukan Task Scheduler.
    const content = `<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo><Description>OpenOrchestrator ${name} (oo.cjs jalan ${name})</Description></RegistrationInfo>
  <Triggers><BootTrigger><Enabled>true</Enabled></BootTrigger></Triggers>
  <Principals><Principal id="Author"><UserId>S-1-5-18</UserId><RunLevel>HighestAvailable</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <AllowHardTerminate>true</AllowHardTerminate>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>false</RunOnlyIfNetworkAvailable>
    <IdleSettings><StopOnIdleEnd>false</StopOnIdleEnd><RestartOnIdle>false</RestartOnIdle></IdleSettings>
    <AllowStartOnDemand>true</AllowStartOnDemand>
    <Enabled>true</Enabled>
    <Hidden>false</Hidden>
    <RunOnlyIfIdle>false</RunOnlyIfIdle>
    <WakeToRun>false</WakeToRun>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>5</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>${xml(node)}</Command>
      <Arguments>"${xml(path.join(ROOT, "oo.cjs"))}" jalan ${name}</Arguments>
      <WorkingDirectory>${xml(ROOT)}</WorkingDirectory>
    </Exec>
  </Actions>
</Task>
`;
    const file = path.join(DATA, "tugas-" + name + ".xml");
    fs.writeFileSync(file, Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(content.replace(/\n/g, "\r\n"), "utf16le")]));
    try {
      const r = spawnSync("schtasks", ["/Create", "/TN", tn, "/XML", file, "/F"], { encoding: "utf8" });
      if (r.status !== 0) failed("schtasks tidak bisa mendaftarkan " + tn + ":\n" + (r.stdout || "") + (r.stderr || ""));
    } finally {
      fs.rmSync(file, { force: true });
    }
    info(`  tugas    ${tn} (saat server menyala, akun SYSTEM)`);
  }
}

function start() {
  for (const name of isTaskActive()) {
    const r = spawnSync("schtasks", ["/Run", "/TN", TASKS[name]], { encoding: "utf8" });
    if (r.status !== 0) failed("schtasks /Run " + TASKS[name] + ":\n" + (r.stdout || "") + (r.stderr || ""));
  }
  info("  dinyalakan: " + isTaskActive().join(", "));
}

// ------------------------------------------------------------ penjaga proses

function pidFile(name) {
  return path.join(LOG, name + ".pid");
}

// Penjaga berjalan sebagai SYSTEM (tugas Task Scheduler). Administrator yang
// menjalankan 'oo periksa'/'oo hentikan' tidak boleh membuka proses SYSTEM, jadi
// process.kill(pid, 0) melempar EPERM untuk penjaga yang hidup; hanya ESRCH yang
// berarti tidak ada. PID di berkas .pid dari sebelum server dinyalakan ulang juga
// bisa sudah dipakai proses lain, maka yang hidup harus node.exe (penjaga).
function isAlive(pid) {
  try { process.kill(pid, 0); } catch (e) { if (e.code !== "EPERM") return false; }
  const r = spawnSync("tasklist", ["/FI", "PID eq " + pid, "/FO", "CSV", "/NH"], { encoding: "utf8", windowsHide: true });
  return r.status === 0 && /^"node\.exe",/im.test(r.stdout || "");
}

function isRunning(name) {
  try {
    const pid = Number(fs.readFileSync(pidFile(name), "utf8"));
    return pid && isAlive(pid) ? pid : null;
  } catch {
    return null;
  }
}

function stopProcess() {
  for (const [name, tn] of Object.entries(TASKS)) {
    const pid = isRunning(name);
    if (!pid && name === "gerbang" && !hasHttps()) {
      spawnSync("schtasks", ["/End", "/TN", tn], { stdio: "ignore" });
      continue;
    }
    if (pid) {
      // /T: penjaga beserta java/node yang dijalankannya.
      spawnSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" });
      info(`  dihentikan ${name} (pid ${pid})`);
    } else {
      info(`  ${name} tidak berjalan`);
    }
    fs.rmSync(pidFile(name), { force: true });
    spawnSync("schtasks", ["/End", "/TN", tn], { stdio: "ignore" });
  }
}

const LOG_LIMIT = 20 * 1024 * 1024;

function openLog(name) {
  const file = path.join(LOG, name + ".log");
  let size = fs.existsSync(file) ? fs.statSync(file).size : 0;
  let fd = fs.openSync(file, "a");
  const mirror = process.stdout.isTTY;
  return (text) => {
    if (size > LOG_LIMIT) {
      // Satu cadangan (.1.log); yang lebih lama dibuang.
      fs.closeSync(fd);
      const previous = path.join(LOG, name + ".1.log");
      fs.rmSync(previous, { force: true });
      fs.renameSync(file, previous);
      fd = fs.openSync(file, "a");
      size = 0;
    }
    fs.writeSync(fd, text);
    size += Buffer.byteLength(text);
    if (mirror) process.stdout.write(text);
  };
}

function run(name) {
  if (!TASKS[name]) failed("oo jalan backend|dasbor|gerbang");
  fs.mkdirSync(LOG, { recursive: true });
  const other = isRunning(name);
  if (other && other !== process.pid) failed(name + " sudah berjalan (pid " + other + ").");
  fs.writeFileSync(pidFile(name), String(process.pid));

  const write = openLog(name);
  const cap = (s) => write(`${new Date().toISOString()} [penjaga] ${s}\r\n`);

  let commands, args, cwd;
  if (name === "backend") {
    commands = javaExe();
    const jar = backendJar();
    if (!commands || !jar) { cap("java atau jar backend tidak ditemukan"); process.exit(1); }
    // Spring Boot membaca berkas .env sebagai .properties; ${DB_URL} dan
    // kawan-kawan di application.yml terisi dari sana. Tidak 'optional:' —
    // berkas yang hilang harus menggagalkan, bukan diam-diam memakai bawaan.
    args = ["-Dspring.config.import=file:" + toForwardSlashes(BACKEND_ENV) + "[.properties]", "-jar", jar];
    cwd = path.join(ROOT, "backend");
  } else if (name === "dasbor") {
    commands = nodeExe();
    args = ["--env-file=" + DASHBOARD_ENV, "server.js"];
    cwd = path.join(ROOT, "dasbor");
  } else {
    // Gerbang HTTPS di proses anak sendiri, supaya dinyalakan ulang dengan
    // cara yang sama kalau mati.
    if (!hasHttps()) { cap("HTTPS belum dipasang (data\\https.env tidak ada)"); process.exit(1); }
    commands = nodeExe();
    args = [path.join(ROOT, "oo.cjs"), "gerbang-proses"];
    cwd = ROOT;
  }

  let pauseDuration = 5;
  const launch = () => {
    const initial = Date.now();
    cap("menyalakan: " + commands + " " + args.join(" "));
    const childrenByParent = spawn(commands, args, { cwd, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    childrenByParent.stdout.on("data", (b) => write(b.toString()));
    childrenByParent.stderr.on("data", (b) => write(b.toString()));
    childrenByParent.on("error", (e) => cap("tidak bisa dijalankan: " + e.message));
    childrenByParent.on("close", (code) => {
      // Mati cepat berulang (mis. basis data belum siap saat boot): jeda
      // dinaikkan sampai 60 detik supaya log tidak banjir.
      pauseDuration = Date.now() - initial > 120_000 ? 5 : Math.min(pauseDuration * 2, 60);
      cap(`berhenti (kode ${code}); dinyalakan lagi dalam ${pauseDuration} detik`);
      setTimeout(launch, pauseDuration * 1000);
    });
  };
  launch();
}

// ---------------------------------------------------------------- HTTPS

// Sandi tanpa gema ke layar; dari pipa (bukan konsol) dibaca satu baris.
function askSecret(ask) {
  return new Promise((isDone) => {
    process.stdout.write(ask);
    const stdin = process.stdin;
    stdin.setEncoding("utf8");
    let content = "";
    if (!stdin.isTTY) {
      const read = (d) => {
        content += d;
        const i = content.indexOf("\n");
        if (i >= 0) { stdin.off("data", read); stdin.pause(); process.stdout.write("\n"); isDone(content.slice(0, i).replace(/\r$/, "")); }
      };
      stdin.on("data", read);
      return;
    }
    stdin.setRawMode(true);
    stdin.resume();
    const read = (d) => {
      for (const c of d) {
        if (c === "\r" || c === "\n") {
          stdin.setRawMode(false); stdin.off("data", read); stdin.pause();
          process.stdout.write("\n");
          return isDone(content);
        }
        if (c === "\u0003") { process.stdout.write("\n"); process.exit(130); }
        if (c === "\b" || c === "\u007f") { content = content.slice(0, -1); continue; }
        content += c;
      }
    };
    stdin.on("data", read);
  });
}

// Membuka .pfx dan membaca sertifikatnya. Node tidak punya pembaca PKCS#12
// publik, jadi sertifikatnya diambil lewat jabat tangan TLS ke diri sendiri di
// 127.0.0.1 — rejectUnauthorized: false di sini hanya untuk MEMBACA sertifikat
// milik sendiri, bukan untuk memercayai pihak lain.
async function readCertificate(pfx, passphrase) {
  try {
    tls.createSecureContext({ pfx, passphrase });
  } catch (e) {
    failed("Berkas .pfx tidak bisa dibuka — sandinya salah, atau berkasnya tidak berisi kunci privat.\n(" + e.message + ")");
  }
  const server = tls.createServer({ pfx, passphrase });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    return await readCertificateFrom(server.address().port);
  } finally {
    server.close();
  }
}

// Sertifikat yang disajikan di port ini (127.0.0.1), beserta rantai yang ikut
// DIKIRIM — itulah yang diterima robot dan peramban. Hanya membaca; tidak ada
// yang dipercaya dari sini.
function readCertificateFrom(port, servername) {
  return new Promise((isDone, fail) => {
    const s = tls.connect({ host: "127.0.0.1", port, rejectUnauthorized: false,
      ...(servername && !net.isIP(servername) ? { servername } : {}) }, () => {
      // getPeerCertificate(true) LEBIH DULU: sesudah getPeerX509Certificate()
      // ia mengembalikan objek kosong (Node 22).
      const peak = s.getPeerCertificate(true);
      const chain = [];
      const seen = new Set();
      for (let c = peak; c && c.fingerprint256 && !seen.has(c.fingerprint256); c = c.issuerCertificate) {
        seen.add(c.fingerprint256);
        chain.push(c);
      }
      s.end();
      if (!peak || !peak.raw) return fail(new Error("tidak ada sertifikat"));
      isDone({ cert: new crypto.X509Certificate(peak.raw), rantai: chain });
    });
    s.setTimeout(5000, () => s.destroy(new Error("waktu habis")));
    s.on("error", fail);
  });
}

// subject berupa teks (X509Certificate) atau objek (getPeerCertificate).
function commonName(subject) {
  if (subject && typeof subject === "object") return subject.CN || Object.values(subject).join(", ") || "?";
  const cn = /(?:^|\n)CN=([^\n]+)/.exec(subject || "");
  return cn ? cn[1] : (subject || "?").replace(/\n/g, ", ");
}

function isPortFree(port) {
  return new Promise((isDone) => {
    const s = net.createServer();
    s.once("error", (e) => isDone(e.code));
    s.listen(Number(port), () => s.close(() => isDone(null)));
  });
}

// Alamat di SAN sertifikat: nama DNS dan alamat IP. CN tidak dibaca — klien
// modern (termasuk robot) hanya mencocokkan SAN.
function certificateAddresses(cert) {
  const san = (cert.subjectAltName || "").split(/,\s*/);
  return {
    dns: san.filter((s) => s.startsWith("DNS:")).map((s) => s.slice(4)),
    ip: san.filter((s) => s.startsWith("IP Address:")).map((s) => s.slice(11)),
  };
}

function isValidFor(cert, name) {
  return net.isIP(name) ? cert.checkIP(name) !== undefined : cert.checkHost(name) !== undefined;
}

function urlHttps(name, port) {
  const host = net.isIP(name) === 6 ? `[${name}]` : name;
  return "https://" + host + (port === "443" ? "" : ":" + port);
}

async function installHttps(args) {
  requireAdmin();
  if (!fs.existsSync(BACKEND_ENV) || !fs.existsSync(DASHBOARD_ENV)) failed("Jalankan 'oo pasang' dulu.");
  if (args.includes("--lepas")) return removeHttps();

  const resource = args[0] && !args[0].startsWith("--") ? path.resolve(args[0]) : null;
  if (!resource || !fs.existsSync(resource)) failed("Berkas .pfx tidak ditemukan: " + (args[0] || "(kosong)")
    + "\nPemakaian: oo https D:\\oo.pfx [--port 8443] [--nama oo.kantor.local,10.1.2.3]");
  const port = options(args, "--port") || (hasHttps() ? readEnv(HTTPS_ENV).HTTPS_PORT : "") || "8443";
  if (!/^\d{1,5}$/.test(port)) failed("--port harus angka: " + port);

  info("\n[1/4] Sertifikat");
  const pfx = fs.readFileSync(resource);
  const password = await askSecret("  Sandi berkas .pfx: ");
  const { cert, rantai: chain } = await readCertificate(pfx, password);
  const san = certificateAddresses(cert);
  const selfSigned = cert.issuer === cert.subject;
  info("  untuk    " + ([...san.dns, ...san.ip].join(", ") || "(SAN kosong) " + commonName(cert.subject)));
  info("  penerbit " + cert.issuer.replace(/\n/g, ", "));
  info("  berlaku  sampai " + cert.validTo);
  info("  sidik    SHA-256 " + cert.fingerprint256);
  info("  rantai   " + chain.map((c) => commonName(c.subject)).join(" → ") + "  (yang dikirim ke klien)");
  const daysLeft = Math.floor((new Date(cert.validTo) - Date.now()) / 86_400_000);
  if (daysLeft < 0) failed("Sertifikat ini sudah kedaluwarsa.");
  if (daysLeft < 30) info(`  PERINGATAN: sertifikat habis dalam ${daysLeft} hari.`);
  if (selfSigned) {
    info("  PERINGATAN: sertifikat ini ditandatangani sendiri (self-signed). Setiap PC (peramban,");
    info("             robot, Studio) harus memercayainya secara manual. Lebih baik minta dari CA kantor.");
  } else if (chain.length === 1) {
    // Tanpa sertifikat penerbit (intermediate), PC yang tidak bisa mengunduhnya
    // sendiri — jaringan tertutup — menolak rantainya walau root-nya dipercaya.
    info("  PERINGATAN: .pfx hanya berisi sertifikat server, tanpa sertifikat penerbitnya. Kalau");
    info("             penerbitnya intermediate CA, ekspor ulang .pfx dengan 'Include all certificates");
    info("             in the certification path if possible'.");
  }
  if (Array.isArray(cert.keyUsage) && !cert.keyUsage.includes("1.3.6.1.5.5.7.3.1")) {
    info("  PERINGATAN: sertifikat ini tidak untuk 'Server Authentication'; peramban bisa menolaknya.");
  }

  // Alamat yang dipakai pengguna dan robot: --nama (dipisah koma), atau semua
  // nama DNS dan IP di SAN. Masing-masing harus berlaku di sertifikat.
  let name = (options(args, "--nama") || "").split(",").map((n) => n.trim()).filter(Boolean);
  if (!name.length) name = [...san.dns.filter((d) => !d.startsWith("*.")), ...san.ip];
  if (!name.length && san.dns[0]) name = [os.hostname().toLowerCase() + san.dns[0].slice(1)];
  const isExpired = name.filter((n) => !isValidFor(cert, n));
  if (!name.length || isExpired.length) {
    failed(`Sertifikat tidak berlaku untuk ${isExpired.length ? "'" + isExpired.join("', '") + "'" : "alamat mana pun"}. `
      + `Alamat di sertifikat (SAN): ${[...san.dns, ...san.ip].join(", ") || "-"}.\n`
      + "Pakai --nama dengan alamat yang ada di sertifikat (pisahkan dengan koma), atau minta sertifikat\n"
      + "yang SAN-nya memuat alamat itu.");
  }
  const allAddresses = name.map((n) => urlHttps(n, port));
  const address = allAddresses[0];

  info("\n[2/4] Port " + port);
  // Diperiksa sebelum apa pun dimatikan, supaya kegagalan di sini tidak
  // meninggalkan layanan mati. Port yang dipegang gerbang kita sendiri boleh.
  const isOwnProcess = isRunning("gerbang") && hasHttps() && readEnv(HTTPS_ENV).HTTPS_PORT === port;
  if (!isOwnProcess) {
    const isBusy = await isPortFree(port);
    if (isBusy) failed(`Port ${port} sudah dipakai program lain (${isBusy}). Pilih port lain dengan --port.`);
  }
  info("  bebas");
  stopProcess();

  info("\n[3/4] Setelan");
  const destination = path.join(DATA, "oo.pfx");
  if (path.resolve(resource).toLowerCase() !== destination.toLowerCase()) fs.copyFileSync(resource, destination);
  fs.writeFileSync(HTTPS_ENV, [
    "# Gerbang HTTPS OpenOrchestrator ('oo https'). RAHASIA: sandi .pfx.",
    "HTTPS_PORT=" + port,
    "HTTPS_PFX=" + toForwardSlashes(destination),
    "HTTPS_PFX_PASSWORD=" + password,
    "HTTPS_NAMA=" + name.join(","),
    "",
  ].join("\r\n"));
  const be = readEnv(BACKEND_ENV);
  // Semua alamat: peramban yang membuka dasbor lewat IP mana pun diterima.
  updateEnv(BACKEND_ENV, "CORS_ORIGINS", allAddresses.join(","));
  // Backend dan dasbor hanya bisa dicapai lewat gerbang. Kunci bertitik:
  // server.address tidak punya placeholder di application.yml.
  updateEnv(BACKEND_ENV, "server.address", "127.0.0.1");
  updateEnv(DASHBOARD_ENV, "HOSTNAME", "127.0.0.1");
  updateEnv(DASHBOARD_ENV, "API_INTERNAL_URL", "http://127.0.0.1:" + (be.SERVER_PORT || "8080"));
  lockDataFolder();
  info("  data\\oo.pfx, data\\https.env; CORS_ORIGINS=" + allAddresses.join(","));

  info("\n[4/4] Firewall, Task Scheduler, menyalakan");
  firewall();
  registerTasks();
  start();
  const isHealthy = await check({ tunggu: 300 });
  info(`\n${isHealthy ? "Selesai" : "Belum siap — lihat log\\"}. Dasbor dan API untuk robot/Studio/Open Assistant: `
    + allAddresses.join(" atau "));
  if (!isHealthy) process.exit(1);
}

async function removeHttps() {
  stopProcess();
  const be = readEnv(BACKEND_ENV);
  fs.rmSync(HTTPS_ENV, { force: true });
  fs.rmSync(path.join(DATA, "oo.pfx"), { force: true });
  updateEnv(BACKEND_ENV, "server.address", null);
  updateEnv(BACKEND_ENV, "CORS_ORIGINS", "http://" + os.hostname().toLowerCase() + ":" + (readEnv(DASHBOARD_ENV).PORT || "3000"));
  updateEnv(DASHBOARD_ENV, "HOSTNAME", "0.0.0.0");
  updateEnv(DASHBOARD_ENV, "API_INTERNAL_URL", "http://127.0.0.1:" + (be.SERVER_PORT || "8080"));
  info("  HTTPS dilepas; kembali ke HTTP. Periksa CORS_ORIGINS di data\\backend.env.");
  firewall();
  registerTasks();
  start();
  await check({ tunggu: 300 });
}

// Header yang hanya berlaku untuk satu sambungan, tidak diteruskan.
const HOP = ["connection", "keep-alive", "proxy-connection", "transfer-encoding", "te", "trailer", "upgrade"];

function withoutHopHeaders(headers) {
  const h = { ...headers };
  for (const k of HOP) delete h[k];
  return h;
}

// Gerbang: menerima HTTPS dan meneruskannya sebagai HTTP ke 127.0.0.1 —
// /api/ dan /actuator/ ke backend (robot, Studio, Open Assistant), sisanya ke
// dasbor. Dasbor sendiri meneruskan /api yang dipanggil peramban ke backend.
function gatewayProcess() {
  const h = readEnv(HTTPS_ENV);
  const backendPort = Number(readEnv(BACKEND_ENV).SERVER_PORT || 8080);
  const dashboardPort = Number(readEnv(DASHBOARD_ENV).PORT || 3000);
  const agent = new http.Agent({ keepAlive: true, maxSockets: 256 });

  const server = https.createServer({ pfx: fs.readFileSync(h.HTTPS_PFX), passphrase: h.HTTPS_PFX_PASSWORD, minVersion: "TLSv1.2" },
    (req, res) => {
      const isBackendPath = /^\/(api|actuator)(\/|\?|$)/.test(req.url);
      const port = isBackendPath ? backendPort : dashboardPort;
      const origin = (req.socket.remoteAddress || "").replace(/^::ffff:/, "");
      const headers = withoutHopHeaders(req.headers);
      headers["x-forwarded-for"] = headers["x-forwarded-for"] ? headers["x-forwarded-for"] + ", " + origin : origin;
      headers["x-forwarded-proto"] = "https";
      headers["x-forwarded-host"] = req.headers.host || "";

      const isAscending = http.request({ host: "127.0.0.1", port, method: req.method, path: req.url, headers, agent: agent }, (r) => {
        res.writeHead(r.statusCode, withoutHopHeaders(r.headers));
        r.pipe(res);
      });
      isAscending.on("error", (e) => {
        console.log(`${new Date().toISOString()} 502 ${req.method} ${req.url} → ${isBackendPath ? "backend" : "dasbor"}: ${e.code || e.message}`);
        if (!res.headersSent) res.writeHead(502, { "content-type": "text/plain; charset=utf-8" });
        res.end(`OpenOrchestrator: ${isBackendPath ? "backend" : "dasbor"} tidak menjawab (${e.code || e.message}).`);
      });
      res.on("close", () => { if (!res.writableFinished) isAscending.destroy(); });
      req.pipe(isAscending);
    });
  // WebSocket Robot Agent (/api/agent/ws, kemampuan agent.ws): permintaan
  // upgrade diteruskan ke backend apa adanya, lalu kedua soket disambung.
  // Jawaban yang bukan 101 (401/403 JSON dari backend) dikembalikan seperti
  // jawaban HTTP biasa. Jalur lain tidak punya WebSocket.
  server.on("upgrade", (req, socket, header) => {
    socket.on("error", () => {});
    if (!/^\/api\/agent\/ws(\?|$)/.test(req.url)) {
      socket.end("HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
      return;
    }

    const origin = (req.socket.remoteAddress || "").replace(/^::ffff:/, "");
    const headers = { ...req.headers };
    headers["x-forwarded-for"] = headers["x-forwarded-for"] ? headers["x-forwarded-for"] + ", " + origin : origin;
    headers["x-forwarded-proto"] = "https";
    headers["x-forwarded-host"] = req.headers.host || "";

    const responseHead = (r, additions = [], discard = []) => {
      const row = [`HTTP/1.1 ${r.statusCode} ${r.statusMessage}`];
      for (let i = 0; i < r.rawHeaders.length; i += 2) {
        if (!discard.includes(r.rawHeaders[i].toLowerCase())) row.push(`${r.rawHeaders[i]}: ${r.rawHeaders[i + 1]}`);
      }
      return row.concat(additions).join("\r\n") + "\r\n\r\n";
    };

    const isAscending = http.request({ host: "127.0.0.1", port: backendPort, method: req.method, path: req.url, headers });
    isAscending.on("upgrade", (r, upgradeSocket, upgradeHead) => {
      upgradeSocket.on("error", () => socket.destroy());
      socket.on("close", () => upgradeSocket.destroy());
      upgradeSocket.on("close", () => socket.destroy());
      socket.write(responseHead(r));
      if (upgradeHead && upgradeHead.length) socket.write(upgradeHead);
      if (header && header.length) upgradeSocket.write(header);
      upgradeSocket.pipe(socket);
      socket.pipe(upgradeSocket);
    });
    // Badan dari Node sudah tidak ber-chunk: ditulis ulang dengan panjangnya.
    isAscending.on("response", (r) => {
      const part = [];
      r.on("data", (b) => part.push(b));
      r.on("end", () => {
        const content = Buffer.concat(part);
        socket.end(Buffer.concat([Buffer.from(responseHead(r, [`Content-Length: ${content.length}`, "Connection: close"],
          ["transfer-encoding", "content-length", "connection", "keep-alive"])), content]));
      });
    });
    isAscending.on("error", (e) => {
      console.log(`${new Date().toISOString()} 502 ${req.method} ${req.url} → backend (WebSocket): ${e.code || e.message}`);
      socket.end("HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\nContent-Length: 0\r\n\r\n");
    });
    isAscending.end();
  });
  // Unggahan paket bisa lama; tidak ada batas waktu permintaan.
  server.requestTimeout = 0;
  server.headersTimeout = 60_000;
  server.keepAliveTimeout = 65_000;
  server.on("tlsClientError", () => {});
  server.listen(Number(h.HTTPS_PORT || 8443), () => {
    console.log(`${new Date().toISOString()} gerbang HTTPS di port ${h.HTTPS_PORT} → backend 127.0.0.1:${backendPort}, dasbor 127.0.0.1:${dashboardPort}`);
  });
}

// ---------------------------------------------------------------- periksa

function pick(url, tlsOptions) {
  return new Promise((isDone) => {
    const req = (tlsOptions ? https : http).get(url, { timeout: 5000, ...tlsOptions }, (res) => {
      let content = "";
      res.on("data", (b) => (content += b));
      res.on("end", () => isDone({ status: res.statusCode, isi: content }));
    });
    req.on("timeout", () => req.destroy(new Error("waktu habis")));
    req.on("error", (e) => isDone({ status: 0, isi: e.code || e.message || "tidak terhubung" }));
  });
}

async function check({ tunggu: delay = 0 } = {}) {
  const be = readEnv(BACKEND_ENV);
  const da = readEnv(DASHBOARD_ENV);
  const backendUrl = `http://127.0.0.1:${be.SERVER_PORT || "8080"}/actuator/health`;
  const dashboardUrl = `http://127.0.0.1:${da.PORT || "3000"}/login`;
  const h = hasHttps() ? readEnv(HTTPS_ENV) : null;
  // Lewat gerbang di 127.0.0.1 dengan nama sertifikatnya. Hanya memeriksa
  // bahwa gerbang meneruskan; kepercayaan pada sertifikat diperiksa di PC
  // pengguna (Node tidak membaca penyimpanan sertifikat Windows).
  const gatewayName = h && (h.HTTPS_NAMA || "").split(",")[0];
  const gatewayUrl = h && `https://127.0.0.1:${h.HTTPS_PORT || "8443"}/api/health`;
  // SNI tidak boleh berupa IP; untuk sertifikat ber-IP nama server tidak dikirim.
  const gatewayTls = h && { rejectUnauthorized: false, ...(gatewayName && !net.isIP(gatewayName) ? { servername: gatewayName } : {}) };
  const until = Date.now() + delay * 1000;
  let a, b, c;
  const allHealthy = () => a.status === 200 && a.isi.includes('"UP"') && b.status === 200 && (!h || c.status === 200);
  for (;;) {
    a = await pick(backendUrl);
    b = await pick(dashboardUrl);
    c = h ? await pick(gatewayUrl, gatewayTls) : null;
    if (allHealthy() || Date.now() > until) break;
    await new Promise((r) => setTimeout(r, 5000));
  }
  info(`  backend  ${a.status === 200 && a.isi.includes('"UP"') ? "UP" : "TIDAK SIAP (" + (a.status || a.isi) + ")"}  ${backendUrl}`
    + `  ${isRunning("backend") ? "" : "[penjaga tidak berjalan]"}`);
  info(`  dasbor   ${b.status === 200 ? "OK" : "TIDAK SIAP (" + (b.status || b.isi) + ")"}  ${dashboardUrl}`
    + `  ${isRunning("dasbor") ? "" : "[penjaga tidak berjalan]"}`);
  if (h) {
    info(`  gerbang  ${c.status === 200 ? "OK" : "TIDAK SIAP (" + (c.status || c.isi) + ")"}  ${urlHttps(gatewayName, h.HTTPS_PORT || "8443")}`
      + `  ${isRunning("gerbang") ? "" : "[penjaga tidak berjalan]"}`);
    // Sertifikat yang SEDANG disajikan — bukan berkas yang kebetulan ada di
    // disk — supaya bisa dicocokkan dengan sidik jari yang dilihat robot.
    try {
      const { cert, rantai: chain } = await readCertificateFrom(Number(h.HTTPS_PORT || 8443), gatewayName);
      const rest = Math.floor((new Date(cert.validTo) - Date.now()) / 86_400_000);
      info(`  sertifikat SHA-256 ${cert.fingerprint256}`);
      info(`             untuk ${[...certificateAddresses(cert).dns, ...certificateAddresses(cert).ip].join(", ") || "-"}; `
        + `penerbit ${commonName(cert.issuer)}; rantai ${chain.length}; berlaku sampai ${cert.validTo}`
        + (rest < 30 ? `  ← HABIS DALAM ${rest} HARI` : ""));
    } catch (e) {
      info("  sertifikat tidak terbaca: " + (e.code || e.message));
    }
  }
  const isHealthy = allHealthy();
  if (!isHealthy) info("  lihat log\\backend.log, log\\dasbor.log" + (h ? ", log\\gerbang.log" : ""));
  return isHealthy;
}

// ---------------------------------------------------------------- perintah

function options(args, name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

async function main() {
  const [commands, ...args] = process.argv.slice(2);
  switch (commands) {
    case "pasang": {
      requireAdmin();
      info("\n[1/5] Prasyarat");
      checkPrerequisites();
      info("\n[2/5] Setelan");
      // Kunci dulu: berkas setelan yang dibuat sesudahnya langsung mewarisi
      // izin terbatas, dan berkas dari pemasangan yang gagal terbaca lagi.
      lockDataFolder();
      prepareEnv();
      info("\n[3/5] Basis data");
      createDatabase(options(args, "--superuser") || "postgres");
      if (options(args, "--dump")) restore(options(args, "--dump"));
      info("\n[4/5] Firewall dan Task Scheduler");
      firewall();
      registerTasks();
      info("\n[5/5] Menyalakan (menyala pertama, Flyway membuat tabel — bisa 1–2 menit)");
      stopProcess();
      start();
      const isHealthy = await check({ tunggu: 300 });
      if (!isHealthy) process.exit(1);
      const be = readEnv(BACKEND_ENV);
      const dashboard = be.CORS_ORIGINS.split(",")[0].trim();
      info("\nSelesai. Dasbor: " + dashboard + "  ·  API untuk robot/Studio/Open Assistant: "
        + (hasHttps() ? dashboard : "http://" + os.hostname().toLowerCase() + ":" + (be.SERVER_PORT || "8080")));
      return;
    }
    case "setelan":
      prepareEnv();
      return;
    case "mulai":
      start();
      await check({ tunggu: 300 });
      return;
    case "hentikan":
      stopProcess();
      return;
    case "periksa":
      process.exit((await check()) ? 0 : 1);
      return;
    case "pulihkan":
      restore(args[0]);
      return;
    case "https":
      await installHttps(args);
      return;
    case "jalan":
      run(args[0]);
      return;
    case "gerbang-proses":
      gatewayProcess();
      return;
    default:
      info("Pemakaian: oo pasang [--dump <berkas.dump>] [--superuser <nama>] | setelan | mulai | hentikan | periksa"
        + " | pulihkan <berkas.dump> | https <berkas.pfx> [--port 8443] [--nama <host>] | https --lepas"
        + " | jalan backend|dasbor|gerbang");
      process.exit(commands ? 1 : 0);
  }
}

main().catch((e) => failed(e.stack || String(e)));
