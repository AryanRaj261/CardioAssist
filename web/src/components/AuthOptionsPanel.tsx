"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "./AuthProvider";
import { CardioLogoMark } from "./Navbar";

type AuthMethod = "password" | "otp" | "magic";

interface ProvidersState {
  password: boolean;
  emailOtp: boolean;
  magicLink: boolean;
  google: boolean;
  github: boolean;
  keycloak?: boolean;
  demo: boolean;
}

const OAUTH_ERRORS: Record<string, string> = {
  google_not_configured:
    "Google SSO isn't configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to web/.env.local (local dev) or .env (Docker), then restart the web server.",
  github_not_configured:
    "GitHub SSO isn't configured yet. Add GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET to web/.env.local (local dev) or .env (Docker), then restart the web server.",
  invalid_state: "OAuth security check failed. Please try signing in again.",
  no_verified_email: "Your OAuth account did not provide a verified email address.",
  oauth_failed: "OAuth sign-in failed. Please try again or use email.",
};

function passwordStrength(pw: string): { score: number; label: string } {
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;
  const labels = ["Too short", "Weak", "Fair", "Good", "Strong"];
  return { score, label: labels[score] ?? "Weak" };
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function GitHubIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className="h-4 w-4" aria-hidden="true">
      <path d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z" />
    </svg>
  );
}

export function AuthOptionsPanel({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { keycloakConfigured, loginWithKeycloak, registerWithKeycloak } = useAuth();
  const isSignup = mode === "signup";

  const [method, setMethod] = useState<AuthMethod>("password");
  const [providers, setProviders] = useState<ProvidersState>({
    password: true,
    emailOtp: true,
    magicLink: true,
    google: false,
    github: false,
    demo: false,
  });

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);

  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [devCode, setDevCode] = useState<string | null>(null);

  const [magicMessage, setMagicMessage] = useState<string | null>(null);
  const [devMagicUrl, setDevMagicUrl] = useState<string | null>(null);

  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch("/api/auth/providers", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setProviders(d as ProvidersState);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const code = searchParams.get("oauth_error");
    if (code) {
      setError(OAUTH_ERRORS[code] ?? "Sign-in failed. Please try another method.");
    }
  }, [searchParams]);

  function finishAuth(role: string) {
    if (role === "admin") {
      router.push("/admin");
    } else if (role === "manager") {
      router.push("/manager");
    } else {
      router.push("/dashboard");
    }
    router.refresh();
  }

  async function handleKeycloakClick() {
    setError(null);
    setInfo(null);
    if (!keycloakConfigured && !providers.keycloak) {
      setInfo(
        "Keycloak SSO isn't running yet. Start it with `docker compose up keycloak` and set NEXT_PUBLIC_KEYCLOAK_URL in .env."
      );
      return;
    }
    try {
      if (isSignup) {
        await registerWithKeycloak();
      } else {
        await loginWithKeycloak("/dashboard");
      }
    } catch {
      setError("Could not redirect to Keycloak SSO.");
    }
  }

  function handleOAuthClick(provider: "google" | "github") {
    setError(null);
    setInfo(null);
    const enabled = provider === "google" ? providers.google : providers.github;
    if (!enabled) {
      setInfo(
        provider === "google"
          ? OAUTH_ERRORS.google_not_configured
          : OAUTH_ERRORS.github_not_configured
      );
      return;
    }
    window.location.href = `/api/auth/oauth/${provider}`;
  }

  async function handlePasswordSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const endpoint = isSignup ? "/api/auth/register" : "/api/auth/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail ?? (isSignup ? "Registration failed." : "Login failed."));
        return;
      }
      finishAuth(data.role);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setDevCode(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail ?? "Could not send sign-in code.");
        return;
      }
      setOtpSent(true);
      setInfo(data.message ?? "6-digit code sent.");
      if (data.dev_code) setDevCode(String(data.dev_code));
    } catch {
      setError("Network error while requesting code.");
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, code: otpCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail ?? "Invalid or expired code.");
        return;
      }
      finishAuth(data.role);
    } catch {
      setError("Network error while verifying code.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRequestMagicLink(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setMagicMessage(null);
    setDevMagicUrl(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/magic-link/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail ?? "Could not send magic link.");
        return;
      }
      setMagicMessage(data.message ?? "Check your email for the sign-in link.");
      if (data.dev_magic_url) setDevMagicUrl(String(data.dev_magic_url));
    } catch {
      setError("Network error while sending magic link.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoLogin() {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/demo", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail ?? "Demo sign-in unavailable.");
        return;
      }
      finishAuth(data.role);
    } catch {
      setError("Network error during demo sign-in.");
    } finally {
      setLoading(false);
    }
  }

  const strength = passwordStrength(password);

  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <div className="studio-card animate-fade-up p-7">
        <div className="flex items-center gap-2 text-[#08482D]">
          <CardioLogoMark className="h-6 w-6" />
          <span className="text-sm font-semibold">CardioAssist</span>
        </div>
        <h1 className="font-display mt-3 text-2xl font-bold text-[#101410]">
          {isSignup ? "Create your account" : "Welcome back"}
        </h1>
        <p className="mt-1 text-xs text-[#5E5E61]">
          Choose any sign-in method. Your screening records and exports stay private to your account.
        </p>

        {/* Configured SSO providers only (clean UX — no dead Setup/Docker badges) */}
        {(keycloakConfigured || providers.keycloak || providers.google || providers.github) && (
          <>
            {(keycloakConfigured || providers.keycloak) && (
              <button
                type="button"
                onClick={() => void handleKeycloakClick()}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-full border border-[#08482D]/25 bg-[#DAE7C7]/45 px-4 py-2 text-xs font-semibold text-[#08482D] transition hover:bg-[#DAE7C7]/75"
              >
                <span>
                  {isSignup
                    ? "Register with Keycloak SSO (PKCE + 2FA)"
                    : "Continue with Keycloak SSO (PKCE + 2FA)"}
                </span>
              </button>
            )}

            {(providers.google || providers.github) && (
              <div
                className={`mt-3 grid gap-2.5 ${
                  providers.google && providers.github ? "grid-cols-2" : "grid-cols-1"
                }`}
              >
                {providers.google && (
                  <button
                    type="button"
                    onClick={() => handleOAuthClick("google")}
                    className="flex items-center justify-center gap-2 rounded-full border border-[#08482D]/20 bg-white px-4 py-2.5 text-xs font-semibold text-[#101410] transition hover:bg-[#DAE7C7]/40"
                  >
                    <GoogleIcon />
                    <span>{isSignup ? "Sign up with Google" : "Continue with Google"}</span>
                  </button>
                )}
                {providers.github && (
                  <button
                    type="button"
                    onClick={() => handleOAuthClick("github")}
                    className="flex items-center justify-center gap-2 rounded-full border border-[#08482D]/20 bg-white px-4 py-2.5 text-xs font-semibold text-[#101410] transition hover:bg-[#DAE7C7]/40"
                  >
                    <GitHubIcon />
                    <span>{isSignup ? "Sign up with GitHub" : "Continue with GitHub"}</span>
                  </button>
                )}
              </div>
            )}

            <div className="my-5 flex items-center gap-3 text-[11px] text-[#5E5E61]">
              <span className="h-px flex-1 bg-[#08482D]/15" />
              <span>or continue with email</span>
              <span className="h-px flex-1 bg-[#08482D]/15" />
            </div>
          </>
        )}

        {!(keycloakConfigured || providers.keycloak || providers.google || providers.github) && (
          <div className="mt-5" />
        )}

        {/* Auth method tabs */}
        <div className="grid grid-cols-3 gap-1 rounded-full bg-[#DAE7C7]/55 p-1 text-xs font-semibold">
          {(
            [
              { id: "password", label: "Password" },
              { id: "otp", label: "Email Code" },
              { id: "magic", label: "Magic Link" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMethod(tab.id);
                setError(null);
                setInfo(null);
              }}
              className={`rounded-full px-2 py-1.5 transition ${
                method === tab.id
                  ? "bg-[#08482D] text-[#F5F8EF]"
                  : "text-[#08482D] hover:bg-white/60"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
            {error}
          </div>
        )}

        {info && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
            {info}
          </div>
        )}

        {/* Password form */}
        {method === "password" && (
          <form onSubmit={handlePasswordSubmit} className="mt-4 space-y-4">
            <div>
              <label className="block text-sm font-medium text-[#101410]">Email</label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm focus:border-[#08482D] focus:outline-none"
              />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label className="block text-sm font-medium text-[#101410]">Password</label>
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  className="text-xs font-medium text-[#08482D] hover:underline"
                >
                  {showPw ? "Hide" : "Show"}
                </button>
              </div>
              <input
                type={showPw ? "text" : "password"}
                required
                minLength={8}
                autoComplete={isSignup ? "new-password" : "current-password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm focus:border-[#08482D] focus:outline-none"
              />
              {isSignup && password.length > 0 && (
                <div className="mt-2">
                  <div className="flex gap-1">
                    {[1, 2, 3, 4].map((lvl) => (
                      <div
                        key={lvl}
                        className={`h-1.5 flex-1 rounded-full transition-colors ${
                          strength.score >= lvl ? "bg-[#08482D]" : "bg-[#DAE7C7]"
                        }`}
                      />
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] text-[#5E5E61]">Strength: {strength.label}</p>
                </div>
              )}
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn-forest w-full rounded-full px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
            >
              {loading
                ? isSignup
                  ? "Creating account..."
                  : "Signing in..."
                : isSignup
                ? "Sign up with Password"
                : "Log in with Password"}
            </button>
          </form>
        )}

        {/* Email 6-digit OTP form */}
        {method === "otp" && (
          <div className="mt-4 space-y-4">
            {!otpSent ? (
              <form onSubmit={handleRequestOtp} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-[#101410]">Email</label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm focus:border-[#08482D] focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-[#5E5E61]">
                    We&apos;ll send a single-use 6-digit code. New emails are registered automatically.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn-forest w-full rounded-full px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
                >
                  {loading ? "Sending code..." : "Send 6-digit Code"}
                </button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                {devCode && (
                  <div className="rounded-xl border border-[#08482D]/20 bg-[#DAE7C7]/50 px-3 py-2 text-xs text-[#08482D]">
                    <span className="font-semibold">Dev-only code (no SMTP):</span>{" "}
                    <button
                      type="button"
                      onClick={() => setOtpCode(devCode)}
                      className="font-mono font-bold underline"
                    >
                      {devCode}
                    </button>{" "}
                    <span className="text-[11px]">(click to fill)</span>
                  </div>
                )}
                <div>
                  <label className="block text-sm font-medium text-[#101410]">
                    Enter 6-digit code sent to <span className="font-semibold">{email}</span>
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    pattern="\d{6}"
                    maxLength={6}
                    required
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="123456"
                    className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-center font-mono text-lg tracking-[0.4em] focus:border-[#08482D] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading || otpCode.length !== 6}
                  className="btn-forest w-full rounded-full px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
                >
                  {loading ? "Verifying..." : "Verify & Continue"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOtpSent(false);
                    setOtpCode("");
                    setDevCode(null);
                  }}
                  className="w-full text-center text-xs font-medium text-[#08482D] hover:underline"
                >
                  Use a different email or resend code
                </button>
              </form>
            )}
          </div>
        )}

        {/* Passwordless Magic Link form */}
        {method === "magic" && (
          <form onSubmit={handleRequestMagicLink} className="mt-4 space-y-4">
            <div>
              <label className="block text-sm font-medium text-[#101410]">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="mt-1 w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm focus:border-[#08482D] focus:outline-none"
              />
              <p className="mt-1 text-[11px] text-[#5E5E61]">
                Receive a one-time link valid for 15 minutes — no password required.
              </p>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="btn-forest w-full rounded-full px-4 py-2.5 text-sm font-semibold disabled:opacity-50"
            >
              {loading ? "Sending link..." : "Email Me a Magic Link"}
            </button>
            {magicMessage && (
              <div className="rounded-xl border border-[#08482D]/20 bg-[#DAE7C7]/45 px-3 py-2.5 text-xs text-[#08482D]">
                <p>{magicMessage}</p>
                {devMagicUrl && (
                  <a
                    href={devMagicUrl}
                    className="mt-2 inline-block font-semibold underline break-all"
                  >
                    Open Dev Magic Sign-In Link →
                  </a>
                )}
              </div>
            )}
          </form>
        )}

        {/* Optional 1-click Demo Customer login */}
        {providers.demo && (
          <div className="mt-5 border-t border-[#08482D]/10 pt-4">
            <button
              type="button"
              onClick={handleDemoLogin}
              disabled={loading}
              className="w-full rounded-full border border-[#08482D]/25 bg-[#DAE7C7]/35 px-4 py-2 text-xs font-semibold text-[#08482D] transition hover:bg-[#DAE7C7]/70 disabled:opacity-50"
            >
              Try Demo Customer Account (1-click)
            </button>
          </div>
        )}

        <p className="mt-5 text-center text-xs text-[#5E5E61]">
          {!isSignup && (
            <>
              <Link href="/forgot-password" className="font-medium text-[#08482D] hover:underline">
                Forgot password?
              </Link>
              {" · "}
            </>
          )}
          {isSignup ? (
            <>
              Already have an account?{" "}
              <Link href="/login" className="font-semibold text-[#08482D] hover:underline">
                Log in
              </Link>
            </>
          ) : (
            <>
              Don&apos;t have an account?{" "}
              <Link href="/signup" className="font-semibold text-[#08482D] hover:underline">
                Sign up
              </Link>
            </>
          )}
        </p>
      </div>
    </main>
  );
}
