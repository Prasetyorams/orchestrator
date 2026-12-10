// Membangkitkan favicon.ico dan apple-icon.png untuk frontend OpenOrchestrator.
//
//   node tools/generate-icons.mjs
//
// Bentuknya SAMA dengan frontend/app/icon.svg (dan components/layout/Logo.tsx) —
// monogram O: ubin navy, cincin putih, dan tiga simpul robot oranye di
// cincinnya — dan digambar ulang di sini sebagai piksel, bukan diambil dari
// SVG-nya: tidak ada pengubah SVG ke PNG di Node tanpa memasang paket. Kalau
// bentuk di icon.svg berubah, ubah juga konstanta di bawah ini.
//
// Satu keluarga dengan ikon Open Studio (S) dan Open Assistant (A) di repo
// Studio (Custom.Shared/Resources/Brand.xaml): ubin, tebal garis, dan ukuran
// simpulnya sama.
//
// Kenapa masih perlu .ico dan .png padahal sudah ada .svg:
//   - peramban tetap meminta /favicon.ico sendiri (dan mencatat 404 kalau
//     tidak ada), dan sebagian tidak memakai favicon SVG;
//   - iOS memakai apple-icon.png saat halaman disematkan ke layar utama.
//
// Tanpa ketergantungan apa pun: PNG ditulis dengan zlib bawaan Node, dan ICO
// cukup membungkus PNG-PNG itu (didukung sejak Windows Vista).

import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const APP = join(dirname(fileURLToPath(import.meta.url)), "..", "frontend", "app");

// ---------------------------------------------------------------------
// Bentuk — koordinat viewBox 120 x 120 berkas aslinya, persis icon.svg
// ---------------------------------------------------------------------

/** Yang digambar: ubin latar 8..112. Tepi transparan di luarnya dipangkas, seperti viewBox icon.svg. */
const VIEW_SIZE = { dari: 8, lebar: 104 };

const BACKGROUND = { x: 8, y: 8, lebar: 104, tinggi: 104, sudut: 26 };
const NAVY = [0x0f, 0x17, 0x2a];

/** Cincin huruf O: garis putih setebal 9 di lingkaran berjari-jari 28. */
const RING = { cx: 60, cy: 60, r: 28, tebal: 9 };

/** Tiga simpul robot di cincin: atas, kanan bawah, kiri bawah (120° terpisah). */
const NODE_RADIUS = 9;
const NODES = [[60, 32], [84.25, 74], [35.75, 74]];

const WHITE = [255, 255, 255];
const ORANGE = [0xea, 0x43, 0x17];

// ---------------------------------------------------------------------
// Uji titik
// ---------------------------------------------------------------------

/** Titik (x, y) di dalam kotak bersudut bulat [x, y, lebar, tinggi, sudut]? */
function insideBox(x, y, kx, ky, width, height, angle) {
  if (x < kx || y < ky || x > kx + width || y > ky + height) return false;

  // Hanya keempat sudut yang perlu diperiksa sebagai lingkaran.
  const cx = Math.min(Math.max(x, kx + angle), kx + width - angle);
  const cy = Math.min(Math.max(y, ky + angle), ky + height - angle);

  return (x - cx) ** 2 + (y - cy) ** 2 <= angle ** 2;
}

/**
 * Warna satu cuplikan, atau null kalau di luar latar. Lapisannya berurutan
 * sama dengan icon.svg: ubin, cincin, simpul.
 */
function sampleColor(x, y, backgroundRadius) {
  if (!insideBox(x, y, BACKGROUND.x, BACKGROUND.y, BACKGROUND.lebar, BACKGROUND.tinggi, backgroundRadius)) return null;

  let color = NAVY;

  if (Math.abs(Math.hypot(x - RING.cx, y - RING.cy) - RING.r) <= RING.tebal / 2) color = WHITE;
  if (NODES.some(([sx, sy]) => Math.hypot(x - sx, y - sy) <= NODE_RADIUS)) color = ORANGE;

  return color;
}

/**
 * Gambar ikon selebar `size` piksel, RGBA.
 *
 * Tiap piksel dicuplik 8 x 8 kali lalu dirata-rata, supaya tepi lingkaran,
 * garis, dan sudut yang bulat halus — bukan bergerigi — di ukuran 16 dan 32
 * piksel.
 */
function image(size, { sudut: angle = BACKGROUND.sudut } = {}) {
  const sample = 8;
  const pixels = Buffer.alloc(size * size * 4);

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;

      for (let sy = 0; sy < sample; sy++) {
        for (let sx = 0; sx < sample; sx++) {
          const x = VIEW_SIZE.dari + ((px + (sx + 0.5) / sample) / size) * VIEW_SIZE.lebar;
          const y = VIEW_SIZE.dari + ((py + (sy + 0.5) / sample) / size) * VIEW_SIZE.lebar;

          const color = sampleColor(x, y, angle);
          if (!color) continue;

          r += color[0]; g += color[1]; b += color[2]; a += 1;
        }
      }

      const i = (py * size + px) * 4;
      const n = sample * sample;

      // Warnanya rata-rata dari cuplikan yang KENA saja; yang tidak kena
      // hanya mengurangi alfa. Merata-ratakan dengan hitam akan menggelapkan
      // tepi ikon di atas tab yang terang.
      pixels[i] = a ? Math.round(r / a) : 0;
      pixels[i + 1] = a ? Math.round(g / a) : 0;
      pixels[i + 2] = a ? Math.round(b / a) : 0;
      pixels[i + 3] = Math.round((a / n) * 255);
    }
  }

  return pixels;
}

// ---------------------------------------------------------------------
// PNG
// ---------------------------------------------------------------------

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function fragments(kind, content) {
  const literalLength = Buffer.alloc(4);
  literalLength.writeUInt32BE(content.length);

  const contentType = Buffer.concat([Buffer.from(kind, "ascii"), content]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(contentType));

  return Buffer.concat([literalLength, contentType, crc]);
}

function png(size, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit per kanal
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  // Setiap baris diawali bita penyaring 0 (tanpa penyaring).
  const row = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    pixels.copy(row, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    fragments("IHDR", ihdr),
    fragments("IDAT", deflateSync(row, { level: 9 })),
    fragments("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------
// ICO: kepala, satu entri per ukuran, lalu PNG-nya berurutan.
// ---------------------------------------------------------------------

function ico(sizeList) {
  const renderPng = sizeList.map((u) => png(u, image(u)));

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // cadangan
  header.writeUInt16LE(1, 2); // 1 = ikon
  header.writeUInt16LE(sizeList.length, 4);

  let placement = 6 + 16 * sizeList.length;

  const entries = sizeList.map((u, i) => {
    const e = Buffer.alloc(16);
    e[0] = u >= 256 ? 0 : u;
    e[1] = u >= 256 ? 0 : u;
    e[2] = 0; // tanpa palet
    e[3] = 0;
    e.writeUInt16LE(1, 4); // bidang warna
    e.writeUInt16LE(32, 6); // bit per piksel
    e.writeUInt32LE(renderPng[i].length, 8);
    e.writeUInt32LE(placement, 12);
    placement += renderPng[i].length;
    return e;
  });

  return Buffer.concat([header, ...entries, ...renderPng]);
}

writeFileSync(join(APP, "favicon.ico"), ico([16, 32, 48]));

// iOS memberi sudut bulatnya sendiri; ikon yang sudah bulat akan tampak
// bersudut dua lapis. Jadi latarnya penuh sampai ke tepi.
writeFileSync(join(APP, "apple-icon.png"), png(180, image(180, { sudut: 0 })));

console.log("favicon.ico dan apple-icon.png ditulis ke", APP);
