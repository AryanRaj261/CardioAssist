"use client";

export interface ShapFactor {
  feature: string;
  label: string;
  value: number | null;
  shap_value: number;
  direction: "increases_risk" | "decreases_risk" | "neutral";
}

export function ShapChart({
  factors,
  units,
}: {
  factors: ShapFactor[];
  units: string;
}) {
  const maxAbs = Math.max(...factors.map((f) => Math.abs(f.shap_value)), 0.001);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-[11px] text-[#5E5E61]">
        <span>&#8592; Lowers risk</span>
        <span className="rounded-full bg-[#DAE7C7]/70 px-2.5 py-0.5 font-medium text-[#08482D]">
          Units: {units}
        </span>
        <span>Raises risk &#8594;</span>
      </div>
      {factors.map((factor, idx) => {
        const pct = Math.min((Math.abs(factor.shap_value) / maxAbs) * 50, 50);
        const isPos = factor.shap_value >= 0;
        return (
          <div
            key={factor.feature}
            className="group space-y-1 rounded-lg px-2 py-1 transition hover:bg-[#DAE7C7]/25"
          >
            <div className="flex items-baseline justify-between text-sm">
              <span className="font-medium text-[#101410]">
                {factor.label}{" "}
                <span className="text-xs font-normal text-[#5E5E61]">
                  ({factor.value === null ? "not provided" : factor.value})
                </span>
              </span>
              <span
                className={`font-mono text-xs font-semibold ${
                  isPos ? "text-rose-700" : "text-[#08482D]"
                }`}
              >
                {factor.shap_value >= 0 ? "+" : ""}
                {factor.shap_value.toFixed(4)}
              </span>
            </div>
            <div className="relative h-4 w-full overflow-hidden rounded-full bg-[#08482D]/10">
              <div className="absolute left-1/2 top-0 h-full w-px bg-[#08482D]/40" />
              <div
                className={`animate-bar-grow absolute top-0 h-full rounded-full transition-all duration-300 ${
                  isPos ? "origin-left bg-rose-500" : "origin-right bg-[#08482D]"
                }`}
                style={{
                  left: isPos ? "50%" : `${50 - pct}%`,
                  width: `${pct}%`,
                  animationDelay: `${idx * 65}ms`,
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
