"use client";

export function RiskGauge({
  probability,
  threshold,
}: {
  probability: number;
  threshold: number;
}) {
  const clamped = Math.min(Math.max(probability, 0), 1);
  const thr = Math.min(Math.max(threshold, 0), 1);
  const r = 74;
  const cx = 100;
  const cy = 96;
  const arcLen = Math.PI * r;
  const filled = arcLen * clamped;
  const above = clamped >= thr;
  const color = above ? "#be123c" : clamped >= thr * 0.7 ? "#d97706" : "#08482D";

  // Threshold marker angle (left=180deg, right=0deg)
  const thrAngle = Math.PI * (1 - thr);
  const tx = cx + r * Math.cos(thrAngle);
  const ty = cy - r * Math.sin(thrAngle);

  return (
    <div className="relative flex flex-col items-center">
      <svg viewBox="0 0 200 112" className="h-32 w-56" aria-label={`Predicted probability ${(clamped * 100).toFixed(1)}%`}>
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke="rgba(8, 72, 45, 0.14)"
          strokeWidth="16"
          strokeLinecap="round"
        />
        <path
          d={`M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`}
          fill="none"
          stroke={color}
          strokeWidth="16"
          strokeLinecap="round"
          strokeDasharray={`${filled} ${arcLen}`}
          style={{ transition: "stroke-dasharray 750ms cubic-bezier(0.22, 1, 0.36, 1), stroke 300ms ease" }}
        />
        <circle cx={tx} cy={ty} r="5" fill="#FFFFFF" stroke="#101410" strokeWidth="2" />
        <text
          x={cx}
          y={cy - 18}
          textAnchor="middle"
          fontSize="30"
          fontWeight="700"
          fill="currentColor"
          className="font-display text-[#101410]"
        >
          {(clamped * 100).toFixed(1)}%
        </text>
        <text
          x={cx}
          y={cy - 1}
          textAnchor="middle"
          fontSize="10"
          fontWeight="600"
          fill={color}
        >
          {above ? "ABOVE THRESHOLD" : "BELOW THRESHOLD"}
        </text>
      </svg>
      <p className="mt-0.5 text-[11px] text-[#5E5E61]">
        Marker indicates screening threshold ({(thr * 100).toFixed(0)}%)
      </p>
    </div>
  );
}
