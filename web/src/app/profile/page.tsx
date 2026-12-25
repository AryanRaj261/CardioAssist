"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { SecurityPinCard } from "@/components/SecurityPinCard";

interface MeUser {
  id: string;
  email: string;
  role: "user" | "manager" | "admin";
}

export default function ProfilePage() {
  const router = useRouter();
  const [user, setUser] = useState<MeUser | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!d?.user) {
          router.push("/login");
          return;
        }
        setUser(d.user as MeUser);
      })
      .catch(() => router.push("/login"));
  }, [router]);

  async function handleDelete(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setDeleting(true);
    try {
      const res = await fetch("/api/auth/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.detail ?? "Account deletion failed.");
        return;
      }
      router.push("/");
      router.refresh();
    } catch {
      setError("Network error while deleting account.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <div className="animate-fade-up">
        <span className="inline-flex rounded-full bg-[#DAE7C7] px-3 py-0.5 text-xs font-medium text-[#08482D]">
          Account Settings
        </span>
        <h1 className="font-display mt-2 text-3xl font-bold text-[#101410]">
          Your Profile
        </h1>
      </div>

      {user ? (
        <div className="mt-6 space-y-6">
          <section className="studio-card p-6">
            <h2 className="text-base font-semibold text-[#101410]">Account Details</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between border-b border-[#08482D]/10 pb-2">
                <dt className="text-[#5E5E61]">Email</dt>
                <dd className="font-medium text-[#101410]">{user.email}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-[#5E5E61]">Role</dt>
                <dd className="rounded-full bg-[#DAE7C7] px-2.5 py-0.5 text-xs font-semibold capitalize text-[#08482D]">
                  {user.role}
                </dd>
              </div>
            </dl>
          </section>

          <SecurityPinCard />

          <section className="studio-card border-rose-200 p-6">
            <h2 className="text-base font-semibold text-rose-900">Delete Account</h2>
            <p className="mt-1 text-xs text-[#5E5E61]">
              Permanently deletes your user record and cascades removal of all saved assessments, ECG results, chats, and reset tokens. This cannot be undone.
            </p>
            {error && (
              <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {error}
              </div>
            )}
            <form onSubmit={handleDelete} className="mt-4 flex flex-wrap gap-3">
              <input
                type="password"
                required
                minLength={8}
                placeholder="Confirm your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="flex-1 rounded-full border border-rose-300 bg-white px-4 py-2 text-sm focus:outline-none"
              />
              <button
                type="submit"
                disabled={deleting}
                className="rounded-full bg-rose-700 px-5 py-2 text-xs font-semibold text-white hover:bg-rose-800 disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Permanently Delete"}
              </button>
            </form>
          </section>
        </div>
      ) : (
        <div className="skeleton-shimmer mt-6 h-40 rounded-2xl" />
      )}
    </main>
  );
}
