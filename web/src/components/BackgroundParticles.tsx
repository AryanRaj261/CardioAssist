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
  phase: number;
  twinkleSpeed: number;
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

  // Active across the entire website; /pricing renders its own embedded neon instance.
  const disabled = !embedded && pathname === "/pricing";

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
    const startTime = performance.now();
    const pointer = { x: -9999, y: -9999, active: false };

    const initParticles = () => {
      const mobile = width < 768;
      const areaCount = Math.round((width * height) / (mobile ? 17000 : 18000));
      const count = Math.max(28, Math.min(mobile ? 48 : 88, areaCount));
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.45,
        vy: (Math.random() - 0.5) * 0.45,
        radius: 1.5 + Math.random() * 2.2,
        hueIndex: Math.floor(Math.random() * 3),
        alpha: 0.35 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
        twinkleSpeed: 0.8 + Math.random() * 1.4,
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

    const drawFrame = (now: number) => {
      const elapsed = (now - startTime) / 1000;
      ctx.clearRect(0, 0, width, height);
      const dark = isDark();
      const palette = embedded ? NEON_PALETTE : dark ? DARK_PALETTE : LIGHT_PALETTE;
      const linkColor = embedded
        ? "192,132,252"
        : dark
        ? "138,211,172"
        : "8,72,45";
      const linkDist = width < 768 ? 100 : 138;
      const linkMaxAlpha = embedded ? 0.22 : dark ? 0.18 : 0.13;

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (!reduced) {
          p.x += p.vx;
          p.y += p.vy;

          // Smooth wrap around viewport edges
          if (p.x < -12) p.x = width + 12;
          if (p.x > width + 12) p.x = -12;
          if (p.y < -12) p.y = height + 12;
          if (p.y > height + 12) p.y = -12;

          // Gentle interactive cursor tether
          if (pointer.active) {
            const dx = pointer.x - p.x;
            const dy = pointer.y - p.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 0 && dist < 160) {
              const force = (1 - dist / 160) * 0.014;
              p.x += dx * force;
              p.y += dy * force;
            }
          }
        }

        const twinkle = reduced
          ? 1
          : 0.72 + 0.28 * Math.sin(elapsed * p.twinkleSpeed + p.phase);
        const alphaScale = (embedded ? 0.9 : dark ? 0.72 : 0.5) * twinkle;

        // Soft glowing outer halo
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * (dark || embedded ? 2.8 : 2.1), 0, Math.PI * 2);
        ctx.fillStyle = `${palette[p.hueIndex]}${(p.alpha * (dark || embedded ? 0.13 : 0.08) * twinkle).toFixed(3)})`;
        ctx.fill();

        // Crisp core particle dot
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fillStyle = `${palette[p.hueIndex]}${(p.alpha * alphaScale).toFixed(3)})`;
        ctx.fill();

        // Constellation connecting lines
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
          if (dist < 165) {
            const a = (1 - dist / 165) * (dark || embedded ? 0.32 : 0.2);
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.strokeStyle = `rgba(${linkColor},${a.toFixed(3)})`;
            ctx.lineWidth = 1.05;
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
      if (reduced) drawFrame(performance.now());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });

    resize();
    drawFrame(performance.now());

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
    <>
      {!embedded && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-20 overflow-hidden"
        >
          <div className="ambient-orb ambient-orb-1 absolute -left-24 top-10 h-96 w-96 rounded-full blur-[110px]" />
          <div className="ambient-orb ambient-orb-2 absolute -right-20 top-1/3 h-[26rem] w-[26rem] rounded-full blur-[120px]" />
          <div className="ambient-orb ambient-orb-3 absolute bottom-[-4rem] left-1/3 h-80 w-80 rounded-full blur-[105px]" />
        </div>
      )}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className={
          embedded
            ? "pointer-events-none absolute inset-0 z-[1]"
            : "pointer-events-none fixed inset-0 -z-10"
        }
      />
    </>
  );
}
