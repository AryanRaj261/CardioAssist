"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { LifestyleScreening } from "@/components/LifestyleScreening";
import { PopulationScreening } from "@/components/PopulationScreening";
import { RiskGauge } from "@/components/RiskGauge";
import { ResultAnalytics } from "@/components/ResultAnalytics";
import { ShapChart, type ShapFactor } from "@/components/ShapChart";
import { WhatIfSimulator, type ClinicalInputs } from "@/components/WhatIfSimulator";

interface PredictResult {
  urgent: boolean;
  message?: string;
  assessment_id?: string | null;
  probability?: number;
  above_threshold?: boolean;
  threshold?: number;
  top_factors?: ShapFactor[];
  shap_units?: string;
  shap_baseline_note?: string;
  model_type?: string;
  model_version?: string;
  notice?: string;
}

const DEFAULT_FORM = {
  age: "55",
  sex: "1",
  cp: "3",
  trestbps: "130",
  chol: "220",
  fbs: "0",
  restecg: "0",
  thalach: "150",
  exang: "0",
  oldpeak: "1.0",
  slope: "2",
  ca: "",
  thal: "",
  chest_pain_now: false,
  trouble_breathing: false,
};

export default function AssessPage() {
  const [form, setForm] = useState(DEFAULT_FORM);
  const [result, setResult] = useState<PredictResult | null>(null);
  const [submittedInputs, setSubmittedInputs] = useState<ClinicalInputs | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [mode, setMode] = useState<"clinical" | "lifestyle" | "population">("clinical");
  const [cohortRate, setCohortRate] = useState<number | undefined>(undefined);
  const [cohort70kRate, setCohort70kRate] = useState<number | undefined>(undefined);
  const [cohortBrfssRate, setCohortBrfssRate] = useState<number | undefined>(undefined);

  useEffect(() => {
    fetch("/api/metrics", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const rate = d?.tabular?.dataset?.positive_rate;
        if (typeof rate === "number") setCohortRate(rate);
        const rate70k = d?.cardio70k?.dataset?.positive_rate;
        if (typeof rate70k === "number") setCohort70kRate(rate70k);
        const rateBrfss = d?.brfss?.dataset?.positive_rate;
        if (typeof rateBrfss === "number") setCohortBrfssRate(rateBrfss);
      })
      .catch(() => undefined);
  }, []);

  // Pre-fill values from Lab Reader & respond to deep-link anchors (#simulator / #safety-check)
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("cardioassist_prefill");
      if (saved) {
        const parsed = JSON.parse(saved) as Record<string, string | number>;
        setForm((prev) => ({
          ...prev,
          ...Object.fromEntries(
            Object.entries(parsed).map(([k, v]) => [k, String(v)])
          ),
        }));
        sessionStorage.removeItem("cardioassist_prefill");
      }
    } catch {
      // ignore storage errors
    }
    const params = new URLSearchParams(window.location.search);
    if (params.get("mode") === "lifestyle") {
      setMode("lifestyle");
    } else if (params.get("mode") === "population") {
      setMode("population");
    }
    if (window.location.hash === "#safety-check") {
      document.getElementById("safety-check")?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
    if (window.location.hash === "#simulator") {
      void runSimulationPreview();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function runSimulationPreview() {
    setError(null);
    setLoading(true);
    try {
      const payload = {
        age: Number(form.age),
        sex: Number(form.sex),
        cp: Number(form.cp),
        trestbps: Number(form.trestbps),
        chol: Number(form.chol),
        fbs: Number(form.fbs),
        restecg: Number(form.restecg),
        thalach: Number(form.thalach),
        exang: Number(form.exang),
        oldpeak: Number(form.oldpeak),
        slope: Number(form.slope),
        ca: form.ca === "" ? null : Number(form.ca),
        thal: form.thal === "" ? null : Number(form.thal),
        chest_pain_now: form.chest_pain_now,
        trouble_breathing: form.trouble_breathing,
      };
      const res = await fetch("/api/predict/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          res.status === 401
            ? "Please log in to open the interactive What-If Simulator."
            : typeof data.detail === "string"
            ? data.detail
            : "Could not open simulator with current values."
        );
        return;
      }
      setResult(data as PredictResult);
      if (!data.urgent) {
        setSubmittedInputs({
          age: payload.age,
          sex: payload.sex,
          cp: payload.cp,
          trestbps: payload.trestbps,
          chol: payload.chol,
          fbs: payload.fbs,
          restecg: payload.restecg,
          thalach: payload.thalach,
          exang: payload.exang,
          oldpeak: payload.oldpeak,
          slope: payload.slope,
          ca: payload.ca,
          thal: payload.thal,
        });
        setTimeout(() => {
          document.getElementById("simulator")?.scrollIntoView({ behavior: "smooth" });
        }, 80);
      }
    } catch {
      setError("Network error while opening simulator.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const payload = {
        age: Number(form.age),
        sex: Number(form.sex),
        cp: Number(form.cp),
        trestbps: Number(form.trestbps),
        chol: Number(form.chol),
        fbs: Number(form.fbs),
        restecg: Number(form.restecg),
        thalach: Number(form.thalach),
        exang: Number(form.exang),
        oldpeak: Number(form.oldpeak),
        slope: Number(form.slope),
        ca: form.ca === "" ? null : Number(form.ca),
        thal: form.thal === "" ? null : Number(form.thal),
        chest_pain_now: form.chest_pain_now,
        trouble_breathing: form.trouble_breathing,
      };
      const res = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          res.status === 401
            ? "Please log in to run and save a risk screening."
            : typeof data.detail === "string"
            ? data.detail
            : "Please check all entered values are within valid clinical ranges."
        );
        return;
      }
      setResult(data as PredictResult);
      if (!data.urgent) {
        setSubmittedInputs({
          age: payload.age,
          sex: payload.sex,
          cp: payload.cp,
          trestbps: payload.trestbps,
          chol: payload.chol,
          fbs: payload.fbs,
          restecg: payload.restecg,
          thalach: payload.thalach,
          exang: payload.exang,
          oldpeak: payload.oldpeak,
          slope: payload.slope,
          ca: payload.ca,
          thal: payload.thal,
        });
      } else {
        setSubmittedInputs(null);
      }
    } catch {
      setError("Network error while running prediction.");
    } finally {
      setLoading(false);
    }
  }

  function updateField(key: keyof typeof DEFAULT_FORM, value: string | boolean) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="animate-fade-up">
        <span className="inline-flex rounded-full bg-[#DAE7C7] px-3 py-0.5 text-xs font-medium text-[#08482D]">
          3 Real ML Models · 950,965 Cleaned Rows Total · SHAP Explained
        </span>
        <h1 className="font-display mt-2 text-3xl font-bold text-[#101410]">
          Heart Disease Risk Screening
        </h1>
        <p className="mt-1 text-sm text-[#5E5E61]">
          Choose from UCI 4-Cohort clinical stress-test (918 rows), Cardio 70K everyday vitals (68,597 rows), or combined CDC BRFSS 2015+2020+2021 population screening (881,450 rows).
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setMode("clinical")}
            className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
              mode === "clinical"
                ? "bg-[#08482D] text-white"
                : "border border-[#08482D]/20 bg-white text-[#08482D] hover:bg-[#DAE7C7]/50"
            }`}
          >
            Clinical Stress-Test (UCI · 918)
          </button>
          <button
            type="button"
            onClick={() => setMode("lifestyle")}
            className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
              mode === "lifestyle"
                ? "bg-[#08482D] text-white"
                : "border border-[#08482D]/20 bg-white text-[#08482D] hover:bg-[#DAE7C7]/50"
            }`}
          >
            Everyday Vitals (Cardio 70K · 68.6K)
          </button>
          <button
            type="button"
            onClick={() => setMode("population")}
            className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
              mode === "population"
                ? "bg-[#08482D] text-white"
                : "border border-[#08482D]/20 bg-white text-[#08482D] hover:bg-[#DAE7C7]/50"
            }`}
          >
            Population Survey (BRFSS · 881K)
          </button>
        </div>
      </div>

      {mode === "lifestyle" ? (
        <div className="mt-6">
          <LifestyleScreening cohortRate={cohort70kRate} />
        </div>
      ) : mode === "population" ? (
        <div className="mt-6">
          <PopulationScreening cohortRate={cohortBrfssRate} />
        </div>
      ) : (
      <>
      <form
        onSubmit={handleSubmit}
        className="studio-card animate-fade-up animate-stagger-1 mt-6 p-6"
      >
        <div
          id="safety-check"
          className="mb-6 scroll-mt-24 rounded-lg border border-rose-200 bg-rose-50 p-4"
        >
          <p className="text-sm font-semibold text-rose-900">
            Immediate Safety Check
          </p>
          <p className="mt-1 text-xs text-rose-800">
            If either box below is checked, no score will be shown and you will be directed to seek emergency care immediately.
          </p>
          <div className="mt-3 flex flex-wrap gap-6">
            <label className="flex items-center gap-2 text-sm font-medium text-rose-950">
              <input
                type="checkbox"
                checked={form.chest_pain_now}
                onChange={(e) => updateField("chest_pain_now", e.target.checked)}
                className="h-4 w-4 accent-rose-600"
              />
              I have chest pain or pressure right now
            </label>
            <label className="flex items-center gap-2 text-sm font-medium text-rose-950">
              <input
                type="checkbox"
                checked={form.trouble_breathing}
                onChange={(e) => updateField("trouble_breathing", e.target.checked)}
                className="h-4 w-4 accent-rose-600"
              />
              I have trouble breathing right now
            </label>
          </div>
        </div>

        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Age (years)</span>
            <input type="number" min={18} max={120} required value={form.age} onChange={(e) => updateField("age", e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            <span className="text-xs text-slate-500">Range: 18–120</span>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Sex</span>
            <select value={form.sex} onChange={(e) => updateField("sex", e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
              <option value="1">1 — Male</option>
              <option value="0">0 — Female</option>
            </select>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Chest Pain Type (cp)</span>
            <select value={form.cp} onChange={(e) => updateField("cp", e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
              <option value="1">1 — Typical angina</option>
              <option value="2">2 — Atypical angina</option>
              <option value="3">3 — Non-anginal pain</option>
              <option value="4">4 — Asymptomatic</option>
            </select>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Resting Blood Pressure (mm Hg)</span>
            <input type="number" min={50} max={300} required value={form.trestbps} onChange={(e) => updateField("trestbps", e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            <span className="text-xs text-slate-500">Systolic pressure at rest (50–300)</span>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Serum Cholesterol (mg/dL)</span>
            <input type="number" min={50} max={700} required value={form.chol} onChange={(e) => updateField("chol", e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            <span className="text-xs text-slate-500">Total cholesterol (50–700)</span>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Fasting Blood Sugar &gt; 120 mg/dL</span>
            <select value={form.fbs} onChange={(e) => updateField("fbs", e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
              <option value="0">0 — False (&le; 120 mg/dL)</option>
              <option value="1">1 — True (&gt; 120 mg/dL)</option>
            </select>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Resting ECG (restecg)</span>
            <select value={form.restecg} onChange={(e) => updateField("restecg", e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
              <option value="0">0 — Normal</option>
              <option value="1">1 — ST-T wave abnormality</option>
              <option value="2">2 — Left ventricular hypertrophy</option>
            </select>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Max Heart Rate (bpm)</span>
            <input type="number" min={40} max={250} required value={form.thalach} onChange={(e) => updateField("thalach", e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            <span className="text-xs text-slate-500">Peak heart rate achieved (40–250)</span>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Exercise-Induced Angina</span>
            <select value={form.exang} onChange={(e) => updateField("exang", e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
              <option value="0">0 — No</option>
              <option value="1">1 — Yes</option>
            </select>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">ST Depression (oldpeak, mm)</span>
            <input type="number" step="0.1" min={0} max={10} required value={form.oldpeak} onChange={(e) => updateField("oldpeak", e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm" />
            <span className="text-xs text-slate-500">Exercise ST depression vs rest (0.0–10.0)</span>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Peak Exercise ST Slope</span>
            <select value={form.slope} onChange={(e) => updateField("slope", e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
              <option value="1">1 — Upsloping</option>
              <option value="2">2 — Flat</option>
              <option value="3">3 — Downsloping</option>
            </select>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Major Vessels (ca, optional)</span>
            <select value={form.ca} onChange={(e) => updateField("ca", e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
              <option value="">Not provided</option>
              <option value="0">0 vessels</option>
              <option value="1">1 vessel</option>
              <option value="2">2 vessels</option>
              <option value="3">3 vessels</option>
            </select>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Thalassemia (thal, optional)</span>
            <select value={form.thal} onChange={(e) => updateField("thal", e.target.value)} className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm">
              <option value="">Not provided</option>
              <option value="3">3 — Normal</option>
              <option value="6">6 — Fixed defect</option>
              <option value="7">7 — Reversible defect</option>
            </select>
          </label>
        </div>

        {error && (
          <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}{" "}
            {error.toLowerCase().includes("log in") && (
              <Link href="/login" className="font-semibold underline">
                Log in &#8594;
              </Link>
            )}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={loading}
            className="btn-forest rounded-full px-7 py-2.5 text-sm font-semibold disabled:opacity-50"
          >
            {loading ? "Analyzing..." : "Run Risk Screening"}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void runSimulationPreview()}
            className="rounded-full border border-[#08482D]/25 bg-white px-5 py-2.5 text-sm font-semibold text-[#08482D] transition hover:bg-[#DAE7C7]/50 disabled:opacity-50"
          >
            Open What-If Simulator (Don&apos;t Save)
          </button>
        </div>
      </form>

      {result && result.urgent && (
        <section className="mt-8 rounded-xl border-2 border-rose-600 bg-rose-50 p-6 shadow-sm">
          <h2 className="text-lg font-bold text-rose-900">Seek Emergency Care Immediately</h2>
          <p className="mt-2 text-sm text-rose-950">{result.message}</p>
        </section>
      )}

      {result && !result.urgent && result.probability !== undefined && (
        <section className="studio-card animate-fade-up mt-8 space-y-6 p-6">
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
            {result.notice}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-6">
            <RiskGauge
              probability={result.probability}
              threshold={result.threshold ?? 0.5}
            />
            <div className="space-y-2 text-right text-xs text-[#5E5E61]">
              <p>
                Model: <strong className="text-[#101410]">{result.model_type}</strong>
              </p>
              <p>
                Version: <span className="font-mono text-[#08482D]">{result.model_version}</span>
              </p>
              <div className="flex flex-wrap justify-end gap-2 pt-1">
                {result.assessment_id ? (
                  <>
                    <a
                      href={`/api/report/${result.assessment_id}`}
                      className="btn-forest inline-block rounded-full px-4 py-2 text-xs font-semibold"
                    >
                      Download PDF &#8595;
                    </a>
                    <a
                      href={`/api/report/${result.assessment_id}/excel`}
                      className="inline-block rounded-full border border-[#08482D]/25 bg-white px-4 py-2 text-xs font-semibold text-[#08482D] transition hover:bg-[#DAE7C7]/60"
                    >
                      Download Excel (.xlsx) &#8595;
                    </a>
                  </>
                ) : (
                  <span className="rounded-full bg-[#DAE7C7] px-3 py-1 text-[11px] font-medium text-[#08482D]">
                    Simulation preview (not saved)
                  </span>
                )}
              </div>
            </div>
          </div>

          {result.top_factors && result.top_factors.length > 0 && (
            <>
              <div className="border-t border-[#08482D]/12 pt-5">
                <h3 className="text-base font-semibold text-[#101410]">
                  Top 5 Contributing Factors (SHAP)
                </h3>
                <p className="mb-4 mt-1 text-xs text-[#5E5E61]">{result.shap_baseline_note}</p>
                <ShapChart
                  factors={result.top_factors}
                  units={result.shap_units ?? "log-odds"}
                />
              </div>
              <ResultAnalytics
                probability={result.probability}
                threshold={result.threshold ?? 0.5}
                factors={result.top_factors}
                cohortPositiveRate={cohortRate}
              />
            </>
          )}
        </section>
      )}

      {result &&
        !result.urgent &&
        submittedInputs &&
        result.probability !== undefined &&
        result.top_factors && (
          <div id="simulator" className="animate-fade-up">
            <WhatIfSimulator
            baselineInputs={submittedInputs}
            baselineProbability={result.probability}
            baselineThreshold={result.threshold ?? 0.5}
            baselineFactors={result.top_factors}
            baselineUnits={result.shap_units ?? "log-odds"}
            onApplyToForm={(updated) => {
              setForm((prev) => ({
                ...prev,
                trestbps: String(updated.trestbps),
                chol: String(updated.chol),
                thalach: String(updated.thalach),
                oldpeak: String(updated.oldpeak),
                fbs: String(updated.fbs),
                exang: String(updated.exang),
              }));
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          />
          </div>
        )}
      </>
      )}
    </main>
  );
}
