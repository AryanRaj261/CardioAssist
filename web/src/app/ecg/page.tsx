"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { EcgPlot } from "@/components/EcgPlot";

interface EcgResponse {
  id: string;
  labels: string[];
  probabilities: Record<string, number>;
  thresholds: Record<string, number>;
  gradcam_target: string;
  gradcam: number[];
  signals: Record<string, number[]>;
  sampling_rate_hz: number;
  model_version: string;
  notice: string;
}

export default function EcgPage() {
  const [heaFile, setHeaFile] = useState<File | null>(null);
  const [datFile, setDatFile] = useState<File | null>(null);
  const [result, setResult] = useState<EcgResponse | null>(null);
  const [ecgTrained, setEcgTrained] = useState<boolean | null>(null);
  const [showDemoWave, setShowDemoWave] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Synthetic textbook P-QRS-T demo wave strictly for UI exploration (never presented as a prediction).
  function buildDemoSignals() {
    const n = 250;
    const makeLead = (scale: number, phase: number) =>
      Array.from({ length: n }, (_, i) => {
        const t = ((i + phase) % 50) / 50;
        const p = 0.14 * Math.exp(-Math.pow((t - 0.18) / 0.04, 2));
        const q = -0.18 * Math.exp(-Math.pow((t - 0.36) / 0.015, 2));
        const r = 1.05 * Math.exp(-Math.pow((t - 0.40) / 0.018, 2));
        const s = -0.28 * Math.exp(-Math.pow((t - 0.44) / 0.016, 2));
        const tw = 0.28 * Math.exp(-Math.pow((t - 0.66) / 0.06, 2));
        return Number(((p + q + r + s + tw) * scale).toFixed(4));
      });
    const gradcam = Array.from({ length: n }, (_, i) => {
      const t = (i % 50) / 50;
      return Number(Math.exp(-Math.pow((t - 0.40) / 0.07, 2)).toFixed(3));
    });
    return {
      signals: {
        I: makeLead(0.85, 0),
        II: makeLead(1.15, 2),
        III: makeLead(0.6, 5),
      },
      gradcam,
    };
  }

  useEffect(() => {
    fetch("/api/metrics", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setEcgTrained(Boolean(d?.ecg)))
      .catch(() => setEcgTrained(false));
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!heaFile || !datFile) {
      setError("Please select both a .hea header file and a .dat signal file.");
      return;
    }
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const form = new FormData();
      form.append("hea_file", heaFile);
      form.append("dat_file", datFile);
      const res = await fetch("/api/ecg", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setError(res.status === 401 ? "Please log in to upload ECG records." : data.detail ?? "ECG analysis failed.");
        return;
      }
      setResult(data as EcgResponse);
    } catch {
      setError("Network error while uploading ECG files.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="animate-fade-up flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex rounded-full bg-[#DAE7C7] px-3 py-0.5 text-xs font-medium text-[#08482D]">
            PyTorch 1D CNN · Grad-CAM
          </span>
          <h1 className="font-display mt-2 text-3xl font-bold text-[#101410]">
            12-Lead ECG Analysis
          </h1>
          <p className="mt-1 text-sm text-[#5E5E61]">
            Upload a PTB-XL compatible WFDB record (<code>.hea</code> + <code>.dat</code>, 100 Hz) for multi-label screening (NORM, MI, STTC, CD, HYP).
          </p>
        </div>
        {ecgTrained !== null && (
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              ecgTrained ? "bg-[#DAE7C7] text-[#08482D]" : "bg-amber-100 text-amber-900"
            }`}
          >
            {ecgTrained ? "ECG Weights Loaded" : "Checkpoint Not Trained Yet"}
          </span>
        )}
      </div>

      {ecgTrained === false && (
        <div className="animate-fade-up mt-5 space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Honest status:</strong> No fake ECG predictions are served. Download PTB-XL v1.0.3 and run{" "}
              <code className="rounded bg-white/80 px-1.5 py-0.5 font-mono text-[11px]">
                python3 ml/training/train_ecg.py --ptbxl-dir /path/to/ptb-xl
              </code>{" "}
              to enable live inference.
            </span>
            <button
              type="button"
              onClick={() => setShowDemoWave((v) => !v)}
              className="rounded-full border border-[#08482D]/25 bg-white px-3.5 py-1 text-[11px] font-semibold text-[#08482D] hover:bg-[#DAE7C7]/60"
            >
              {showDemoWave ? "Hide Waveform Preview" : "Open Waveform Plot Preview"}
            </button>
          </div>
          {showDemoWave && (
            <div className="rounded-xl border border-[#08482D]/15 bg-white p-4">
              <p className="mb-2 text-[11px] font-semibold text-[#08482D]">
                Educational Reference P-QRS-T Waveform Preview (Not a Patient Scan or Prediction)
              </p>
              <EcgPlot
                signals={buildDemoSignals().signals}
                gradcam={buildDemoSignals().gradcam}
                targetLabel="QRS demo region"
                samplingRateHz={100}
              />
            </div>
          )}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="studio-card animate-fade-up animate-stagger-1 mt-6 space-y-4 p-6"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block rounded-xl border border-dashed border-[#08482D]/25 bg-[#F5F8EF]/70 p-4 text-sm">
            <span className="font-semibold text-[#101410]">Header File (.hea)</span>
            <p className="mt-0.5 text-xs text-[#5E5E61]">{heaFile ? heaFile.name : "Select WFDB header"}</p>
            <input
              type="file"
              accept=".hea"
              required
              onChange={(e) => setHeaFile(e.target.files?.[0] ?? null)}
              className="mt-3 block w-full text-xs text-[#5E5E61]"
            />
          </label>
          <label className="block rounded-xl border border-dashed border-[#08482D]/25 bg-[#F5F8EF]/70 p-4 text-sm">
            <span className="font-semibold text-[#101410]">Signal File (.dat)</span>
            <p className="mt-0.5 text-xs text-[#5E5E61]">{datFile ? datFile.name : "Select WFDB signal"}</p>
            <input
              type="file"
              accept=".dat"
              required
              onChange={(e) => setDatFile(e.target.files?.[0] ?? null)}
              className="mt-3 block w-full text-xs text-[#5E5E61]"
            />
          </label>
        </div>

        {error && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
            {error}{" "}
            {error.toLowerCase().includes("log in") && (
              <Link href="/login" className="font-semibold underline">
                Log in &#8594;
              </Link>
            )}
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="btn-forest rounded-full px-6 py-2.5 text-sm font-semibold disabled:opacity-50"
        >
          {loading ? "Running 1D CNN + Grad-CAM..." : "Analyze WFDB Record"}
        </button>
      </form>

      {result && (
        <section className="studio-card animate-fade-up mt-8 space-y-6 p-6">
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950">
            {result.notice}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-[#101410]">Predicted Classes</h2>
              <div className="mt-2 flex flex-wrap gap-2">
                {result.labels.length > 0 ? (
                  result.labels.map((lbl) => (
                    <span
                      key={lbl}
                      className="rounded-full bg-[#DAE7C7] px-3 py-1 text-xs font-semibold text-[#08482D]"
                    >
                      {lbl}
                    </span>
                  ))
                ) : (
                  <span className="text-sm text-[#5E5E61]">No classes exceeded threshold</span>
                )}
              </div>
            </div>
            <p className="text-xs text-[#5E5E61]">
              Model: {result.model_version} · {result.sampling_rate_hz} Hz
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-5">
            {Object.entries(result.probabilities).map(([lbl, prob]) => (
              <div key={lbl} className="rounded-xl border border-[#08482D]/12 bg-[#F5F8EF] p-3 text-center">
                <p className="text-xs font-semibold text-[#5E5E61]">{lbl}</p>
                <p className="font-display mt-1 text-xl font-bold text-[#08482D]">
                  {(prob * 100).toFixed(1)}%
                </p>
                <p className="text-[11px] text-[#5E5E61]">
                  thr {(Number(result.thresholds[lbl] ?? 0.5) * 100).toFixed(0)}%
                </p>
              </div>
            ))}
          </div>

          <EcgPlot
            signals={result.signals}
            gradcam={result.gradcam}
            targetLabel={result.gradcam_target}
            samplingRateHz={result.sampling_rate_hz}
          />
        </section>
      )}
    </main>
  );
}
