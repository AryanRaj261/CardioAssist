"use client";

import { useState } from "react";

export function RocCurve({
  fpr,
  tpr,
  auc,
}: {
  fpr: number[];
  tpr: number[];
  auc: number;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const size = 290;
  const pad = 42;
  const plot = size - pad * 2;
  const toX = (v: number) => pad + v * plot;
  const toY = (v: number) => size - pad - v * plot;

  const polyline = fpr
    .map((x, i) => `${toX(x).toFixed(1)},${toY(tpr[i] ?? 0).toFixed(1)}`)
    .join(" ");

  const areaPath = `M ${toX(0)} ${toY(0)} ` +
    fpr.map((x, i) => `L ${toX(x).toFixed(1)} ${toY(tpr[i] ?? 0).toFixed(1)}`).join(" ") +
    ` L ${toX(1)} ${toY(0)} Z`;

  return (
    <div className="inline-block rounded-2xl border border-[#08482D]/15 bg-[#F5F8EF]/70 p-4">
      <svg viewBox={`0 0 ${size} ${size}`} className="h-64 w-64">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={pad} y1={toY(t)} x2={size - pad} y2={toY(t)} stroke="rgba(8,72,45,0.1)" />
            <line x1={toX(t)} y1={pad} x2={toX(t)} y2={size - pad} stroke="rgba(8,72,45,0.1)" />
          </g>
        ))}
        <path d={areaPath} fill="rgba(8, 72, 45, 0.12)" />
        <line x1={pad} y1={size - pad} x2={size - pad} y2={size - pad} stroke="#08482D" strokeOpacity="0.45" />
        <line x1={pad} y1={pad} x2={pad} y2={size - pad} stroke="#08482D" strokeOpacity="0.45" />
        <line
          x1={toX(0)}
          y1={toY(0)}
          x2={toX(1)}
          y2={toY(1)}
          stroke="#5E5E61"
          strokeDasharray="4 4"
        />
        <polyline
          fill="none"
          stroke="#08482D"
          strokeWidth={2.5}
          points={polyline}
          className="animate-draw-line"
        />
        {fpr.map((x, i) => (
          <circle
            key={i}
            cx={toX(x)}
            cy={toY(tpr[i] ?? 0)}
            r={activeIdx === i ? 5.5 : 2.5}
            fill={activeIdx === i ? "#be123c" : "#08482D"}
            className="cursor-pointer transition-all"
            onMouseEnter={() => setActiveIdx(i)}
            onMouseLeave={() => setActiveIdx(null)}
          />
        ))}
        <text x={size / 2} y={size - 10} textAnchor="middle" fontSize={11} fill="#5E5E61">
          False Positive Rate
        </text>
        <text
          x={14}
          y={size / 2}
          textAnchor="middle"
          fontSize={11}
          fill="#5E5E61"
          transform={`rotate(-90 14 ${size / 2})`}
        >
          True Positive Rate (Recall)
        </text>
        <text x={size / 2} y={22} textAnchor="middle" fontSize={11} fontWeight={600} fill="#101410">
          ROC Curve (AUC = {auc.toFixed(4)})
        </text>
      </svg>
      <p className="mt-1 text-center text-[11px] text-[#5E5E61]">
        {activeIdx !== null
          ? `FPR ${(fpr[activeIdx] * 100).toFixed(1)}% · TPR ${((tpr[activeIdx] ?? 0) * 100).toFixed(1)}%`
          : "Hover curve points to inspect FPR / TPR"}
      </p>
    </div>
  );
}
