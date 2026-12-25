"use client";

import { useState } from "react";

export function EcgPlot({
  signals,
  gradcam,
  targetLabel,
  samplingRateHz = 100,
}: {
  signals: Record<string, number[]>;
  gradcam: number[];
  targetLabel: string;
  samplingRateHz?: number;
}) {
  const leadNames = Object.keys(signals);
  const [visibleLeads, setVisibleLeads] = useState<string[]>(leadNames);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const activeLeads = Object.entries(signals).filter(([name]) =>
    visibleLeads.includes(name)
  );
  const width = 760;
  const rowHeight = 114;
  const height = Math.max(activeLeads.length, 1) * rowHeight + 24;
  const sampleCount = activeLeads[0]?.[1]?.length ?? gradcam.length;
  const stepX = width / Math.max(sampleCount - 1, 1);

  function toggleLead(name: string) {
    setVisibleLeads((prev) => {
      if (prev.includes(name)) {
        return prev.length > 1 ? prev.filter((l) => l !== name) : prev;
      }
      return [...prev, name];
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[#5E5E61]">
          Shaded columns show normalized Grad-CAM focus for{" "}
          <span className="font-semibold text-[#08482D]">{targetLabel}</span>. Hover to inspect exact sample values.
        </p>
        <div className="flex flex-wrap gap-1.5">
          {leadNames.map((name) => {
            const active = visibleLeads.includes(name);
            return (
              <button
                key={name}
                type="button"
                onClick={() => toggleLead(name)}
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition ${
                  active
                    ? "bg-[#08482D] text-white"
                    : "border border-[#08482D]/20 bg-white text-[#5E5E61] hover:bg-[#DAE7C7]/40"
                }`}
              >
                {name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="relative overflow-x-auto rounded-xl border border-[#08482D]/15 bg-[#F5F8EF]/60 p-3">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full min-w-[540px]"
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const frac = (e.clientX - rect.left) / rect.width;
            const idx = Math.round(frac * (sampleCount - 1));
            setHoverIdx(Math.min(Math.max(idx, 0), sampleCount - 1));
          }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          {/* Subtle studio grid */}
          {Array.from({ length: 10 }).map((_, g) => (
            <line
              key={`vg-${g}`}
              x1={(width / 10) * g}
              y1={0}
              x2={(width / 10) * g}
              y2={height}
              stroke="rgba(8, 72, 45, 0.08)"
              strokeWidth={1}
            />
          ))}

          {activeLeads.map(([name, values], leadIdx) => {
            const top = leadIdx * rowHeight + 10;
            const min = Math.min(...values);
            const max = Math.max(...values);
            const span = max - min || 1;
            const path = values
              .map((v, i) => {
                const x = i * stepX;
                const y = top + rowHeight - 24 - ((v - min) / span) * (rowHeight - 40);
                return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
              })
              .join(" ");

            return (
              <g key={name}>
                {gradcam.map((cam, i) =>
                  cam > 0.1 ? (
                    <rect
                      key={`${name}-${i}`}
                      x={i * stepX}
                      y={top}
                      width={stepX + 0.6}
                      height={rowHeight - 16}
                      fill={`rgba(225, 29, 72, ${(cam * 0.34).toFixed(3)})`}
                    />
                  ) : null
                )}
                <text x={8} y={top + 14} fontSize={12} fontWeight={600} fill="#08482D">
                  {name}
                </text>
                <path d={path} fill="none" stroke="#101410" strokeWidth={1.6} />
              </g>
            );
          })}

          {hoverIdx !== null && (
            <line
              x1={hoverIdx * stepX}
              y1={0}
              x2={hoverIdx * stepX}
              y2={height}
              stroke="#08482D"
              strokeWidth={1.2}
              strokeDasharray="3 3"
            />
          )}
        </svg>

        {hoverIdx !== null && (
          <div className="mt-2 flex flex-wrap items-center gap-3 rounded-lg border border-[#08482D]/15 bg-white px-3 py-1.5 text-[11px] text-[#101410]">
            <span className="font-semibold text-[#08482D]">
              t = {((hoverIdx * 4) / samplingRateHz).toFixed(2)}s
            </span>
            <span>
              Grad-CAM: <strong>{((gradcam[hoverIdx] ?? 0) * 100).toFixed(0)}%</strong>
            </span>
            {activeLeads.map(([name, vals]) => (
              <span key={name} className="font-mono text-[#5E5E61]">
                {name}: {(vals[hoverIdx] ?? 0).toFixed(3)} mV
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
