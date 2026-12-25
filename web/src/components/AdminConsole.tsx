"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { LiveActivityFeed } from "./LiveActivityFeed";

interface OverviewData {
  counts: {
    total_users: number;
    customers: number;
    managers?: number;
    admins: number;
    assessments: number;
    ecg_results: number;
    chats: number;
    documents: number;
  };
  system: {
    model_version: string | null;
    model_type: string | null;
    ecg_model_ready: boolean;
    pgvector_enabled: boolean;
    db_connected: boolean;
    tables: string[];
  };
  recent_activity: {
    id: string;
    type: string;
    model_version: string;
    created_at: string;
  }[];
}

interface AdminUserRow {
  id: string;
  email: string;
  role: "user" | "manager" | "admin";
  created_at: string;
  assessment_count: number;
}

interface DocRow {
  id: string;
  title: string;
  source_url: string | null;
}

export function AdminConsole({ currentAdminId, currentAdminEmail }: { currentAdminId: string; currentAdminEmail: string }) {
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"overview" | "users" | "guidelines">("overview");

  const [docTitle, setDocTitle] = useState("");
  const [docUrl, setDocUrl] = useState("");
  const [docFile, setDocFile] = useState<File | null>(null);
  const [docStatus, setDocStatus] = useState<string | null>(null);
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ovRes, uRes, dRes] = await Promise.all([
        fetch("/api/admin/overview", { cache: "no-store" }),
        fetch("/api/admin/users", { cache: "no-store" }),
        fetch("/api/admin/documents", { cache: "no-store" }),
      ]);
      if (!ovRes.ok || !uRes.ok || !dRes.ok) {
        throw new Error("Unable to load admin data. Ensure you are signed in as an admin.");
      }
      setOverview(await ovRes.json());
      setUsers((await uRes.json()).users ?? []);
      setDocs((await dRes.json()).documents ?? []);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function updateRole(row: AdminUserRow, nextRole: "user" | "manager" | "admin") {
    setUpdatingUserId(row.id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/users/${row.id}/role`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: nextRole }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail ?? "Role update failed.");
        return;
      }
      await loadAll();
    } finally {
      setUpdatingUserId(null);
    }
  }

  async function handleUploadDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!docFile || !docTitle.trim()) return;
    setDocStatus("Uploading & embedding guideline...");
    const form = new FormData();
    form.append("title", docTitle);
    if (docUrl) form.append("source_url", docUrl);
    form.append("file", docFile);
    const res = await fetch("/api/documents", { method: "POST", body: form });
    const data = await res.json();
    if (!res.ok) {
      setDocStatus(`Error: ${data.detail ?? "Failed to ingest guideline."}`);
      return;
    }
    setDocStatus(`Indexed ${data.chunks_created} chunks from "${data.title}".`);
    setDocTitle("");
    setDocUrl("");
    setDocFile(null);
    await loadAll();
  }

  async function handleDeleteDoc(id: string) {
    const res = await fetch(`/api/admin/documents/${id}`, { method: "DELETE" });
    if (res.ok) await loadAll();
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <div className="animate-fade-up flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#08482D] px-3 py-0.5 text-xs font-medium text-[#DAE7C7]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#DAE7C7]" />
            Admin Side · Restricted Access
          </span>
          <h1 className="font-display mt-2 text-3xl font-bold text-[#101410]">
            Admin Control Console
          </h1>
          <p className="mt-1 text-sm text-[#5E5E61]">
            Signed in as <strong>{currentAdminEmail}</strong>. Customer medical inputs are never exposed in bulk.
          </p>
        </div>

        <Link
          href="/dashboard"
          className="rounded-full border border-[#08482D]/25 bg-white px-4 py-2 text-xs font-semibold text-[#08482D] transition hover:bg-[#DAE7C7]/50"
        >
          &#8592; Switch to Customer Side
        </Link>
      </div>

      {/* Section tabs */}
      <div className="mt-6 flex flex-wrap gap-2 border-b border-[#08482D]/15 pb-3">
        {(
          [
            ["overview", "Platform Overview"],
            ["users", `Users (${users.length})`],
            ["guidelines", `Guidelines (${docs.length})`],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`rounded-full px-4 py-1.5 text-xs font-semibold transition ${
              tab === id
                ? "bg-[#08482D] text-white"
                : "bg-white text-[#5E5E61] border border-[#08482D]/15 hover:bg-[#DAE7C7]/40"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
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

      {!loading && overview && tab === "overview" && (
        <div className="mt-6 space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              ["Total Users", overview.counts.total_users, `${overview.counts.customers} customers · ${overview.counts.admins} admins`],
              ["Total Assessments", overview.counts.assessments, "Anonymized count only"],
              ["ECG Analyses", overview.counts.ecg_results, overview.system.ecg_model_ready ? "Model ready" : "Awaiting PTB-XL"],
              ["Guideline Docs", overview.counts.documents, overview.system.pgvector_enabled ? "pgvector active" : "pgvector off"],
            ].map(([label, val, hint], idx) => (
              <div key={String(label)} className={`studio-card animate-fade-up animate-stagger-${idx + 1} p-5`}>
                <p className="text-xs font-medium text-[#5E5E61]">{label}</p>
                <p className="font-display mt-1 text-3xl font-bold text-[#08482D]">{val}</p>
                <p className="mt-1 text-[11px] text-[#5E5E61]">{hint}</p>
              </div>
            ))}
          </div>

          <LiveActivityFeed />

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="studio-card p-6">
              <h2 className="text-base font-semibold text-[#101410]">System &amp; Model Status</h2>
              <dl className="mt-4 space-y-2.5 text-sm">
                <div className="flex justify-between border-b border-[#08482D]/10 pb-2">
                  <dt className="text-[#5E5E61]">Tabular Model</dt>
                  <dd className="font-mono text-xs font-semibold text-[#08482D]">{overview.system.model_version ?? "Offline"}</dd>
                </div>
                <div className="flex justify-between border-b border-[#08482D]/10 pb-2">
                  <dt className="text-[#5E5E61]">Classifier Type</dt>
                  <dd className="font-medium text-[#101410]">{overview.system.model_type ?? "—"}</dd>
                </div>
                <div className="flex justify-between border-b border-[#08482D]/10 pb-2">
                  <dt className="text-[#5E5E61]">PostgreSQL</dt>
                  <dd className={overview.system.db_connected ? "font-semibold text-[#08482D]" : "font-semibold text-rose-700"}>
                    {overview.system.db_connected ? "Connected" : "Offline"}
                  </dd>
                </div>
                <div className="flex justify-between border-b border-[#08482D]/10 pb-2">
                  <dt className="text-[#5E5E61]">pgvector Extension</dt>
                  <dd className={overview.system.pgvector_enabled ? "font-semibold text-[#08482D]" : "font-semibold text-amber-700"}>
                    {overview.system.pgvector_enabled ? "Enabled" : "Off (PG16 local)"}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-[#5E5E61]">ECG 1D CNN Checkpoint</dt>
                  <dd className={overview.system.ecg_model_ready ? "font-semibold text-[#08482D]" : "font-semibold text-amber-700"}>
                    {overview.system.ecg_model_ready ? "Loaded" : "Not trained"}
                  </dd>
                </div>
              </dl>
            </section>

            <section className="studio-card p-6">
              <h2 className="text-base font-semibold text-[#101410]">Recent Activity (Metadata Only)</h2>
              {overview.recent_activity.length === 0 ? (
                <p className="mt-3 text-sm text-[#5E5E61]">No activity yet.</p>
              ) : (
                <ul className="mt-3 divide-y divide-[#08482D]/10 text-xs">
                  {overview.recent_activity.map((ev) => (
                    <li key={ev.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                      <span className="font-medium text-[#101410]">Screening · {ev.model_version}</span>
                      <span className="text-[#5E5E61]">{new Date(ev.created_at).toLocaleString()}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}

      {!loading && tab === "users" && (
        <section className="studio-card animate-fade-up mt-6 overflow-x-auto p-6">
          <h2 className="text-base font-semibold text-[#101410]">Registered Accounts</h2>
          <p className="mt-1 text-xs text-[#5E5E61]">
            Customers only see the customer side. Admins can see both Customer and Admin sides.
          </p>
          <table className="mt-4 w-full text-left text-sm">
            <thead className="border-b border-[#08482D]/15 text-xs uppercase text-[#5E5E61]">
              <tr>
                <th className="py-2 pr-4">Email</th>
                <th className="py-2 pr-4">Role</th>
                <th className="py-2 pr-4">Assessments</th>
                <th className="py-2 pr-4">Joined</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#08482D]/10">
              {users.map((u) => {
                const isSelf = u.id === currentAdminId;
                return (
                  <tr key={u.id}>
                    <td className="py-3 pr-4 font-medium text-[#101410]">
                      {u.email} {isSelf && <span className="text-[11px] text-[#5E5E61]">(you)</span>}
                    </td>
                    <td className="py-3 pr-4">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          u.role === "admin"
                            ? "bg-[#08482D] text-[#DAE7C7]"
                            : u.role === "manager"
                            ? "bg-amber-100 text-amber-900"
                            : "bg-[#DAE7C7] text-[#08482D]"
                        }`}
                      >
                        {u.role === "admin" ? "Admin" : u.role === "manager" ? "Manager" : "User"}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-[#5E5E61]">{u.assessment_count}</td>
                    <td className="py-3 pr-4 text-xs text-[#5E5E61]">
                      {new Date(u.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3">
                      {isSelf ? (
                        <span className="rounded-full border border-[#08482D]/15 px-3 py-1 text-xs text-[#5E5E61]">
                          Protected
                        </span>
                      ) : (
                        <select
                          aria-label={`Role for ${u.email}`}
                          disabled={updatingUserId === u.id}
                          value={u.role}
                          onChange={(e) =>
                            void updateRole(u, e.target.value as "user" | "manager" | "admin")
                          }
                          className="rounded-full border border-[#08482D]/20 bg-white px-3 py-1 text-xs font-medium text-[#08482D] hover:bg-[#DAE7C7]/40 disabled:opacity-40"
                        >
                          <option value="user">USER</option>
                          <option value="manager">MANAGER</option>
                          <option value="admin">ADMIN</option>
                        </select>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      {!loading && tab === "guidelines" && (
        <div id="guidelines" className="mt-6 grid gap-6 lg:grid-cols-2">
          <section className="studio-card p-6">
            <h2 className="text-base font-semibold text-[#101410]">Upload Guideline Document</h2>
            <p className="mt-1 text-xs text-[#5E5E61]">
              Admin-only RAG ingestion. Extracts text, chunks with overlap, embeds with MiniLM-L6-v2 (384-d), and stores in pgvector.
            </p>
            <form onSubmit={handleUploadDoc} className="mt-4 space-y-3">
              <input
                type="text"
                placeholder="Document title (e.g., ACC/AHA Hypertension Guideline)"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                required
                className="w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm"
              />
              <input
                type="url"
                placeholder="Source URL (optional)"
                value={docUrl}
                onChange={(e) => setDocUrl(e.target.value)}
                className="w-full rounded-lg border border-[#08482D]/20 bg-[#F5F8EF]/60 px-3 py-2 text-sm"
              />
              <input
                type="file"
                accept=".pdf,.txt,.md"
                required
                onChange={(e) => setDocFile(e.target.files?.[0] ?? null)}
                className="block w-full text-xs text-[#5E5E61]"
              />
              <button type="submit" className="btn-forest rounded-full px-5 py-2 text-xs font-semibold">
                Upload &amp; Index Guideline
              </button>
              {docStatus && <p className="text-xs text-[#08482D]">{docStatus}</p>}
            </form>
          </section>

          <section className="studio-card p-6">
            <h2 className="text-base font-semibold text-[#101410]">
              Indexed Guidelines ({docs.length})
            </h2>
            {docs.length === 0 ? (
              <p className="mt-3 text-sm text-[#5E5E61]">No guideline documents uploaded yet.</p>
            ) : (
              <ul className="mt-4 divide-y divide-[#08482D]/10 text-sm">
                {docs.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="font-medium text-[#101410]">{d.title}</p>
                      {d.source_url && (
                        <p className="truncate text-xs text-[#5E5E61]">{d.source_url}</p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteDoc(d.id)}
                      className="rounded-full border border-rose-200 px-3 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
