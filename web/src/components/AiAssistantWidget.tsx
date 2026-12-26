"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CardioLogoMark } from "./Navbar";

interface ChatBubble {
  role: "user" | "assistant";
  content: string;
  urgent?: boolean;
  mode?: "llm" | "local_guide" | "safety_guard";
}

const QUICK_PROMPTS = [
  "Show model metrics",
  "Explain SHAP factors",
  "What do the UCI codes mean?",
  "How does the What-If Simulator work?",
];

export function AiAssistantWidget() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [typingMsgIdx, setTypingMsgIdx] = useState<number | null>(null);
  const [typedLen, setTypedLen] = useState(0);
  const [messages, setMessages] = useState<ChatBubble[]>([
    {
      role: "assistant",
      mode: "local_guide",
      content:
        "Hi! I'm your CardioAssist AI Assistant. Ask me about risk screening, SHAP factors, UCI codes, real model metrics, Lab Reader, or ECG Grad-CAM.",
    },
  ]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open, loading, typedLen]);

  useEffect(() => {
    if (typingMsgIdx === null) return;
    const target = messages[typingMsgIdx];
    if (!target || target.urgent) {
      setTypingMsgIdx(null);
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTypedLen(target.content.length);
      setTypingMsgIdx(null);
      return;
    }
    if (typedLen >= target.content.length) {
      setTypingMsgIdx(null);
      return;
    }
    // Reveal smoothly in small chunks so long answers feel crisp and snappy.
    const step = target.content.length > 260 ? 5 : 3;
    const timer = window.setTimeout(() => {
      setTypedLen((n) => Math.min(n + step, target.content.length));
    }, 18);
    return () => window.clearTimeout(timer);
  }, [typingMsgIdx, typedLen, messages]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function sendMessage(text: string) {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const nextHistory: ChatBubble[] = [...messages, { role: "user", content: trimmed }];
    setMessages(nextHistory);
    setInput("");
    setLoading(true);

    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextHistory
            .slice(-10)
            .map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: data.detail ?? "Sorry, I couldn't respond right now.",
          },
        ]);
        return;
      }
      const isUrgent = Boolean(data.urgent);
      setMessages((prev) => {
        const next: ChatBubble[] = [
          ...prev,
          {
            role: "assistant",
            content: data.reply,
            urgent: isUrgent,
            mode: data.mode,
          },
        ];
        // Never delay emergency 112 warnings with typewriter animation.
        if (!isUrgent) {
          setTypingMsgIdx(next.length - 1);
          setTypedLen(0);
        }
        return next;
      });
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "Network error — please check that the CardioAssist API is running.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  }

  // Keep bottom-left on `/` so it never overlaps the status chip; clear mobile bottom dock on inner pages.
  const sideClass = pathname === "/" ? "left-4 sm:left-5 bottom-5" : "right-4 sm:right-5 bottom-24 lg:bottom-5";

  return (
    <div className={`fixed ${sideClass} z-50 flex flex-col ${pathname === "/" ? "items-start" : "items-end"} gap-3`}>
      {open && (
        <div
          role="dialog"
          aria-label="CardioAssist AI Assistant"
          className="assistant-panel animate-fade-up flex h-[480px] w-[350px] max-w-[calc(100vw-2.5rem)] flex-col overflow-hidden rounded-2xl border border-[#08482D]/20 bg-[#F5F8EF] shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between bg-[#08482D] px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#DAE7C7]">
                <CardioLogoMark className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold leading-tight">CardioAssist AI</p>
                <p className="text-[11px] text-[#DAE7C7]/90">
                  Educational helper · Not a diagnosis
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Clear conversation"
                onClick={() =>
                  setMessages([
                    {
                      role: "assistant",
                      mode: "local_guide",
                      content: "Chat cleared. How can I help you explore CardioAssist?",
                    },
                  ])
                }
                className="rounded-full px-2 py-1 text-[11px] text-[#DAE7C7] hover:bg-white/15"
              >
                Clear
              </button>
              <button
                type="button"
                aria-label="Close assistant"
                onClick={() => setOpen(false)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-[#DAE7C7] hover:bg-white/15"
              >
                &#10005;
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto p-3.5 text-sm">
            {messages.map((m, idx) => {
              const isTypingThis =
                typingMsgIdx === idx && !m.urgent && typedLen < m.content.length;
              const visibleContent = isTypingThis
                ? m.content.slice(0, typedLen)
                : m.content;
              return (
                <div
                  key={idx}
                  className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  <div
                    onClick={() => {
                      if (isTypingThis) setTypingMsgIdx(null);
                    }}
                    className={`max-w-[86%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      m.role === "user"
                        ? "rounded-br-sm bg-[#08482D] text-white"
                        : m.urgent
                        ? "rounded-bl-sm border border-rose-300 bg-rose-50 font-medium text-rose-900"
                        : "assistant-bot-bubble rounded-bl-sm border border-[#08482D]/12 bg-white text-[#101410]"
                    } ${isTypingThis ? "cursor-pointer" : ""}`}
                    title={isTypingThis ? "Click to show full reply" : undefined}
                  >
                    {visibleContent}
                    {isTypingThis && <span aria-hidden="true" className="typing-caret" />}
                    {m.role === "assistant" && m.mode && !isTypingThis && (
                      <p className="mt-1.5 text-[10px] opacity-65">
                        {m.mode === "llm"
                          ? "Live LLM"
                          : m.mode === "safety_guard"
                          ? "Emergency safety guard · 112"
                          : "Built-in guide"}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}

            {loading && (
              <div className="flex justify-start">
                <div className="assistant-bot-bubble flex items-center gap-1.5 rounded-2xl rounded-bl-sm border border-[#08482D]/12 bg-white px-4 py-3">
                  <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[#08482D]" />
                  <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[#08482D] [animation-delay:140ms]" />
                  <span className="typing-dot h-1.5 w-1.5 rounded-full bg-[#08482D] [animation-delay:280ms]" />
                </div>
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Quick chips */}
          {messages.length <= 2 && (
            <div className="flex flex-wrap gap-1.5 border-t border-[#08482D]/10 px-3 py-2">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void sendMessage(q)}
                  className="assistant-chip rounded-full border border-[#08482D]/20 bg-white px-2.5 py-1 text-[11px] font-medium text-[#08482D] transition hover:bg-[#DAE7C7]/60"
                >
                  {q}
                </button>
              ))}
            </div>
          )}

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="flex items-center gap-2 border-t border-[#08482D]/12 bg-white/80 p-2.5 assistant-input-bar"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask anything about CardioAssist..."
              className="assistant-input flex-1 rounded-full border border-[#08482D]/20 bg-[#F5F8EF] px-3.5 py-2 text-xs text-[#101410] focus:border-[#08482D] focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="btn-forest flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm disabled:opacity-40"
              aria-label="Send message"
            >
              &#8593;
            </button>
          </form>
        </div>
      )}

      {/* Floating trigger pill */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? "Minimize AI Assistant" : "Open AI Assistant"}
        className="neon-glow-btn neon-glow-btn-light gap-2 px-4 py-2.5 text-xs shadow-lg"
      >
        <span className="flex h-2 w-2 rounded-full bg-[#c084fc] shadow-[0_0_8px_#c084fc] animate-pulse" />
        <span className="neon-glow-text-wrap">
          <span className="neon-glow-text-base">{open ? "Hide Assistant" : "AI Assistant"}</span>
          <span className="neon-glow-text-fill" aria-hidden="true">
            {open ? "Hide Assistant" : "AI Assistant"}
          </span>
        </span>
      </button>
    </div>
  );
}
