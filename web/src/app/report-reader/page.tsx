"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

interface ExtractedField {
  value: number;
  raw_match: string;
  confidence: string;
  unit: string;
}

export default function ReportReaderPage() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [meta, setMeta] = useState<Record<string, ExtractedField>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function runExtract(selected: File) {
    setError(null);
    setLoading(true);
    try {
      const form = new FormData();
      form.append("file", selected);
      const res = await fetch("/api/report/extract", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setError(res.status === 401 ? "Please log in to use the Lab Report Reader." : data.detail ?? "Extraction failed.");
        return;
      }
      setMeta(data.fields ?? {});
      setFields(
        Object.fromEntries(
          Object.entries(data.fields ?? {}).map(([k, v]) => [k, String((v as ExtractedField).value)])
        )
      );
      setNotice(data.notice ?? null);
    } catch {
      setError("Network error while extracting report values.");
    } finally {
      setLoading(false);
    }
  }

  function handleConfirmAndContinue() {
    sessionStorage.setItem("cardioassist_prefill", JSON.stringify(fields));
    router.push("/assess");
  }

  async function handleTrySample() {
    setError(null);
    setLoading(true);
    try {
      const pdfRes = await fetch("/api/report/sample-pdf", { cache: "no-store" });
      if (!pdfRes.ok) {
        setError("Could not generate sample PDF.");
        return;
      }
      const blob = await pdfRes.blob();
      const sampleFile = new File([blob], "sample-demo-lab-report.pdf", {
        type: "application/pdf",
      });
      setFile(sampleFile);
      await runExtract(sampleFile);
    } catch {
      setError("Network error while testing sample PDF.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="animate-fade-up">
        <span className="inline-flex rounded-full bg-[#DAE7C7] px-3 py-0.5 text-xs font-medium text-[#08482D]">
          PyMuPDF + OCR
        </span>
        <h1 className="font-display mt-2 text-3xl font-bold text-[#101410]">
          Lab Report Reader
        </h1>
        <p className="mt-1 text-sm text-[#5E5E61]">
          Drag and drop a PDF or PNG/JPEG lab report to extract candidate values. Every value must be reviewed and confirmed before screening.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (file) void runExtract(file);
        }}
        className="studio-card animate-fade-up animate-stagger-1 mt-6 space-y-4 p-6"
      >
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const dropped = e.dataTransfer.files?.[0];
            if (dropped) {
              setFile(dropped);
              void runExtract(dropped);
            }
          }}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition ${
            dragOver
              ? "border-[#08482D] bg-[#DAE7C7]/45"
              : "border-[#08482D]/25 bg-[#F5F8EF]/70"
          }`}
        >
          <p className="text-sm font-medium text-[#101410]">
            {file ? file.name : "Drop your PDF, PNG, or JPEG report here"}
          </p>
          <p className="mt-1 text-xs text-[#5E5E61]">Max 10 MB · Text PDFs work immediately</p>
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="mt-4 text-xs text-[#5E5E61]"
          />
        </div>

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}{" "}
            {error.toLowerCase().includes("log in") && (
              <Link href="/login" className="font-semibold underline">
                Log in &#8594;
              </Link>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={loading || !file}
            className="btn-forest rounded-full px-6 py-2.5 text-sm font-semibold disabled:opacity-45"
          >
            {loading ? "Extracting values..." : "Extract Candidate Values"}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void handleTrySample()}
            className="rounded-full border border-[#08482D]/25 bg-white px-5 py-2.5 text-xs font-semibold text-[#08482D] transition hover:bg-[#DAE7C7]/50 disabled:opacity-45"
          >
            Try Sample Demo PDF
          </button>
          <a
            href="/api/report/sample-pdf"
            target="_blank"
            rel="noreferrer"
            className="text-xs font-medium text-[#5E5E61] underline hover:text-[#08482D]"
          >
            View Sample PDF &#8599;
          </a>
        </div>
      </form>

      {Object.keys(meta).length > 0 && (
        <section className="studio-card animate-fade-up mt-8 p-6">
          {notice && (
            <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-950">
              {notice}
            </div>
          )}
          <h2 className="text-base font-semibold text-[#101410]">
            Confirm Extracted Values ({Object.keys(meta).length})
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#08482D]/15 text-xs uppercase text-[#5E5E61]">
                <tr>
                  <th className="py-2 pr-4">Field</th>
                  <th className="py-2 pr-4">Editable Value</th>
                  <th className="py-2 pr-4">Matched Source Text</th>
                  <th className="py-2">Confidence</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#08482D]/10">
                {Object.entries(meta).map(([key, info]) => (
                  <tr key={key}>
                    <td className="py-2.5 pr-4 font-medium text-[#101410]">
                      {key} <span className="text-xs font-normal text-[#5E5E61]">({info.unit})</span>
                    </td>
                    <td className="py-2.5 pr-4">
                      <input
                        value={fields[key] ?? ""}
                        onChange={(e) => setFields((prev) => ({ ...prev, [key]: e.target.value }))}
                        className="w-28 rounded-lg border border-[#08482D]/25 bg-[#F5F8EF] px-2.5 py-1 text-sm focus:border-[#08482D] focus:outline-none"
                      />
                    </td>
                    <td className="py-2.5 pr-4 text-xs text-[#5E5E61]">{info.raw_match}</td>
                    <td className="py-2.5">
                      <span className="rounded-full bg-[#DAE7C7] px-2.5 py-0.5 text-[11px] font-medium capitalize text-[#08482D]">
                        {info.confidence}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            onClick={handleConfirmAndContinue}
            className="btn-forest mt-5 rounded-full px-6 py-2.5 text-sm font-semibold"
          >
            Confirm &amp; Open Risk Form &#8594;
          </button>
        </section>
      )}
    </main>
  );
}
