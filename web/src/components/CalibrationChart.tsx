"use client";

import { useState } from "react";

export function CalibrationChart({
  meanPredicted,
  observedFraction,
  brierScore,
}: {
  meanPredicted: number[];
  observedFraction: number[];
  brierScore: number;
}) {
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const size = 290;
  const pad = 42;
  const plot = size - pad * 2;
  const toX = (v: number) => pad + v * plot;
  const toY = (v: number) => size - pad - v * plot;

  const polyline = meanPredicted
    .map((x, i) => `${toX(x).toFixed(1)},${toY(observedFraction[i] ?? 0).toFixed(1)}`)
    .join(" ");

  return (
    <div className="inline-block rounded-2xl border border-[#08482D]/15 bg-[#F5F8EF]/70 p-4">
      <svg viewBox={`0 0 ${size} ${size}`} className="h-64 w-64">
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <g key={t}>
            <line x1={pad} y1={toY(t)} x2={size - pad} y2={toY(t)} stroke="rgba(8,72,45,0.1)" />
            <line x1={toX(t)} y1={pad} x2={toX(t)} y2={size - pad} stroke="rgba(8,72,45,0.1)" />
          </g>
        ))}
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
          strokeWidth={2.4}
          points={polyline}
          className="animate-draw-line"
        />
        {meanPredicted.map((x, i) => (
          <circle
            key={i}
            cx={toX(x)}
            cy={toY(observedFraction[i] ?? 0)}
            r={activeIdx === i ? 6 : 4}
            fill={activeIdx === i ? "#be123c" : "#08482D"}
            stroke="#FFFFFF"
            strokeWidth={1.5}
            className="cursor-pointer transition-all"
            onMouseEnter={() => setActiveIdx(i)}
            onMouseLeave={() => setActiveIdx(null)}
          />
        ))}
        <text x={size / 2} y={size - 10} textAnchor="middle" fontSize={11} fill="#5E5E61">
          Mean Predicted Probability
        </text>
        <text
          x={14}
          y={size / 2}
          textAnchor="middle"
          fontSize={11}
          fill="#5E5E61"
          transform={`rotate(-90 14 ${size / 2})`}
        >
          Observed Positive Fraction
        </text>
        <text x={size / 2} y={22} textAnchor="middle" fontSize={11} fontWeight={600} fill="#101410">
          Calibration Curve (Brier = {brierScore.toFixed(4)})
        </text>
      </svg>
      <p className="mt-1 text-center text-[11px] text-[#5E5E61]">
        {activeIdx !== null
          ? `Bin ${activeIdx + 1}: predicted ${(meanPredicted[activeIdx] * 100).toFixed(1)}% vs observed ${((observedFraction[activeIdx] ?? 0) * 100).toFixed(1)}%`
          : "Hover any point to inspect exact calibration bin"}
      </p>
    </div>
  );
}
