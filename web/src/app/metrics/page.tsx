"use client";

import { useEffect, useState } from "react";
import { CalibrationChart } from "@/components/CalibrationChart";
import { RocCurve } from "@/components/RocCurve";

interface TabularMetrics {
  model_version: string;
  selected_model: string;
  sklearn_version: string;
  dataset: {
    source: string;
    raw_rows: number;
    duplicates_removed: number;
    rows_after_dedup?: number;
    rows_after_cleaning?: number;
    positive_rate: number;
  };
  skipped_models: string[];
  cv_comparison: Record<
    string,
    {
      threshold: number;
      oof_metrics: {
        recall: number;
        precision: number;
        f1: number;
        roc_auc: number;
        brier: number;
      };
    }
  >;
  split?: {
    train_rows: number;
    test_rows: number;
    cv_folds: number;
  };
  held_out_test: {
    threshold: number;
    recall: number;
    precision: number;
    f1: number;
    roc_auc: number;
    brier_score: number;
    bootstrap_95_ci?: Record<string, [number, number]>;
    per_cohort?: Record<
      string,
      {
        n?: number;
        test_rows?: number;
        positive_rate: number;
        roc_auc: number | null;
        recall: number;
        precision: number;
        f1: number;
        brier_score?: number;
      }
    >;
    roc_curve?: { fpr: number[]; tpr: number[] };
    confusion_matrix: { labels: string[]; matrix: number[][] };
    calibration_curve: {
      mean_predicted_probability: number[];
      fraction_of_positives: number[];
    };
  };
  disclaimer: string;
}

export default function MetricsPage() {
  const [tabular, setTabular] = useState<TabularMetrics | null>(null);
  const [cardio70k, setCardio70k] = useState<TabularMetrics | null>(null);
  const [brfss, setBrfss] = useState<TabularMetrics | null>(null);
  const [ecg, setEcg] = useState<Record<string, unknown> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/metrics", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        setTabular(d.tabular ?? null);
        setCardio70k(d.cardio70k ?? null);
        setBrfss(d.brfss ?? null);
        setEcg(d.ecg ?? null);
      })
      .catch(() => setError("Unable to load saved metrics."))
      .finally(() => setLoading(false));
  }, []);

  const sortedModels = tabular
    ? Object.entries(tabular.cv_comparison).sort(
        (a, b) => b[1].oof_metrics.roc_auc - a[1].oof_metrics.roc_auc
      )
    : [];

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="animate-fade-up">
        <span className="inline-flex rounded-full bg-[#DAE7C7] px-3 py-0.5 text-xs font-medium text-[#08482D]">
          Verified Benchmarks · {sortedModels.length || 8} Models Compared
        </span>
        <h1 className="font-display mt-2 text-3xl font-bold text-[#101410]">
          Model Performance &amp; Analysis
        </h1>
        <p className="mt-1 text-sm text-[#5E5E61]">
          Loaded live from saved evaluation JSON — model and threshold selected on 5-fold stratified CV (train only), then evaluated once on held-out test data.
        </p>
      </div>

      {loading && (
        <div className="mt-8 grid gap-4 sm:grid-cols-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="skeleton-shimmer h-20 rounded-xl" />
          ))}
        </div>
      )}

      {error && (
        <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {tabular && !loading && (
        <section className="studio-card animate-fade-up mt-8 space-y-8 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#08482D]">
                Tabular Screening Model
              </p>
              <h2 className="font-display text-xl font-bold text-[#101410]">
                {tabular.model_version}
              </h2>
              <p className="text-xs text-[#5E5E61]">
                {tabular.dataset.source} · {tabular.dataset.rows_after_dedup} rows ({tabular.dataset.duplicates_removed} duplicates removed) · scikit-learn {tabular.sklearn_version}
              </p>
            </div>
            <span className="rounded-full bg-[#08482D] px-3.5 py-1 text-xs font-semibold text-[#DAE7C7]">
              Selected: {tabular.selected_model} (thr {tabular.held_out_test.threshold})
            </span>
          </div>

          {/* Held-out test KPIs with 95% bootstrap CIs */}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {(
              [
                ["ROC-AUC", tabular.held_out_test.roc_auc, "roc_auc"],
                ["Recall", tabular.held_out_test.recall, "recall"],
                ["Precision", tabular.held_out_test.precision, "precision"],
                ["F1 Score", tabular.held_out_test.f1, "f1"],
                ["Brier Score", tabular.held_out_test.brier_score, null],
              ] as const
            ).map(([label, val, ciKey], idx) => {
              const ci = ciKey ? tabular.held_out_test.bootstrap_95_ci?.[ciKey] : undefined;
              return (
                <div
                  key={label}
                  className={`animate-fade-up animate-stagger-${idx + 1} rounded-xl border border-[#08482D]/12 bg-[#F5F8EF] p-3.5 text-center`}
                >
                  <p className="text-[11px] font-medium text-[#5E5E61]">{label} (test)</p>
                  <p className="font-display mt-1 text-2xl font-bold text-[#08482D]">
                    {Number(val).toFixed(4)}
                  </p>
                  {ci && (
                    <p className="mt-0.5 font-mono text-[10px] text-[#5E5E61]">
                      95% CI [{ci[0].toFixed(2)}, {ci[1].toFixed(2)}]
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          {/* Interactive curves + Confusion Matrix */}
          <div className="flex flex-wrap items-start gap-6">
            {tabular.held_out_test.roc_curve && (
              <RocCurve
                fpr={tabular.held_out_test.roc_curve.fpr}
                tpr={tabular.held_out_test.roc_curve.tpr}
                auc={tabular.held_out_test.roc_auc}
              />
            )}
            <CalibrationChart
              meanPredicted={tabular.held_out_test.calibration_curve.mean_predicted_probability}
              observedFraction={tabular.held_out_test.calibration_curve.fraction_of_positives}
              brierScore={tabular.held_out_test.brier_score}
            />
            <div>
              <h3 className="text-sm font-semibold text-[#101410]">
                Confusion Matrix (Test, n={tabular.split?.test_rows ?? "—"})
              </h3>
              <div className="mt-3 grid w-56 grid-cols-2 gap-2 text-center text-xs">
                <div className="rounded-xl border border-[#08482D]/20 bg-[#DAE7C7]/60 p-3">
                  <p className="text-[10px] font-medium uppercase text-[#08482D]">TN</p>
                  <p className="font-display text-2xl font-bold text-[#08482D]">
                    {tabular.held_out_test.confusion_matrix.matrix[0][0]}
                  </p>
                </div>
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                  <p className="text-[10px] font-medium uppercase text-amber-800">FP</p>
                  <p className="font-display text-2xl font-bold text-amber-900">
                    {tabular.held_out_test.confusion_matrix.matrix[0][1]}
                  </p>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
                  <p className="text-[10px] font-medium uppercase text-rose-800">FN</p>
                  <p className="font-display text-2xl font-bold text-rose-900">
                    {tabular.held_out_test.confusion_matrix.matrix[1][0]}
                  </p>
                </div>
                <div className="rounded-xl border border-[#08482D]/20 bg-[#DAE7C7]/60 p-3">
                  <p className="text-[10px] font-medium uppercase text-[#08482D]">TP</p>
                  <p className="font-display text-2xl font-bold text-[#08482D]">
                    {tabular.held_out_test.confusion_matrix.matrix[1][1]}
                  </p>
                </div>
              </div>
              <p className="mt-3 max-w-[224px] text-[11px] leading-relaxed text-[#5E5E61]">
                On this small cohort (n={tabular.dataset.rows_after_dedup}), simpler calibrated models resist overfitting and outperform deeper nets in cross-validation.
              </p>
            </div>
          </div>

          {/* Per-cohort hospital generalization breakdown */}
          {tabular.held_out_test.per_cohort && (
            <div>
              <h3 className="text-sm font-semibold text-[#101410]">
                Multi-Center Hospital Breakdown (Held-Out Test)
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {Object.entries(tabular.held_out_test.per_cohort).map(([cohort, cm]) => (
                  <div
                    key={cohort}
                    className="rounded-xl border border-[#08482D]/15 bg-[#F5F8EF]/70 p-4"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-[#08482D]">
                      {cohort} (n={cm.test_rows})
                    </p>
                    <p className="font-display mt-1 text-2xl font-bold text-[#101410]">
                      {cm.roc_auc !== null ? `AUC ${cm.roc_auc.toFixed(3)}` : "n/a"}
                    </p>
                    <p className="mt-1 text-[11px] text-[#5E5E61]">
                      F1 {cm.f1.toFixed(3)} · Rec {cm.recall.toFixed(3)} · Prec {cm.precision.toFixed(3)}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* All 8 models leaderboard */}
          <div>
            <h3 className="text-sm font-semibold text-[#101410]">
              5-Fold Stratified CV Leaderboard (Ranked by OOF ROC-AUC, Train Split Only)
            </h3>
            <div className="mt-3 grid gap-2.5 md:grid-cols-2">
              {sortedModels.map(([name, m], rank) => {
                const isWinner = name === tabular.selected_model;
                const pct = Math.round(m.oof_metrics.roc_auc * 100);
                return (
                  <div
                    key={name}
                    className={`rounded-xl border p-3.5 ${
                      isWinner
                        ? "border-[#08482D]/45 bg-[#DAE7C7]/50"
                        : "border-[#08482D]/10 bg-[#F5F8EF]/55"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#101410]">
                        #{rank + 1} {name} {isWinner ? "★ Selected" : ""}
                      </span>
                      <span className="font-mono font-semibold text-[#08482D]">
                        AUC {m.oof_metrics.roc_auc.toFixed(4)}
                      </span>
                    </div>
                    <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white">
                      <div
                        className="animate-bar-grow h-full origin-left rounded-full bg-[#08482D]"
                        style={{ width: `${pct}%`, animationDelay: `${rank * 40}ms` }}
                      />
                    </div>
                    <p className="mt-1.5 text-[11px] text-[#5E5E61]">
                      F1 {m.oof_metrics.f1.toFixed(4)} · Recall {m.oof_metrics.recall.toFixed(4)} · Precision {m.oof_metrics.precision.toFixed(4)} · Brier {m.oof_metrics.brier.toFixed(4)} · Thr {m.threshold.toFixed(2)}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
            {tabular.disclaimer}
          </p>
        </section>
      )}

      {cardio70k && !loading && (
        <section className="studio-card animate-fade-up mt-6 space-y-6 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#08482D]">
                Large-Scale Everyday Vitals Model (70K Dataset)
              </p>
              <h2 className="font-display text-xl font-bold text-[#101410]">
                {cardio70k.model_version}
              </h2>
              <p className="text-xs text-[#5E5E61]">
                {cardio70k.dataset.source} · {(cardio70k.dataset.rows_after_cleaning ?? cardio70k.dataset.rows_after_dedup)?.toLocaleString()} cleaned rows (test n={cardio70k.split?.test_rows?.toLocaleString()})
              </p>
            </div>
            <span className="rounded-full bg-[#08482D] px-3.5 py-1 text-xs font-semibold text-[#DAE7C7]">
              Selected: {cardio70k.selected_model} (thr {cardio70k.held_out_test.threshold})
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {(
              [
                ["ROC-AUC", cardio70k.held_out_test.roc_auc, "roc_auc"],
                ["Recall", cardio70k.held_out_test.recall, "recall"],
                ["Precision", cardio70k.held_out_test.precision, "precision"],
                ["F1 Score", cardio70k.held_out_test.f1, "f1"],
                ["Brier Score", cardio70k.held_out_test.brier_score, null],
              ] as const
            ).map(([label, val, ciKey]) => {
              const ci = ciKey ? cardio70k.held_out_test.bootstrap_95_ci?.[ciKey] : undefined;
              return (
                <div key={label} className="rounded-xl border border-[#08482D]/12 bg-[#F5F8EF] p-3.5 text-center">
                  <p className="text-[11px] font-medium text-[#5E5E61]">{label} (test)</p>
                  <p className="font-display mt-1 text-2xl font-bold text-[#08482D]">
                    {Number(val).toFixed(4)}
                  </p>
                  {ci && (
                    <p className="mt-0.5 font-mono text-[10px] text-[#5E5E61]">
                      95% CI [{ci[0].toFixed(3)}, {ci[1].toFixed(3)}]
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-start gap-6">
            {cardio70k.held_out_test.roc_curve && (
              <RocCurve
                fpr={cardio70k.held_out_test.roc_curve.fpr}
                tpr={cardio70k.held_out_test.roc_curve.tpr}
                auc={cardio70k.held_out_test.roc_auc}
              />
            )}
            <CalibrationChart
              meanPredicted={cardio70k.held_out_test.calibration_curve.mean_predicted_probability}
              observedFraction={cardio70k.held_out_test.calibration_curve.fraction_of_positives}
              brierScore={cardio70k.held_out_test.brier_score}
            />
          </div>

          <div className="grid gap-2.5 md:grid-cols-2">
            {Object.entries(cardio70k.cv_comparison)
              .sort((a, b) => b[1].oof_metrics.roc_auc - a[1].oof_metrics.roc_auc)
              .map(([name, m], rank) => (
                <div
                  key={name}
                  className={`rounded-xl border p-3.5 ${
                    name === cardio70k.selected_model
                      ? "border-[#08482D]/45 bg-[#DAE7C7]/50"
                      : "border-[#08482D]/10 bg-[#F5F8EF]/55"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#101410]">
                      #{rank + 1} {name} {name === cardio70k.selected_model ? "★ Selected" : ""}
                    </span>
                    <span className="font-mono font-semibold text-[#08482D]">
                      AUC {m.oof_metrics.roc_auc.toFixed(4)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#5E5E61]">
                    F1 {m.oof_metrics.f1.toFixed(4)} · Recall {m.oof_metrics.recall.toFixed(4)} · Prec {m.oof_metrics.precision.toFixed(4)} · Brier {m.oof_metrics.brier.toFixed(4)} · Thr {m.threshold.toFixed(2)}
                  </p>
                </div>
              ))}
          </div>
        </section>
      )}

      {brfss && !loading && (
        <section className="studio-card animate-fade-up animate-stagger-2 mt-6 space-y-6 p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <span className="inline-flex rounded-full bg-[#DAE7C7] px-3 py-0.5 text-[11px] font-semibold text-[#08482D]">
                Large-Scale Population Model · {brfss.dataset.rows_after_cleaning?.toLocaleString() ?? "881,450"} Rows
              </span>
              <h2 className="font-display mt-1.5 text-xl font-bold text-[#101410]">
                CDC BRFSS Combined 3-Cohort (2015 + 2020 + 2021)
              </h2>
              <p className="mt-0.5 text-xs text-[#5E5E61]">
                {brfss.dataset.source} · Positive rate {(brfss.dataset.positive_rate * 100).toFixed(2)}% · Active: <code>{brfss.model_version}</code>
              </p>
            </div>
            <span className="rounded-full border border-[#08482D]/20 bg-white px-3 py-1 text-[11px] font-semibold text-[#08482D]">
              Test split: {brfss.split?.test_rows.toLocaleString()} rows
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {(
              [
                ["ROC-AUC", brfss.held_out_test.roc_auc, "roc_auc"],
                ["Recall", brfss.held_out_test.recall, "recall"],
                ["Precision", brfss.held_out_test.precision, "precision"],
                ["F1 Score", brfss.held_out_test.f1, "f1"],
                ["Brier Score", brfss.held_out_test.brier_score, null],
              ] as const
            ).map(([label, val, ciKey]) => {
              const ci = ciKey ? brfss.held_out_test.bootstrap_95_ci?.[ciKey] : undefined;
              return (
                <div key={label} className="rounded-xl border border-[#08482D]/12 bg-[#F5F8EF] p-3.5 text-center">
                  <p className="text-[11px] font-medium text-[#5E5E61]">{label} (test)</p>
                  <p className="font-display mt-1 text-2xl font-bold text-[#08482D]">
                    {Number(val).toFixed(4)}
                  </p>
                  {ci && (
                    <p className="mt-0.5 font-mono text-[10px] text-[#5E5E61]">
                      95% CI [{ci[0].toFixed(3)}, {ci[1].toFixed(3)}]
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-start gap-6">
            {brfss.held_out_test.roc_curve && (
              <RocCurve
                fpr={brfss.held_out_test.roc_curve.fpr}
                tpr={brfss.held_out_test.roc_curve.tpr}
                auc={brfss.held_out_test.roc_auc}
              />
            )}
            <CalibrationChart
              meanPredicted={brfss.held_out_test.calibration_curve.mean_predicted_probability}
              observedFraction={brfss.held_out_test.calibration_curve.fraction_of_positives}
              brierScore={brfss.held_out_test.brier_score}
            />
          </div>

          {brfss.held_out_test.per_cohort && (
            <div className="grid gap-3 sm:grid-cols-3">
              {Object.entries(brfss.held_out_test.per_cohort).map(([cohort, cm]) => (
                <div key={cohort} className="rounded-xl border border-[#08482D]/12 bg-[#F5F8EF] p-3.5">
                  <p className="text-xs font-semibold text-[#101410]">{cohort}</p>
                  <p className="font-display mt-1 text-lg font-bold text-[#08482D]">
                    AUC {cm.roc_auc?.toFixed(4) ?? "—"}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#5E5E61]">
                    n={(cm.n ?? cm.test_rows ?? 0).toLocaleString()} · Rec {cm.recall.toFixed(4)} · Brier {cm.brier_score?.toFixed(4) ?? "—"}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="grid gap-2.5 md:grid-cols-2">
            {Object.entries(brfss.cv_comparison)
              .sort((a, b) => b[1].oof_metrics.roc_auc - a[1].oof_metrics.roc_auc)
              .map(([name, m], rank) => (
                <div
                  key={name}
                  className={`rounded-xl border p-3.5 ${
                    name === brfss.selected_model
                      ? "border-[#08482D]/45 bg-[#DAE7C7]/50"
                      : "border-[#08482D]/10 bg-[#F5F8EF]/55"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-[#101410]">
                      #{rank + 1} {name} {name === brfss.selected_model ? "★ Selected" : ""}
                    </span>
                    <span className="font-mono font-semibold text-[#08482D]">
                      AUC {m.oof_metrics.roc_auc.toFixed(4)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-[#5E5E61]">
                    F1 {m.oof_metrics.f1.toFixed(4)} · Recall {m.oof_metrics.recall.toFixed(4)} · Prec {m.oof_metrics.precision.toFixed(4)} · Brier {m.oof_metrics.brier.toFixed(4)} · Thr {m.threshold.toFixed(2)}
                  </p>
                </div>
              ))}
          </div>
        </section>
      )}

      <section className="studio-card animate-fade-up animate-stagger-2 mt-6 p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#08482D]">
          ECG 1D CNN (PTB-XL 100 Hz)
        </p>
        {ecg ? (
          <pre className="mt-3 overflow-x-auto rounded-xl bg-[#F5F8EF] p-4 text-xs text-[#101410]">
            {JSON.stringify(ecg, null, 2)}
          </pre>
        ) : (
          <p className="mt-2 text-sm text-[#5E5E61]">
            Not trained yet (zero invented metrics). Download PTB-XL v1.0.3 and run{" "}
            <code className="rounded bg-[#DAE7C7]/60 px-1.5 py-0.5 text-xs text-[#08482D]">
              python3 ml/training/train_ecg.py --ptbxl-dir /path/to/ptb-xl
            </code>{" "}
            to add real fold-10 multi-label metrics.
          </p>
        )}
      </section>
    </main>
  );
}
