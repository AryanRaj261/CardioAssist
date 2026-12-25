"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { useAuth } from "@/components/AuthProvider";
import { LiveActivityFeed } from "@/components/LiveActivityFeed";

interface ManagerOverview {
  viewer_role: string;
  can_assign_admin: boolean;
  counts: {
    total_users: number;
    customers: number;
    managers: number;
    admins: number;
    assessments: number;
    ecg_results: number;
    documents: number;
  };
  models: {
    clinical_version: string | null;
    lifestyle_version: string | null;
  };
  recent_activity: { id: string; model_version: string; created_at: string }[];
}

function ManagerDashboardInner() {
  const { getAccessToken, user } = useAuth();
  const [data, setData] = useState<ManagerOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const token = await getAccessToken();
        const headers: Record<string, string> = {};
        if (token) headers.Authorization = `Bearer ${token}`;
        const res = await fetch("/api/manager/overview", { headers, cache: "no-store" });
        const json = await res.json();
        if (!res.ok) throw new Error(json.detail ?? "Unable to load manager dashboard.");
        if (active) setData(json as ManagerOverview);
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [getAccessToken]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="animate-fade-up flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex rounded-full bg-[#DAE7C7] px-3 py-0.5 text-xs font-semibold text-[#08482D]">
            Manager Dashboard · RBAC ({user?.role.toUpperCase()})
          </span>
          <h1 className="font-display mt-2 text-3xl font-bold text-[#101410]">
            Operations &amp; Screening Overview
          </h1>
          <p className="mt-1 text-sm text-[#5E5E61]">
            Permitted aggregate metrics only. Managers cannot assign ADMIN roles or view private patient inputs.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            href="/dashboard"
            className="rounded-full border border-[#08482D]/20 bg-white px-4 py-2 text-xs font-semibold text-[#08482D] hover:bg-[#DAE7C7]/50"
          >
            Customer Side
          </Link>
          {user?.role === "admin" && (
            <Link
              href="/admin"
              className="btn-forest rounded-full px-4 py-2 text-xs font-semibold"
            >
              Admin Console →
            </Link>
          )}
        </div>
      </div>

      {error && (
        <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {loading && (
        <div className="mt-6 grid gap-4 sm:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="skeleton-shimmer h-24 rounded-2xl" />
          ))}
        </div>
      )}

      {data && !loading && (
        <div className="mt-6 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Total Users", data.counts.total_users, `${data.counts.customers} users · ${data.counts.managers} managers · ${data.counts.admins} admins`],
              ["Screenings Run", data.counts.assessments, "Anonymized count"],
              ["ECG Records", data.counts.ecg_results, "12-lead analyses"],
              ["Guideline Docs", data.counts.documents, "RAG corpus"],
            ].map(([label, val, hint]) => (
              <div key={String(label)} className="studio-card p-5">
                <p className="text-xs font-medium text-[#5E5E61]">{label}</p>
                <p className="font-display mt-1 text-3xl font-bold text-[#08482D]">{val}</p>
                <p className="mt-1 text-[11px] text-[#5E5E61]">{hint}</p>
              </div>
            ))}
          </div>

          <LiveActivityFeed />

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="studio-card p-6">
              <h2 className="text-base font-semibold text-[#101410]">Active Models</h2>
              <dl className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between border-b border-[#08482D]/10 pb-2">
                  <dt className="text-[#5E5E61]">Clinical (UCI 4-Cohort)</dt>
                  <dd className="font-mono font-semibold text-[#08482D]">{data.models.clinical_version ?? "Offline"}</dd>
                </div>
                <div className="flex justify-between border-b border-[#08482D]/10 pb-2">
                  <dt className="text-[#5E5E61]">Everyday Vitals (Cardio 70K)</dt>
                  <dd className="font-mono font-semibold text-[#08482D]">{data.models.lifestyle_version ?? "Offline"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5E5E61]">Can Assign ADMIN Role?</dt>
                  <dd className="font-semibold text-[#101410]">{data.can_assign_admin ? "Yes (Admin)" : "No (Read-only)"}</dd>
                </div>
              </dl>
            </section>

            <section className="studio-card p-6">
              <h2 className="text-base font-semibold text-[#101410]">Recent Activity (Metadata Only)</h2>
              <ul className="mt-3 divide-y divide-[#08482D]/10 text-xs">
                {data.recent_activity.map((ev) => (
                  <li key={ev.id} className="flex items-center justify-between py-2">
                    <span className="font-medium text-[#101410]">{ev.model_version}</span>
                    <span className="text-[#5E5E61]">{new Date(ev.created_at).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </main>
  );
}

export default function ManagerPage() {
  return (
    <ProtectedRoute allowedRoles={["manager", "admin"]}>
      <ManagerDashboardInner />
    </ProtectedRoute>
  );
}
