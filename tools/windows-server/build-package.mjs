// Menyusun paket OpenOrchestrator untuk server Windows tanpa internet dan tanpa
// Docker. Dijalankan di laptop yang punya internet dan toolchain-nya (JDK 25,
// Maven, Node 22); hasilnya satu folder yang tinggal disalin ke server.
//
//   node tools/windows-server/build-package.mjs [--tujuan <folder>] [--tanpa-build] [--uji]
//
//   --tujuan       bawaan: dist\OpenOrchestrator di repo ini
//   --tanpa-build  pakai jar dan .next yang sudah ada
//   --uji          jalankan uji backend saat membangun (bawaan dilewati)
//
// Yang TIDAK ikut: installer Java/Node/PostgreSQL (unduh sendiri, lihat
// PASANG-WINDOWS-SERVER.md), signing.key, dan .env — rahasia dibuat di server.

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "..", "..");
const args = process.argv.slice(2);
const options = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const DESTINATION = path.resolve(options("--tujuan") || path.join(REPO, "dist", "OpenOrchestrator"));

function failed(message) {
  console.error("\nGAGAL: " + message);
  process.exit(1);
}

function runProcess(commands, argument, cwd, env = {}) {
  console.log(`\n> ${commands} ${argument.join(" ")}   (${path.relative(REPO, cwd) || "."})`);
  // shell: mvn dan npm adalah berkas .cmd, yang sejak Node 20.12 tidak boleh
  // dijalankan spawn tanpa shell.
  const r = spawnSync(commands, argument, { cwd, stdio: "inherit", shell: true, env: { ...process.env, ...env } });
  if (r.status !== 0) failed(`${commands} ${argument.join(" ")} gagal (kode ${r.status}).`);
}

function copy(from, to) {
  if (!fs.existsSync(from)) failed("Tidak ada: " + from);
  fs.cpSync(from, to, { recursive: true, dereference: true });
}

// .cmd dengan akhir baris LF saja kadang salah membaca label goto.
function copyWithCrlf(from, to) {
  fs.writeFileSync(to, fs.readFileSync(from, "utf8").replace(/\r?\n/g, "\r\n"));
}

// ------------------------------------------------------------------ bangun

if (!args.includes("--tanpa-build")) {
  const backend = path.join(REPO, "backend");
  runProcess("mvn", ["-q", "package", ...(args.includes("--uji") ? [] : ["-DskipTests"])], backend);

  const frontend = path.join(REPO, "frontend");
  if (!fs.existsSync(path.join(frontend, "node_modules"))) runProcess("npm", ["ci", "--no-audit", "--no-fund"], frontend);
  // Kosong = dasbor memanggil API lewat alamatnya sendiri (/api), diteruskan
  // ke API_INTERNAL_URL saat berjalan; paket yang sama berlaku di server mana
  // pun. Dikosongkan terang-terangan supaya nilai di lingkungan laptop tidak
  // ikut tertanam.
  runProcess("npm", ["run", "build"], frontend, { NEXT_PUBLIC_API_URL: "" });
}

// ------------------------------------------------------------------ susun

const target = path.join(REPO, "backend", "target");
const jar = fs.existsSync(target) && fs.readdirSync(target).find((f) => /^openorchestrator-.*\.jar$/.test(f));
if (!jar) failed("Jar backend tidak ada di backend\\target. Jalankan tanpa --tanpa-build.");

const next = path.join(REPO, "frontend", ".next");
let standalone = path.join(next, "standalone");
// Next menaruh server.js di subfolder kalau menganggap akar proyeknya di atas
// frontend\ (mis. ada package-lock.json lain di atasnya).
if (!fs.existsSync(path.join(standalone, "server.js")) && fs.existsSync(path.join(standalone, "frontend", "server.js"))) {
  standalone = path.join(standalone, "frontend");
}
if (!fs.existsSync(path.join(standalone, "server.js"))) failed("frontend\\.next\\standalone\\server.js tidak ada. Bangun ulang dasbor.");

// Hanya folder program yang dikosongkan; data\, log\, dan runtime\ (kalau
// tujuan ini kebetulan sudah berisi) dibiarkan.
for (const d of ["backend", "dasbor"]) fs.rmSync(path.join(DESTINATION, d), { recursive: true, force: true });
fs.mkdirSync(path.join(DESTINATION, "backend"), { recursive: true });

console.log("\nMenyusun " + DESTINATION);
fs.copyFileSync(path.join(target, jar), path.join(DESTINATION, "backend", jar));
copy(standalone, path.join(DESTINATION, "dasbor"));
// Dua yang tidak ikut ke standalone dan harus disalin sendiri — tanpa ini
// dasbor tampil tanpa CSS dan JavaScript.
copy(path.join(next, "static"), path.join(DESTINATION, "dasbor", ".next", "static"));
copy(path.join(REPO, "frontend", "public"), path.join(DESTINATION, "dasbor", "public"));

fs.copyFileSync(path.join(HERE, "oo.cjs"), path.join(DESTINATION, "oo.cjs"));
copyWithCrlf(path.join(HERE, "oo.cmd"), path.join(DESTINATION, "oo.cmd"));
fs.copyFileSync(path.join(REPO, "PASANG-WINDOWS-SERVER.md"), path.join(DESTINATION, "PASANG-WINDOWS-SERVER.md"));
fs.mkdirSync(path.join(DESTINATION, "runtime"), { recursive: true });

// Bukan rahasia pun jangan ikut terbawa dari laptop: setelan dibuat di server.
for (const p of ["dasbor/.env", "dasbor/.env.local"]) fs.rmSync(path.join(DESTINATION, p), { force: true });

function size(p) {
  const s = fs.statSync(p);
  if (!s.isDirectory()) return s.size;
  return fs.readdirSync(p).reduce((n, f) => n + size(path.join(p, f)), 0);
}

console.log(`
Selesai: ${DESTINATION}  (${(size(DESTINATION) / 1024 / 1024).toFixed(0)} MB)
  backend\\${jar}
  dasbor\\server.js (+ .next\\static, public)
  oo.cmd, oo.cjs, PASANG-WINDOWS-SERVER.md

Salin folder ini ke server (mis. C:\\OpenOrchestrator), lalu ikuti PASANG-WINDOWS-SERVER.md.
Kalau membawa data dari laptop: salin juga signing.key ke data\\ di server — lewat
jalur aman, bukan chat atau email.`);
