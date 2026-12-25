"use client";

import Link from "next/link";
import { useState } from "react";
import { CardioLogoMark } from "@/components/Navbar";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [devUrl, setDevUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setDevUrl(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail ?? "Could not send reset link.");
        return;
      }
      setMessage(data.message);
      if (data.dev_reset_url) {
        setDevUrl(data.dev_reset_url);
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-md px-4 py-14">
      <div className="studio-card animate-fade-up p-7">
        <div className="flex items-center gap-2 text-[#08482D]">
          <CardioLogoMark className="h-6 w-6" />
          <span className="text-sm font-semibold">CardioAssist</span>
        </div>
        <h1 className="font-display mt-3 text-2xl font-bold text-[#101410]">
          Reset your password
        </h1>
        <p className="mt-1 text-xs text-[#5E5E61]">
          Enter your email to generate a single-use reset link valid for 30 minutes.
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {error}
          </div>
        )}

        {message && (
          <div className="mt-4 space-y-2 rounded-xl border border-[#08482D]/20 bg-[#DAE7C7]/50 px-3 py-3 text-xs text-[#08482D]">
            <p>{message}</p>
            {devUrl && (
              <p>
                <strong>Local dev link (SMTP unset):</strong>{" "}
                <Link href={devUrl} className="underline">
                  Open reset page &#8594;
                </Link>
              </p>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <label className="block text-sm">
            <span className="font-medium text-[#101410]">Email</span>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm focus:border-[#08482D] focus:outline-none"
            />
          </label>
          <button
            type="submit"
            disabled={loading}
            className="btn-forest w-full rounded-full py-2.5 text-sm font-semibold disabled:opacity-50"
          >
            {loading ? "Requesting..." : "Send Reset Link"}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-[#5E5E61]">
          Remembered it?{" "}
          <Link href="/login" className="font-semibold text-[#08482D] hover:underline">
            Back to login
          </Link>
        </p>
      </div>
    </main>
  );
}
