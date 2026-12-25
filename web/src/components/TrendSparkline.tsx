"use client";

import { useState } from "react";

interface Point {
  id: string;
  probability: number;
  created_at: string;
}

export function TrendSparkline({ items }: { items: Point[] }) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  // Oldest -> newest left to right
  const ordered = [...items].reverse();
  if (ordered.length < 2) {
    return null;
  }

  const width = 640;
  const height = 148;
  const padX = 28;
  const padY = 20;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const coords = ordered.map((item, i) => ({
    ...item,
    x: padX + (i / Math.max(ordered.length - 1, 1)) * plotW,
    y: padY + (1 - Math.min(Math.max(item.probability, 0), 1)) * plotH,
  }));

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const active = hoverIdx !== null ? coords[hoverIdx] : coords[coords.length - 1];

  return (
    <div className="studio-card animate-fade-up p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[#101410]">
            Screening Probability Trend
          </h2>
          <p className="text-[11px] text-[#5E5E61]">
            Chronological view across your {ordered.length} most recent saved screenings.
          </p>
        </div>
        <span className="rounded-full bg-[#DAE7C7] px-3 py-1 text-xs font-semibold text-[#08482D]">
          {new Date(active.created_at).toLocaleDateString()} · {(active.probability * 100).toFixed(1)}%
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="mt-3 h-36 w-full">
        {[0, 0.5, 1].map((v) => {
          const y = padY + (1 - v) * plotH;
          return (
            <g key={v}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="rgba(8, 72, 45, 0.12)"
                strokeDasharray={v === 0.5 ? "4 4" : undefined}
              />
              <text x={4} y={y + 3} fontSize="9" fill="#5E5E61">
                {Math.round(v * 100)}%
              </text>
            </g>
          );
        })}
        <polyline
          fill="none"
          stroke="#08482D"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
          className="animate-draw-line"
        />
        {coords.map((c, i) => (
          <circle
            key={c.id}
            cx={c.x}
            cy={c.y}
            r={hoverIdx === i ? 6 : 4}
            fill={hoverIdx === i ? "#be123c" : "#08482D"}
            stroke="#FFFFFF"
            strokeWidth="1.5"
            className="cursor-pointer transition-all"
            onMouseEnter={() => setHoverIdx(i)}
            onMouseLeave={() => setHoverIdx(null)}
          />
        ))}
      </svg>
    </div>
  );
}
