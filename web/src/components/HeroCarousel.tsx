"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { CardioLogoMark } from "./Navbar";
import { NeonGlowButton } from "./NeonGlowButton";
import { ThemeToggle } from "./ThemeToggle";
import { TypewriterText } from "./TypewriterText";

export interface HeroUser {
  id: string;
  email: string;
  role: "user" | "manager" | "admin";
}

export interface HeroStats {
  apiOk: boolean;
  dbOk: boolean;
  pgvectorOk: boolean;
  modelVersion: string;
  testAuc: string | null;
  testRecall: string | null;
  testF1: string | null;
  threshold: string | null;
}

interface CardProperty {
  label: string;
  value: string;
}

interface CardSpec {
  id: string;
  eyebrow: string;
  title: string;
  metric: string;
  desc: string;
  ctaLabel: string;
  href: string;
  bg: string;
  visual: "shap" | "ecg" | "auc" | "lab" | "rag" | "pdf" | "bp" | "cal" | "safety" | "history";
  properties: CardProperty[];
  highlights: string[];
}

function buildRoundedQuadPath(
  leftX: number,
  rightX: number,
  cy: number,
  leftH: number,
  rightH: number,
  r: number
): string {
  const tl = { x: leftX, y: cy - leftH / 2 };
  const tr = { x: rightX, y: cy - rightH / 2 };
  const br = { x: rightX, y: cy + rightH / 2 };
  const bl = { x: leftX, y: cy + leftH / 2 };
  const rad = Math.min(r, (rightX - leftX) / 2.2, Math.min(leftH, rightH) / 2.2);

  const moveAlong = (
    p0: { x: number; y: number },
    p1: { x: number; y: number },
    dist: number
  ) => {
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy) || 1;
    const t = dist / len;
    return { x: p0.x + dx * t, y: p0.y + dy * t };
  };

  const tl1 = moveAlong(tl, bl, rad);
  const tl2 = moveAlong(tl, tr, rad);
  const tr1 = moveAlong(tr, tl, rad);
  const tr2 = moveAlong(tr, br, rad);
  const br1 = moveAlong(br, tr, rad);
  const br2 = moveAlong(br, bl, rad);
  const bl1 = moveAlong(bl, br, rad);
  const bl2 = moveAlong(bl, tl, rad);

  const f = (n: number) => n.toFixed(2);
  return [
    `M ${f(tl2.x)} ${f(tl2.y)}`,
    `L ${f(tr1.x)} ${f(tr1.y)}`,
    `Q ${f(tr.x)} ${f(tr.y)} ${f(tr2.x)} ${f(tr2.y)}`,
    `L ${f(br1.x)} ${f(br1.y)}`,
    `Q ${f(br.x)} ${f(br.y)} ${f(br2.x)} ${f(br2.y)}`,
    `L ${f(bl1.x)} ${f(bl1.y)}`,
    `Q ${f(bl.x)} ${f(bl.y)} ${f(bl2.x)} ${f(bl2.y)}`,
    `L ${f(tl1.x)} ${f(tl1.y)}`,
    `Q ${f(tl.x)} ${f(tl.y)} ${f(tl2.x)} ${f(tl2.y)}`,
    "Z",
  ].join(" ");
}

function CardVisual({ visual }: { visual: CardSpec["visual"] }) {
  switch (visual) {
    case "shap":
      return (
        <svg viewBox="0 0 120 76" className="h-full w-full" aria-hidden="true">
          <line x1="60" y1="6" x2="60" y2="70" stroke="rgba(255,255,255,0.45)" strokeWidth="1.2" />
          <rect x="60" y="10" width="44" height="9" rx="3" fill="#DAE7C7" className="transition-all duration-300 group-hover:translate-x-[2px]" />
          <rect x="26" y="25" width="34" height="9" rx="3" fill="#89BA8F" className="transition-all duration-300 group-hover:-translate-x-[2px]" />
          <rect x="60" y="40" width="30" height="9" rx="3" fill="#DAE7C7" opacity="0.9" className="transition-all duration-300 group-hover:translate-x-[3px]" />
          <rect x="40" y="55" width="20" height="9" rx="3" fill="#89BA8F" opacity="0.85" />
        </svg>
      );
    case "ecg":
      return (
        <svg viewBox="0 0 120 76" className="h-full w-full" aria-hidden="true">
          <rect x="42" y="10" width="26" height="56" rx="4" fill="rgba(218,231,199,0.28)" />
          <path
            d="M4 42 H26 L33 42 L39 24 L47 58 L54 14 L62 52 L69 38 L78 42 H116"
            fill="none"
            stroke="#F5F8EF"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="animate-ecg-trace"
          />
        </svg>
      );
    case "auc":
      return (
        <svg viewBox="0 0 120 76" className="h-full w-full" aria-hidden="true">
          <line x1="16" y1="64" x2="108" y2="12" stroke="rgba(255,255,255,0.35)" strokeDasharray="3 3" strokeWidth="1.2" />
          <path
            d="M16 64 C20 20, 48 14, 108 12"
            fill="none"
            stroke="#DAE7C7"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <circle cx="34" cy="28" r="4.5" fill="#F5F8EF" className="transition-transform duration-300 group-hover:scale-125" />
        </svg>
      );
    case "lab":
      return (
        <svg viewBox="0 0 120 76" className="h-full w-full" aria-hidden="true">
          <rect x="24" y="8" width="72" height="60" rx="8" fill="rgba(255,255,255,0.18)" stroke="rgba(255,255,255,0.5)" strokeWidth="1.2" />
          <rect x="36" y="20" width="32" height="5" rx="2" fill="#DAE7C7" />
          <rect x="36" y="33" width="48" height="4" rx="2" fill="rgba(255,255,255,0.6)" />
          <rect x="36" y="44" width="40" height="4" rx="2" fill="rgba(255,255,255,0.5)" />
          <circle cx="80" cy="54" r="9" fill="#DAE7C7" />
          <path d="M76 54 L79 57 L85 51" stroke="#08482D" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        </svg>
      );
    case "rag":
      return (
        <svg viewBox="0 0 120 76" className="h-full w-full" aria-hidden="true">
          <rect x="14" y="12" width="60" height="24" rx="7" fill="rgba(255,255,255,0.22)" />
          <rect x="24" y="21" width="38" height="4" rx="2" fill="#F5F8EF" />
          <rect x="46" y="42" width="60" height="24" rx="7" fill="#DAE7C7" />
          <rect x="56" y="51" width="36" height="4" rx="2" fill="#08482D" />
          <circle cx="96" cy="53" r="4" fill="#08482D" opacity="0.45" />
        </svg>
      );
    case "cal":
      return (
        <svg viewBox="0 0 120 76" className="h-full w-full" aria-hidden="true">
          <line x1="16" y1="64" x2="104" y2="12" stroke="rgba(255,255,255,0.4)" strokeDasharray="3 3" strokeWidth="1.2" />
          <polyline
            points="16,62 34,54 50,42 66,38 86,20 104,13"
            fill="none"
            stroke="#DAE7C7"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {[[16, 62], [34, 54], [50, 42], [66, 38], [86, 20], [104, 13]].map(([cx, cy], i) => (
            <circle key={i} cx={cx} cy={cy} r="3" fill="#F5F8EF" />
          ))}
        </svg>
      );
    case "pdf":
      return (
        <svg viewBox="0 0 120 76" className="h-full w-full" aria-hidden="true">
          <rect x="30" y="8" width="60" height="60" rx="8" fill="#F5F8EF" opacity="0.92" />
          <rect x="42" y="20" width="36" height="5" rx="2" fill="#08482D" />
          <rect x="42" y="32" width="28" height="4" rx="2" fill="#08482D" opacity="0.35" />
          <rect x="42" y="41" width="34" height="4" rx="2" fill="#08482D" opacity="0.35" />
          <rect x="42" y="52" width="22" height="7" rx="3" fill="#DAE7C7" />
        </svg>
      );
    case "bp":
      return (
        <svg viewBox="0 0 120 76" className="h-full w-full" aria-hidden="true">
          <path d="M22 58 A38 38 0 0 1 98 58" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="8" strokeLinecap="round" />
          <path d="M22 58 A38 38 0 0 1 78 24" fill="none" stroke="#DAE7C7" strokeWidth="8" strokeLinecap="round" />
          <circle cx="60" cy="56" r="5" fill="#F5F8EF" />
          <line
            x1="60"
            y1="56"
            x2="77"
            y2="30"
            stroke="#F5F8EF"
            strokeWidth="2.4"
            strokeLinecap="round"
            className="origin-[60px_56px] transition-transform duration-500 group-hover:rotate-12"
          />
        </svg>
      );
    case "safety":
      return (
        <svg viewBox="0 0 120 76" className="h-full w-full" aria-hidden="true">
          <path
            d="M60 8 L92 20 V38 C92 54 78 65 60 70 C42 65 28 54 28 38 V20 Z"
            fill="rgba(218,231,199,0.25)"
            stroke="#DAE7C7"
            strokeWidth="2.2"
          />
          <text x="60" y="46" textAnchor="middle" fill="#F5F8EF" fontSize="19" fontWeight="700">
            112
          </text>
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 120 76" className="h-full w-full" aria-hidden="true">
          <circle cx="60" cy="38" r="24" fill="none" stroke="rgba(255,255,255,0.28)" strokeWidth="7" />
          <path d="M60 14 A24 24 0 1 1 38 48" fill="none" stroke="#DAE7C7" strokeWidth="7" strokeLinecap="round" />
          <circle cx="60" cy="38" r="4" fill="#F5F8EF" />
        </svg>
      );
  }
}

export function HeroCarousel({
  stats,
  initialUser = null,
}: {
  stats: HeroStats;
  initialUser?: HeroUser | null;
}) {
  const router = useRouter();
  const [user, setUser] = useState<HeroUser | null>(initialUser);
  const carouselRef = useRef<HTMLDivElement>(null);
  const wrapRefs = useRef<(HTMLDivElement | null)[]>([]);
  const cardRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const doodleRef = useRef<SVGSVGElement>(null);
  const smallArrowRef = useRef<SVGSVGElement>(null);
  const leftDoodleRef = useRef<SVGSVGElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const badgeRef = useRef<HTMLDivElement>(null);
  const h1Line1Ref = useRef<HTMLSpanElement>(null);
  const h1Line2Ref = useRef<HTMLSpanElement>(null);
  const subRef = useRef<HTMLParagraphElement>(null);
  const ctaRef = useRef<HTMLDivElement>(null);
  const noteRightRef = useRef<HTMLDivElement>(null);
  const noteLeftRef = useRef<HTMLDivElement>(null);

  const [isMobile, setIsMobile] = useState(false);
  const [paused, setPaused] = useState(false);
  const [hoveredCard, setHoveredCard] = useState<CardSpec | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const pausedRef = useRef(false);
  const hoverPauseRef = useRef(false);
  const modalOpenRef = useRef(false);
  const nudgeRef = useRef(0);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    modalOpenRef.current = selectedIndex !== null;
    if (selectedIndex === null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [selectedIndex]);

  const cards = useMemo<CardSpec[]>(
    () => [
      {
        id: "shap",
        eyebrow: "Explainability",
        title: "Top 5 SHAP\nRisk Factors",
        metric: "Prob. / log-odds",
        desc: "See exactly which clinical or lifestyle features pushed your screening estimate higher or lower.",
        ctaLabel: "Open Risk Check",
        href: "/assess",
        bg: "linear-gradient(160deg, #165B3E 0%, #08482D 100%)",
        visual: "shap",
        properties: [
          { label: "Models", value: "UCI 918, Cardio 70K & BRFSS 881K" },
          { label: "Method", value: "KernelSHAP / TreeSHAP" },
          { label: "Output Units", value: "Prob. (UCI) / Log-odds (70K & 881K)" },
          { label: "Inputs", value: "13 clinical, 11 vitals, or 8 survey" },
        ],
        highlights: [
          "Combines one-hot encoded categories back into original feature names.",
          "Ranks the top 5 positive and negative contributors for every run.",
          "Displays the active model version and held-out threshold.",
        ],
      },
      {
        id: "ecg",
        eyebrow: "PTB-XL · 100 Hz",
        title: "12-Lead ECG\n& Grad-CAM",
        metric: "5 superclasses",
        desc: "Upload paired WFDB (.hea + .dat) ECG recordings to inspect multi-label probabilities and Grad-CAM focus regions.",
        ctaLabel: "Open ECG Analyzer",
        href: "/ecg",
        bg: "linear-gradient(160deg, #2D7A56 0%, #16563B 100%)",
        visual: "ecg",
        properties: [
          { label: "Architecture", value: "PyTorch 1D CNN" },
          { label: "Dataset", value: "PTB-XL (folds 1-8 / 9 / 10)" },
          { label: "Classes", value: "NORM, MI, STTC, CD, HYP" },
          { label: "Upload Format", value: "WFDB .hea + .dat (100 Hz)" },
        ],
        highlights: [
          "Validates file type, size limits, and safe signal filenames.",
          "Plots interactive multi-lead waveforms with hover inspection.",
          "Highlights influential waveform segments via Grad-CAM.",
        ],
      },
      {
        id: "auc",
        eyebrow: "Held-Out Test",
        title: "Stratified CV\nBenchmark",
        metric: stats.testAuc ? `ROC-AUC ${stats.testAuc}` : "UCI 4-Cohort",
        desc: "Compare Logistic Regression, XGBoost, MLP, and Soft-Voting Ensemble trained strictly on cross-validation folds.",
        ctaLabel: "View Model Benchmarks",
        href: "/metrics",
        bg: "linear-gradient(160deg, #3D7D5C 0%, #1F593D 100%)",
        visual: "auc",
        properties: [
          { label: "Active Model", value: stats.modelVersion },
          { label: "Test ROC-AUC", value: stats.testAuc ?? "Pending live API" },
          { label: "Test F1", value: stats.testF1 ?? "Pending live API" },
          { label: "Test Recall", value: stats.testRecall ?? "Pending live API" },
        ],
        highlights: [
          "Preprocessing and imputation stay isolated inside scikit-learn pipelines.",
          "Model selection and thresholds are tuned on training data only.",
          "Evaluates once on untouched held-out test sets.",
        ],
      },
      {
        id: "lab",
        eyebrow: "PDF & Image OCR",
        title: "Lab Report\nReader",
        metric: "User confirmed",
        desc: "Extract blood pressure, cholesterol, glucose, height, and weight from PDFs or photos — always editable before screening.",
        ctaLabel: "Open Lab Reader",
        href: "/report-reader",
        bg: "linear-gradient(160deg, #266A4B 0%, #124530 100%)",
        visual: "lab",
        properties: [
          { label: "Engines", value: "PyMuPDF + Tesseract OCR" },
          { label: "File Types", value: "PDF, PNG, JPEG" },
          { label: "Extracted Fields", value: "BP, Chol, Glucose, BMI" },
          { label: "Review Step", value: "Manual confirmation required" },
        ],
        highlights: [
          "Shows matched source text and extraction confidence per field.",
          "Never runs a prediction automatically without your approval.",
          "Bounded upload size checks protect server memory.",
        ],
      },
      {
        id: "rag",
        eyebrow: "pgvector + Rerank",
        title: "Guideline\nRAG Chat",
        metric: "Cited answers",
        desc: "Ask heart-health questions grounded strictly in uploaded cardiology guidelines with passage citations and refusal guardrails.",
        ctaLabel: "Open Guideline Chat",
        href: "/chat",
        bg: "linear-gradient(160deg, #1B6144 0%, #0B3E29 100%)",
        visual: "rag",
        properties: [
          { label: "Embeddings", value: "all-MiniLM-L6-v2 (384-d)" },
          { label: "Vector Store", value: stats.pgvectorOk ? "PostgreSQL + pgvector (ON)" : "pgvector required" },
          { label: "Reranking", value: "Cross-encoder passage ranker" },
          { label: "Grounding", value: "Says \"I don't know\" if weak" },
        ],
        highlights: [
          "Cites exact document title and page number for every claim.",
          "Flags chest pain or breathing trouble with immediate 112 guidance.",
          "Admin-only document upload keeps guideline sources trusted.",
        ],
      },
      {
        id: "cal",
        eyebrow: "Calibration",
        title: "Reliability &\nRecall Check",
        metric: stats.testRecall ? `Recall ${stats.testRecall}` : "Brier tracked",
        desc: "Inspect probability reliability curves, Brier scores, confusion matrices, and ROC curves from real evaluation runs.",
        ctaLabel: "Inspect Calibration",
        href: "/metrics",
        bg: "linear-gradient(160deg, #357654 0%, #1B5237 100%)",
        visual: "cal",
        properties: [
          { label: "Held-Out Recall", value: stats.testRecall ?? "Pending live API" },
          { label: "Decision Cutoff", value: stats.threshold ?? "Configured per model" },
          { label: "Calibration", value: "Reliability bins + Brier" },
          { label: "Validation", value: "Bootstrap 95% CI" },
        ],
        highlights: [
          "Shows how closely predicted probabilities align with observed rates.",
          "Reports precision, recall, F1, ROC-AUC, and confusion counts.",
          "Includes both UCI 4-Cohort and Cardio 70K benchmark suites.",
        ],
      },
      {
        id: "pdf",
        eyebrow: "Owner-Only",
        title: "Downloadable\nPDF Summary",
        metric: "With disclaimer",
        desc: "Export any saved screening as a printable PDF summary, Excel workbook, or expiring read-only doctor share link.",
        ctaLabel: "Open History & Exports",
        href: "/history",
        bg: "linear-gradient(160deg, #215F44 0%, #0F3B28 100%)",
        visual: "pdf",
        properties: [
          { label: "Export Formats", value: "PDF, Excel (.xlsx), CSV" },
          { label: "Share Links", value: "Expiring (15m / 1h / 24h)" },
          { label: "Access Control", value: "Owner-only + revocable" },
          { label: "Safety Notice", value: "Included on every export" },
        ],
        highlights: [
          "Contains probability estimate, top SHAP factors, and model version.",
          "Share links let doctors view one PDF without creating an account.",
          "Sanitized ReportLab rendering prevents formula or markup injection.",
        ],
      },
      {
        id: "bp",
        eyebrow: "What-If Engine",
        title: "Counterfactual\nRisk Simulator",
        metric: stats.threshold ? `Threshold ${stats.threshold}` : "Live sliders",
        desc: "Adjust blood pressure, cholesterol, max heart rate, or lifestyle sliders to see real-time model behavior and scenario diffs.",
        ctaLabel: "Launch Simulator",
        href: "/assess#simulator",
        bg: "linear-gradient(160deg, #2F7553 0%, #154A33 100%)",
        visual: "bp",
        properties: [
          { label: "Mode", value: "Live model inference" },
          { label: "Threshold", value: stats.threshold ?? "Dynamic" },
          { label: "Comparison", value: "Baseline vs adjusted scenario" },
          { label: "Scope", value: "Model behavior, not prognosis" },
        ],
        highlights: [
          "Updates risk probability and SHAP deltas smoothly as you drag.",
          "Supports both clinical UCI 4-Cohort and Cardio 70K inputs.",
          "Clearly labeled as educational model behavior, not disease progression.",
        ],
      },
      {
        id: "safety",
        eyebrow: "Safety First",
        title: "Emergency\nSymptom Guard",
        metric: "Call 112 (India)",
        desc: "Before returning any score, CardioAssist checks for acute warning signs and immediately shows urgent emergency guidance.",
        ctaLabel: "Open Safety Check",
        href: "/assess#safety-check",
        bg: "linear-gradient(160deg, #19533A 0%, #083723 100%)",
        visual: "safety",
        properties: [
          { label: "Trigger", value: "Chest pain / trouble breathing" },
          { label: "Action", value: "Hides score, alerts immediately" },
          { label: "Emergency Line", value: "112 (India)" },
          { label: "Notice", value: "Not a medical diagnosis" },
        ],
        highlights: [
          "Active on risk screening, lifestyle checks, and AI chat endpoints.",
          "Never displays a reassuring score during potential emergency symptoms.",
          "Patient inputs are excluded from application logs.",
        ],
      },
      {
        id: "history",
        eyebrow: "Private Records",
        title: "Personal\nHistory Log",
        metric: stats.testF1 ? `F1 ${stats.testF1}` : "Argon2 secured",
        desc: "Review your past assessments, filter saved runs, download reports, and manage expiring share links privately.",
        ctaLabel: "View My History",
        href: "/history",
        bg: "linear-gradient(160deg, #387B59 0%, #1C5439 100%)",
        visual: "history",
        properties: [
          { label: "Auth Security", value: "Argon2id + 6-digit PIN" },
          { label: "Isolation", value: "Strict per-user ownership" },
          { label: "Actions", value: "Filter, export, share, delete" },
          { label: "Roles", value: "USER, MANAGER, ADMIN" },
        ],
        highlights: [
          "Optional Google SSO and 2-step 6-digit Verification PIN.",
          "Customers can never access admin consoles or other users' records.",
          "One-click account and upload deletion from Profile settings.",
        ],
      },
    ],
    [stats]
  );

  const selectedCard = selectedIndex !== null ? cards[selectedIndex] : null;

  useEffect(() => {
    setUser(initialUser);
  }, [initialUser]);

  // Keep client auth state fresh when navigating back to `/` via Next.js router.
  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d) => setUser(d.user ?? null))
      .catch(() => undefined);
  }, []);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.refresh();
  }

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 820px)");
    const update = () => setIsMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // Entrance animations (one-time Web Animations sequence)
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const anim = (el: Element | null, kf: Keyframe[], duration: number, delay: number) => {
      el?.animate(kf, {
        duration,
        delay,
        easing: "cubic-bezier(0.22, 1, 0.36, 1)",
        fill: "both",
      });
    };

    anim(navRef.current, [{ opacity: 0, transform: "translateY(-14px)" }, { opacity: 1, transform: "translateY(0)" }], 600, 40);
    anim(badgeRef.current, [{ opacity: 0, transform: "scale(0.88)" }, { opacity: 1, transform: "scale(1)" }], 500, 140);
    anim(h1Line1Ref.current, [{ opacity: 0, transform: "translateY(26px)", filter: "blur(8px)" }, { opacity: 1, transform: "translateY(0)", filter: "blur(0)" }], 700, 200);
    anim(h1Line2Ref.current, [{ opacity: 0, transform: "translateY(28px)", filter: "blur(8px)" }, { opacity: 1, transform: "translateY(0)", filter: "blur(0)" }], 720, 300);
    anim(subRef.current, [{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "translateY(0)" }], 600, 400);
    anim(carouselRef.current, [{ opacity: 0, transform: "translateY(30px)" }, { opacity: 1, transform: "translateY(0)" }], 750, 480);
    anim(ctaRef.current, [{ opacity: 0, transform: "scale(0.9)" }, { opacity: 1, transform: "scale(1)" }], 520, 580);
    anim(noteRightRef.current, [{ opacity: 0 }, { opacity: 1 }], 500, 660);
    anim(noteLeftRef.current, [{ opacity: 0 }, { opacity: 1 }], 500, 740);

    [leftDoodleRef.current, doodleRef.current, smallArrowRef.current].forEach((svg, idx) => {
      if (!svg) return;
      svg.querySelectorAll("path").forEach((path) => {
        const len = path.getTotalLength();
        path.style.strokeDasharray = `${len}`;
        path.style.strokeDashoffset = `${len}`;
        path.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], {
          duration: 680,
          delay: 640 + idx * 140,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "forwards",
        });
      });
    });
  }, []);

  // Curved cylindrical carousel driven by Web Animations clock + drag/momentum + hover pause + nudge
  useEffect(() => {
    const container = carouselRef.current;
    if (!container) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const N = cards.length;
    const PITCH = 196;
    const TOTAL = N * PITCH;
    const AUTO_SPEED = reduced ? 0 : 48;

    const clock = document.documentElement.animate([{ opacity: 1 }, { opacity: 1 }], {
      duration: 1e9,
      iterations: Infinity,
    });

    let lastClockMs = Number(clock.currentTime ?? 0);
    let offset = 0;
    let velocity = 0;
    let currentAutoSpeed = reduced ? 0 : AUTO_SPEED;
    let dragging = false;
    let capturedPointer = false;
    let activePointerId: number | null = null;
    let movedDuringDrag = false;
    let startPointerX = 0;
    let lastPointerX = 0;
    let lastPointerTime = 0;
    let rafId = 0;

    const getMetrics = () => {
      const rect = container.getBoundingClientRect();
      const mobile = window.innerWidth <= 820;
      const unitPx = mobile
        ? Math.min(rect.width / 640, rect.height / 450)
        : rect.width / 1440;
      return { rect, mobile, unitPx };
    };

    const MOBILE_PITCH = 296;

    const render = () => {
      const { rect, mobile, unitPx } = getMetrics();
      const centerX = mobile ? 320 : 720;
      const normDiv = mobile ? 340 : 706;
      const centerY = mobile ? 225 : 687;
      const baseH = mobile ? 330 : 280;
      const growthH = mobile ? 44 : 92;
      const baseW = mobile ? 272 : 170;
      const growthW = mobile ? 22 : 48;
      const pitch = mobile ? MOBILE_PITCH : PITCH;
      const total = N * pitch;
      const radius = (mobile ? 22 : 15) * unitPx;

      for (let i = 0; i < N; i++) {
        const wrap = wrapRefs.current[i];
        const el = cardRefs.current[i];
        if (!wrap || !el) continue;

        let t = (((i * pitch - offset * (pitch / PITCH)) % total) + total) % total;
        if (t > total / 2) t -= total;

        const pushedOffset = t * (1 + 0.083 * Math.pow(t / normDiv, 2));
        const x = centerX + pushedOffset;
        const d = Math.abs(x - centerX) / normDiv;

        const w = baseW + growthW * d * d;
        const leftU = x - w / 2;
        const rightU = x + w / 2;
        const qL = Math.abs(leftU - centerX) / normDiv;
        const qR = Math.abs(rightU - centerX) / normDiv;

        const hL = baseH + growthH * Math.pow(qL, 2.6);
        const hR = baseH + growthH * Math.pow(qR, 2.6);
        const cyU = centerY - (mobile ? 8 : 12) * d * d;

        const leftPx = mobile
          ? rect.width / 2 + (leftU - centerX) * unitPx
          : leftU * unitPx;
        const rightPx = mobile
          ? rect.width / 2 + (rightU - centerX) * unitPx
          : rightU * unitPx;
        const topOffsetPx = mobile ? 0 : (centerY - 260) * unitPx;
        const cyPx = mobile
          ? rect.height / 2 + (cyU - centerY) * unitPx
          : cyU * unitPx - topOffsetPx;
        const hLPx = hL * unitPx;
        const hRPx = hR * unitPx;
        const maxH = Math.max(hLPx, hRPx);
        const boxTop = cyPx - maxH / 2;
        const localCy = maxH / 2;

        wrap.style.width = `${(rightPx - leftPx).toFixed(2)}px`;
        wrap.style.height = `${maxH.toFixed(2)}px`;
        wrap.style.transform = `translate3d(${leftPx.toFixed(2)}px, ${boxTop.toFixed(2)}px, 0)`;
        wrap.style.opacity = Math.abs(x - centerX) > normDiv * (mobile ? 1.5 : 1.18) ? "0" : "1";

        el.style.clipPath = `path('${buildRoundedQuadPath(
          0,
          rightPx - leftPx,
          localCy,
          hLPx,
          hRPx,
          radius
        )}')`;
      }
    };

    const tick = () => {
      const nowMs = Number(clock.currentTime ?? 0);
      const dt = Math.min(Math.max((nowMs - lastClockMs) / 1000, 0), 0.1);
      lastClockMs = nowMs;
      const mobile = window.innerWidth <= 820;
      const targetAutoSpeed =
        reduced || pausedRef.current || hoverPauseRef.current || modalOpenRef.current
          ? 0
          : mobile
          ? 34
          : AUTO_SPEED;

      // Velvet ease-in/out when hovering, pausing, or resuming carousel auto-scroll.
      currentAutoSpeed += (targetAutoSpeed - currentAutoSpeed) * Math.min(dt * 6.5, 1);
      if (Math.abs(targetAutoSpeed - currentAutoSpeed) < 0.05) {
        currentAutoSpeed = targetAutoSpeed;
      }

      if (nudgeRef.current !== 0) {
        const step = nudgeRef.current * Math.min(dt * 7.5, 1);
        offset += step;
        nudgeRef.current -= step;
        if (Math.abs(nudgeRef.current) < 0.4) nudgeRef.current = 0;
      } else if (!dragging) {
        if (Math.abs(velocity) > 0.4) {
          offset += velocity * dt;
          velocity *= Math.pow(0.08, dt);
        } else {
          velocity = 0;
        }
        offset += currentAutoSpeed * dt;
      }
      offset = ((offset % TOTAL) + TOTAL) % TOTAL;
      render();
      rafId = requestAnimationFrame(tick);
    };

    const onPointerDown = (e: PointerEvent) => {
      // Only start dragging on primary button; do NOT capture pointer yet so normal clicks navigate <Link> tiles!
      if (e.button !== 0) return;
      dragging = true;
      capturedPointer = false;
      activePointerId = e.pointerId;
      movedDuringDrag = false;
      velocity = 0;
      startPointerX = e.clientX;
      lastPointerX = e.clientX;
      lastPointerTime = performance.now();
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!dragging) return;
      const now = performance.now();
      const totalMove = Math.abs(e.clientX - startPointerX);
      if (totalMove > 6) {
        movedDuringDrag = true;
        if (!capturedPointer && activePointerId !== null) {
          try {
            container.setPointerCapture(activePointerId);
            capturedPointer = true;
          } catch {
            // ignore
          }
        }
      }
      if (!movedDuringDrag) {
        lastPointerX = e.clientX;
        lastPointerTime = now;
        return;
      }
      const dxPx = e.clientX - lastPointerX;
      const { mobile, unitPx } = getMetrics();
      const safeUnit = unitPx || 1;
      const dxU = (dxPx / safeUnit) * (mobile ? PITCH / MOBILE_PITCH : 1);
      offset -= dxU;
      const dt = Math.max((now - lastPointerTime) / 1000, 0.008);
      velocity = -dxU / dt;
      lastPointerX = e.clientX;
      lastPointerTime = now;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!dragging) return;
      dragging = false;
      if (capturedPointer) {
        try {
          container.releasePointerCapture(e.pointerId);
        } catch {
          // ignore
        }
        capturedPointer = false;
      }
      activePointerId = null;
    };

    const onClickCapture = (e: MouseEvent) => {
      if (movedDuringDrag) {
        e.preventDefault();
        e.stopPropagation();
        movedDuringDrag = false;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (modalOpenRef.current) {
        if (e.key === "Escape") setSelectedIndex(null);
        if (e.key === "ArrowLeft") {
          setSelectedIndex((idx) => (idx === null ? null : (idx - 1 + N) % N));
        }
        if (e.key === "ArrowRight") {
          setSelectedIndex((idx) => (idx === null ? null : (idx + 1) % N));
        }
        return;
      }
      if (e.key === "ArrowLeft") nudgeRef.current -= PITCH;
      if (e.key === "ArrowRight") nudgeRef.current += PITCH;
    };

    const onWheel = (e: WheelEvent) => {
      // Smoothly glide on horizontal trackpad swipes or Shift + scroll wheel.
      const horizDelta =
        Math.abs(e.deltaX) > Math.abs(e.deltaY)
          ? e.deltaX
          : e.shiftKey
          ? e.deltaY
          : 0;
      if (Math.abs(horizDelta) < 0.5) return;
      e.preventDefault();
      const clamped = Math.max(-140, Math.min(140, horizDelta));
      velocity += clamped * 3.8;
      velocity = Math.max(-1200, Math.min(1200, velocity));
    };

    container.addEventListener("pointerdown", onPointerDown);
    container.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerUp);
    window.addEventListener("keydown", onKeyDown);
    container.addEventListener("click", onClickCapture, true);

    render();
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      clock.cancel();
      container.removeEventListener("pointerdown", onPointerDown);
      container.removeEventListener("wheel", onWheel);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("keydown", onKeyDown);
      container.removeEventListener("click", onClickCapture, true);
    };
  }, [cards.length]);

  const navItems = [
    { href: "/dashboard", label: "Dashboard" },
    { href: "/assess", label: "Risk Check" },
    { href: "/report-reader", label: "Lab Reader" },
    { href: "/ecg", label: "ECG" },
    { href: "/chat", label: "Chat" },
    { href: "/metrics", label: "Models" },
  ];

  return (
    <div className="hero-viewport">
      <div className="hero-frame">
        {/* Top bar */}
        {!isMobile ? (
          <header
            ref={navRef}
            className="absolute inset-x-0 top-0 z-20"
            style={{ height: "calc(96 * var(--u))" }}
          >
            <Link
              href="/"
              className="absolute inline-flex items-center gap-[calc(9*var(--u))] transition hover:opacity-90"
              style={{
                left: "calc(37 * var(--u))",
                top: "calc(31 * var(--u))",
                fontSize: "calc(21 * var(--u))",
              }}
              aria-label="CardioAssist home"
            >
              <CardioLogoMark className="h-[calc(32*var(--u))] w-[calc(32*var(--u))] drop-shadow-[0_2px_6px_rgba(8,72,45,0.22)]" />
              <span className="font-display font-bold leading-none tracking-[-0.03em]">
                <span className="text-[#101410]">Cardio</span>
                <span className="text-[#08482D]">Assist</span>
              </span>
            </Link>

            <nav
              aria-label="Primary"
              className="absolute flex items-center"
              style={{
                left: "calc(440 * var(--u))",
                top: "calc(38 * var(--u))",
                gap: "calc(28 * var(--u))",
                fontSize: "calc(16 * var(--u))",
              }}
            >
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="font-normal text-[#101410] transition hover:text-[#08482D]"
                >
                  {item.label}
                </Link>
              ))}
            </nav>

            <div
              className="absolute flex items-center gap-[calc(8*var(--u))]"
              style={{
                right: "calc(34 * var(--u))",
                top: "calc(29 * var(--u))",
              }}
            >
              <ThemeToggle compact />
              {user ? (
                <>
                  {user.role === "admin" && (
                    <Link
                      href="/admin"
                      className="flex items-center justify-center rounded-full border border-[#08482D]/25 bg-white px-[calc(14*var(--u))] font-semibold text-[#08482D] transition hover:bg-[#DAE7C7]/60"
                      style={{
                        height: "calc(40 * var(--u))",
                        fontSize: "calc(13.5 * var(--u))",
                      }}
                    >
                      Admin Side
                    </Link>
                  )}
                  <Link
                    href="/dashboard"
                    className="btn-forest flex items-center justify-center rounded-full px-[calc(16*var(--u))] font-medium"
                    style={{
                      height: "calc(40 * var(--u))",
                      fontSize: "calc(13.5 * var(--u))",
                    }}
                  >
                    Dashboard
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="flex items-center justify-center rounded-full border border-[#08482D]/15 bg-white px-[calc(14*var(--u))] font-medium text-[#101410] transition hover:bg-[#DAE7C7]/45"
                    style={{
                      height: "calc(40 * var(--u))",
                      fontSize: "calc(13.5 * var(--u))",
                    }}
                  >
                    Log out
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="flex items-center justify-center rounded-full border border-[#08482D]/15 bg-white font-medium text-[#101410] transition hover:bg-[#DAE7C7]/45"
                    style={{
                      width: "calc(92 * var(--u))",
                      height: "calc(40 * var(--u))",
                      fontSize: "calc(14.5 * var(--u))",
                    }}
                  >
                    Log in
                  </Link>
                  <Link
                    href="/signup"
                    className="btn-forest flex items-center justify-center rounded-full font-medium"
                    style={{
                      width: "calc(97 * var(--u))",
                      height: "calc(40 * var(--u))",
                      fontSize: "calc(14.5 * var(--u))",
                    }}
                  >
                    Sign up
                  </Link>
                </>
              )}
            </div>
          </header>
        ) : (
          <header className="flex items-center justify-between gap-2 px-4 pb-3 pt-4 sm:px-5 sm:pb-4 sm:pt-5">
            <Link href="/" className="inline-flex shrink-0 items-center gap-2 transition hover:opacity-90" aria-label="CardioAssist home">
              <CardioLogoMark className="h-7 w-7 drop-shadow-[0_2px_6px_rgba(8,72,45,0.22)]" />
              <span className="font-display text-[17px] font-bold leading-none tracking-[-0.03em]">
                <span className="text-[#101410]">Cardio</span>
                <span className="text-[#08482D]">Assist</span>
              </span>
            </Link>
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <ThemeToggle compact />
              {user ? (
                <>
                  <Link
                    href={user.role === "admin" ? "/admin" : user.role === "manager" ? "/manager" : "/dashboard"}
                    className="btn-forest whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold"
                  >
                    {user.role === "admin" ? "Admin" : user.role === "manager" ? "Manager" : "Dashboard"}
                  </Link>
                  <button
                    type="button"
                    onClick={() => void handleLogout()}
                    className="whitespace-nowrap rounded-full border border-[#08482D]/20 bg-white px-2.5 py-1.5 text-xs font-medium text-[#101410]"
                  >
                    Exit
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="whitespace-nowrap rounded-full border border-[#08482D]/15 bg-white px-3 py-1.5 text-xs font-semibold text-[#101410]"
                  >
                    Log in
                  </Link>
                  <Link
                    href="/signup"
                    className="btn-forest whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs font-semibold"
                  >
                    Sign up
                  </Link>
                </>
              )}
            </div>
          </header>
        )}

        {/* Badge */}
        <div
          ref={badgeRef}
          className={
            isMobile
              ? "mx-auto mt-3 flex w-fit max-w-[92vw] items-center justify-center rounded-full bg-[#DAE7C7] px-4 py-1.5 text-xs font-medium text-[#08482D] sm:text-sm"
              : "absolute left-1/2 flex w-fit -translate-x-1/2 items-center justify-center whitespace-nowrap rounded-full bg-[#DAE7C7] px-[calc(18*var(--u))] font-medium text-[#08482D]"
          }
          style={
            isMobile
              ? undefined
              : {
                  top: "calc(115 * var(--u))",
                  height: "calc(37 * var(--u))",
                  fontSize: "calc(16.2 * var(--u))",
                }
          }
        >
          <TypewriterText
            phrases={[
              "Explainable ML · 950K+ Rows",
              "UCI 4-Cohort · Cardio 70K · BRFSS",
              "SHAP Factors · 12-Lead ECG · RAG",
              "Educational Aid · Not a Diagnosis",
            ]}
            typingMs={44}
            deletingMs={22}
            pauseMs={2100}
          />
        </div>

        {/* Headline */}
        <h1
          className={
            isMobile
              ? "font-display mx-auto mt-5 max-w-md px-5 text-center font-bold leading-[1.04] tracking-[-0.03em] text-[#101410]"
              : "font-display absolute inset-x-0 text-center font-bold text-[#101410]"
          }
          style={
            isMobile
              ? { fontSize: "clamp(38px, 10vw, 56px)" }
              : {
                  top: "calc(176 * var(--u))",
                  fontSize: "calc(88 * var(--u))",
                  lineHeight: "calc(92 * var(--u))",
                }
          }
        >
          <span
            ref={h1Line1Ref}
            className="block"
            style={isMobile ? undefined : { letterSpacing: "-0.035em" }}
          >
            Understand Heart Risk
          </span>
          <span
            ref={h1Line2Ref}
            className="block"
            style={isMobile ? undefined : { letterSpacing: "-0.022em" }}
          >
            with Clear Evidence
          </span>
        </h1>

        {/* Subline */}
        <p
          ref={subRef}
          className={
            isMobile
              ? "mx-auto mt-4 max-w-sm px-6 text-center text-[15px] leading-relaxed text-[#5E5E61]"
              : "absolute inset-x-0 text-center text-[#5E5E61]"
          }
          style={
            isMobile
              ? undefined
              : {
                  top: "calc(392 * var(--u))",
                  fontSize: "calc(20.8 * var(--u))",
                  lineHeight: "calc(32 * var(--u))",
                }
          }
        >
          {isMobile ? (
            "Screen cardiovascular risk factors, inspect 12-lead ECG signals, and read cardiology guidelines with SHAP explanations."
          ) : (
            <>
              Screen cardiovascular risk factors, inspect 12-lead ECG signals,
              <br />
              and query trusted guidelines in plain language. Every result
              <br />
              highlights the exact factors behind the score.
            </>
          )}
        </p>

        {/* Hand-drawn doodles */}
        {!isMobile && (
          <>
            <svg
              ref={leftDoodleRef}
              viewBox="0 0 36 42"
              className="pointer-events-none absolute"
              style={{
                left: "calc(263 * var(--u))",
                top: "calc(377 * var(--u))",
                width: "calc(34 * var(--u))",
                height: "calc(40 * var(--u))",
              }}
              aria-hidden="true"
            >
              <path d="M14 5 L5 37" stroke="#08482D" strokeWidth="3.2" strokeLinecap="round" fill="none" />
              <path d="M28 7 L19 36" stroke="#08482D" strokeWidth="3.2" strokeLinecap="round" fill="none" />
            </svg>

            <div
              ref={noteRightRef}
              className="pointer-events-none absolute"
              style={{
                left: "calc(1204 * var(--u))",
                top: "calc(306 * var(--u))",
              }}
            >
              <p
                className="font-hand text-center font-semibold leading-[0.95] text-[#08482D]"
                style={{ fontSize: "calc(34 * var(--u))", transform: "rotate(16deg)" }}
              >
                Explained
                <br />
                with SHAP
              </p>
            </div>
            <svg
              ref={doodleRef}
              viewBox="0 0 110 135"
              className="pointer-events-none absolute"
              style={{
                left: "calc(1196 * var(--u))",
                top: "calc(384 * var(--u))",
                width: "calc(96 * var(--u))",
                height: "calc(124 * var(--u))",
              }}
              aria-hidden="true"
            >
              <path d="M62 8 C84 42, 74 90, 28 118" stroke="#08482D" strokeWidth="2.8" strokeLinecap="round" fill="none" />
              <path d="M26 104 L27 120 L42 117" stroke="#08482D" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </svg>
          </>
        )}

        {/* Curved cylindrical card carousel */}
        <div
          ref={carouselRef}
          aria-label="CardioAssist feature carousel — drag or use arrow keys"
          onMouseEnter={() => {
            hoverPauseRef.current = true;
          }}
          onMouseLeave={() => {
            hoverPauseRef.current = false;
            setHoveredCard(null);
          }}
          className={
            isMobile
              ? "hero-carousel relative mt-6 w-full overflow-x-clip overflow-y-visible"
              : "hero-carousel absolute inset-x-0 overflow-x-clip overflow-y-visible"
          }
          style={
            isMobile
              ? { height: "clamp(260px, 72vw, 390px)" }
              : {
                  top: "calc(427 * var(--u))",
                  height: "calc(490 * var(--u))",
                }
          }
        >
          {cards.map((card, i) => (
            <div
              key={card.id}
              ref={(el) => {
                wrapRefs.current[i] = el;
              }}
              className="hero-tile-wrap absolute left-0 top-0 will-change-transform"
            >
              <button
                type="button"
                draggable={false}
                aria-haspopup="dialog"
                onClick={() => setSelectedIndex(i)}
                onMouseEnter={() => setHoveredCard(card)}
                onFocus={() => setHoveredCard(card)}
                onPointerMove={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.style.setProperty("--mx", `${(e.clientX - rect.left).toFixed(1)}px`);
                  e.currentTarget.style.setProperty("--my", `${(e.clientY - rect.top).toFixed(1)}px`);
                }}
                ref={(el) => {
                  cardRefs.current[i] = el;
                }}
                style={{ background: card.bg, "--sheen-delay": `${i * 0.7}s` } as React.CSSProperties}
                className={`hero-tile-sheen group relative flex h-full w-full cursor-pointer flex-col justify-between overflow-hidden text-left text-white ring-1 ring-inset ring-white/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white ${
                  isMobile ? "px-3.5 py-3.5" : "p-4"
                }`}
              >
              {/* Soft studio top highlight for tactile card depth */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    "radial-gradient(120% 70% at 15% 0%, rgba(255,255,255,0.16) 0%, rgba(255,255,255,0) 58%)",
                }}
              />

              <div className="relative z-10 min-w-0">
                <p
                  className={
                    isMobile
                      ? "inline-flex max-w-full items-center truncate rounded-full border border-white/15 bg-white/12 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.04em] text-[#E6F1D8] backdrop-blur-sm"
                      : "text-[10px] font-medium uppercase tracking-wider text-[#DAE7C7]/90"
                  }
                >
                  {card.eyebrow}
                </p>
                <h2
                  className={
                    isMobile
                      ? "font-display mt-2 whitespace-pre-line text-[14px] font-bold leading-[1.12] tracking-[-0.02em] text-white sm:text-[15.5px]"
                      : "mt-1 whitespace-pre-line text-sm font-semibold leading-tight tracking-tight sm:text-[15px]"
                  }
                >
                  {card.title}
                </h2>
              </div>

              <div
                className={`relative z-10 flex min-h-0 flex-1 items-center justify-center ${
                  isMobile
                    ? "my-2 rounded-xl border border-white/10 bg-black/12 p-1.5 backdrop-blur-[2px]"
                    : "my-2"
                }`}
              >
                <CardVisual visual={card.visual} />
              </div>

              <div className="relative z-10 flex min-w-0 items-center gap-1.5 sm:gap-2">
                <span
                  className={`flex shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/20 text-[#F5F8EF] backdrop-blur-sm transition duration-200 group-hover:scale-110 group-hover:bg-white/30 ${
                    isMobile ? "h-6 w-6" : "h-7 w-7"
                  }`}
                >
                  <svg
                    viewBox="0 0 16 16"
                    className={
                      isMobile
                        ? "h-3 w-3"
                        : "h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-[1px] group-hover:-translate-y-[1px]"
                    }
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M5 11L11 5M6 5H11V10" />
                  </svg>
                </span>
                <span
                  className={
                    isMobile
                      ? "truncate text-[10.5px] font-semibold tracking-[-0.01em] text-[#ECF5E0]"
                      : "truncate text-[11px] font-medium text-[#DAE7C7]"
                  }
                >
                  {card.metric}
                </span>
              </div>
              </button>
            </div>
          ))}
        </div>

        {/* Mobile carousel controls & swipe hint */}
        {isMobile && (
          <div className="mt-3 flex flex-col items-center gap-1.5 px-4">
            <div className="flex items-center gap-2 rounded-full border border-[#08482D]/15 bg-white/85 px-2.5 py-1 text-xs text-[#08482D] shadow-sm backdrop-blur">
              <button
                type="button"
                aria-label="Scroll cards left"
                onClick={() => {
                  nudgeRef.current -= 196;
                }}
                className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-[#DAE7C7]"
              >
                &#8592;
              </button>
              <button
                type="button"
                aria-label={paused ? "Resume carousel" : "Pause carousel"}
                onClick={() => setPaused((p) => !p)}
                className="rounded-full px-2.5 py-1 text-[11px] font-semibold hover:bg-[#DAE7C7]"
              >
                {paused ? "Play" : "Pause"}
              </button>
              <button
                type="button"
                aria-label="Scroll cards right"
                onClick={() => {
                  nudgeRef.current += 196;
                }}
                className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-[#DAE7C7]"
              >
                &#8594;
              </button>
            </div>
            <p className="text-[11px] font-medium text-[#5E5E61]">
              Swipe or tap any tile to view details
            </p>
          </div>
        )}

        {/* Floating carousel controls + hover preview caption */}
        {!isMobile && (
          <div
            className="pointer-events-none absolute inset-x-0 z-20 flex items-center justify-center"
            style={{ top: "calc(852 * var(--u))" }}
          >
            <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-[#08482D]/15 bg-white/85 px-2.5 py-1 text-xs text-[#08482D] shadow-sm backdrop-blur">
              <button
                type="button"
                aria-label="Scroll cards left"
                onClick={() => {
                  nudgeRef.current -= 196;
                }}
                className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-[#DAE7C7]"
              >
                &#8592;
              </button>
              <button
                type="button"
                aria-label={paused ? "Resume carousel" : "Pause carousel"}
                onClick={() => setPaused((p) => !p)}
                className="rounded-full px-2 py-0.5 text-[11px] font-medium hover:bg-[#DAE7C7]"
              >
                {paused ? "Play" : "Pause"}
              </button>
              <button
                type="button"
                aria-label="Scroll cards right"
                onClick={() => {
                  nudgeRef.current += 196;
                }}
                className="flex h-6 w-6 items-center justify-center rounded-full hover:bg-[#DAE7C7]"
              >
                &#8594;
              </button>
              {hoveredCard && (
                <span className="max-w-[300px] truncate border-l border-[#08482D]/15 pl-2 text-[11px] text-[#5E5E61]">
                  {hoveredCard.desc}
                </span>
              )}
            </div>
          </div>
        )}

        {/* CTA Button inside animated dashed green ring */}
        <div
          ref={ctaRef}
          className={
            isMobile
              ? "mt-6 flex flex-col items-center pb-8"
              : "absolute flex items-center justify-center"
          }
          style={
            isMobile
              ? undefined
              : {
                  left: "calc(616 * var(--u))",
                  top: "calc(904 * var(--u))",
                  width: "calc(208 * var(--u))",
                  height: "calc(74 * var(--u))",
                }
          }
        >
          <div
            className="animate-pulse-ring flex items-center justify-center rounded-full border-2 border-dashed border-[#08482D]/60"
            style={
              isMobile
                ? { padding: "6px" }
                : { width: "calc(208 * var(--u))", height: "calc(74 * var(--u))" }
            }
          >
            <NeonGlowButton
              href="/assess"
              label="Check Your Risk"
              variant="light"
              style={
                isMobile
                  ? { padding: "14px 28px", fontSize: "15px" }
                  : {
                      width: "calc(190 * var(--u))",
                      height: "calc(58 * var(--u))",
                      fontSize: "calc(16.5 * var(--u))",
                    }
              }
            />
          </div>
          {isMobile && (
            <p className="font-hand mt-3 text-2xl font-semibold text-[#08482D]">
              Free screening · Educational aid
            </p>
          )}
        </div>

        {/* Bottom-left handwritten note + small arrow */}
        {!isMobile && (
          <>
            <div
              ref={noteLeftRef}
              className="pointer-events-none absolute"
              style={{ left: "calc(482 * var(--u))", top: "calc(934 * var(--u))" }}
            >
              <p
                className="font-hand font-semibold text-[#08482D]"
                style={{ fontSize: "calc(28 * var(--u))", transform: "rotate(-12deg)" }}
              >
                Free screening
              </p>
            </div>
            <svg
              ref={smallArrowRef}
              viewBox="0 0 60 36"
              className="pointer-events-none absolute"
              style={{
                left: "calc(564 * var(--u))",
                top: "calc(906 * var(--u))",
                width: "calc(48 * var(--u))",
                height: "calc(28 * var(--u))",
              }}
              aria-hidden="true"
            >
              <path d="M6 26 C20 12, 34 10, 50 18" stroke="#08482D" strokeWidth="2.4" strokeLinecap="round" fill="none" />
              <path d="M42 11 L52 19 L40 23" stroke="#08482D" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
            </svg>
          </>
        )}

        {/* Quiet live backend status chip */}
        <Link
          href="/metrics"
          className={
            isMobile
              ? "mx-auto mb-2 flex w-fit items-center gap-2 rounded-full border border-[#08482D]/15 bg-white/80 px-3 py-1 text-[11px] text-[#5E5E61]"
              : "absolute flex items-center gap-2 rounded-full border border-[#08482D]/12 bg-white/85 px-3 py-1 text-[#5E5E61] backdrop-blur-sm transition hover:bg-white"
          }
          style={
            isMobile
              ? undefined
              : {
                  right: "calc(32 * var(--u))",
                  bottom: "calc(24 * var(--u))",
                  fontSize: "calc(11.5 * var(--u))",
                }
          }
        >
          <span
            className={`h-2 w-2 rounded-full ${
              stats.apiOk && stats.dbOk ? "bg-emerald-600" : "bg-amber-500"
            }`}
          />
          <span>
            {stats.apiOk ? `Live API · ${stats.modelVersion}` : "API unreachable"}
            {stats.apiOk && !stats.pgvectorOk ? " · pgvector off" : ""}
          </span>
        </Link>

        {/* Copyright notice (centered on desktop so it clears bottom-left AI widget and bottom-right status chip) */}
        <p
          className={
            isMobile
              ? "mx-auto mb-20 px-4 text-center text-[10.5px] text-[#5E5E61]"
              : "pointer-events-none absolute inset-x-0 text-center text-[#5E5E61]/85"
          }
          style={
            isMobile
              ? undefined
              : {
                  bottom: "calc(24 * var(--u))",
                  fontSize: "calc(11 * var(--u))",
                }
          }
        >
          © {new Date().getFullYear()} Aryan Raj · CardioAssist. All rights reserved.
        </p>
      </div>

      {/* Tile properties pop-up modal (bottom sheet on mobile, centered dialog on desktop) */}
      {selectedCard && selectedIndex !== null && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tile-modal-title"
        >
          <button
            type="button"
            aria-label="Close tile details"
            onClick={() => setSelectedIndex(null)}
            className="absolute inset-0 bg-black/50 backdrop-blur-[3px]"
          />

          <div
            className={`mobile-sheet relative z-10 flex w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-[#F5F8EF] shadow-2xl sm:max-h-[90vh] sm:rounded-3xl ${
              isMobile ? "animate-sheet-up max-h-[88vh]" : "animate-fade-up max-h-[90vh]"
            }`}
            style={{ paddingBottom: 0 }}
          >
            {/* Gradient header */}
            <div
              className="relative overflow-hidden px-5 pb-4 pt-3 text-white sm:px-6 sm:pb-5 sm:pt-5"
              style={{ background: selectedCard.bg }}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    "radial-gradient(120% 80% at 12% 0%, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0) 60%)",
                }}
              />
              {/* Mobile drag handle indicator */}
              <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-white/30 sm:hidden" />

              <div className="relative z-10 flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center rounded-full border border-white/20 bg-white/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-[#ECF5E0] backdrop-blur-sm">
                      {selectedCard.eyebrow}
                    </span>
                    <span className="inline-flex items-center rounded-full bg-[#DAE7C7] px-2.5 py-0.5 text-[10px] font-bold text-[#08482D]">
                      {selectedCard.metric}
                    </span>
                  </div>
                  <h2
                    id="tile-modal-title"
                    className="font-display mt-2.5 text-2xl font-bold leading-tight tracking-[-0.025em] text-white sm:text-[26px]"
                  >
                    {selectedCard.title.replace("\n", " ")}
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedIndex(null)}
                  aria-label="Close popup"
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/25 bg-white/15 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/25"
                >
                  ✕
                </button>
              </div>

              <div className="relative z-10 mt-3 flex items-center gap-4">
                <p className="flex-1 text-[13px] leading-relaxed text-[#EBF4DF]/95 sm:text-sm">
                  {selectedCard.desc}
                </p>
                <div className="hidden h-20 w-28 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-black/15 p-2 backdrop-blur-sm sm:flex">
                  <CardVisual visual={selectedCard.visual} />
                </div>
              </div>
            </div>

            {/* Scrollable properties body */}
            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 sm:px-6 sm:py-5">
              <div>
                <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#5E5E61]">
                  Properties
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {selectedCard.properties.map((prop) => (
                    <div
                      key={prop.label}
                      className="rounded-2xl border border-[#08482D]/12 bg-white px-3.5 py-2.5"
                    >
                      <p className="text-[10px] font-medium uppercase tracking-wide text-[#5E5E61]">
                        {prop.label}
                      </p>
                      <p className="mt-0.5 text-xs font-semibold leading-snug text-[#101410] sm:text-[13px]">
                        {prop.value}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-[#5E5E61]">
                  Key Highlights
                </p>
                <ul className="space-y-1.5">
                  {selectedCard.highlights.map((item) => (
                    <li
                      key={item}
                      className="flex items-start gap-2.5 text-xs leading-relaxed text-[#101410] sm:text-[13px]"
                    >
                      <span className="mt-1 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#DAE7C7] text-[10px] font-bold text-[#08482D]">
                        ✓
                      </span>
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rounded-2xl border border-[#08482D]/15 bg-[#DAE7C7]/45 px-3.5 py-2.5 text-[11px] leading-relaxed text-[#08482D]">
                Educational screening aid — <strong>not a medical diagnosis</strong>. For chest pain or trouble breathing, seek emergency care immediately (<strong>112 in India</strong>).
              </div>
            </div>

            {/* Footer actions & tile switcher */}
            <div
              className="flex flex-wrap items-center justify-between gap-2.5 border-t border-[#08482D]/12 bg-[#F5F8EF] px-5 pt-3 sm:px-6 sm:pb-4"
              style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}
            >
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Previous tile"
                  onClick={() => setSelectedIndex((selectedIndex - 1 + cards.length) % cards.length)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#08482D]/20 bg-white text-sm text-[#08482D] transition hover:bg-[#DAE7C7]/60"
                >
                  &#8592;
                </button>
                <span className="min-w-[44px] text-center text-[11px] font-semibold text-[#5E5E61]">
                  {selectedIndex + 1} / {cards.length}
                </span>
                <button
                  type="button"
                  aria-label="Next tile"
                  onClick={() => setSelectedIndex((selectedIndex + 1) % cards.length)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#08482D]/20 bg-white text-sm text-[#08482D] transition hover:bg-[#DAE7C7]/60"
                >
                  &#8594;
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedIndex(null)}
                  className="min-h-[40px] rounded-full border border-[#08482D]/20 bg-white px-4 text-xs font-semibold text-[#101410] transition hover:bg-[#DAE7C7]/45"
                >
                  Close
                </button>
                <Link
                  href={selectedCard.href}
                  onClick={() => setSelectedIndex(null)}
                  className="btn-forest inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-full px-5 text-xs font-semibold"
                >
                  <span>{selectedCard.ctaLabel}</span>
                  <span aria-hidden="true">→</span>
                </Link>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
