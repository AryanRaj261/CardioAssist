"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Lightweight site-wide smooth scroll polish:
 * 1. Top hairline progress rail updated via rAF + transform: scaleX (zero React re-renders).
 * 2. IntersectionObserver reveal for below-the-fold sections/cards only (never hides initial viewport).
 * Respects prefers-reduced-motion: reduce.
 */
export function SmoothScrollEffects() {
  const pathname = usePathname();
  const barRef = useRef<HTMLDivElement>(null);

  // Smooth scroll progress rail
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;

    let rafId = 0;
    const update = () => {
      rafId = 0;
      const doc = document.documentElement;
      const maxScroll = doc.scrollHeight - window.innerHeight;
      if (maxScroll <= 12) {
        bar.style.opacity = "0";
        bar.style.transform = "scaleX(0)";
        return;
      }
      const pct = Math.min(Math.max(window.scrollY / maxScroll, 0), 1);
      bar.style.opacity = pct > 0.005 ? "1" : "0";
      bar.style.transform = `scaleX(${pct.toFixed(4)})`;
    };

    const schedule = () => {
      if (!rafId) rafId = requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [pathname]);

  // Subtle below-the-fold scroll-reveal animations
  useEffect(() => {
    if (pathname === "/") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const timer = window.setTimeout(() => {
      const targets = Array.from(
        document.querySelectorAll<HTMLElement>(
          "main section, main article, main > div > .studio-card, footer"
        )
      );
      if (targets.length === 0) return;

      const observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) {
              const el = entry.target as HTMLElement;
              el.classList.add("scroll-reveal-visible");
              el.classList.remove("scroll-reveal-pending");
              observer.unobserve(el);
            }
          }
        },
        { threshold: 0.08, rootMargin: "0px 0px -36px 0px" }
      );

      const vh = window.innerHeight;
      for (const el of targets) {
        // Never hide elements already visible on load (no flash, instant LCP).
        const rect = el.getBoundingClientRect();
        if (rect.top > vh - 24) {
          el.classList.add("scroll-reveal-pending");
          observer.observe(el);
        }
      }

      // Store cleanup hook on window-scoped ref via closure return below.
      cleanupRef.current = () => observer.disconnect();
    }, 60);

    const cleanupRef = { current: () => {} };
    return () => {
      window.clearTimeout(timer);
      cleanupRef.current();
    };
  }, [pathname]);

  return (
    <div
      ref={barRef}
      aria-hidden="true"
      className="scroll-progress-bar pointer-events-none fixed inset-x-0 top-0 z-50 h-[2.5px] origin-left opacity-0"
    />
  );
}
