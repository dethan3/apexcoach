import { useMemo, useRef, useState, type PointerEvent } from 'react';

interface Point {
  label: string;
  value: number;
}

interface Props {
  title: string;
  unit: string;
  points: Point[];
  color?: string;
}

type RangeKey = '7' | '30' | 'all';

const RANGES: Array<{ key: RangeKey; label: string }> = [
  { key: '7', label: '近7次' },
  { key: '30', label: '近30次' },
  { key: 'all', label: '全部' },
];

export function TrendChart({ title, unit, points, color = 'var(--app-accent)' }: Props) {
  const [range, setRange] = useState<RangeKey>('30');
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const visiblePoints = useMemo(() => {
    if (range === '7') return points.slice(-7);
    if (range === '30') return points.slice(-30);
    return points;
  }, [points, range]);

  if (points.length < 2) {
    return (
      <div className="apple-card p-5">
        <div className="text-[13px] font-semibold text-muted">{title}</div>
        <div className="py-10 text-center text-[13px] text-faint">
          至少记录 2 次后自动绘制曲线
        </div>
      </div>
    );
  }

  const width = 360;
  const height = 116;
  const padX = 12;
  const padY = 16;

  const vals = visiblePoints.map((p) => p.value);
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const span = Math.max(maxVal - minVal, 0.5);

  const coords = visiblePoints.map((p, idx) => {
    const x = padX + (idx / Math.max(1, visiblePoints.length - 1)) * (width - padX * 2);
    const y = height - padY - ((p.value - minVal) / span) * (height - padY * 2);
    return { x, y, ...p };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const area = `${padX},${height - padY} ${polyline} ${width - padX},${height - padY}`;
  const latest = visiblePoints[visiblePoints.length - 1]!;
  const first = visiblePoints[0]!;
  const focused = activeIdx != null && coords[activeIdx] ? coords[activeIdx]! : null;
  const displayPoint = focused ?? latest;
  const diff = Math.round((displayPoint.value - first.value) * 10) / 10;
  const gradId = `grad-${title.replace(/\s+/g, '-')}`;

  function updateScrub(event: PointerEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg || coords.length === 0) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((event.clientX - rect.left) / rect.width) * width;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const dist = Math.abs(coords[i]!.x - relX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    setActiveIdx(bestIdx);
  }

  return (
    <div className="apple-card p-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[13px] font-semibold text-muted">{title}</div>
          <div className="mt-1.5 flex items-baseline gap-2 tabular-nums">
            <span className="text-[26px] font-bold leading-none tracking-tight text-fg">
              {displayPoint.value.toLocaleString()}
              <span className="ml-1 text-[13px] font-medium text-muted">{unit}</span>
            </span>
            <span
              className={`text-[12px] font-semibold ${
                focused
                  ? 'text-muted'
                  : diff > 0
                    ? 'text-accent'
                    : diff < 0
                      ? 'text-success'
                      : 'text-muted'
              }`}
            >
              {focused ? focused.label : `${diff > 0 ? `+${diff}` : diff} ${unit}`}
            </span>
          </div>
        </div>

        {points.length > 7 && (
          <div className="inline-flex rounded-lg bg-raised p-0.5 text-[11px] font-semibold">
            {RANGES.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => {
                  setRange(r.key);
                  setActiveIdx(null);
                }}
                className={`rounded-md px-2 py-1 transition ${
                  range === r.key ? 'bg-surface text-fg' : 'text-muted hover:text-fg'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <svg
        ref={svgRef}
        viewBox={`0 0 ${width} ${height}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          updateScrub(e);
        }}
        onPointerMove={(e) => {
          if (e.buttons > 0 || activeIdx !== null) updateScrub(e);
        }}
        onPointerUp={() => setActiveIdx(null)}
        onPointerCancel={() => setActiveIdx(null)}
        onPointerLeave={() => setActiveIdx(null)}
        className="mt-3 h-28 w-full touch-none overflow-visible"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.24" />
            <stop offset="100%" stopColor={color} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Subtle min/max horizontal hairlines */}
        <line
          x1={padX}
          y1={padY}
          x2={width - padX}
          y2={padY}
          stroke="var(--app-contrast)"
          strokeOpacity={0.07}
          strokeDasharray="3 3"
        />
        <line
          x1={padX}
          y1={height - padY}
          x2={width - padX}
          y2={height - padY}
          stroke="var(--app-contrast)"
          strokeOpacity={0.07}
        />

        <polygon points={area} fill={`url(#${gradId})`} />
        <polyline
          fill="none"
          stroke={color}
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />

        {focused && (
          <line
            x1={focused.x}
            y1={padY - 4}
            x2={focused.x}
            y2={height - padY}
            stroke={color}
            strokeOpacity={0.55}
            strokeWidth="1.5"
            strokeDasharray="2 3"
          />
        )}

        {coords.map((c, i) => {
          const isActive = activeIdx === i;
          return (
            <circle
              key={i}
              cx={c.x}
              cy={c.y}
              r={isActive ? 5.5 : 3.2}
              fill={isActive ? color : 'var(--app-surface)'}
              stroke={color}
              strokeWidth={isActive ? 2.5 : 2}
            />
          );
        })}
      </svg>

      <div className="mt-1 flex items-center justify-between text-[11px] font-medium text-faint tabular-nums">
        <span>{first.label}</span>
        <span>{focused ? '滑动查看历史点' : `低 ${minVal} · 高 ${maxVal}`}</span>
        <span>{latest.label}</span>
      </div>
    </div>
  );
}
