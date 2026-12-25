"use client";

import { useEffect, useState } from "react";

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    const current =
      document.documentElement.getAttribute("data-theme") === "dark"
        ? "dark"
        : "light";
    setTheme(current);
  }, []);

  function toggleTheme() {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("cardioassist_theme", next);
    } catch {
      // ignore storage restrictions
    }
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={theme === "light" ? "Switch to dark theme" : "Switch to light theme"}
      title={theme === "light" ? "Dark mode" : "Light mode"}
      className={`theme-toggle inline-flex items-center justify-center gap-1.5 rounded-full border border-[#08482D]/20 bg-white text-[#101410] transition hover:bg-[#DAE7C7]/50 ${
        compact ? "h-9 w-9 p-0" : "px-3 py-1.5 text-xs font-medium"
      }`}
    >
      {theme === "light" ? (
        <svg viewBox="0 0 20 20" className="h-4 w-4 text-[#08482D]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M17.2 12.2A7.5 7.5 0 0 1 7.8 2.8a7.5 7.5 0 1 0 9.4 9.4Z" />
        </svg>
      ) : (
        <svg viewBox="0 0 20 20" className="h-4 w-4 text-[#DAE7C7]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <circle cx="10" cy="10" r="3.5" />
          <path d="M10 2v1.8M10 16.2V18M2 10h1.8M16.2 10H18M4.3 4.3l1.3 1.3M14.4 14.4l1.3 1.3M15.7 4.3l-1.3 1.3M5.6 14.4l-1.3 1.3" />
        </svg>
      )}
      {!compact && <span>{theme === "light" ? "Dark" : "Light"}</span>}
    </button>
  );
}
