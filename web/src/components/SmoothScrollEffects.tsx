"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Global smooth scroll enhancements:
 * 1. GPU-composited top scroll progress bar (zero React re-renders).
 * 2. Smooth IntersectionObserver fade-up reveal for below-the-fold cards/sections.
 * Respects prefers-reduced-motion automatically.
 */
export function SmoothScrollEffects() {
  const pathname = usePathname();
  const barRef = useRef<HTMLDivElement>(null);

  // Smooth top scroll progress bar driven by requestAnimationFrame.
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;

    let rafId = 0;
    const update = () => {
      rafId = 0;
      const doc = document.documentElement;
      const maxScroll = Math.max(0, doc.scrollHeight - window.innerHeight);
      if (maxScroll <= 12) {
        bar.style.opacity = "0";
        bar.style.transform = "scaleX(0)";
        return;
      }
      const progress = Math.min(1, Math.max(0, window.scrollY / maxScroll));
      bar.style.opacity = "1";
      bar.style.transform = `scaleX(${progress.toFixed(4)})`;
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [pathname]);

  // Smoothly reveal only elements that start below the initial viewport fold.
  useEffect(() => {
    if (pathname === "/") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof IntersectionObserver === "undefined") return;

    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>("main section, main article, main .studio-card")
    );
    if (candidates.length === 0) return;

    const foldY = window.innerHeight * 0.94;
    const observed: HTMLElement[] = [];

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          el.classList.add("scroll-reveal-visible");
          io.unobserve(el);
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -28px 0px" }
    );

    for (const el of candidates) {
      if (el.dataset.scrollRevealBound === "1") continue;
      const rect = el.getBoundingClientRect();
      // Never hide elements already visible above the fold.
      if (rect.top > foldY && rect.height > 0) {
        el.dataset.scrollRevealBound = "1";
        el.classList.add("scroll-reveal-pending");
        io.observe(el);
        observed.push(el);
      }
    }

    return () => {
      io.disconnect();
      for (const el of observed) {
        el.classList.add("scroll-reveal-visible");
      }
    };
  }, [pathname]);

  return (
    <div
      ref={barRef}
      aria-hidden="true"
      className="scroll-progress-bar pointer-events-none fixed inset-x-0 top-0 z-[60] h-[2.5px] origin-left opacity-0"
    />
  );
}
