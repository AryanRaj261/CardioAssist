"use client";

import { useEffect, useState } from "react";

interface LiveEvent {
  id: string;
  kind: "audit" | "screening";
  label: string;
  created_at: string;
}

interface Snapshot {
  timestamp: string;
  counts: {
    total_users: number;
    assessments: number;
    ecg_results: number;
    chats: number;
    documents: number;
  };
  events: LiveEvent[];
}

export function LiveActivityFeed() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);

  useEffect(() => {
    const source = new EventSource("/api/realtime/activity");

    source.onopen = () => {
      setConnected(true);
      setReconnecting(false);
    };

    source.addEventListener("snapshot", (ev) => {
      try {
        const parsed = JSON.parse((ev as MessageEvent<string>).data) as Snapshot;
        setSnapshot(parsed);
        setConnected(true);
        setReconnecting(false);
      } catch {
        // ignore malformed event payload
      }
    });

    source.onerror = () => {
      setConnected(false);
      setReconnecting(true);
    };

    return () => {
      source.close();
    };
  }, []);

  return (
    <section className="studio-card p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-[#101410]">
            Real-Time Activity Stream (SSE)
          </h2>
          <p className="text-xs text-[#5E5E61]">
            Live anonymized platform counts &amp; operational events — zero medical inputs exposed.
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
            connected
              ? "bg-[#DAE7C7] text-[#08482D]"
              : "bg-amber-100 text-amber-900"
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              connected ? "animate-pulse bg-[#08482D]" : "bg-amber-600"
            }`}
          />
          {connected ? "LIVE" : reconnecting ? "Reconnecting…" : "Connecting…"}
        </span>
      </div>

      {snapshot ? (
        <>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            {[
              ["Users", snapshot.counts.total_users],
              ["Screenings", snapshot.counts.assessments],
              ["ECGs", snapshot.counts.ecg_results],
              ["Chats", snapshot.counts.chats],
              ["Docs", snapshot.counts.documents],
            ].map(([label, value]) => (
              <div
                key={String(label)}
                className="rounded-xl border border-[#08482D]/12 bg-[#F5F8EF]/70 px-3 py-2 text-center"
              >
                <p className="text-[10px] font-medium uppercase tracking-wide text-[#5E5E61]">
                  {label}
                </p>
                <p className="font-display text-xl font-bold text-[#08482D]">{value}</p>
              </div>
            ))}
          </div>

          <ul className="mt-4 divide-y divide-[#08482D]/10 text-xs">
            {snapshot.events.map((ev) => (
              <li
                key={ev.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2"
              >
                <span className="flex items-center gap-2 text-[#101410]">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                      ev.kind === "screening"
                        ? "bg-[#08482D] text-[#DAE7C7]"
                        : "bg-[#DAE7C7] text-[#08482D]"
                    }`}
                  >
                    {ev.kind}
                  </span>
                  <span className="capitalize">{ev.label}</span>
                </span>
                <span className="text-[#5E5E61]">
                  {new Date(ev.created_at).toLocaleTimeString()}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-right text-[10px] text-[#5E5E61]">
            Last update: {new Date(snapshot.timestamp).toLocaleTimeString()}
          </p>
        </>
      ) : (
        <div className="skeleton-shimmer mt-4 h-28 rounded-xl" />
      )}
    </section>
  );
}
