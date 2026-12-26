"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CardioLogoMark, CardioWordmark } from "./BrandLogo";
import { ThemeToggle } from "./ThemeToggle";

export { CardioLogoMark, CardioWordmark };

interface CurrentUser {
  id: string;
  email: string;
  role: "user" | "manager" | "admin";
}

const NAV_LINKS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/assess", label: "Risk Check" },
  { href: "/report-reader", label: "Lab Reader" },
  { href: "/ecg", label: "ECG" },
  { href: "/chat", label: "Chat" },
  { href: "/history", label: "History" },
  { href: "/metrics", label: "Models" },
  { href: "/pricing", label: "Plans" },
  { href: "/about", label: "About" },
];

const DRAWER_GROUPS = [
  {
    title: "Screening & AI Tools",
    items: [
      { href: "/dashboard", label: "Dashboard" },
      { href: "/assess", label: "Risk Check (3 Models)" },
      { href: "/report-reader", label: "Lab Report Reader" },
      { href: "/ecg", label: "12-Lead ECG Grad-CAM" },
      { href: "/chat", label: "Guideline RAG Chat" },
    ],
  },
  {
    title: "Results & Info",
    items: [
      { href: "/history", label: "History & Exports" },
      { href: "/metrics", label: "Model Benchmarks" },
      { href: "/pricing", label: "Plans & Subscriptions" },
      { href: "/about", label: "About CardioAssist" },
      { href: "/profile", label: "Profile & Security PIN" },
    ],
  },
];

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d) => setUser(d.user ?? null))
      .catch(() => setUser(null));
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  if (pathname === "/") {
    return null;
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setMenuOpen(false);
    router.push("/login");
    router.refresh();
  }

  return (
    <>
      <nav className="sticky top-0 z-40 border-b border-[#08482D]/10 bg-[#F5F8EF]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4 sm:h-16 sm:px-6">
          <Link
            href="/"
            className="flex shrink-0 items-center transition hover:opacity-90"
            aria-label="CardioAssist home"
          >
            <CardioWordmark iconClassName="h-7 w-7" textClassName="text-[17px] sm:text-[18px]" />
          </Link>

          {/* Desktop centered pill rail */}
          <div className="hidden items-center gap-0.5 rounded-full border border-[#08482D]/12 bg-white/75 p-1 lg:flex">
            {NAV_LINKS.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`whitespace-nowrap rounded-full px-2 xl:px-3 py-1.5 text-[12px] xl:text-[13px] font-medium transition ${
                    active
                      ? "bg-[#08482D] text-[#F5F8EF] shadow-sm"
                      : "text-[#5E5E61] hover:bg-[#DAE7C7]/60 hover:text-[#08482D]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            {(user?.role === "manager" || user?.role === "admin") && (
              <Link
                href="/manager"
                className={`whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-medium transition ${
                  pathname.startsWith("/manager")
                    ? "bg-[#DAE7C7] text-[#08482D]"
                    : "text-[#08482D] hover:bg-[#DAE7C7]/60"
                }`}
              >
                Manager
              </Link>
            )}
            {user?.role === "admin" && (
              <Link
                href="/admin"
                className={`whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${
                  pathname.startsWith("/admin")
                    ? "bg-[#08482D] text-[#DAE7C7]"
                    : "border border-[#08482D]/25 bg-[#DAE7C7]/50 text-[#08482D] hover:bg-[#DAE7C7]"
                }`}
              >
                Admin
              </Link>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle compact />
            {user ? (
              <>
                <Link
                  href="/profile"
                  className="hidden rounded-full border border-[#08482D]/15 bg-white px-3 py-1.5 text-xs font-medium text-[#08482D] hover:bg-[#DAE7C7]/40 sm:inline-flex"
                >
                  Profile
                </Link>
                <button
                  onClick={handleLogout}
                  className="hidden rounded-full border border-[#08482D]/20 bg-white px-3.5 py-1.5 text-xs font-medium text-[#101410] hover:bg-[#DAE7C7]/40 sm:inline-flex"
                >
                  Log out
                </button>
              </>
            ) : (
              <div className="hidden items-center gap-2 sm:flex">
                <Link
                  href="/login"
                  className="rounded-full border border-[#08482D]/15 bg-white px-4 py-1.5 text-xs font-semibold text-[#101410] hover:bg-[#DAE7C7]/40"
                >
                  Log in
                </Link>
                <Link
                  href="/signup"
                  className="btn-forest rounded-full px-4 py-1.5 text-xs font-semibold"
                >
                  Sign up
                </Link>
              </div>
            )}

            <button
              type="button"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#08482D]/20 bg-white text-[#101410] transition hover:bg-[#DAE7C7]/40 lg:hidden"
            >
              {menuOpen ? (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" className="h-5 w-5" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" className="h-5 w-5" aria-hidden="true">
                  <path d="M4 7h16M4 12h16M4 17h12" />
                </svg>
              )}
            </button>
          </div>
        </div>
      </nav>

      {/* Smooth right slide-over mobile drawer */}
      {menuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation drawer"
        >
          <button
            type="button"
            aria-label="Close drawer"
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-black/45 backdrop-blur-[2px]"
          />
          <aside className="mobile-sheet animate-drawer-in absolute inset-y-0 right-0 flex w-[84vw] max-w-xs flex-col overflow-y-auto px-5 py-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#08482D]/12 pb-3.5">
              <CardioWordmark iconClassName="h-6 w-6" textClassName="text-[16px]" />
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMenuOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#08482D]/20 bg-white text-[#101410]"
              >
                ✕
              </button>
            </div>

            {user && (
              <div className="mt-3 rounded-2xl border border-[#08482D]/12 bg-[#DAE7C7]/45 px-3.5 py-2.5">
                <p className="truncate text-xs font-semibold text-[#101410]">{user.email}</p>
                <span className="mt-1 inline-flex rounded-full bg-[#08482D] px-2 py-0.5 text-[10px] font-semibold uppercase text-[#DAE7C7]">
                  {user.role}
                </span>
              </div>
            )}

            <div className="mt-4 flex-1 space-y-5">
              {DRAWER_GROUPS.map((group) => (
                <div key={group.title}>
                  <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-[#5E5E61]">
                    {group.title}
                  </p>
                  <div className="space-y-1">
                    {group.items.map((item) => {
                      const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                      return (
                        <Link
                          key={item.href}
                          href={item.href}
                          className={`flex min-h-[44px] items-center justify-between rounded-xl px-3.5 py-2 text-sm font-medium transition ${
                            active
                              ? "bg-[#08482D] text-[#F5F8EF]"
                              : "text-[#101410] hover:bg-[#DAE7C7]/50"
                          }`}
                        >
                          <span>{item.label}</span>
                          {active && <span className="h-1.5 w-1.5 rounded-full bg-[#DAE7C7]" />}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}

              {(user?.role === "manager" || user?.role === "admin") && (
                <div>
                  <p className="mb-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-[#5E5E61]">
                    Operations
                  </p>
                  <div className="space-y-1">
                    <Link
                      href="/manager"
                      className="flex min-h-[44px] items-center justify-between rounded-xl bg-[#DAE7C7]/60 px-3.5 py-2 text-sm font-semibold text-[#08482D]"
                    >
                      <span>Manager Dashboard</span>
                      <span>›</span>
                    </Link>
                    {user.role === "admin" && (
                      <Link
                        href="/admin"
                        className="flex min-h-[44px] items-center justify-between rounded-xl bg-[#08482D] px-3.5 py-2 text-sm font-semibold text-[#DAE7C7]"
                      >
                        <span>Admin Control Console</span>
                        <span>›</span>
                      </Link>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div className="mt-5 border-t border-[#08482D]/12 pt-3.5">
              {user ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="min-h-[44px] w-full rounded-full border border-[#08482D]/20 bg-white text-xs font-semibold text-[#101410]"
                >
                  Log out
                </button>
              ) : (
                <div className="flex gap-2">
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
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
