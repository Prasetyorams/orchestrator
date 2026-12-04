"use client";

import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";

/**
 * Grafik garis: perubahan dari waktu ke waktu, satu sumbu, beberapa deret.
 *
 * Setiap deret punya pola garisnya sendiri di samping warnanya: hijau dan merah
 * hampir sama bagi pembaca buta warna. Menunjuk grafiknya — atau panah kiri dan
 * kanan sesudah difokus — menampilkan angka semua deret di satu titik.
 */

export type Series = {
  itemKey: string;
  /** Sudah diterjemahkan. */
  label: string;
  color: string;
  /** Pola garis SVG, mis. "6 4"; tanpa ini garisnya utuh. */
  dash?: string;
};

export type Point = { label: string; values: Record<string, number> };

const HEIGHT = 220;
const MARGIN = { top: 12, right: 14, bottom: 26, left: 40 };
const LABEL_WIDTH = 92;
const TOOLTIP_WIDTH = 170;

/** Garis bantu di angka bulat: 1, 2, atau 5 kali pangkat sepuluh. */
function getTicks(max: number): number[] {
  const rough = Math.max(1, max / 4);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough) ?? 10 * power;
  const count = Math.max(1, Math.ceil(max / step));

  return Array.from({ length: count + 1 }, (_, i) => i * step);
}

export function LineChart({
  title,
  series,
  points,
  empty,
}: {
  /** Nama grafiknya, untuk pembaca layar. */
  title: string;
  series: Series[];
  points: Point[];
  /** Kalimat saat semua nilainya nol. */
  empty: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);

  useEffect(() => {
    const el = container.current;
    if (!el) return;

    const observer = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    observer.observe(el);

    return () => observer.disconnect();
  }, []);

  const max = Math.max(0, ...points.flatMap((p) => series.map((s) => p.values[s.itemKey] ?? 0)));
  const ticks = getTicks(max);
  const top = ticks[ticks.length - 1];
  const plotWidth = Math.max(0, width - MARGIN.left - MARGIN.right);
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom;
  const last = points.length - 1;

  const x = (i: number) => MARGIN.left + (last > 0 ? (i / last) * plotWidth : plotWidth / 2);
  const y = (value: number) => MARGIN.top + plotHeight * (1 - value / top);

  const labelEvery = Math.max(1, Math.ceil(points.length / Math.max(1, Math.floor(plotWidth / LABEL_WIDTH))));
  const selected = active === null ? null : points[active];

  function handlePointer(e: PointerEvent<SVGSVGElement>) {
    if (plotWidth === 0) return;
    const offset = e.clientX - e.currentTarget.getBoundingClientRect().left - MARGIN.left;
    setActive(Math.min(last, Math.max(0, Math.round((offset / plotWidth) * last))));
  }

  function handleKey(e: KeyboardEvent) {
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    setActive((i) => Math.min(last, Math.max(0, (i ?? last) + step)));
  }

  return (
    <div>
      <ul className="mb-2 flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink">
        {series.map((s) => (
          <li key={s.itemKey} className="flex items-center gap-2">
            <svg width="24" height="8" aria-hidden="true">
              <line x1="0" y1="4" x2="24" y2="4" stroke={s.color} strokeWidth="2" strokeDasharray={s.dash} />
            </svg>
            {s.label}
          </li>
        ))}
      </ul>

      <div ref={container} className="relative" style={{ height: HEIGHT }}>
        {max === 0 ? (
          <p className="flex h-full items-center justify-center text-sm text-muted">{empty}</p>
        ) : width > 0 ? (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            aria-label={title}
            tabIndex={0}
            onPointerMove={handlePointer}
            onPointerLeave={() => setActive(null)}
            onKeyDown={handleKey}
            onBlur={() => setActive(null)}
            className="block rounded outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(tick)} y2={y(tick)} className="stroke-line" />
                <text x={MARGIN.left - 8} y={y(tick) + 4} textAnchor="end" className="fill-muted text-[11px] tabular-nums">
                  {tick}
                </text>
              </g>
            ))}

            {points.map((p, i) =>
              i % labelEvery === 0 ? (
                <text
                  key={i}
                  x={x(i)}
                  y={HEIGHT - 8}
                  textAnchor={i === 0 ? "start" : i === last ? "end" : "middle"}
                  className="fill-muted text-[11px]"
                >
                  {p.label}
                </text>
              ) : null,
            )}

            {active !== null ? (
              <line x1={x(active)} x2={x(active)} y1={MARGIN.top} y2={HEIGHT - MARGIN.bottom} className="stroke-slate-300 dark:stroke-slate-400" />
            ) : null}

            {series.map((s) => (
              <polyline
                key={s.itemKey}
                points={points.map((p, i) => `${x(i)},${y(p.values[s.itemKey] ?? 0)}`).join(" ")}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeDasharray={s.dash}
              />
            ))}

            {selected
              ? series.map((s) => (
                  <circle key={s.itemKey} cx={x(active ?? 0)} cy={y(selected.values[s.itemKey] ?? 0)} r={4} fill={s.color} strokeWidth={2} className="stroke-card" />
                ))
              : null}
          </svg>
        ) : null}

        {selected && max > 0 ? (
          <div
            role="status"
            className="pointer-events-none absolute top-2 z-10 rounded-md border border-line bg-card px-3 py-2 text-xs shadow-lg"
            style={{
              width: TOOLTIP_WIDTH,
              left: x(active ?? 0) + 12 + TOOLTIP_WIDTH > width ? x(active ?? 0) - 12 - TOOLTIP_WIDTH : x(active ?? 0) + 12,
            }}
          >
            <p className="mb-1 font-medium text-ink">{selected.label}</p>
            {series.map((s) => (
              <p key={s.itemKey} className="flex items-center gap-1.5 text-muted">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} />
                <span className="flex-1 truncate">{s.label}</span>
                <span className="font-medium tabular-nums text-ink">{selected.values[s.itemKey] ?? 0}</span>
              </p>
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
