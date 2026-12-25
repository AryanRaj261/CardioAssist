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
  { href: "/about", label: "About" },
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

  if (pathname === "/") {
    return null;
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    router.push("/login");
    router.refresh();
  }

  return (
    <nav className="border-b border-[#08482D]/10 bg-[#F5F8EF]/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-5">
          <Link
            href="/"
            className="flex items-center transition hover:opacity-90"
            aria-label="CardioAssist home"
          >
            <CardioWordmark iconClassName="h-7 w-7" textClassName="text-[18px]" />
          </Link>
          <div className="hidden items-center gap-1 lg:flex">
            {NAV_LINKS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
                    active
                      ? "bg-[#DAE7C7] text-[#08482D]"
                      : "text-[#5E5E61] hover:bg-[#DAE7C7]/50 hover:text-[#08482D]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
            {(user?.role === "manager" || user?.role === "admin") && (
              <Link
                href="/manager"
                className={`ml-1 rounded-full px-3 py-1.5 text-sm font-medium transition ${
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
                className={`ml-1 rounded-full px-3 py-1.5 text-sm font-semibold transition ${
                  pathname.startsWith("/admin")
                    ? "bg-[#08482D] text-[#DAE7C7]"
                    : "border border-[#08482D]/25 bg-white text-[#08482D] hover:bg-[#DAE7C7]/60"
                }`}
              >
                Admin Side
              </Link>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle compact />
          {user ? (
            <>
              <Link
                href="/profile"
                className="hidden rounded-full border border-[#08482D]/15 bg-white px-3 py-1.5 text-xs font-medium text-[#08482D] hover:bg-[#DAE7C7]/40 sm:inline-block"
              >
                Profile
              </Link>
              <button
                onClick={handleLogout}
                className="hidden rounded-full border border-[#08482D]/20 bg-white px-3.5 py-1.5 text-xs font-medium text-[#101410] hover:bg-[#DAE7C7]/40 sm:inline-block"
              >
                Log out
              </button>
            </>
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Link
                href="/login"
                className="rounded-full border border-[#08482D]/15 bg-white px-4 py-1.5 text-sm font-medium text-[#101410] hover:bg-[#DAE7C7]/40"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="btn-forest rounded-full px-4 py-1.5 text-sm font-medium"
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
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-[#08482D]/20 bg-white text-[#101410] lg:hidden"
          >
            {menuOpen ? "✕" : "☰"}
          </button>
        </div>
      </div>

      {/* Mobile navigation drawer */}
      {menuOpen && (
        <div className="animate-fade-up border-t border-[#08482D]/10 px-4 pb-4 pt-3 lg:hidden">
          <div className="flex flex-col gap-1">
            {NAV_LINKS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={`rounded-lg px-3 py-2 text-sm font-medium ${
                  pathname === item.href
                    ? "bg-[#DAE7C7] text-[#08482D]"
                    : "text-[#101410] hover:bg-[#DAE7C7]/40"
                }`}
              >
                {item.label}
              </Link>
            ))}
            {user?.role === "admin" && (
              <Link
                href="/admin"
                className="rounded-lg bg-[#08482D] px-3 py-2 text-sm font-semibold text-[#DAE7C7]"
              >
                Admin Side
              </Link>
            )}
            <div className="mt-2 flex gap-2 border-t border-[#08482D]/10 pt-3 sm:hidden">
              {user ? (
                <button
                  onClick={handleLogout}
                  className="w-full rounded-full border border-[#08482D]/20 bg-white py-2 text-xs font-semibold text-[#101410]"
                >
                  Log out ({user.email})
                </button>
              ) : (
                <>
                  <Link href="/login" className="flex-1 rounded-full border border-[#08482D]/20 bg-white py-2 text-center text-xs font-semibold text-[#101410]">
                    Log in
                  </Link>
                  <Link href="/signup" className="btn-forest flex-1 rounded-full py-2 text-center text-xs font-semibold">
                    Sign up
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </nav>
  );
}
