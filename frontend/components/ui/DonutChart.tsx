"use client";

import { type ComponentType, useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Grafik donat: bagian dari keseluruhan, sekilas.
 *
 * Dipakai hanya untuk paling banyak enam irisan, dan SELALU bersama
 * keterangan berangka di bawahnya — keterangan itu adalah tampilan tabelnya:
 * setiap nilai terbaca tanpa harus mengarahkan tetikus, dan warna tidak pernah
 * menjadi satu-satunya penanda.
 *
 * Tanpa pustaka grafik: satu cincin dan beberapa garis penunjuk muat dalam
 * SVG biasa, dan pustaka bagan menambah ratusan kilobita ke setiap pemuatan
 * halaman.
 */

export type Slice = {
  itemKey: string;
  /** Sudah diterjemahkan. */
  label: string;
  value: number;
  color: string;
  icon?: ComponentType<{ className?: string }>;
};

const W = 520;
const H = 280;
const CX = W / 2;
const CY = H / 2;
const OUTER_RADIUS = 94;
const INNER_RADIUS = 64;
const COMPACT_WIDTH = 420;

/** Irisan sekecil apa pun tetap terlihat: minimal dua derajat. */
const MIN_ANGLE = (2 * Math.PI) / 180;

// Celah antar-irisan digambar dengan warna PERMUKAAN kartu (stroke-card),
// lintasan cincin kosong dengan slate-100, dan garis penunjuk dengan
// slate-300 — semuanya kelas tema, jadi ikut berganti di tema gelap.

type Arc = Slice & { a0: number; a1: number; middle: number; percent: number };

function pointAt(r: number, a: number) {
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)] as const;
}

function createArcPath(a0: number, a1: number) {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = pointAt(OUTER_RADIUS, a0);
  const [x1, y1] = pointAt(OUTER_RADIUS, a1);
  const [x2, y2] = pointAt(INNER_RADIUS, a1);
  const [x3, y3] = pointAt(INNER_RADIUS, a0);

  return `M${x0},${y0} A${OUTER_RADIUS},${OUTER_RADIUS} 0 ${large} 1 ${x1},${y1} L${x2},${y2} A${INNER_RADIUS},${INNER_RADIUS} 0 ${large} 0 ${x3},${y3} Z`;
}

/** Cincin utuh: satu irisan yang memenuhi seluruh lingkaran. */
const RING_PATH = `M${CX + OUTER_RADIUS},${CY} A${OUTER_RADIUS},${OUTER_RADIUS} 0 1 1 ${CX - OUTER_RADIUS},${CY} A${OUTER_RADIUS},${OUTER_RADIUS} 0 1 1 ${CX + OUTER_RADIUS},${CY} Z
M${CX + INNER_RADIUS},${CY} A${INNER_RADIUS},${INNER_RADIUS} 0 1 0 ${CX - INNER_RADIUS},${CY} A${INNER_RADIUS},${INNER_RADIUS} 0 1 0 ${CX + INNER_RADIUS},${CY} Z`;

function computeArcs(slices: Slice[]): Arc[] {
  const existing = slices.filter((x) => x.value > 0);
  const total = existing.reduce((s, x) => s + x.value, 0);
  if (total === 0) return [];

  // Sudut mentah, lalu yang terlalu kecil dinaikkan ke MIN_ANGLE dan sisanya
  // dikecilkan sebanding supaya jumlahnya tetap satu lingkaran.
  const raw = existing.map((x) => (x.value / total) * 2 * Math.PI);
  const small = raw.filter((s) => s < MIN_ANGLE).length;
  const largeRemainder = raw.filter((s) => s >= MIN_ANGLE).reduce((s, x) => s + x, 0);
  const scale = small && largeRemainder ? (2 * Math.PI - small * MIN_ANGLE) / largeRemainder : 1;

  let a = -Math.PI / 2;

  return existing.map((x, i) => {
    const sweep = raw[i] < MIN_ANGLE ? MIN_ANGLE : raw[i] * scale;
    const arcs = { ...x, a0: a, a1: a + sweep, middle: a + sweep / 2, percent: (x.value / total) * 100 };
    a += sweep;
    return arcs;
  });
}

/**
 * Posisi label penunjuk. Label di satu sisi yang terlalu berdekatan didorong
 * menjauh, lalu yang terdorong keluar bidang ditarik kembali — label yang
 * saling menimpa lebih buruk daripada garis penunjuk yang sedikit menekuk.
 */
function layoutLabels(arcs: Arc[]) {
  const GAP = 36;
  const TOP = 18;
  const BOTTOM = H - 22;

  const result = new Map<string, { y: number; isRight: boolean }>();

  for (const isRight of [true, false]) {
    const side = arcs
      .filter((b) => Math.cos(b.middle) >= 0 === isRight)
      .map((b) => ({ itemKey: b.itemKey, y: pointAt(OUTER_RADIUS + 16, b.middle)[1] }))
      .sort((p, q) => p.y - q.y);

    for (let i = 0; i < side.length; i++) {
      side[i].y = Math.max(side[i].y, TOP, i > 0 ? side[i - 1].y + GAP : TOP);
    }

    for (let i = side.length - 1; i >= 0; i--) {
      side[i].y = Math.min(side[i].y, BOTTOM, i < side.length - 1 ? side[i + 1].y - GAP : BOTTOM);
    }

    for (const s of side) result.set(s.itemKey, { y: s.y, isRight });
  }

  return result;
}

const rounded = (n: number) => (n >= 10 || Number.isInteger(n) ? Math.round(n) : Math.round(n * 10) / 10);

export function DonutChart({
  slices,
  middle,
  centerCaption,
  title,
  empty,
  format = (n) => n.toLocaleString(),
}: {
  slices: Slice[];
  /** Angka besar di tengah cincin. */
  middle: string | number;
  centerCaption: string;
  /** Nama grafiknya, untuk pembaca layar. */
  title: string;
  /** Kalimat di bawah cincin saat semua nilainya nol. */
  empty?: string;
  format?: (n: number) => string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(W);
  const [active, setActive] = useState<string | null>(null);

  // Di kartu sempit, label penunjuk mengecil sampai tidak terbaca; yang
  // digambar tinggal cincinnya, dan keterangan di bawah membawa angkanya.
  useEffect(() => {
    const el = container.current;
    if (!el) return;

    const observer = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    observer.observe(el);

    return () => observer.disconnect();
  }, []);

  const isCompact = width < COMPACT_WIDTH;
  const arcs = computeArcs(slices);
  const label = isCompact ? new Map() : layoutLabels(arcs);
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  const selected = arcs.find((b) => b.itemKey === active);

  // Kotak pandang ringkas memotong bidangnya ke cincin saja.
  const box = isCompact ? `${CX - OUTER_RADIUS - 8} ${CY - OUTER_RADIUS - 8} ${2 * OUTER_RADIUS + 16} ${2 * OUTER_RADIUS + 16}` : `0 0 ${W} ${H}`;
  const scale = width / (isCompact ? 2 * OUTER_RADIUS + 16 : W);

  function getTooltipPosition(b: Arc) {
    const [x, y] = pointAt(OUTER_RADIUS + 6, b.middle);
    const originX = isCompact ? CX - OUTER_RADIUS - 8 : 0;
    const originY = isCompact ? CY - OUTER_RADIUS - 8 : 0;
    return { left: (x - originX) * scale, top: (y - originY) * scale };
  }

  return (
    <div>
      <div ref={container} className={cn("relative mx-auto", isCompact ? "max-w-[260px]" : "max-w-[560px]")}>
        <svg viewBox={box} className="block h-auto w-full" role="img" aria-label={title}>
          {arcs.length === 0 ? <path d={RING_PATH} className="fill-slate-100" fillRule="evenodd" /> : null}

          {arcs.length === 1 ? (
            <path
              d={RING_PATH}
              fillRule="evenodd"
              fill={arcs[0].color}
              strokeWidth={2}
              tabIndex={0}
              aria-label={`${arcs[0].label}: ${format(arcs[0].value)} (100%)`}
              onMouseEnter={() => setActive(arcs[0].itemKey)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(arcs[0].itemKey)}
              onBlur={() => setActive(null)}
              className="stroke-card outline-none"
            />
          ) : (
            arcs.map((b) => {
              const offset = active === b.itemKey ? 5 : 0;

              return (
                <path
                  key={b.itemKey}
                  d={createArcPath(b.a0, b.a1)}
                  fill={b.color}
                  // Celah dua piksel berwarna permukaan memisahkan irisan
                  // yang bersebelahan — bukan garis tepi berwarna.
                  strokeWidth={2}
                  strokeLinejoin="round"
                  tabIndex={0}
                  aria-label={`${b.label}: ${format(b.value)} (${rounded(b.percent)}%)`}
                  onMouseEnter={() => setActive(b.itemKey)}
                  onMouseLeave={() => setActive(null)}
                  onFocus={() => setActive(b.itemKey)}
                  onBlur={() => setActive(null)}
                  transform={`translate(${Math.cos(b.middle) * offset},${Math.sin(b.middle) * offset})`}
                  opacity={active && active !== b.itemKey ? 0.4 : 1}
                  className="cursor-pointer stroke-card outline-none transition-[opacity,transform] duration-150"
                />
              );
            })
          )}

          {/* Angka di tengah: jumlah seluruhnya, atau irisan yang ditunjuk. */}
          <text
            x={CX}
            y={CY + 4}
            textAnchor="middle"
            className="fill-ink"
            style={{ fontSize: 32, fontWeight: 600 }}
          >
            {selected ? format(selected.value) : middle}
          </text>
          <text x={CX} y={CY + 26} textAnchor="middle" className="fill-muted" style={{ fontSize: 13 }}>
            {selected ? selected.label : centerCaption}
          </text>

          {arcs.map((b) => {
            const position = label.get(b.itemKey);
            if (!position) return null;

            const [x1, y1] = pointAt(OUTER_RADIUS + 3, b.middle);
            const [x2] = pointAt(OUTER_RADIUS + 16, b.middle);
            const endX = position.isRight ? CX + OUTER_RADIUS + 40 : CX - OUTER_RADIUS - 40;
            const textX = position.isRight ? endX + 6 : endX - 6;
            const anchor = position.isRight ? "start" : "end";
            const isDimmed = active && active !== b.itemKey;

            return (
              <g key={b.itemKey} opacity={isDimmed ? 0.4 : 1} className="transition-opacity duration-150" aria-hidden="true">
                <polyline
                  points={`${x1},${y1} ${x2},${position.y} ${endX},${position.y}`}
                  fill="none"
                  className="stroke-slate-300 dark:stroke-slate-400"
                  strokeWidth={1}
                />
                <text x={textX} y={position.y - 3} textAnchor={anchor} className="fill-ink" style={{ fontSize: 13 }}>
                  {b.label}
                </text>
                <text
                  x={textX}
                  y={position.y + 14}
                  textAnchor={anchor}
                  className="fill-muted"
                  style={{ fontSize: 13, fontWeight: 600 }}
                >
                  {format(b.value)}
                </text>
              </g>
            );
          })}
        </svg>

        {selected ? (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-[calc(100%+8px)] whitespace-nowrap rounded-md border border-line bg-card px-3 py-2 text-xs shadow-lg"
            style={getTooltipPosition(selected)}
          >
            <p className="flex items-center gap-1.5 font-medium text-ink">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: selected.color }} />
              {selected.label}
            </p>
            <p className="mt-0.5 tabular-nums text-muted">
              {format(selected.value)} · {rounded(selected.percent)}%
            </p>
          </div>
        ) : null}
      </div>

      {total === 0 && empty ? <p className="-mt-1 text-center text-xs text-muted">{empty}</p> : null}

      {/* Keterangan berangka: identitas setiap warna, dan tampilan tabelnya. */}
      <ul className="mt-3 grid gap-x-5 gap-y-1 sm:grid-cols-2">
        {slices.map((x) => {
          const Icon = x.icon;
          const percent = total > 0 ? (x.value / total) * 100 : 0;

          return (
            <li
              key={x.itemKey}
              onMouseEnter={() => x.value > 0 && setActive(x.itemKey)}
              onMouseLeave={() => setActive(null)}
              className={cn(
                "flex items-center gap-2 rounded px-1.5 py-1 text-sm",
                active === x.itemKey && "bg-slate-50",
                x.value === 0 && "text-muted",
              )}
            >
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: x.color }} aria-hidden="true" />
              {Icon ? <Icon className="h-3.5 w-3.5 shrink-0 text-muted" /> : null}
              <span className={cn("min-w-0 flex-1 truncate", x.value > 0 && "text-ink")} title={x.label}>
                {x.label}
              </span>
              <span className={cn("tabular-nums", x.value > 0 && "font-medium text-ink")}>{format(x.value)}</span>
              <span className="w-10 text-right text-xs tabular-nums text-muted">{rounded(percent)}%</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
