import Link from "next/link";
import { redirect } from "next/navigation";
import { buildInternalHeaders, getApiBaseUrl } from "@/lib/proxy";
import { getSessionUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  let assessmentCount = 0;
  let ecgCount = 0;
  let chatCount = 0;
  let latestProb: number | null = null;
  let testAuc: number | null = null;
  let pgvectorReady = false;
  let ecgReady = false;

  try {
    const [histRes, metricsRes, healthRes] = await Promise.all([
      fetch(`${getApiBaseUrl()}/history`, { headers: buildInternalHeaders(user), cache: "no-store" }),
      fetch(`${getApiBaseUrl()}/metrics`, { headers: buildInternalHeaders(user), cache: "no-store" }),
      fetch(`${getApiBaseUrl()}/health`, { cache: "no-store" }),
    ]);
    if (histRes.ok) {
      const h = await histRes.json();
      assessmentCount = h.counts?.assessments ?? (h.assessments ?? []).length;
      ecgCount = h.counts?.ecg_results ?? (h.ecg_results ?? []).length;
      chatCount = h.counts?.chats ?? (h.chats ?? []).length;
      if ((h.assessments ?? []).length > 0) {
        latestProb = Number(h.assessments[0].probability);
      }
    }
    if (metricsRes.ok) {
      const m = await metricsRes.json();
      testAuc = m.tabular?.held_out_test?.roc_auc ?? null;
      ecgReady = Boolean(m.ecg);
    }
    if (healthRes.ok) {
      const hl = await healthRes.json();
      pgvectorReady = Boolean(hl.database?.pgvector_enabled);
    }
  } catch {
    // Gracefully show 0/offline badges without inventing data
  }

  const tiles = [
    {
      href: "/assess",
      title: "Risk Check & SHAP",
      badge: testAuc ? `Live · AUC ${testAuc.toFixed(3)}` : "Live",
      ready: true,
      desc: "Run an explainable UCI screening with top 5 SHAP factors, 112 safety check, and live PDF export.",
    },
    {
      href: "/assess#simulator",
      title: "What-If Risk Simulator",
      badge: "Interactive",
      ready: true,
      desc: "Drag blood pressure, cholesterol, max HR, and ST depression sliders to explore model response in real time.",
    },
    {
      href: "/report-reader",
      title: "Lab Report Reader",
      badge: "Live · PDF/OCR",
      ready: true,
      desc: "Drop a PDF or image report to extract candidate values and confirm them before transferring to the form.",
    },
    {
      href: "/ecg",
      title: "12-Lead ECG & Grad-CAM",
      badge: ecgReady ? "Model Ready" : "Needs PTB-XL",
      ready: ecgReady,
      desc: "Upload WFDB (.hea + .dat) files for multi-label classification and interactive Grad-CAM waveform inspection.",
    },
    {
      href: "/chat",
      title: "Guideline RAG Chat",
      badge: pgvectorReady ? "pgvector Ready" : "Setup Needed",
      ready: pgvectorReady,
      desc: "Ask heart-health questions grounded strictly in uploaded guideline passages with inline citations.",
    },
    {
      href: "/history",
      title: "History & PDF Reports",
      badge: `${assessmentCount} saved`,
      ready: true,
      desc: "Search past screenings, inspect saved SHAP factors, export CSV, and download owner-only PDF summaries.",
    },
    {
      href: "/metrics",
      title: "Model Performance",
      badge: "Real Metrics",
      ready: true,
      desc: "Inspect 5-fold stratified CV comparison (LogReg, XGBoost, MLP), confusion matrix, and calibration curve.",
    },
  ];

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="animate-fade-up flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex rounded-full bg-[#DAE7C7] px-3 py-0.5 text-xs font-medium text-[#08482D]">
            Customer Side · Personal Workspace
          </span>
          <h1 className="font-display mt-2 text-3xl font-bold tracking-tight text-[#101410]">
            Welcome to CardioAssist
          </h1>
          <p className="mt-1 text-sm text-[#5E5E61]">
            Signed in as <span className="font-medium text-[#101410]">{user.email}</span>
            {user.role === "admin" ? " · Administrator" : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {user.role === "admin" && (
            <Link
              href="/admin"
              className="rounded-full border border-[#08482D]/25 bg-white px-4 py-2.5 text-sm font-semibold text-[#08482D] transition hover:bg-[#DAE7C7]/60"
            >
              Open Admin Side &#8594;
            </Link>
          )}
          <Link href="/assess" className="btn-forest rounded-full px-5 py-2.5 text-sm font-semibold">
            New Risk Screening &#8594;
          </Link>
        </div>
      </div>

      {/* Live KPI strip */}
      <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Saved Assessments", value: String(assessmentCount), hint: "Private PostgreSQL log" },
          {
            label: "Latest Screening",
            value: latestProb !== null ? `${(latestProb * 100).toFixed(1)}%` : "—",
            hint: latestProb !== null ? "Most recent saved score" : "Run your first check",
          },
          { label: "ECG Analyses", value: String(ecgCount), hint: ecgReady ? "PTB-XL 1D CNN ready" : "Train PTB-XL to enable" },
          { label: "Guideline Chats", value: String(chatCount), hint: pgvectorReady ? "pgvector active" : "Requires pgvector" },
        ].map((kpi, idx) => (
          <div
            key={kpi.label}
            className={`studio-card animate-fade-up animate-stagger-${idx + 1} p-5`}
          >
            <p className="text-xs font-medium text-[#5E5E61]">{kpi.label}</p>
            <p className="font-display mt-1.5 text-3xl font-bold text-[#08482D]">{kpi.value}</p>
            <p className="mt-1 text-[11px] text-[#5E5E61]">{kpi.hint}</p>
          </div>
        ))}
      </div>

      {/* Interactive feature bento grid */}
      <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((tile, idx) => (
          <Link
            key={tile.href}
            href={tile.href}
            className={`studio-card studio-card-hover animate-fade-up animate-stagger-${(idx % 6) + 1} group flex flex-col justify-between p-5`}
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                    tile.ready
                      ? "bg-[#DAE7C7] text-[#08482D]"
                      : "bg-amber-100 text-amber-900"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      tile.ready ? "bg-[#08482D]" : "bg-amber-600"
                    }`}
                  />
                  {tile.badge}
                </span>
                <span className="text-sm text-[#08482D] opacity-60 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100">
                  &#8599;
                </span>
              </div>
              <h2 className="mt-3 text-base font-semibold text-[#101410] group-hover:text-[#08482D]">
                {tile.title}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#5E5E61]">{tile.desc}</p>
            </div>
          </Link>
        ))}
      </div>
    </main>
  );
}
