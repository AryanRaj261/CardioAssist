"use client";

import Link from "next/link";
import type { CSSProperties, MouseEventHandler } from "react";

interface NeonGlowButtonProps {
  label: string;
  href?: string;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  type?: "button" | "submit" | "reset";
  disabled?: boolean;
  variant?: "dark" | "light";
  fullWidth?: boolean;
  className?: string;
  style?: CSSProperties;
  ariaLabel?: string;
}

export function NeonGlowButton({
  label,
  href,
  onClick,
  type = "button",
  disabled = false,
  variant = "dark",
  fullWidth = false,
  className = "",
  style,
  ariaLabel,
}: NeonGlowButtonProps) {
  const inner = (
    <span className="neon-glow-text-wrap">
      <span className="neon-glow-text-base">{label}</span>
      <span className="neon-glow-text-fill" aria-hidden="true">
        {label}
      </span>
    </span>
  );

  const classes = [
    "neon-glow-btn",
    variant === "light" ? "neon-glow-btn-light" : "neon-glow-btn-dark",
    fullWidth ? "w-full" : "w-fit",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  if (href) {
    return (
      <Link href={href} className={classes} style={style} aria-label={ariaLabel ?? label}>
        {inner}
      </Link>
    );
  }

  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={classes}
      style={style}
      aria-label={ariaLabel ?? label}
    >
      {inner}
    </button>
  );
}
