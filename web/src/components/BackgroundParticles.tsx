"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hueIndex: number;
  alpha: number;
}

interface BackgroundParticlesProps {
  /** Use embedded mode inside a dark stage (e.g. /pricing) so particles float over its gradient. */
  embedded?: boolean;
}

const LIGHT_PALETTE = ["rgba(8,72,45,", "rgba(45,122,86,", "rgba(82,183,136,"];
const DARK_PALETTE = ["rgba(138,211,172,", "rgba(52,211,153,", "rgba(192,132,252,"];
const NEON_PALETTE = ["rgba(138,211,172,", "rgba(242,186,148,", "rgba(192,132,252,"];

export function BackgroundParticles({ embedded = false }: BackgroundParticlesProps) {
  const pathname = usePathname();
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Exclude the landing page hero frame (`/`) unless explicitly embedded.
  const disabled = !embedded && (pathname === "/" || pathname === "/pricing");

  useEffect(() => {
    if (disabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isDark = () =>
      embedded || document.documentElement.getAttribute("data-theme") === "dark";

    let width = 0;
    let height = 0;
    let dpr = 1;
    let particles: Particle[] = [];
    let rafId = 0;
    const pointer = { x: -9999, y: -9999, active: false };

    const initParticles = () => {
      const mobile = width < 768;
      const areaCount = Math.round((width * height) / (mobile ? 18000 : 19000));
      const count = Math.max(24, Math.min(mobile ? 44 : 80, areaCount));
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.42,
        vy: (Math.random() - 0.5) * 0.42,
        radius: 1.4 + Math.random() * 2.1,
        hueIndex: Math.floor(Math.random() * 3),
        alpha: 0.35 + Math.random() * 0.45,
      }));
    };

    const resize = () => {
      const parent = embedded ? canvas.parentElement : null;
      width = parent ? parent.clientWidth : window.innerWidth;
      height = parent ? parent.clientHeight : window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initParticles();
    };

    const drawFrame = () => {
      ctx.clearRect(0, 0, width, height);
      const dark = isDark();
      const palette = embedded ? NEON_PALETTE : dark ? DARK_PALETTE : LIGHT_PALETTE;
      const linkColor = embedded
        ? "192,132,252"
        : dark
        ? "138,211,172"
        : "8,72,45";
      const linkDist = width < 768 ? 96 : 132;
      const linkMaxAlpha = embedded ? 0.2 : dark ? 0.16 : 0.12;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!reduced) {
          p.x += p.vx;
          p.y += p.vy;

          // Gentle wrap around viewport edges
          if (p.x < -10) p.x = width + 10;
          if (p.x > width + 10) p.x = -10;
          if (p.y < -10) p.y = height + 10;
          if (p.y > height + 10) p.y = -10;

          // Subtle pointer tether / drift
          if (pointer.active) {
            const dx = pointer.x - p.x;
            const dy = pointer.y - p.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 0 && dist < 150) {
              const force = (1 - dist / 150) * 0.012;
              p.x += dx * force;
              p.y += dy * force;
            }
          }
        }

        // Draw dot
        const alphaScale = embedded ? 0.85 : dark ? 0.65 : 0.45;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `${palette[p.hueIndex]}${(p.alpha * alphaScale).toFixed(3)})`;
        ctx.fill();

        // Draw subtle glow ring on dark / neon themes
        if (dark || embedded) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius * 2.4, 0, Math.PI * 2);
          ctx.fillStyle = `${palette[p.hueIndex]}${(p.alpha * 0.11).toFixed(3)})`;
          ctx.fill();
        }

        // Draw constellation links
        for (let j = i + 1; j < particles.length; j++) {
          const q = particles[j];
          const dx = p.x - q.x;
          const dy = p.y - q.y;
          const dist = Math.hypot(dx, dy);
          if (dist < linkDist) {
            const a = (1 - dist / linkDist) * linkMaxAlpha;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.strokeStyle = `rgba(${linkColor},${a.toFixed(3)})`;
            ctx.lineWidth = 0.85;
            ctx.stroke();
          }
        }

        // Connect nearby particles to pointer cursor
        if (pointer.active) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 155) {
            const a = (1 - dist / 155) * (dark || embedded ? 0.28 : 0.18);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.strokeStyle = `rgba(${linkColor},${a.toFixed(3)})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }

      if (!reduced) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (embedded) {
        const rect = canvas.getBoundingClientRect();
        pointer.x = e.clientX - rect.left;
        pointer.y = e.clientY - rect.top;
        pointer.active =
          pointer.x >= 0 && pointer.x <= rect.width && pointer.y >= 0 && pointer.y <= rect.height;
      } else {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
        pointer.active = true;
      }
    };

    const onPointerLeave = () => {
      pointer.active = false;
    };

    const observer = new MutationObserver(() => {
      if (reduced) drawFrame();
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    resize();
    drawFrame();

    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", onPointerLeave);

    return () => {
      cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [disabled, embedded]);

  if (disabled) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={
        embedded
          ? "pointer-events-none absolute inset-0 z-[1]"
          : "pointer-events-none fixed inset-0 -z-10"
      }
    />
  );
}
