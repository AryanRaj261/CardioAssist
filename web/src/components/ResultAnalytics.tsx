"use client";

import type { ShapFactor } from "./ShapChart";

export function ResultAnalytics({
  probability,
  threshold,
  factors,
  cohortPositiveRate,
}: {
  probability: number;
  threshold: number;
  factors: ShapFactor[];
  cohortPositiveRate?: number;
}) {
  const deltaPts = (probability - threshold) * 100;
  const clampedP = Math.min(Math.max(probability, 1e-4), 1 - 1e-4);
  const logOdds = Math.log(clampedP / (1 - clampedP));

  const posSum = factors
    .filter((f) => f.shap_value > 0)
    .reduce((acc, f) => acc + Math.abs(f.shap_value), 0);
  const negSum = factors
    .filter((f) => f.shap_value < 0)
    .reduce((acc, f) => acc + Math.abs(f.shap_value), 0);
  const totalImpact = posSum + negSum || 1;
  const posPct = (posSum / totalImpact) * 100;

  const topRisk = [...factors].sort((a, b) => b.shap_value - a.shap_value)[0];
  const topProtective = [...factors].sort((a, b) => a.shap_value - b.shap_value)[0];

  // Donut chart geometry
  const r = 42;
  const circ = 2 * Math.PI * r;
  const posDash = (posSum / totalImpact) * circ;

  const compareBars = [
    { label: "Your Score", value: probability, color: probability >= threshold ? "#be123c" : "#08482D" },
    { label: "Decision Threshold", value: threshold, color: "#d97706" },
    ...(cohortPositiveRate !== undefined
      ? [{ label: "UCI Cohort Rate", value: cohortPositiveRate, color: "#5e7a69" }]
      : []),
  ];

  return (
    <div className="space-y-5 border-t border-[#08482D]/12 pt-6">
      <div>
        <h3 className="text-base font-semibold text-[#101410]">
          Data Analysis &amp; Visual Breakdown
        </h3>
        <p className="mt-0.5 text-xs text-[#5E5E61]">
          Model behaviour summary computed directly from your inputs and the UCI Cleveland benchmark.
        </p>
      </div>

      {/* Structured numerical summary KPIs */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#08482D]/12 bg-[#F5F8EF] p-3.5">
          <p className="text-[11px] font-medium text-[#5E5E61]">Margin vs Threshold</p>
          <p
            className={`font-display mt-1 text-xl font-bold ${
              deltaPts >= 0 ? "text-rose-700" : "text-[#08482D]"
            }`}
          >
            {deltaPts >= 0 ? "+" : ""}
            {deltaPts.toFixed(1)} pts
          </p>
        </div>
        <div className="rounded-xl border border-[#08482D]/12 bg-[#F5F8EF] p-3.5">
          <p className="text-[11px] font-medium text-[#5E5E61]">Log-Odds Equivalent</p>
          <p className="font-display mt-1 text-xl font-bold text-[#101410]">
            {logOdds >= 0 ? "+" : ""}
            {logOdds.toFixed(2)}
          </p>
        </div>
        <div className="rounded-xl border border-rose-200/80 bg-rose-50/70 p-3.5">
          <p className="text-[11px] font-medium text-rose-800">Strongest Risk Driver</p>
          <p className="mt-1 truncate text-sm font-semibold text-rose-900">
            {topRisk && topRisk.shap_value > 0 ? topRisk.label : "None positive"}
          </p>
        </div>
        <div className="rounded-xl border border-[#08482D]/20 bg-[#DAE7C7]/45 p-3.5">
          <p className="text-[11px] font-medium text-[#08482D]">Strongest Protective</p>
          <p className="mt-1 truncate text-sm font-semibold text-[#08482D]">
            {topProtective && topProtective.shap_value < 0
              ? topProtective.label
              : "None negative"}
          </p>
        </div>
      </div>

      {/* Side-by-side comparison bar chart + SHAP donut chart */}
      <div className="grid gap-5 md:grid-cols-2">
        <div className="rounded-xl border border-[#08482D]/12 bg-[#F5F8EF]/60 p-4">
          <h4 className="text-xs font-semibold uppercase tracking-wide text-[#08482D]">
            Probability Comparison Chart
          </h4>
          <div className="mt-4 space-y-3.5">
            {compareBars.map((bar, idx) => (
              <div key={bar.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-[#101410]">{bar.label}</span>
                  <span className="font-mono font-semibold text-[#101410]">
                    {(bar.value * 100).toFixed(1)}%
                  </span>
                </div>
                <div className="h-3.5 w-full overflow-hidden rounded-full bg-white">
                  <div
                    className="animate-bar-grow h-full origin-left rounded-full"
                    style={{
                      width: `${Math.min(Math.max(bar.value * 100, 1), 100)}%`,
                      backgroundColor: bar.color,
                      animationDelay: `${idx * 80}ms`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-5 rounded-xl border border-[#08482D]/12 bg-[#F5F8EF]/60 p-4">
          <svg viewBox="0 0 110 110" className="h-28 w-28 shrink-0" aria-label="Risk vs protective SHAP share">
            <circle cx="55" cy="55" r={r} fill="none" stroke="#08482D" strokeWidth="16" />
            <circle
              cx="55"
              cy="55"
              r={r}
              fill="none"
              stroke="#be123c"
              strokeWidth="16"
              strokeDasharray={`${posDash} ${circ}`}
              transform="rotate(-90 55 55)"
              style={{ transition: "stroke-dasharray 700ms cubic-bezier(0.22, 1, 0.36, 1)" }}
            />
            <text x="55" y="53" textAnchor="middle" fontSize="14" fontWeight="700" fill="currentColor" className="text-[#101410]">
              {posPct.toFixed(0)}%
            </text>
            <text x="55" y="66" textAnchor="middle" fontSize="8" fill="#5E5E61">
              RISK SHARE
            </text>
          </svg>
          <div className="space-y-2 text-xs">
            <h4 className="font-semibold uppercase tracking-wide text-[#08482D]">
              Factor Balance (Top 5)
            </h4>
            <p className="flex items-center gap-2 text-[#101410]">
              <span className="h-2.5 w-2.5 rounded-full bg-rose-700" />
              Risk-raising: <strong>{posPct.toFixed(1)}%</strong>
            </p>
            <p className="flex items-center gap-2 text-[#101410]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#08482D]" />
              Protective: <strong>{(100 - posPct).toFixed(1)}%</strong>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
