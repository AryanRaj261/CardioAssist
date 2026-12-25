"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

interface Citation {
  index: number;
  title: string;
  page: number;
  source_url?: string | null;
  rerank_score: number;
  excerpt: string;
}

interface ChatMessage {
  question: string;
  answer: string;
  urgent?: boolean;
  citations: Citation[];
}

const STARTERS = [
  "What are normal and elevated blood pressure categories?",
  "What LDL cholesterol levels increase cardiovascular risk?",
  "How much aerobic exercise per week is recommended?",
  "I have severe chest pain right now",
];

export default function ChatPage() {
  const [question, setQuestion] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [pgvectorOk, setPgvectorOk] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setIsAdmin(d?.user?.role === "admin"))
      .catch(() => setIsAdmin(false));

    fetch("/api/health", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setPgvectorOk(Boolean(d?.database?.pgvector_enabled)))
      .catch(() => setPgvectorOk(false));
  }, []);

  async function askQuestion(q: string) {
    if (!q.trim()) return;
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(res.status === 401 ? "Please log in to use Guideline RAG Chat." : data.detail ?? "Chat failed.");
        return;
      }
      setMessages((prev) => [
        ...prev,
        { question: q, answer: data.answer, urgent: data.urgent, citations: data.citations ?? [] },
      ]);
      setQuestion("");
    } catch {
      setError("Network error while querying RAG assistant.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="animate-fade-up flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="inline-flex rounded-full bg-[#DAE7C7] px-3 py-0.5 text-xs font-medium text-[#08482D]">
            pgvector + Cross-Encoder Rerank
          </span>
          <h1 className="font-display mt-2 text-3xl font-bold text-[#101410]">
            Guideline RAG Chat
          </h1>
          <p className="mt-1 text-sm text-[#5E5E61]">
            Strictly grounded in uploaded cardiology guidelines with inline citations. Replies &ldquo;I don&apos;t know&rdquo; when support is missing.
          </p>
        </div>
        {pgvectorOk !== null && (
          <span
            className={`rounded-full px-3 py-1 text-xs font-medium ${
              pgvectorOk ? "bg-[#DAE7C7] text-[#08482D]" : "bg-amber-100 text-amber-900"
            }`}
          >
            {pgvectorOk ? "pgvector Ready" : "pgvector Off (Local PG16)"}
          </span>
        )}
      </div>

      {pgvectorOk === false && (
        <div className="animate-fade-up mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          Emergency symptom detection (e.g. chest pain → <strong>112 in India</strong>) works live right now. Vector search requires <code>pgvector</code> (Docker Compose or local PostgreSQL 18) + uploaded guidelines + <code>LLM_API_KEY</code>.
        </div>
      )}

      {/* Starter chips */}
      <div className="mt-5 flex flex-wrap gap-2">
        {STARTERS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={loading}
            onClick={() => void askQuestion(s)}
            className="rounded-full border border-[#08482D]/15 bg-white px-3 py-1.5 text-xs font-medium text-[#08482D] transition hover:bg-[#DAE7C7]/60"
          >
            {s}
          </button>
        ))}
      </div>

      <div className="mt-6 space-y-4">
        {messages.map((m, idx) => (
          <div key={idx} className="studio-card animate-fade-up space-y-3 p-5">
            <p className="text-sm font-semibold text-[#101410]">Q: {m.question}</p>
            <div
              className={`rounded-xl p-3.5 text-sm ${
                m.urgent
                  ? "border border-rose-300 bg-rose-50 font-medium text-rose-900"
                  : "bg-[#F5F8EF] text-[#101410]"
              }`}
            >
              {m.answer}
            </div>
            {m.citations.length > 0 && (
              <div className="space-y-1.5 border-t border-[#08482D]/10 pt-3">
                <p className="text-xs font-semibold uppercase text-[#5E5E61]">Citations</p>
                {m.citations.map((c) => (
                  <div key={c.index} className="text-xs text-[#5E5E61]">
                    <span className="font-semibold text-[#08482D]">[{c.index}] {c.title}</span> (p. {c.page}, score {c.rerank_score.toFixed(2)}) — &ldquo;{c.excerpt}...&rdquo;
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void askQuestion(question);
        }}
        className="mt-6 flex gap-3"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about blood pressure targets, cholesterol, exercise, or ECG terms..."
          className="flex-1 rounded-full border border-[#08482D]/20 bg-white px-4 py-2.5 text-sm focus:border-[#08482D] focus:outline-none"
          required
          minLength={3}
        />
        <button
          type="submit"
          disabled={loading}
          className="btn-forest rounded-full px-6 py-2.5 text-sm font-semibold disabled:opacity-50"
        >
          {loading ? "Thinking..." : "Ask"}
        </button>
      </form>

      {error && (
        <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          {error}{" "}
          {error.toLowerCase().includes("log in") && (
            <Link href="/login" className="font-semibold underline">
              Log in &#8594;
            </Link>
          )}
        </div>
      )}

      {isAdmin && (
        <section className="studio-card animate-fade-up mt-10 flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <p className="text-sm font-semibold text-[#101410]">
              Guideline Management Moved to Admin Side
            </p>
            <p className="text-xs text-[#5E5E61]">
              Upload, index, and delete cardiology guideline PDFs in the dedicated Admin Console.
            </p>
          </div>
          <a
            href="/admin"
            className="btn-forest rounded-full px-4 py-2 text-xs font-semibold"
          >
            Open Admin Console &#8594;
          </a>
        </section>
      )}
    </main>
  );
}
