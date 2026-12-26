"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CardioLogoMark } from "./Navbar";

export function Footer() {
  const pathname = usePathname();
  // Keep the 1440×1080 hero frame completely clean on `/`
  if (pathname === "/") return null;

  return (
    <footer className={`${pathname === "/pricing" ? "mt-0" : "mt-16"} border-t border-[#08482D]/10 bg-[#F5F8EF]/90`}>
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="space-y-1.5">
          <Link href="/" className="flex items-center gap-2 text-sm font-semibold text-[#101410]">
            <CardioLogoMark className="h-5 w-5" />
            <span>CardioAssist</span>
          </Link>
          <p className="max-w-md text-xs text-[#5E5E61]">
            Educational cardiovascular risk screening aid — not a medical diagnosis tool. For chest pain or trouble breathing, call <strong>112</strong> (India) immediately.
          </p>
        </div>

        <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-[#5E5E61]">
          <Link href="/about" className="hover:text-[#08482D]">About</Link>
          <Link href="/metrics" className="hover:text-[#08482D]">Models</Link>
          <Link href="/assess" className="hover:text-[#08482D]">Risk Check</Link>
          <Link href="/pricing" className="hover:text-[#08482D]">Plans</Link>
          <Link href="/privacy" className="hover:text-[#08482D]">Privacy</Link>
          <Link href="/terms" className="hover:text-[#08482D]">Terms</Link>
        </nav>
      </div>
      <div className="border-t border-[#08482D]/10 px-4 py-3 text-center text-[11px] text-[#5E5E61] sm:px-6">
        © {new Date().getFullYear()} Aryan Raj · CardioAssist. All rights reserved.
      </div>
    </footer>
  );
}
