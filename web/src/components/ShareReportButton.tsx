"use client";

import { useState } from "react";

interface ShareResult {
  id: string;
  share_url: string;
  expires_at: string;
  ttl_minutes: number;
}

export function ShareReportButton({ assessmentId }: { assessmentId: string }) {
  const [open, setOpen] = useState(false);
  const [ttl, setTtl] = useState<15 | 60 | 1440>(60);
  const [share, setShare] = useState<ShareResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function createLink() {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      const res = await fetch(`/api/report/${assessmentId}/share`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ttl_minutes: ttl }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail ?? "Could not create share link.");
        return;
      }
      setShare(data as ShareResult);
    } catch {
      setError("Network error while creating share link.");
    } finally {
      setBusy(false);
    }
  }

  async function revokeLink() {
    if (!share) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/report/share/${share.id}`, { method: "DELETE" });
      if (res.ok) {
        setShare(null);
      }
    } finally {
      setBusy(false);
    }
  }

  async function copyUrl() {
    if (!share) return;
    await navigator.clipboard.writeText(share.share_url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="rounded-full border border-[#08482D]/25 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#08482D] transition hover:bg-[#DAE7C7]/50"
      >
        Share Link
      </button>

      {open && (
        <div className="studio-card fixed inset-x-4 bottom-24 z-50 space-y-3 p-4 text-left shadow-xl sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:z-30 sm:mt-2 sm:w-72 sm:shadow-lg">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold text-[#101410]">
              Expiring Doctor Share Link
            </p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="text-xs text-[#5E5E61] hover:text-[#101410]"
            >
              ✕
            </button>
          </div>
          <p className="text-[11px] text-[#5E5E61]">
            Read-only PDF link for one report. No login needed for the recipient.
          </p>

          {error && (
            <p className="rounded-lg bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-800">
              {error}
            </p>
          )}

          {!share ? (
            <>
              <div className="flex gap-1.5">
                {([15, 60, 1440] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTtl(m)}
                    className={`flex-1 rounded-full px-2 py-1 text-[11px] font-semibold ${
                      ttl === m
                        ? "bg-[#08482D] text-[#F5F8EF]"
                        : "bg-[#DAE7C7]/60 text-[#08482D]"
                    }`}
                  >
                    {m === 1440 ? "24h" : `${m}m`}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void createLink()}
                className="btn-forest w-full rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
              >
                {busy ? "Generating…" : "Generate Share Link"}
              </button>
            </>
          ) : (
            <div className="space-y-2">
              <input
                type="text"
                readOnly
                value={share.share_url}
                className="w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF] px-2.5 py-1.5 font-mono text-[10px] text-[#101410]"
              />
              <p className="text-[10px] text-[#5E5E61]">
                Expires: {new Date(share.expires_at).toLocaleString()}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void copyUrl()}
                  className="btn-forest flex-1 rounded-full px-3 py-1 text-[11px] font-semibold"
                >
                  {copied ? "Copied!" : "Copy"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void revokeLink()}
                  className="rounded-full border border-rose-200 bg-white px-3 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  Revoke
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
