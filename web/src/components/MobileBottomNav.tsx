"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { ThemeToggle } from "./ThemeToggle";

const PRIMARY_TABS = [
  {
    href: "/dashboard",
    label: "Home",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
        <path d="M3 10.5L12 3l9 7.5" />
        <path d="M5 9.5V19a1 1 0 001 1h4.5v-5.5h3V20H18a1 1 0 001-1V9.5" />
      </svg>
    ),
  },
  {
    href: "/history",
    label: "History",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
        <path d="M3 12a9 9 0 109-9 9.75 9.75 0 00-6.74 2.74L3 8" />
        <path d="M3 3v5h5" />
        <path d="M12 7v5l3 2" />
      </svg>
    ),
  },
  {
    href: "/assess",
    label: "Check",
    primary: true,
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
        <path d="M19.5 12.572l-7.5 7.428l-7.5-7.428A5 5 0 1112 6.006a5 5 0 117.5 6.572" />
        <path d="M8.5 12h2l1-2 1.5 4 1-2h1.5" />
      </svg>
    ),
  },
  {
    href: "/metrics",
    label: "Models",
    icon: (
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
        <path d="M4 19h16" />
        <path d="M7 15v-4" />
        <path d="M12 15V7" />
        <path d="M17 15v-6" />
      </svg>
    ),
  },
] as const;

const MORE_LINKS = [
  { href: "/report-reader", label: "Lab Report Reader", desc: "PDF / image value extraction" },
  { href: "/ecg", label: "12-Lead ECG", desc: "PTB-XL CNN + Grad-CAM" },
  { href: "/chat", label: "Guideline Chat", desc: "Cited heart-health RAG" },
  { href: "/pricing", label: "Plans & Subscriptions", desc: "Glassmorphism preview tiers" },
  { href: "/about", label: "About CardioAssist", desc: "Safety & architecture" },
  { href: "/profile", label: "Profile & Security PIN", desc: "2-step PIN & account" },
] as const;

export function MobileBottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, logout, refreshSession } = useAuth();
  const [sheetOpen, setSheetOpen] = useState(false);

  useEffect(() => {
    setSheetOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!sheetOpen) return;
    void refreshSession();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setSheetOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [sheetOpen, refreshSession]);

  // Keep landing hero clean on `/`; show dock everywhere inside the app.
  if (pathname === "/") {
    return null;
  }

  async function handleLogout() {
    await logout();
    setSheetOpen(false);
    router.push("/login");
    router.refresh();
  }

  const isMoreActive = MORE_LINKS.some((l) => pathname.startsWith(l.href)) ||
    pathname.startsWith("/manager") ||
    pathname.startsWith("/admin");

  return (
    <>
      {/* Spacer so page content & footer never sit behind the bottom dock on mobile */}
      <div className="h-24 lg:hidden" aria-hidden="true" />

      {/* Slide-up "More" bottom sheet */}
      {sheetOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="More navigation options">
          <button
            type="button"
            aria-label="Close navigation menu"
            onClick={() => setSheetOpen(false)}
            className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
          />
          <div className="mobile-sheet animate-sheet-up absolute inset-x-0 bottom-0 max-h-[82vh] overflow-y-auto rounded-t-3xl px-5 pt-3">
            <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-[#08482D]/20" />
            <div className="mb-3 flex items-center justify-between">
              <div>
                <p className="font-display text-base font-bold text-[#101410]">
                  More Tools &amp; Account
                </p>
                {user && (
                  <p className="text-[11px] text-[#5E5E61]">
                    {user.email} · <span className="font-semibold uppercase text-[#08482D]">{user.role}</span>
                  </p>
                )}
              </div>
              <ThemeToggle compact />
            </div>

            <div className="grid grid-cols-1 gap-2">
              {MORE_LINKS.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex min-h-[48px] items-center justify-between rounded-2xl border px-4 py-2.5 transition ${
                      active
                        ? "border-[#08482D]/30 bg-[#DAE7C7] text-[#08482D]"
                        : "border-[#08482D]/10 bg-white text-[#101410] hover:bg-[#DAE7C7]/40"
                    }`}
                  >
                    <span>
                      <span className="block text-sm font-semibold">{item.label}</span>
                      <span className="block text-[11px] text-[#5E5E61]">{item.desc}</span>
                    </span>
                    <span className="text-sm text-[#08482D]">›</span>
                  </Link>
                );
              })}

              {(user?.role === "manager" || user?.role === "admin") && (
                <Link
                  href="/manager"
                  className="flex min-h-[48px] items-center justify-between rounded-2xl border border-[#08482D]/20 bg-[#DAE7C7]/60 px-4 py-2.5 text-sm font-semibold text-[#08482D]"
                >
                  <span>Manager Dashboard</span>
                  <span>›</span>
                </Link>
              )}

              {user?.role === "admin" && (
                <Link
                  href="/admin"
                  className="flex min-h-[48px] items-center justify-between rounded-2xl bg-[#08482D] px-4 py-2.5 text-sm font-semibold text-[#DAE7C7]"
                >
                  <span>Admin Control Console</span>
                  <span>›</span>
                </Link>
              )}
            </div>

            <div className="mt-4 flex gap-2 border-t border-[#08482D]/10 pt-3">
              {user ? (
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="min-h-[44px] w-full rounded-full border border-[#08482D]/20 bg-white px-4 text-xs font-semibold text-[#101410]"
                >
                  Log out
                </button>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="flex min-h-[44px] flex-1 items-center justify-center rounded-full border border-[#08482D]/20 bg-white text-xs font-semibold text-[#101410]"
                  >
                    Log in
                  </Link>
                  <Link
                    href="/signup"
                    className="btn-forest flex min-h-[44px] flex-1 items-center justify-center rounded-full text-xs font-semibold"
                  >
                    Sign up
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Fixed bottom navigation dock */}
      <nav
        aria-label="Mobile navigation"
        className="mobile-dock fixed inset-x-0 bottom-0 z-40 px-2 pt-1.5 lg:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 items-end gap-1">
          {PRIMARY_TABS.map((tab) => {
            const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            const isPrimary = "primary" in tab && tab.primary;
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 transition ${
                  isPrimary
                    ? active
                      ? "bg-[#08482D] text-[#F5F8EF] shadow-md"
                      : "bg-[#08482D]/90 text-[#F5F8EF] shadow-sm hover:bg-[#08482D]"
                    : active
                    ? "bg-[#DAE7C7] text-[#08482D]"
                    : "text-[#5E5E61] hover:text-[#08482D]"
                }`}
              >
                {tab.icon}
                <span className="text-[10px] font-semibold leading-none">{tab.label}</span>
              </Link>
            );
          })}

          <button
            type="button"
            onClick={() => setSheetOpen((o) => !o)}
            aria-expanded={sheetOpen}
            className={`flex min-h-[50px] flex-col items-center justify-center gap-0.5 rounded-2xl px-1 py-1.5 transition ${
              sheetOpen || isMoreActive
                ? "bg-[#DAE7C7] text-[#08482D]"
                : "text-[#5E5E61] hover:text-[#08482D]"
            }`}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5" aria-hidden="true">
              <circle cx="5" cy="12" r="1.4" fill="currentColor" />
              <circle cx="12" cy="12" r="1.4" fill="currentColor" />
              <circle cx="19" cy="12" r="1.4" fill="currentColor" />
            </svg>
            <span className="text-[10px] font-semibold leading-none">More</span>
          </button>
        </div>
      </nav>
    </>
  );
}
