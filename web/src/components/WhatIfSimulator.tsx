"use client";

import { useEffect, useRef, useState } from "react";
import { ShapChart, type ShapFactor } from "./ShapChart";

export interface ClinicalInputs {
  age: number;
  sex: number;
  cp: number;
  trestbps: number;
  chol: number;
  fbs: number;
  restecg: number;
  thalach: number;
  exang: number;
  oldpeak: number;
  slope: number;
  ca: number | null;
  thal: number | null;
}

interface SimResult {
  urgent: boolean;
  message?: string;
  probability?: number;
  above_threshold?: boolean;
  threshold?: number;
  top_factors?: ShapFactor[];
  shap_units?: string;
  shap_baseline_note?: string;
}

export function WhatIfSimulator({
  baselineInputs,
  baselineProbability,
  baselineThreshold,
  baselineFactors,
  baselineUnits,
  onApplyToForm,
}: {
  baselineInputs: ClinicalInputs;
  baselineProbability: number;
  baselineThreshold: number;
  baselineFactors: ShapFactor[];
  baselineUnits: string;
  onApplyToForm?: (updated: ClinicalInputs) => void;
}) {
  const [values, setValues] = useState<ClinicalInputs>(baselineInputs);
  const [simResult, setSimResult] = useState<SimResult>({
    urgent: false,
    probability: baselineProbability,
    above_threshold: baselineProbability >= baselineThreshold,
    threshold: baselineThreshold,
    top_factors: baselineFactors,
    shap_units: baselineUnits,
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initializedRef = useRef(false);

  // Sync simulator if user re-submits a fresh baseline screening
  useEffect(() => {
    setValues(baselineInputs);
    setSimResult({
      urgent: false,
      probability: baselineProbability,
      above_threshold: baselineProbability >= baselineThreshold,
      threshold: baselineThreshold,
      top_factors: baselineFactors,
      shap_units: baselineUnits,
    });
    initializedRef.current = false;
  }, [baselineInputs, baselineProbability, baselineThreshold, baselineFactors, baselineUnits]);

  const hasChanges =
    values.trestbps !== baselineInputs.trestbps ||
    values.chol !== baselineInputs.chol ||
    values.thalach !== baselineInputs.thalach ||
    values.oldpeak !== baselineInputs.oldpeak ||
    values.fbs !== baselineInputs.fbs ||
    values.exang !== baselineInputs.exang;

  useEffect(() => {
    if (!initializedRef.current) {
      initializedRef.current = true;
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch("/api/predict/simulate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...values,
            chest_pain_now: false,
            trouble_breathing: false,
          }),
          signal: controller.signal,
        });
        const data = await res.json();
        if (!res.ok) {
          setError(
            typeof data.detail === "string"
              ? data.detail
              : "Could not simulate those values."
          );
          return;
        }
        setSimResult(data as SimResult);
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          setError("Network error while simulating.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [values]);

  const simProb = simResult.probability ?? baselineProbability;
  const deltaPts = (simProb - baselineProbability) * 100;
  const crossedBelow =
    baselineProbability >= baselineThreshold && simProb < baselineThreshold;
  const crossedAbove =
    baselineProbability < baselineThreshold && simProb >= baselineThreshold;

  return (
    <section className="mt-8 rounded-2xl border border-[#08482D]/15 bg-white p-6 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <span className="inline-flex items-center rounded-full bg-[#DAE7C7] px-3 py-0.5 text-xs font-medium text-[#08482D]">
            Interactive Counterfactual Explorer
          </span>
          <h3 className="mt-2 text-lg font-bold text-[#101410]">
            What-If Risk Simulator
          </h3>
          <p className="mt-1 max-w-2xl text-xs text-[#5E5E61]">
            Adjust modifiable measurements below to see how the real model&apos;s screening score and SHAP factors respond in real time. Simulations are <strong>not saved</strong> to your history.
          </p>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={!hasChanges}
            onClick={() => setValues(baselineInputs)}
            className="rounded-full border border-[#08482D]/20 bg-white px-3.5 py-1.5 text-xs font-medium text-[#101410] transition hover:bg-[#F5F8EF] disabled:opacity-40"
          >
            Reset
          </button>
          {onApplyToForm && (
            <button
              type="button"
              disabled={!hasChanges}
              onClick={() => onApplyToForm(values)}
              className="rounded-full bg-[#08482D] px-3.5 py-1.5 text-xs font-medium text-white transition hover:bg-[#0A5A38] disabled:opacity-40"
            >
              Apply to Form
            </button>
          )}
        </div>
      </div>

      {/* Live comparison banner */}
      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-[#F5F8EF] p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-[#5E5E61]">
            Baseline Score
          </p>
          <p className="mt-1 text-2xl font-bold text-[#101410]">
            {(baselineProbability * 100).toFixed(1)}%
          </p>
          <p className="text-[11px] text-[#5E5E61]">
            {baselineProbability >= baselineThreshold ? "Above threshold" : "Below threshold"}
          </p>
        </div>

        <div className="rounded-xl border border-[#08482D]/20 bg-[#DAE7C7]/45 p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-[#08482D]">
            Simulated Score {loading ? "· updating..." : ""}
          </p>
          <p className="mt-1 text-2xl font-bold text-[#08482D]">
            {(simProb * 100).toFixed(1)}%
          </p>
          <p className="text-[11px] text-[#08482D]/80">
            {simProb >= baselineThreshold ? "Above threshold" : "Below threshold"}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-[11px] font-medium uppercase tracking-wide text-[#5E5E61]">
            Change vs Baseline
          </p>
          <p
            className={`mt-1 text-2xl font-bold ${
              deltaPts < -0.05
                ? "text-[#08482D]"
                : deltaPts > 0.05
                ? "text-rose-700"
                : "text-[#101410]"
            }`}
          >
            {deltaPts > 0 ? "+" : ""}
            {deltaPts.toFixed(1)} pts
          </p>
          <p className="text-[11px] text-[#5E5E61]">
            {crossedBelow
              ? "Crossed below threshold"
              : crossedAbove
              ? "Crossed above threshold"
              : hasChanges
              ? `Threshold ${(baselineThreshold * 100).toFixed(0)}%`
              : "Move any slider to explore"}
          </p>
        </div>
      </div>

      {/* Sliders & Live SHAP */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <label className="block">
            <div className="flex justify-between text-xs font-medium text-[#101410]">
              <span>Resting Blood Pressure (trestbps)</span>
              <span className="font-mono text-[#08482D]">{values.trestbps} mm Hg</span>
            </div>
            <input
              type="range"
              min={90}
              max={200}
              step={1}
              value={values.trestbps}
              onChange={(e) => setValues((p) => ({ ...p, trestbps: Number(e.target.value) }))}
              className="mt-1.5 w-full accent-[#08482D]"
            />
          </label>

          <label className="block">
            <div className="flex justify-between text-xs font-medium text-[#101410]">
              <span>Serum Cholesterol (chol)</span>
              <span className="font-mono text-[#08482D]">{values.chol} mg/dL</span>
            </div>
            <input
              type="range"
              min={120}
              max={400}
              step={1}
              value={values.chol}
              onChange={(e) => setValues((p) => ({ ...p, chol: Number(e.target.value) }))}
              className="mt-1.5 w-full accent-[#08482D]"
            />
          </label>

          <label className="block">
            <div className="flex justify-between text-xs font-medium text-[#101410]">
              <span>Maximum Heart Rate (thalach)</span>
              <span className="font-mono text-[#08482D]">{values.thalach} bpm</span>
            </div>
            <input
              type="range"
              min={70}
              max={210}
              step={1}
              value={values.thalach}
              onChange={(e) => setValues((p) => ({ ...p, thalach: Number(e.target.value) }))}
              className="mt-1.5 w-full accent-[#08482D]"
            />
          </label>

          <label className="block">
            <div className="flex justify-between text-xs font-medium text-[#101410]">
              <span>ST Depression (oldpeak)</span>
              <span className="font-mono text-[#08482D]">{values.oldpeak.toFixed(1)} mm</span>
            </div>
            <input
              type="range"
              min={0}
              max={6}
              step={0.1}
              value={values.oldpeak}
              onChange={(e) => setValues((p) => ({ ...p, oldpeak: Number(e.target.value) }))}
              className="mt-1.5 w-full accent-[#08482D]"
            />
          </label>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <button
              type="button"
              onClick={() => setValues((p) => ({ ...p, fbs: p.fbs === 1 ? 0 : 1 }))}
              className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                values.fbs === 1
                  ? "border-rose-300 bg-rose-50 text-rose-900"
                  : "border-[#08482D]/20 bg-[#F5F8EF] text-[#08482D]"
              }`}
            >
              <p className="font-semibold">Fasting Sugar &gt; 120</p>
              <p className="mt-0.5 opacity-80">{values.fbs === 1 ? "Yes (1)" : "No (0)"}</p>
            </button>

            <button
              type="button"
              onClick={() => setValues((p) => ({ ...p, exang: p.exang === 1 ? 0 : 1 }))}
              className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                values.exang === 1
                  ? "border-rose-300 bg-rose-50 text-rose-900"
                  : "border-[#08482D]/20 bg-[#F5F8EF] text-[#08482D]"
              }`}
            >
              <p className="font-semibold">Exercise Angina</p>
              <p className="mt-0.5 opacity-80">{values.exang === 1 ? "Yes (1)" : "No (0)"}</p>
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-[#F5F8EF]/70 p-4">
          <h4 className="mb-3 text-sm font-semibold text-[#101410]">
            Simulated Top 5 SHAP Factors
          </h4>
          {error ? (
            <p className="text-xs text-rose-700">{error}</p>
          ) : simResult.top_factors && simResult.top_factors.length > 0 ? (
            <ShapChart
              factors={simResult.top_factors}
              units={simResult.shap_units ?? baselineUnits}
            />
          ) : null}
        </div>
      </div>

      <p className="mt-5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
        <strong>Correlation, not causation:</strong> These what-if scores come from the historical UCI Cleveland dataset and show how the model reacts to different inputs — they do not predict the outcome of any specific treatment or lifestyle change.
      </p>
    </section>
  );
}
