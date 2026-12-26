"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { TypewriterText } from "./TypewriterText";

type BillingCycle = "yearly" | "lifetime";
type Currency = "INR" | "USD";
type PaymentMethod = "upi" | "card" | "netbanking";

interface FeatureItem {
  label: string;
  info?: string;
  isNew?: boolean;
  highlight?: boolean;
  includedIn: ("essential" | "plus" | "full")[];
}

interface TierSpec {
  id: "essential" | "plus" | "full";
  name: string;
  tagline: string;
  badge?: string;
  featured?: boolean;
  cycles: BillingCycle[];
  prices: Record<Currency, Record<BillingCycle, { current: number; strike?: number }>>;
  fairUse: Record<BillingCycle, string>;
  fairUseInfo: string;
  ctaLabel: string;
}

const FEATURES: FeatureItem[] = [
  { label: "UCI 4-Cohort clinical ensemble (918 rows)", includedIn: ["essential", "plus", "full"] },
  { label: "Cardio 70K vitals XGBoost model (68.6K rows)", includedIn: ["essential", "plus", "full"] },
  { label: "BRFSS 3-Cohort population model (881K rows)", isNew: true, includedIn: ["essential", "plus", "full"] },
  { label: "Top 5 SHAP & TreeSHAP factor charts", highlight: true, includedIn: ["essential", "plus", "full"] },
  { label: "112 emergency symptom safety guard", includedIn: ["essential", "plus", "full"] },
  { label: "What-If counterfactual risk simulator", includedIn: ["plus", "full"] },
  { label: "ReportLab PDF & OpenPyXL Excel exports", includedIn: ["plus", "full"] },
  { label: "Expiring doctor share links (15m / 1h / 24h)", includedIn: ["plus", "full"] },
  { label: "Lab report PDF / image OCR reader", isNew: true, includedIn: ["plus", "full"] },
  { label: "12-Lead ECG CNN & Grad-CAM heatmaps", highlight: true, includedIn: ["full"] },
  {
    label: "Guideline RAG chat (pgvector + rerank)",
    info: "Requires configured pgvector & OpenAI-compatible LLM key.",
    highlight: true,
    includedIn: ["full"],
  },
  { label: "Manager & Admin live SSE activity feed", includedIn: ["full"] },
  {
    label: "2,000 API simulation credits / mo",
    info: "Preview quota shown for demo subscription plans.",
    includedIn: ["full"],
  },
];

const TIERS: TierSpec[] = [
  {
    id: "essential",
    name: "Essential",
    tagline: "For quick personal heart-risk screening",
    cycles: ["yearly", "lifetime"],
    prices: {
      INR: { yearly: { current: 499 }, lifetime: { current: 1499 } },
      USD: { yearly: { current: 9 }, lifetime: { current: 29 } },
    },
    fairUse: {
      yearly: "Fair use: 15 screenings per month",
      lifetime: "Fair use: 25 screenings per month",
    },
    fairUseInfo: "Includes all 3 real ML screening models with SHAP explanations.",
    ctaLabel: "Get Essential",
  },
  {
    id: "plus",
    name: "Essential Plus",
    tagline: "Everything in Essential, plus exports & OCR",
    cycles: ["yearly", "lifetime"],
    prices: {
      INR: { yearly: { current: 999 }, lifetime: { current: 2999 } },
      USD: { yearly: { current: 19 }, lifetime: { current: 59 } },
    },
    fairUse: {
      yearly: "Fair use: 50 screenings & 25 PDF/Excel exports / mo",
      lifetime: "Fair use: 100 screenings & 40 PDF/Excel exports / mo",
    },
    fairUseInfo: "Adds What-If Simulator, OCR lab extraction, and revocable doctor share links.",
    ctaLabel: "Get Essential Plus",
  },
  {
    id: "full",
    name: "Full Stack",
    tagline: "Everything in Plus, plus full AI, ECG & Admin",
    badge: "Most Popular",
    featured: true,
    cycles: ["lifetime"],
    prices: {
      INR: {
        yearly: { current: 1999, strike: 3999 },
        lifetime: { current: 4999, strike: 9999 },
      },
      USD: {
        yearly: { current: 39, strike: 79 },
        lifetime: { current: 99, strike: 219 },
      },
    },
    fairUse: {
      yearly: "No usage limits — screen & export freely",
      lifetime: "No usage limits — screen & export freely",
    },
    fairUseInfo: "Unlocks every CardioAssist screening, ECG, RAG chat, and real-time analytics module.",
    ctaLabel: "Get Full Stack",
  },
];

interface SavedSubscription {
  tierId: TierSpec["id"];
  tierName: string;
  cycle: BillingCycle;
  currency: Currency;
  amount: number;
  method: PaymentMethod;
  activatedAt: string;
}

const STORAGE_KEY = "cardioassist_preview_subscription";

function formatPrice(amount: number, currency: Currency): string {
  if (currency === "INR") {
    return `₹${amount.toLocaleString("en-IN")}`;
  }
  return `$${amount}`;
}

export function PricingShowcase() {
  const [currency, setCurrency] = useState<Currency>("INR");
  const [cycles, setCycles] = useState<Record<TierSpec["id"], BillingCycle>>({
    essential: "lifetime",
    plus: "lifetime",
    full: "lifetime",
  });
  const [checkoutTier, setCheckoutTier] = useState<TierSpec | null>(null);
  const [method, setMethod] = useState<PaymentMethod>("upi");
  const [processing, setProcessing] = useState(false);
  const [activeSub, setActiveSub] = useState<SavedSubscription | null>(null);
  const [justActivated, setJustActivated] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setActiveSub(JSON.parse(raw) as SavedSubscription);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!checkoutTier) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setCheckoutTier(null);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [checkoutTier]);

  function handlePointerMove(e: React.PointerEvent<HTMLElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    e.currentTarget.style.setProperty("--mx", `${x}px`);
    e.currentTarget.style.setProperty("--my", `${y}px`);
  }

  function handleActivatePreview() {
    if (!checkoutTier) return;
    setProcessing(true);
    const cycle = cycles[checkoutTier.id];
    const amount = checkoutTier.prices[currency][cycle].current;
    window.setTimeout(() => {
      const sub: SavedSubscription = {
        tierId: checkoutTier.id,
        tierName: checkoutTier.name,
        cycle,
        currency,
        amount,
        method,
        activatedAt: new Date().toISOString(),
      };
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(sub));
      } catch {
        // ignore storage errors
      }
      setActiveSub(sub);
      setProcessing(false);
      setJustActivated(true);
    }, 650);
  }

  function handleCancelPreview() {
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setActiveSub(null);
  }

  return (
    <div className="pricing-stage min-h-[calc(100vh-4rem)] pb-28 pt-10 sm:pt-14">
      {/* Ambient animated glowing orbs */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div className="pricing-grid-overlay absolute inset-0" />
        <div className="pricing-orb-a absolute -left-24 top-16 h-80 w-80 rounded-full bg-[#1b7a50]/25 blur-[100px]" />
        <div className="pricing-orb-b absolute right-[-6rem] top-12 h-96 w-96 rounded-full bg-[#efa276]/22 blur-[120px]" />
        <div className="pricing-orb-c absolute bottom-12 left-1/3 h-80 w-80 rounded-full bg-[#62c295]/16 blur-[110px]" />
      </div>

      <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6">
        {/* Heading */}
        <div className="animate-fade-up mx-auto max-w-2xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-1 text-[11px] font-semibold tracking-wide text-[#CFEAB8] backdrop-blur-md">
            <span className="h-1.5 w-1.5 rounded-full bg-[#8ad3ac] shadow-[0_0_8px_#8ad3ac]" />
            <TypewriterText
              phrases={[
                "CardioAssist Plans · Preview Mode",
                "Glassmorphism Suite · 3 ML Models",
                "112 Emergency Guard · Always Free",
              ]}
              typingMs={42}
              deletingMs={22}
              pauseMs={2200}
            />
          </span>
          <h1 className="font-display mt-4 text-3xl font-bold tracking-[-0.03em] text-white sm:text-5xl">
            Upgrade Your Heart-Risk Suite
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-white/65 sm:text-[15px]">
            Unlock deeper explainability, ECG Grad-CAM, OCR lab reading, and cited guideline RAG chat. Educational screening remains free with the 112 safety guard.
          </p>

          {/* Currency Switcher */}
          <div className="mt-6 inline-flex items-center gap-1 rounded-full border border-white/12 bg-white/[0.05] p-1 backdrop-blur-md">
            {(["INR", "USD"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCurrency(c)}
                className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
                  currency === c
                    ? "bg-[#F4F7F2] text-[#0b130f] shadow-[0_0_16px_rgba(244,247,242,0.28)]"
                    : "text-white/65 hover:text-white"
                }`}
              >
                {c === "INR" ? "₹ INR" : "$ USD"}
              </button>
            ))}
          </div>

          {activeSub && (
            <div className="mx-auto mt-5 flex w-fit flex-wrap items-center justify-center gap-3 rounded-full border border-[#8ad3ac]/35 bg-[#0e261c]/80 px-4 py-1.5 text-xs text-[#CFEAB8] backdrop-blur-md">
              <span>
                ✓ Active preview plan: <strong>{activeSub.tierName}</strong> ({activeSub.cycle} ·{" "}
                {formatPrice(activeSub.amount, activeSub.currency)})
              </span>
              <button
                type="button"
                onClick={handleCancelPreview}
                className="underline decoration-white/40 underline-offset-2 hover:text-white"
              >
                Reset
              </button>
            </div>
          )}
        </div>

        {/* 3 Glowing Glassmorphism Tiles */}
        <div className="mt-10 grid grid-cols-1 gap-6 lg:grid-cols-3 lg:items-stretch">
          {TIERS.map((tier, idx) => {
            const cycle = cycles[tier.id];
            const priceObj = tier.prices[currency][cycle];
            const isCurrent = activeSub?.tierId === tier.id;

            return (
              <article
                key={tier.id}
                onPointerMove={handlePointerMove}
                style={{ animationDelay: `${idx * 90}ms` }}
                className={`animate-fade-up flex flex-col overflow-hidden p-6 sm:p-7 ${
                  tier.featured
                    ? "glass-tier-featured"
                    : tier.id === "plus"
                    ? "glass-tier glass-tier-cyan"
                    : "glass-tier glass-tier-mint"
                }`}
              >
                <span
                  aria-hidden="true"
                  className="glass-tile-shine"
                  style={{ animationDelay: `${idx * 2.1}s` }}
                />
                {/* Header */}
                <div className="relative z-10">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="font-display text-xl font-bold tracking-[-0.02em] text-white sm:text-[22px]">
                      {tier.name}
                    </h2>
                    {tier.badge && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#f2ba94]/45 bg-[#f2ba94]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#ffd8bd] shadow-[0_0_16px_rgba(242,186,148,0.28)] backdrop-blur-md">
                        <span aria-hidden="true">✦</span>
                        {tier.badge}
                      </span>
                    )}
                    {isCurrent && (
                      <span className="inline-flex items-center rounded-full border border-[#8ad3ac]/45 bg-[#8ad3ac]/15 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#CFEAB8]">
                        Active
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 min-h-[2.5rem] text-sm leading-snug text-white/60">
                    {tier.tagline}
                  </p>

                  {/* Cycle Toggle Pill */}
                  <div className="mt-5 inline-flex items-center rounded-full border border-white/12 bg-black/35 p-1 backdrop-blur-md">
                    {tier.cycles.map((c) => {
                      const active = cycle === c;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCycles((prev) => ({ ...prev, [tier.id]: c }))}
                          className={`rounded-full px-3.5 py-1 text-xs font-semibold capitalize transition ${
                            active
                              ? "bg-[#f4f7f2] text-[#0c120f] shadow-[0_0_14px_rgba(255,255,255,0.25)]"
                              : "text-white/55 hover:text-white/90"
                          }`}
                        >
                          {c}
                        </button>
                      );
                    })}
                  </div>

                  {/* Price */}
                  <div
                    key={`${tier.id}-${currency}-${cycle}`}
                    className="animate-price-pop mt-5 flex items-baseline gap-2.5"
                  >
                    {priceObj.strike && (
                      <span className="text-lg font-medium text-white/40 line-through">
                        {formatPrice(priceObj.strike, currency)}
                      </span>
                    )}
                    <span className="font-display text-4xl font-extrabold tracking-[-0.035em] text-white sm:text-[46px]">
                      {formatPrice(priceObj.current, currency)}
                    </span>
                  </div>

                  <p className="mt-1 text-xs text-white/55">
                    {cycle === "lifetime"
                      ? "Lifetime access · One-time payment (preview)"
                      : "Billed yearly · Cancel anytime (preview)"}
                  </p>
                  <p
                    className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-white/85"
                    title={tier.fairUseInfo}
                  >
                    <span>{tier.fairUse[cycle]}</span>
                    <span
                      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-white/25 text-[10px] text-white/60"
                      aria-label={tier.fairUseInfo}
                    >
                      i
                    </span>
                  </p>

                  {/* Glowing Pill CTA */}
                  <button
                    type="button"
                    onClick={() => {
                      setJustActivated(false);
                      setCheckoutTier(tier);
                    }}
                    className={`glow-cta-sheen mt-6 flex h-12 w-full items-center justify-center rounded-full text-sm font-semibold text-white ${
                      tier.featured ? "glow-cta-featured" : "glow-cta"
                    }`}
                  >
                    {isCurrent ? `Manage ${tier.name}` : tier.ctaLabel}
                  </button>
                </div>

                {/* Feature Checklist */}
                <ul className="relative z-10 mt-7 flex-1 space-y-3 border-t border-white/[0.08] pt-6">
                  {FEATURES.map((feat) => {
                    const included = feat.includedIn.includes(tier.id);
                    return (
                      <li
                        key={feat.label}
                        className={`flex items-start gap-2.5 text-[13px] leading-snug ${
                          included
                            ? feat.highlight
                              ? "font-medium text-white"
                              : "text-white/80"
                            : "text-white/30"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${
                            included
                              ? tier.featured
                                ? "bg-[#f2ba94]/20 text-[#ffd3b5] shadow-[0_0_10px_rgba(242,186,148,0.28)]"
                                : "bg-[#8ad3ac]/18 text-[#CFEAB8] shadow-[0_0_8px_rgba(138,211,172,0.22)]"
                              : "bg-white/[0.05] text-white/25"
                          }`}
                        >
                          {included ? "✓" : "×"}
                        </span>
                        <span className="flex flex-wrap items-center gap-1.5">
                          <span>{feat.label}</span>
                          {feat.isNew && included && (
                            <span className="rounded-full border border-white/20 bg-white/[0.08] px-1.5 py-0.2 text-[9.5px] font-semibold text-[#CFEAB8]">
                              New
                            </span>
                          )}
                          {feat.info && (
                            <span
                              title={feat.info}
                              className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-white/20 text-[9px] text-white/45"
                            >
                              i
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </article>
            );
          })}
        </div>

        {/* Bottom Floating Pill (matching reference "Ask AI for guides") */}
        <div className="mt-10 flex justify-center">
          <Link
            href="/chat"
            className="glow-cta glow-cta-sheen inline-flex items-center gap-2.5 rounded-full px-5 py-2.5 text-xs font-semibold text-white/90 backdrop-blur-xl"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="h-4 w-4 text-[#CFEAB8]"
              aria-hidden="true"
            >
              <path d="M12 3l8 4.5-8 4.5-8-4.5L12 3z" />
              <path d="M4 12l8 4.5 8-4.5" />
              <path d="M4 16.5L12 21l8-4.5" />
            </svg>
            <span>Ask AI about CardioAssist plans</span>
          </Link>
        </div>

        {/* Honest Educational Note */}
        <div className="mx-auto mt-8 max-w-2xl rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-3.5 text-center text-xs leading-relaxed text-white/60 backdrop-blur-md">
          <strong className="text-white/85">Preview Billing Notice:</strong> CardioAssist is an educational college major project. Subscriptions here run in preview mode — <strong className="text-[#CFEAB8]">no real card or UPI payment is charged</strong>. Emergency guidance (<strong className="text-white">112 in India</strong>) is always free.
        </div>
      </div>

      {/* Glassmorphic Subscription Preview Modal */}
      {checkoutTier && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sub-modal-title"
        >
          <button
            type="button"
            aria-label="Close subscription dialog"
            onClick={() => setCheckoutTier(null)}
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
          />

          <div className="glass-tier-featured animate-sheet-up relative z-10 w-full max-w-md rounded-t-3xl p-6 text-white sm:rounded-3xl">
            <div className="mx-auto mb-3 h-1.5 w-11 rounded-full bg-white/25 sm:hidden" />

            <div className="relative z-10 flex items-start justify-between gap-3">
              <div>
                <p className="text-[10.5px] font-semibold uppercase tracking-widest text-[#ffd3b5]">
                  Preview Checkout
                </p>
                <h3 id="sub-modal-title" className="font-display mt-1 text-2xl font-bold text-white">
                  {checkoutTier.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCheckoutTier(null)}
                aria-label="Close modal"
                className="flex h-8 w-8 items-center justify-center rounded-full border border-white/20 bg-white/10 text-xs text-white hover:bg-white/20"
              >
                ✕
              </button>
            </div>

            {justActivated ? (
              <div className="relative z-10 mt-5 space-y-4">
                <div className="rounded-2xl border border-[#8ad3ac]/35 bg-[#8ad3ac]/12 p-4 text-center">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#8ad3ac]/25 text-lg text-[#CFEAB8] shadow-[0_0_24px_rgba(138,211,172,0.35)]">
                    ✓
                  </div>
                  <p className="font-display mt-2.5 text-lg font-bold text-white">
                    {checkoutTier.name} Preview Activated!
                  </p>
                  <p className="mt-1 text-xs text-white/70">
                    Saved locally for demo purposes. No real payment was processed.
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link
                    href="/assess"
                    onClick={() => setCheckoutTier(null)}
                    className="glow-cta-featured glow-cta-sheen flex h-11 flex-1 items-center justify-center rounded-full text-xs font-semibold text-white"
                  >
                    Open Risk Screening →
                  </Link>
                  <button
                    type="button"
                    onClick={() => setCheckoutTier(null)}
                    className="glow-cta h-11 rounded-full px-4 text-xs font-semibold text-white/85"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative z-10 mt-5 space-y-4">
                <div className="flex items-center justify-between rounded-2xl border border-white/12 bg-black/35 px-4 py-3">
                  <div>
                    <p className="text-xs font-semibold capitalize text-white">
                      {cycles[checkoutTier.id]} Access
                    </p>
                    <p className="text-[11px] text-white/55">
                      {checkoutTier.fairUse[cycles[checkoutTier.id]]}
                    </p>
                  </div>
                  <p className="font-display text-2xl font-extrabold text-white">
                    {formatPrice(
                      checkoutTier.prices[currency][cycles[checkoutTier.id]].current,
                      currency
                    )}
                  </p>
                </div>

                <div>
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-white/55">
                    Payment Method (Preview)
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ["upi", "UPI"],
                        ["card", "Card"],
                        ["netbanking", "Bank"],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setMethod(id)}
                        className={`rounded-xl border py-2.5 text-xs font-semibold transition ${
                          method === id
                            ? "border-[#f2ba94]/70 bg-[#f2ba94]/18 text-[#ffd8bd] shadow-[0_0_16px_rgba(242,186,148,0.2)]"
                            : "border-white/12 bg-white/[0.04] text-white/65 hover:text-white"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <p className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[11px] text-white/65">
                  Demo flow only — no card details collected and <strong className="text-white">zero real charge</strong>. Live billing can be connected via Stripe later.
                </p>

                <button
                  type="button"
                  disabled={processing}
                  onClick={handleActivatePreview}
                  className="glow-cta-featured glow-cta-sheen flex h-12 w-full items-center justify-center rounded-full text-sm font-semibold text-white disabled:opacity-60"
                >
                  {processing
                    ? "Activating preview…"
                    : `Activate ${checkoutTier.name} Preview`}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
