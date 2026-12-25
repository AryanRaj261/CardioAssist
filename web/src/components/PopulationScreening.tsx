"use client";

import Link from "next/link";
import { useState } from "react";
import { ResultAnalytics } from "./ResultAnalytics";
import { RiskGauge } from "./RiskGauge";
import { ShareReportButton } from "./ShareReportButton";
import { ShapChart, type ShapFactor } from "./ShapChart";

interface PopulationResult {
  urgent: boolean;
  message?: string;
  assessment_id?: string | null;
  probability?: number;
  threshold?: number;
  top_factors?: ShapFactor[];
  shap_units?: string;
  shap_baseline_note?: string;
  model_type?: string;
  model_version?: string;
  notice?: string;
}

const AGE_BANDS = [
  { code: 1, label: "18–24" },
  { code: 2, label: "25–29" },
  { code: 3, label: "30–34" },
  { code: 4, label: "35–39" },
  { code: 5, label: "40–44" },
  { code: 6, label: "45–49" },
  { code: 7, label: "50–54" },
  { code: 8, label: "55–59" },
  { code: 9, label: "60–64" },
  { code: 10, label: "65–69" },
  { code: 11, label: "70–74" },
  { code: 12, label: "75–79" },
  { code: 13, label: "80 or older" },
];

export function PopulationScreening({ cohortRate }: { cohortRate?: number }) {
  const [form, setForm] = useState({
    age_category: "8",
    sex: "1",
    height_cm: "172",
    weight_kg: "76",
    bmi_override: "",
    general_health: "2",
    diabetes: "0",
    smoking: "0",
    physical_activity: "1",
    heavy_alcohol: "0",
    chest_pain_now: false,
    trouble_breathing: false,
  });
  const [result, setResult] = useState<PopulationResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const computedBmi =
    Number(form.height_cm) > 0
      ? Number(form.weight_kg) / Math.pow(Number(form.height_cm) / 100, 2)
      : 0;
  const activeBmi = form.bmi_override.trim() !== "" ? Number(form.bmi_override) : computedBmi;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const payload = {
        bmi: Number(activeBmi.toFixed(2)),
        age_category: Number(form.age_category),
        general_health: Number(form.general_health),
        sex: Number(form.sex),
        diabetes: Number(form.diabetes),
        smoking: Number(form.smoking),
        physical_activity: Number(form.physical_activity),
        heavy_alcohol: Number(form.heavy_alcohol),
        chest_pain_now: form.chest_pain_now,
        trouble_breathing: form.trouble_breathing,
      };
      const res = await fetch("/api/predict/population", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(
          res.status === 401
            ? "Please log in to run and save a BRFSS 881K population screening."
            : typeof data.detail === "string"
            ? data.detail
            : "Please check your entered BMI and health fields."
        );
        return;
      }
      setResult(data as PopulationResult);
    } catch {
      setError("Network error while running BRFSS 881K screening.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={handleSubmit} className="studio-card animate-fade-up p-5 sm:p-6">
        <div className="mb-5 rounded-lg border border-rose-200 bg-rose-50 p-4">
          <p className="text-sm font-semibold text-rose-900">Immediate Safety Check</p>
          <div className="mt-2 flex flex-wrap gap-6">
            <label className="flex items-center gap-2 text-sm font-medium text-rose-950">
              <input
                type="checkbox"
                checked={form.chest_pain_now}
                onChange={(e) => setForm((p) => ({ ...p, chest_pain_now: e.target.checked }))}
                className="h-4 w-4 accent-rose-600"
              />
              Chest pain or pressure right now
            </label>
            <label className="flex items-center gap-2 text-sm font-medium text-rose-950">
              <input
                type="checkbox"
                checked={form.trouble_breathing}
                onChange={(e) => setForm((p) => ({ ...p, trouble_breathing: e.target.checked }))}
                className="h-4 w-4 accent-rose-600"
              />
              Trouble breathing right now
            </label>
          </div>
        </div>

        <p className="mb-4 text-xs text-[#5E5E61]">
          Trained on <strong>881,450 real CDC BRFSS respondents</strong> combined across 3 cohorts (BRFSS 2015 · 253K, BRFSS 2020 · 320K, BRFSS 2021 · 309K). No lab tests needed — ideal for quick population-level screening awareness.
        </p>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <label className="block">
            <span className="text-xs font-medium text-[#101410]">Age Band</span>
            <select
              value={form.age_category}
              onChange={(e) => setForm((p) => ({ ...p, age_category: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[#08482D]/20 px-3 py-2 text-sm"
            >
              {AGE_BANDS.map((b) => (
                <option key={b.code} value={String(b.code)}>
                  {b.label}
                </option>
              ))}
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-[#101410]">Sex</span>
            <select
              value={form.sex}
              onChange={(e) => setForm((p) => ({ ...p, sex: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[#08482D]/20 px-3 py-2 text-sm"
            >
              <option value="0">Female</option>
              <option value="1">Male</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-[#101410]">General Health (Self-Rated)</span>
            <select
              value={form.general_health}
              onChange={(e) => setForm((p) => ({ ...p, general_health: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[#08482D]/20 px-3 py-2 text-sm"
            >
              <option value="1">Excellent</option>
              <option value="2">Very Good</option>
              <option value="3">Good</option>
              <option value="4">Fair</option>
              <option value="5">Poor</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-[#101410]">Height (cm)</span>
            <input
              type="number"
              min={120}
              max={230}
              value={form.height_cm}
              onChange={(e) => setForm((p) => ({ ...p, height_cm: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[#08482D]/20 px-3 py-2 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-[#101410]">Weight (kg)</span>
            <input
              type="number"
              min={30}
              max={220}
              value={form.weight_kg}
              onChange={(e) => setForm((p) => ({ ...p, weight_kg: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[#08482D]/20 px-3 py-2 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-[#101410]">
              Direct BMI (optional · auto {computedBmi.toFixed(1)})
            </span>
            <input
              type="number"
              step="0.1"
              min={12}
              max={70}
              placeholder={computedBmi.toFixed(1)}
              value={form.bmi_override}
              onChange={(e) => setForm((p) => ({ ...p, bmi_override: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[#08482D]/20 px-3 py-2 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-xs font-medium text-[#101410]">Diabetes Status</span>
            <select
              value={form.diabetes}
              onChange={(e) => setForm((p) => ({ ...p, diabetes: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[#08482D]/20 px-3 py-2 text-sm"
            >
              <option value="0">No (or pregnancy only)</option>
              <option value="1">Pre-diabetes / Borderline</option>
              <option value="2">Yes</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-[#101410]">Smoking History</span>
            <select
              value={form.smoking}
              onChange={(e) => setForm((p) => ({ ...p, smoking: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[#08482D]/20 px-3 py-2 text-sm"
            >
              <option value="0">No</option>
              <option value="1">Yes (100+ cigarettes lifetime)</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-[#101410]">Regular Physical Activity</span>
            <select
              value={form.physical_activity}
              onChange={(e) => setForm((p) => ({ ...p, physical_activity: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[#08482D]/20 px-3 py-2 text-sm"
            >
              <option value="1">Yes</option>
              <option value="0">No</option>
            </select>
          </label>

          <label className="block">
            <span className="text-xs font-medium text-[#101410]">Heavy Alcohol Consumption</span>
            <select
              value={form.heavy_alcohol}
              onChange={(e) => setForm((p) => ({ ...p, heavy_alcohol: e.target.value }))}
              className="mt-1 w-full rounded-lg border border-[#08482D]/20 px-3 py-2 text-sm"
            >
              <option value="0">No</option>
              <option value="1">Yes</option>
            </select>
          </label>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#5E5E61]">
            BMI used: <strong>{Number.isFinite(activeBmi) ? activeBmi.toFixed(1) : "—"} kg/m²</strong>
          </p>
          <button
            type="submit"
            disabled={loading}
            className="btn-forest rounded-full px-6 py-2.5 text-sm font-semibold disabled:opacity-60"
          >
            {loading ? "Screening…" : "Run 881K Population Screening"}
          </button>
        </div>

        {error && (
          <p className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {error}
          </p>
        )}
      </form>

      {result && result.urgent && (
        <div className="rounded-2xl border-2 border-rose-400 bg-rose-50 p-6 text-rose-950 shadow-sm">
          <h2 className="text-lg font-bold">Seek Emergency Care Immediately</h2>
          <p className="mt-2 text-sm leading-relaxed">{result.message}</p>
        </div>
      )}

      {result && !result.urgent && typeof result.probability === "number" && (
        <section className="studio-card animate-fade-up space-y-6 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="inline-flex rounded-full bg-[#DAE7C7] px-2.5 py-0.5 text-[11px] font-semibold text-[#08482D]">
                BRFSS 3-Cohort · 881,450 Respondents
              </span>
              <h2 className="font-display mt-1 text-xl font-bold text-[#101410]">
                Population Screening Estimate
              </h2>
              <p className="text-xs text-[#5E5E61]">
                Model: <code>{result.model_version}</code> ({result.model_type})
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {result.assessment_id && (
                <>
                  <a
                    href={`/api/report/${result.assessment_id}`}
                    className="rounded-full border border-[#08482D]/20 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#08482D]"
                  >
                    PDF Report
                  </a>
                  <a
                    href={`/api/report/${result.assessment_id}/excel`}
                    className="rounded-full border border-[#08482D]/20 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#08482D]"
                  >
                    Excel
                  </a>
                  <ShareReportButton assessmentId={result.assessment_id} />
                </>
              )}
              <Link
                href="/history"
                className="rounded-full bg-[#DAE7C7] px-3.5 py-1.5 text-xs font-semibold text-[#08482D]"
              >
                History
              </Link>
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <RiskGauge probability={result.probability} threshold={result.threshold ?? 0.2} />
            {result.top_factors && result.top_factors.length > 0 && (
              <ShapChart
                factors={result.top_factors}
                units={result.shap_units ?? "log-odds"}
              />
            )}
          </div>

          <ResultAnalytics
            probability={result.probability}
            threshold={result.threshold ?? 0.2}
            factors={result.top_factors ?? []}
            cohortPositiveRate={cohortRate}
          />

          <p className="rounded-xl border border-[#08482D]/15 bg-[#DAE7C7]/45 px-4 py-2.5 text-xs text-[#08482D]">
            {result.notice ??
              "Educational screening aid only — not a medical diagnosis tool. For chest pain or trouble breathing, call 112 (India)."}
          </p>
        </section>
      )}
    </div>
  );
}
