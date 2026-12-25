"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CardioLogoMark } from "@/components/Navbar";

function redirectByRole(role: string) {
  if (role === "admin") return "/admin";
  if (role === "manager") return "/manager";
  return "/dashboard";
}

function VerifyPinInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const setupParam = searchParams.get("setup") === "1";

  const [mode, setMode] = useState<"loading" | "verify" | "setup">("loading");
  const [email, setEmail] = useState<string>("");
  const [role, setRole] = useState<string>("user");

  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetch("/api/auth/pin/status", { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) {
          router.replace("/login");
          return;
        }
        const d = await r.json();
        setEmail(String(d.email ?? ""));
        setRole(String(d.role ?? "user"));
        if (d.pending_verification || d.pin_enabled) {
          setMode("verify");
        } else {
          setMode("setup");
        }
      })
      .catch(() => router.replace("/login"));
  }, [router]);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/pin/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail ?? "Incorrect PIN.");
        setPin("");
        return;
      }
      router.push(redirectByRole(data.role ?? role));
      router.refresh();
    } catch {
      setError("Network error while verifying PIN.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSetup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (pin !== confirmPin) {
      setError("PINs do not match. Please enter the same 6 digits twice.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/pin/set", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail ?? "Could not save PIN.");
        return;
      }
      router.push(redirectByRole(data.role ?? role));
      router.refresh();
    } catch {
      setError("Network error while saving PIN.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-14">
      <div className="studio-card animate-fade-up p-7">
        <div className="flex items-center gap-2 text-[#08482D]">
          <CardioLogoMark className="h-6 w-6" />
          <span className="text-sm font-semibold">CardioAssist · 2-Step Security</span>
        </div>

        {mode === "loading" && (
          <p className="mt-6 text-center text-sm text-[#5E5E61]">Checking security PIN status…</p>
        )}

        {mode === "verify" && (
          <>
            <h1 className="font-display mt-3 text-2xl font-bold text-[#101410]">
              Enter Verification PIN
            </h1>
            <p className="mt-1 text-xs text-[#5E5E61]">
              Google verified <strong>{email}</strong>. Enter your 6-digit CardioAssist PIN to finish signing in.
            </p>

            {error && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {error}
              </div>
            )}

            <form onSubmit={handleVerify} className="mt-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-[#101410]">
                  6-Digit Verification PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  autoFocus
                  required
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="••••••"
                  className="mt-1.5 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2.5 text-center font-mono text-xl tracking-[0.5em] focus:border-[#08482D] focus:outline-none"
                />
                <p className="mt-1.5 text-[11px] text-[#5E5E61]">
                  Locked for 15 minutes after 5 incorrect attempts.
                </p>
              </div>
              <button
                type="submit"
                disabled={submitting || pin.length !== 6}
                className="btn-forest w-full rounded-full px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
              >
                {submitting ? "Verifying…" : "Verify PIN & Continue"}
              </button>
            </form>

            <p className="mt-4 text-center text-xs text-[#5E5E61]">
              <Link href="/login" className="font-medium text-[#08482D] hover:underline">
                Cancel and return to login
              </Link>
            </p>
          </>
        )}

        {mode === "setup" && (
          <>
            <h1 className="font-display mt-3 text-2xl font-bold text-[#101410]">
              Set a 6-Digit Verification PIN
            </h1>
            <p className="mt-1 text-xs text-[#5E5E61]">
              Signed in as <strong>{email}</strong>. Add an extra Argon2id-hashed 6-digit PIN required after future Google sign-ins.
            </p>

            {error && (
              <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {error}
              </div>
            )}

            <form onSubmit={handleSetup} className="mt-5 space-y-4">
              <div>
                <label className="block text-sm font-medium text-[#101410]">
                  Create 6-Digit PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="••••••"
                  className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-center font-mono text-xl tracking-[0.5em] focus:border-[#08482D] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-[#101410]">
                  Confirm 6-Digit PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="••••••"
                  className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-center font-mono text-xl tracking-[0.5em] focus:border-[#08482D] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={submitting || pin.length !== 6 || confirmPin.length !== 6}
                className="btn-forest w-full rounded-full px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
              >
                {submitting ? "Saving PIN…" : "Enable Verification PIN"}
              </button>
            </form>

            {setupParam && (
              <div className="mt-4 text-center">
                <Link
                  href={redirectByRole(role)}
                  className="text-xs font-medium text-[#5E5E61] hover:text-[#08482D] hover:underline"
                >
                  Skip for now → go to dashboard
                </Link>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}

export default function VerifyPinPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-md px-4 py-14 text-center text-sm text-[#5E5E61]">
          Loading…
        </main>
      }
    >
      <VerifyPinInner />
    </Suspense>
  );
}
