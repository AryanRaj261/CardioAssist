"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { CardioLogoMark } from "@/components/Navbar";

function MagicLinkVerifier() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token") ?? "";
  const [status, setStatus] = useState<"verifying" | "error">("verifying");
  const [message, setMessage] = useState("Verifying your magic sign-in link...");
  const ranRef = useRef(false);

  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;
    if (!token) {
      setStatus("error");
      setMessage("Missing sign-in token. Please request a new magic link.");
      return;
    }

    fetch("/api/auth/magic-link/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) {
          setStatus("error");
          setMessage(data.detail ?? "Magic link is invalid or expired.");
          return;
        }
        router.push(data.role === "admin" ? "/admin" : "/dashboard");
        router.refresh();
      })
      .catch(() => {
        setStatus("error");
        setMessage("Network error while verifying magic link.");
      });
  }, [router, token]);

  return (
    <main className="mx-auto max-w-md px-4 py-20">
      <div className="studio-card animate-fade-up p-8 text-center">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#DAE7C7]/70">
          <CardioLogoMark className="h-6 w-6" />
        </div>
        <h1 className="font-display mt-4 text-xl font-bold text-[#101410]">
          {status === "verifying" ? "Signing you in…" : "Link expired or invalid"}
        </h1>
        <p className="mt-2 text-sm text-[#5E5E61]">{message}</p>
        {status === "error" && (
          <Link
            href="/login"
            className="btn-forest mt-6 inline-block rounded-full px-5 py-2 text-sm font-semibold"
          >
            Back to Sign In
          </Link>
        )}
      </div>
    </main>
  );
}

export default function MagicLinkPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto max-w-md px-4 py-20 text-center text-sm text-[#5E5E61]">
          Verifying magic link…
        </main>
      }
    >
      <MagicLinkVerifier />
    </Suspense>
  );
}
