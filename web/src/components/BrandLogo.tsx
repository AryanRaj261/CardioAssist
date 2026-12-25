"use client";

import { useId } from "react";

/**
 * CardioAssist studio brand mark:
 * Layered emerald squircle badge cradling a sculpted geometric heart,
 * precision ECG pulse waveform, and luminous AI vitality node.
 */
export function CardioLogoMark({ className = "h-7 w-7" }: { className?: string }) {
  const uid = useId().replace(/:/g, "");
  const bgId = `ca-bg-${uid}`;
  const heartId = `ca-heart-${uid}`;
  const pulseId = `ca-pulse-${uid}`;

  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0E6F46" />
          <stop offset="55%" stopColor="#08482D" />
          <stop offset="100%" stopColor="#052E1C" />
        </linearGradient>
        <linearGradient id={heartId} x1="20" y1="9" x2="20" y2="31" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#DAE7C7" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#DAE7C7" stopOpacity="0.09" />
        </linearGradient>
        <linearGradient id={pulseId} x1="6" y1="20" x2="33" y2="20" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F5F8EF" stopOpacity="0.88" />
          <stop offset="65%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#CFEAB8" />
        </linearGradient>
      </defs>

      {/* Emerald squircle badge with subtle studio rim highlight */}
      <rect x="2" y="2" width="36" height="36" rx="11" fill={`url(#${bgId})`} />
      <rect
        x="2.6"
        y="2.6"
        width="34.8"
        height="34.8"
        rx="10.4"
        stroke="#B9E3A6"
        strokeOpacity="0.28"
        strokeWidth="1.2"
      />

      {/* Sculpted geometric heart silhouette */}
      <path
        d="M20 30.8C20 30.8 9.2 24 9.2 15.8C9.2 11.7 12.2 9 15.7 9C17.8 9 19.3 10.1 20 11.7C20.7 10.1 22.2 9 24.3 9C27.8 9 30.8 11.7 30.8 15.8C30.8 24 20 30.8 20 30.8Z"
        fill={`url(#${heartId})`}
        stroke="#DAE7C7"
        strokeOpacity="0.22"
        strokeWidth="0.9"
      />

      {/* Precision ECG pulse trace slicing through the heart */}
      <path
        d="M6.8 20.6H12.9L15.4 15.5L18.8 26.3L22.3 12.8L25.1 20.6H30.2"
        stroke={`url(#${pulseId})`}
        strokeWidth="2.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* AI vitality node */}
      <circle cx="31.9" cy="20.6" r="3.9" fill="#B9E3A6" fillOpacity="0.24" />
      <circle cx="31.9" cy="20.6" r="2.05" fill="#C9EEB7" />
    </svg>
  );
}

/**
 * Two-tone typographic wordmark paired with the CardioAssist mark.
 * Automatically adapts to light & dark themes via globals.css token classes.
 */
export function CardioWordmark({
  iconClassName = "h-7 w-7",
  textClassName = "text-[18px]",
}: {
  iconClassName?: string;
  textClassName?: string;
}) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <CardioLogoMark className={`${iconClassName} shrink-0 drop-shadow-[0_2px_6px_rgba(8,72,45,0.22)]`} />
      <span
        className={`font-display font-bold leading-none tracking-[-0.03em] ${textClassName}`}
      >
        <span className="text-[#101410]">Cardio</span>
        <span className="text-[#08482D]">Assist</span>
      </span>
    </span>
  );
}
