"use client";

import { useEffect, useState } from "react";

interface TypewriterTextProps {
  phrases: string[];
  typingMs?: number;
  deletingMs?: number;
  pauseMs?: number;
  loop?: boolean;
  showCursor?: boolean;
  className?: string;
  cursorClassName?: string;
}

export function TypewriterText({
  phrases,
  typingMs = 46,
  deletingMs = 24,
  pauseMs = 1900,
  loop = true,
  showCursor = true,
  className = "",
  cursorClassName = "",
}: TypewriterTextProps) {
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [displayed, setDisplayed] = useState(phrases[0] ?? "");
  const [deleting, setDeleting] = useState(false);
  const [started, setStarted] = useState(false);

  useEffect(() => {
    if (phrases.length === 0) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setDisplayed(phrases[0]);
      return;
    }

    // Brief pause on SSR-hydrated first phrase before starting smooth delete/retype loop.
    if (!started) {
      const startTimer = window.setTimeout(() => {
        setStarted(true);
        if (phrases.length > 1) {
          setDeleting(true);
        }
      }, pauseMs);
      return () => window.clearTimeout(startTimer);
    }

    const current = phrases[phraseIdx % phrases.length];

    if (!deleting) {
      if (displayed.length < current.length) {
        const t = window.setTimeout(
          () => setDisplayed(current.slice(0, displayed.length + 1)),
          typingMs
        );
        return () => window.clearTimeout(t);
      }
      if (!loop && phraseIdx === phrases.length - 1) return;
      if (phrases.length === 1) return;
      const t = window.setTimeout(() => setDeleting(true), pauseMs);
      return () => window.clearTimeout(t);
    }

    if (displayed.length > 0) {
      const t = window.setTimeout(
        () => setDisplayed(current.slice(0, displayed.length - 1)),
        deletingMs
      );
      return () => window.clearTimeout(t);
    }

    setDeleting(false);
    setPhraseIdx((idx) => (idx + 1) % phrases.length);
  }, [phrases, phraseIdx, displayed, deleting, started, typingMs, deletingMs, pauseMs, loop]);

  return (
    <span className={className}>
      <span>{displayed}</span>
      {showCursor && (
        <span
          aria-hidden="true"
          className={`typing-caret ${cursorClassName}`}
        />
      )}
    </span>
  );
}
