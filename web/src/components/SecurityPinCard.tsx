"use client";

import { useEffect, useState } from "react";

export function SecurityPinCard() {
  const [enabled, setEnabled] = useState(false);
  const [loading, setLoading] = useState(true);
  const [pin, setPin] = useState("");
  const [currentPin, setCurrentPin] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    setLoading(true);
    try {
      const r = await fetch("/api/auth/pin/status", { cache: "no-store" });
      if (r.ok) {
        const d = await r.json();
        setEnabled(Boolean(d.pin_enabled));
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    setBusy(true);
    try {
      const body: Record<string, string> = { pin };
      if (enabled) body.current_pin = currentPin;
      const res = await fetch("/api/auth/pin/set", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail ?? "Could not save Verification PIN.");
        return;
      }
      setMessage(enabled ? "Verification PIN updated." : "6-digit Verification PIN enabled.");
      setPin("");
      setCurrentPin("");
      await refresh();
    } catch {
      setError("Network error while saving PIN.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDisable() {
    setError(null);
    setMessage(null);
    if (currentPin.length !== 6) {
      setError("Enter your current 6-digit PIN to disable it.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/auth/pin/disable", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_pin: currentPin }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail ?? "Could not disable Verification PIN.");
        return;
      }
      setMessage("Verification PIN disabled.");
      setCurrentPin("");
      await refresh();
    } catch {
      setError("Network error while disabling PIN.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="studio-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[#101410]">
            Verification PIN (2-Step Security)
          </h2>
          <p className="mt-0.5 text-xs text-[#5E5E61]">
            Required right after Google sign-in. Argon2id-hashed with 5-attempt lockout.
          </p>
        </div>
        {!loading && (
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              enabled
                ? "bg-[#08482D] text-[#DAE7C7]"
                : "bg-[#DAE7C7] text-[#08482D]"
            }`}
          >
            {enabled ? "Enabled" : "Not Set"}
          </span>
        )}
      </div>

      {error && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
          {error}
        </div>
      )}
      {message && (
        <div className="mt-3 rounded-lg border border-[#08482D]/20 bg-[#DAE7C7]/50 px-3 py-2 text-xs text-[#08482D]">
          {message}
        </div>
      )}

      <form onSubmit={handleSave} className="mt-4 space-y-3">
        {enabled && (
          <input
            type="password"
            inputMode="numeric"
            pattern="\d{6}"
            maxLength={6}
            required
            placeholder="Current 6-digit PIN"
            value={currentPin}
            onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
            className="w-full rounded-full border border-[#08482D]/20 bg-[#F5F8EF]/60 px-4 py-2 text-sm tracking-[0.25em] focus:border-[#08482D] focus:outline-none"
          />
        )}
        <input
          type="password"
          inputMode="numeric"
          pattern="\d{6}"
          maxLength={6}
          required
          placeholder={enabled ? "New 6-digit PIN" : "Create 6-digit PIN"}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          className="w-full rounded-full border border-[#08482D]/20 bg-[#F5F8EF]/60 px-4 py-2 text-sm tracking-[0.25em] focus:border-[#08482D] focus:outline-none"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={busy || pin.length !== 6 || (enabled && currentPin.length !== 6)}
            className="btn-forest rounded-full px-5 py-2 text-xs font-semibold disabled:opacity-50"
          >
            {enabled ? "Update PIN" : "Enable 6-Digit PIN"}
          </button>
          {enabled && (
            <button
              type="button"
              disabled={busy || currentPin.length !== 6}
              onClick={() => void handleDisable()}
              className="rounded-full border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
            >
              Disable PIN
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
