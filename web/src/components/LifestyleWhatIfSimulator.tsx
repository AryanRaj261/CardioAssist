"use client";

import { useEffect, useState } from "react";
import { ShapChart, type ShapFactor } from "./ShapChart";

export interface LifestyleInputs {
  age_years: number;
  gender: number;
  height: number;
  weight: number;
  ap_hi: number;
  ap_lo: number;
  cholesterol: number;
  gluc: number;
  smoke: number;
  alco: number;
  active: number;
}

interface SimResponse {
  urgent: boolean;
  probability?: number;
  threshold?: number;
  top_factors?: ShapFactor[];
  shap_units?: string;
}

export function LifestyleWhatIfSimulator({
  baselineInputs,
  baselineProbability,
  threshold,
}: {
  baselineInputs: LifestyleInputs;
  baselineProbability: number;
  threshold: number;
}) {
  const [sim, setSim] = useState<LifestyleInputs>(baselineInputs);
  const [simProb, setSimProb] = useState<number>(baselineProbability);
  const [simFactors, setSimFactors] = useState<ShapFactor[]>([]);
  const [shapUnits, setShapUnits] = useState<string>("log-odds");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSim(baselineInputs);
    setSimProb(baselineProbability);
  }, [baselineInputs, baselineProbability]);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      if (sim.ap_hi <= sim.ap_lo) {
        setError("Systolic BP must stay higher than diastolic BP.");
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const res = await fetch("/api/predict/lifestyle/simulate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...sim,
            chest_pain_now: false,
            trouble_breathing: false,
          }),
          signal: controller.signal,
        });
        const data = (await res.json()) as SimResponse & { detail?: string };
        if (!res.ok) {
          setError(typeof data.detail === "string" ? data.detail : "Simulation failed.");
          return;
        }
        if (!data.urgent && typeof data.probability === "number") {
          setSimProb(data.probability);
          setSimFactors(data.top_factors ?? []);
          if (data.shap_units) setShapUnits(data.shap_units);
        }
      } catch (e) {
        if ((e as Error).name !== "AbortError") {
          setError("Could not update simulation right now.");
        }
      } finally {
        setBusy(false);
      }
    }, 220);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [sim]);

  const deltaPct = (simProb - baselineProbability) * 100;
  const simBmi = sim.height > 0 ? sim.weight / Math.pow(sim.height / 100, 2) : 0;

  return (
    <section className="studio-card animate-fade-up space-y-5 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <span className="inline-flex rounded-full bg-[#DAE7C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#08482D]">
            Cardio 70K · What-If Simulator
          </span>
          <h3 className="mt-1.5 text-lg font-semibold text-[#101410]">
            Explore Lifestyle &amp; Vitals Scenarios
          </h3>
          <p className="mt-0.5 text-xs text-[#5E5E61]">
            Shows <strong>XGBoost model behavior</strong> when one input changes — not disease progression or medical advice. Changes are never saved to history.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setSim(baselineInputs)}
          className="rounded-full border border-[#08482D]/20 bg-white px-3.5 py-1.5 text-xs font-medium text-[#08482D] hover:bg-[#DAE7C7]/40"
        >
          Reset to Baseline
        </button>
      </div>

      {/* Live Baseline vs Simulated comparison */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-[#08482D]/12 bg-[#F5F8EF]/70 p-4">
          <p className="text-[11px] font-medium text-[#5E5E61]">Baseline Score</p>
          <p className="font-display mt-1 text-2xl font-bold text-[#101410]">
            {(baselineProbability * 100).toFixed(1)}%
          </p>
        </div>
        <div className="rounded-xl border border-[#08482D]/20 bg-[#DAE7C7]/45 p-4">
          <p className="text-[11px] font-medium text-[#08482D]">
            Simulated Score {busy ? "…" : ""}
          </p>
          <p className="font-display mt-1 text-2xl font-bold text-[#08482D]">
            {(simProb * 100).toFixed(1)}%
          </p>
          <p className="text-[10px] text-[#5E5E61]">
            Threshold {(threshold * 100).toFixed(0)}%
          </p>
        </div>
        <div className="rounded-xl border border-[#08482D]/12 bg-white p-4">
          <p className="text-[11px] font-medium text-[#5E5E61]">Change vs Baseline</p>
          <p
            className={`font-display mt-1 text-2xl font-bold ${
              deltaPct < -0.1
                ? "text-[#08482D]"
                : deltaPct > 0.1
                ? "text-rose-700"
                : "text-[#5E5E61]"
            }`}
          >
            {deltaPct >= 0 ? "+" : ""}
            {deltaPct.toFixed(1)} pp
          </p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </div>
      )}

      {/* Interactive sliders */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs">
          <div className="flex justify-between font-medium text-[#101410]">
            <span>Systolic BP (ap_hi)</span>
            <span>{sim.ap_hi} mm Hg</span>
          </div>
          <input
            type="range"
            min={90}
            max={210}
            value={sim.ap_hi}
            onChange={(e) => {
              const next = Number(e.target.value);
              setSim((p) => ({ ...p, ap_hi: next, ap_lo: Math.min(p.ap_lo, next - 5) }));
            }}
            className="mt-1.5 w-full accent-[#08482D]"
          />
        </label>

        <label className="text-xs">
          <div className="flex justify-between font-medium text-[#101410]">
            <span>Diastolic BP (ap_lo)</span>
            <span>{sim.ap_lo} mm Hg</span>
          </div>
          <input
            type="range"
            min={50}
            max={Math.min(130, sim.ap_hi - 5)}
            value={sim.ap_lo}
            onChange={(e) => setSim((p) => ({ ...p, ap_lo: Number(e.target.value) }))}
            className="mt-1.5 w-full accent-[#08482D]"
          />
        </label>

        <label className="text-xs">
          <div className="flex justify-between font-medium text-[#101410]">
            <span>Weight (BMI {simBmi.toFixed(1)})</span>
            <span>{sim.weight} kg</span>
          </div>
          <input
            type="range"
            min={45}
            max={140}
            step={0.5}
            value={sim.weight}
            onChange={(e) => setSim((p) => ({ ...p, weight: Number(e.target.value) }))}
            className="mt-1.5 w-full accent-[#08482D]"
          />
        </label>

        <label className="text-xs">
          <span className="font-medium text-[#101410]">Cholesterol</span>
          <select
            value={sim.cholesterol}
            onChange={(e) => setSim((p) => ({ ...p, cholesterol: Number(e.target.value) }))}
            className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-1.5 text-xs"
          >
            <option value={1}>1 — Normal</option>
            <option value={2}>2 — Above normal</option>
            <option value={3}>3 — Well above normal</option>
          </select>
        </label>

        <label className="text-xs">
          <span className="font-medium text-[#101410]">Glucose</span>
          <select
            value={sim.gluc}
            onChange={(e) => setSim((p) => ({ ...p, gluc: Number(e.target.value) }))}
            className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-1.5 text-xs"
          >
            <option value={1}>1 — Normal</option>
            <option value={2}>2 — Above normal</option>
            <option value={3}>3 — Well above normal</option>
          </select>
        </label>

        <div className="flex flex-wrap items-end gap-4 text-xs">
          <label className="flex items-center gap-1.5 font-medium text-[#101410]">
            <input
              type="checkbox"
              checked={sim.active === 1}
              onChange={(e) => setSim((p) => ({ ...p, active: e.target.checked ? 1 : 0 }))}
              className="accent-[#08482D]"
            />
            Physically active
          </label>
          <label className="flex items-center gap-1.5 font-medium text-[#101410]">
            <input
              type="checkbox"
              checked={sim.smoke === 1}
              onChange={(e) => setSim((p) => ({ ...p, smoke: e.target.checked ? 1 : 0 }))}
              className="accent-[#08482D]"
            />
            Smoker
          </label>
        </div>
      </div>

      {simFactors.length > 0 && (
        <div className="border-t border-[#08482D]/12 pt-4">
          <h4 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#5E5E61]">
            Live Simulated SHAP Factors ({shapUnits})
          </h4>
          <ShapChart factors={simFactors} units={shapUnits} />
        </div>
      )}
    </section>
  );
}
