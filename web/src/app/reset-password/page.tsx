"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { CardioLogoMark } from "@/components/Navbar";

function ResetForm() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [password, setPassword] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, new_password: password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail ?? "Reset failed.");
        return;
      }
      setDone(data.message);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="studio-card animate-fade-up p-7">
      <div className="flex items-center gap-2 text-[#08482D]">
        <CardioLogoMark className="h-6 w-6" />
        <span className="text-sm font-semibold">CardioAssist</span>
      </div>
      <h1 className="font-display mt-3 text-2xl font-bold text-[#101410]">
        Choose a new password
      </h1>

      {!token && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
          Missing reset token. Request a new link on{" "}
          <Link href="/forgot-password" className="font-semibold underline">
            Forgot password
          </Link>
          .
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
          {error}
        </div>
      )}

      {done ? (
        <div className="mt-4 space-y-3 rounded-xl border border-[#08482D]/20 bg-[#DAE7C7]/50 p-4 text-sm text-[#08482D]">
          <p>{done}</p>
          <Link href="/login" className="btn-forest inline-block rounded-full px-5 py-2 text-xs font-semibold">
            Log in now &#8594;
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <label className="block text-sm">
            <span className="font-medium text-[#101410]">New Password (min 8 chars)</span>
            <input
              type="password"
              required
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm focus:border-[#08482D] focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={loading || !token}
            className="btn-forest w-full rounded-full py-2.5 text-sm font-semibold disabled:opacity-50"
          >
            {loading ? "Updating..." : "Update Password"}
          </button>
        </form>
      )}
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <main className="mx-auto max-w-md px-4 py-14">
      <Suspense fallback={<div className="skeleton-shimmer h-64 rounded-2xl" />}>
        <ResetForm />
      </Suspense>
    </main>
  );
}
