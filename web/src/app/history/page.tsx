"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ShareReportButton } from "@/components/ShareReportButton";
import { ShapChart, type ShapFactor } from "@/components/ShapChart";
import { TrendSparkline } from "@/components/TrendSparkline";

interface AssessmentItem {
  id: string;
  probability: number;
  model_version: string;
  created_at: string;
  inputs?: Record<string, unknown>;
  explanation?: {
    threshold?: number;
    shap_units?: string;
    shap_baseline_note?: string;
    top_factors?: ShapFactor[];
  };
}

interface HistoryData {
  assessments: AssessmentItem[];
  ecg_results: {
    id: string;
    labels: string[];
    probabilities: Record<string, number>;
    created_at: string;
  }[];
  chats: {
    id: string;
    question: string;
    answer: string;
    created_at: string;
  }[];
}

export default function HistoryPage() {
  const [data, setData] = useState<HistoryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "above" | "below">("all");
  const [query, setQuery] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/history", { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) {
          throw new Error(d.detail ?? "Please log in to view history.");
        }
        return d as HistoryData;
      })
      .then(setData)
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    if (!data) return [];
    return data.assessments.filter((a) => {
      const thr = a.explanation?.threshold ?? 0.5;
      if (filter === "above" && a.probability < thr) return false;
      if (filter === "below" && a.probability >= thr) return false;
      if (query.trim()) {
        const q = query.toLowerCase();
        return (
          a.model_version.toLowerCase().includes(q) ||
          new Date(a.created_at).toLocaleString().toLowerCase().includes(q) ||
          a.id.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [data, filter, query]);

  function csvCell(val: string): string {
    const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
    return `"${safe.replaceAll('"', '""')}"`;
  }

  function exportCsv() {
    if (!data || data.assessments.length === 0) return;
    const headers = ["id", "created_at", "probability", "threshold", "model_version"];
    const rows = data.assessments.map((a) => [
      csvCell(a.id),
      csvCell(a.created_at),
      csvCell(a.probability.toFixed(6)),
      csvCell(String(a.explanation?.threshold ?? 0.5)),
      csvCell(a.model_version),
    ]);
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "cardioassist-history.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="animate-fade-up flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex rounded-full bg-[#DAE7C7] px-3 py-0.5 text-xs font-medium text-[#08482D]">
            Private Records
          </span>
          <h1 className="font-display mt-2 text-3xl font-bold text-[#101410]">
            Your Screening History
          </h1>
          <p className="mt-1 text-sm text-[#5E5E61]">
            Educational screening aid only — not a medical diagnosis. Visible only to your account.
          </p>
        </div>
        {data && data.assessments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <a
              href="/api/history/excel"
              className="btn-forest rounded-full px-4 py-2 text-xs font-semibold"
            >
              Export Excel (.xlsx) &#8595;
            </a>
            <button
              type="button"
              onClick={exportCsv}
              className="rounded-full border border-[#08482D]/20 bg-white px-4 py-2 text-xs font-semibold text-[#08482D] transition hover:bg-[#DAE7C7]/50"
            >
              Export CSV &#8595;
            </button>
          </div>
        )}
      </div>

      {loading && (
        <div className="mt-8 space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="skeleton-shimmer h-16 rounded-2xl border border-[#08482D]/10" />
          ))}
        </div>
      )}

      {error && (
        <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}{" "}
          <Link href="/login" className="font-semibold underline">
            Log in
          </Link>
        </div>
      )}

      {data && !loading && (
        <div className="mt-8 space-y-8">
          <TrendSparkline items={data.assessments} />
          <section className="studio-card animate-fade-up p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-semibold text-[#101410]">
                Risk Assessments ({filtered.length}/{data.assessments.length})
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="search"
                  placeholder="Filter by date or version..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="rounded-full border border-[#08482D]/20 bg-[#F5F8EF] px-3 py-1 text-xs focus:border-[#08482D] focus:outline-none"
                />
                {(["all", "above", "below"] as const).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`rounded-full px-3 py-1 text-xs font-medium capitalize transition ${
                      filter === key
                        ? "bg-[#08482D] text-white"
                        : "border border-[#08482D]/15 bg-white text-[#5E5E61] hover:bg-[#DAE7C7]/40"
                    }`}
                  >
                    {key === "all" ? "All" : key === "above" ? "Above thr" : "Below thr"}
                  </button>
                ))}
              </div>
            </div>

            {filtered.length === 0 ? (
              <div className="mt-5 rounded-xl border border-dashed border-[#08482D]/25 bg-[#F5F8EF]/60 p-6 text-center text-sm text-[#5E5E61]">
                No matching assessments yet.{" "}
                <Link href="/assess" className="font-semibold text-[#08482D] underline">
                  Run a screening
                </Link>
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {filtered.map((a) => {
                  const thr = a.explanation?.threshold ?? 0.5;
                  const above = a.probability >= thr;
                  const open = expandedId === a.id;
                  return (
                    <div
                      key={a.id}
                      className="overflow-visible rounded-xl border border-[#08482D]/12 bg-[#F5F8EF]/40 transition hover:border-[#08482D]/30"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                        <div className="flex items-center gap-3">
                          <span className="font-display text-xl font-bold text-[#101410]">
                            {(a.probability * 100).toFixed(1)}%
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                              above
                                ? "bg-rose-100 text-rose-800"
                                : "bg-[#DAE7C7] text-[#08482D]"
                            }`}
                          >
                            {above ? "Above threshold" : "Below threshold"}
                          </span>
                          <span className="text-xs text-[#5E5E61]">
                            {new Date(a.created_at).toLocaleString()}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setExpandedId(open ? null : a.id)}
                            className="rounded-full border border-[#08482D]/20 bg-white px-3 py-1 text-xs font-medium text-[#101410] hover:bg-[#DAE7C7]/40"
                          >
                            {open ? "Hide SHAP" : "Inspect SHAP"}
                          </button>
                          <a
                            href={`/api/report/${a.id}`}
                            className="btn-forest rounded-full px-3 py-1 text-xs font-medium"
                          >
                            PDF &#8595;
                          </a>
                          <a
                            href={`/api/report/${a.id}/excel`}
                            className="rounded-full border border-[#08482D]/25 bg-white px-3 py-1 text-xs font-medium text-[#08482D] hover:bg-[#DAE7C7]/50"
                          >
                            Excel &#8595;
                          </a>
                          <ShareReportButton assessmentId={a.id} />
                        </div>
                      </div>
                      {open && a.explanation?.top_factors && (
                        <div className="border-t border-[#08482D]/10 bg-white p-4">
                          <p className="mb-3 text-[11px] text-[#5E5E61]">
                            Model: <strong>{a.model_version}</strong> · {a.explanation.shap_baseline_note}
                          </p>
                          <ShapChart
                            factors={a.explanation.top_factors}
                            units={a.explanation.shap_units ?? "log-odds"}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="studio-card animate-fade-up animate-stagger-2 p-6">
            <h2 className="text-base font-semibold text-[#101410]">
              ECG Analyses ({data.ecg_results.length})
            </h2>
            {data.ecg_results.length === 0 ? (
              <p className="mt-2 text-sm text-[#5E5E61]">No ECG results saved yet.</p>
            ) : (
              <ul className="mt-4 divide-y divide-[#08482D]/10 text-sm">
                {data.ecg_results.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                    <span className="text-[#5E5E61]">
                      {new Date(e.created_at).toLocaleString()}
                    </span>
                    <span className="font-medium text-[#101410]">
                      {e.labels.length ? e.labels.join(", ") : "None above threshold"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="studio-card animate-fade-up animate-stagger-3 p-6">
            <h2 className="text-base font-semibold text-[#101410]">
              Guideline Chats ({data.chats.length})
            </h2>
            {data.chats.length === 0 ? (
              <p className="mt-2 text-sm text-[#5E5E61]">No chats saved yet.</p>
            ) : (
              <ul className="mt-4 divide-y divide-[#08482D]/10 text-sm">
                {data.chats.map((c) => (
                  <li key={c.id} className="py-3">
                    <p className="font-medium text-[#101410]">{c.question}</p>
                    <p className="mt-1 text-xs text-[#5E5E61]">{c.answer}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
