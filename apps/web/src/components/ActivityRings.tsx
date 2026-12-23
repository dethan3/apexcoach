interface Props {
  /** 0 to 100 */
  workoutPct: number;
  /** 0 to 100 */
  readinessPct: number;
  /** 0 to 100 */
  nutritionPct: number;
  size?: number;
}

/**
 * Apple Fitness-inspired concentric triple activity rings:
 * Outer (#FA114F): Workout sets completion
 * Middle (#CCFF00): Nutrition / fuel readiness
 * Inner (#34D399): Recovery & fatigue readiness
 */
export function ActivityRings({
  workoutPct,
  readinessPct,
  nutritionPct,
  size = 112,
}: Props) {
  const clamp = (v: number) => Math.max(4, Math.min(100, v));

  const rings = [
    { r: 44, pct: clamp(workoutPct), color: '#FA114F', bg: 'rgba(250, 17, 79, 0.16)' },
    { r: 32, pct: clamp(nutritionPct), color: '#CCFF00', bg: 'rgba(204, 255, 0, 0.16)' },
    { r: 20, pct: clamp(readinessPct), color: '#34D399', bg: 'rgba(52, 211, 153, 0.16)' },
  ];

  return (
    <svg width={size} height={size} viewBox="0 0 108 108" className="shrink-0 -rotate-90">
      {rings.map((ring, idx) => {
        const c = 2 * Math.PI * ring.r;
        const offset = c * (1 - ring.pct / 100);
        return (
          <g key={idx}>
            <circle
              cx="54"
              cy="54"
              r={ring.r}
              fill="none"
              stroke={ring.bg}
              strokeWidth="9"
            />
            <circle
              cx="54"
              cy="54"
              r={ring.r}
              fill="none"
              stroke={ring.color}
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={c}
              strokeDashoffset={offset}
              className="transition-all duration-700 ease-out"
            />
          </g>
        );
      })}
    </svg>
  );
}
