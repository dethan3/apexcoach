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

export function TrendChart({ title, unit, points, color = '#CCFF00' }: Props) {
  if (points.length < 2) {
    return (
      <div className="apple-card p-5">
        <div className="text-[11px] font-black uppercase tracking-widest text-neutral-400">
          {title}
        </div>
        <div className="py-10 text-center text-xs text-neutral-500">
          至少记录 2 次数据后自动绘制趋势曲线
        </div>
      </div>
    );
  }

  const width = 360;
  const height = 110;
  const padX = 12;
  const padY = 14;

  const vals = points.map((p) => p.value);
  const minVal = Math.min(...vals);
  const maxVal = Math.max(...vals);
  const range = Math.max(maxVal - minVal, 0.5);

  const coords = points.map((p, idx) => {
    const x = padX + (idx / Math.max(1, points.length - 1)) * (width - padX * 2);
    const y = height - padY - ((p.value - minVal) / range) * (height - padY * 2);
    return { x, y, ...p };
  });

  const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const area = `${padX},${height - padY} ${polyline} ${width - padX},${height - padY}`;
  const latest = points[points.length - 1]!;
  const first = points[0]!;
  const diff = Math.round((latest.value - first.value) * 10) / 10;

  return (
    <div className="apple-card p-5">
      <div className="flex items-baseline justify-between">
        <div className="text-[11px] font-black uppercase tracking-widest text-neutral-400">
          {title}
        </div>
        <div className="flex items-baseline gap-2 tabular-nums">
          <span className="text-2xl font-black text-white">
            {latest.value}
            <span className="ml-0.5 text-xs font-semibold text-neutral-500">{unit}</span>
          </span>
          <span
            className={`text-xs font-bold ${
              diff > 0 ? 'text-[#CCFF00]' : diff < 0 ? 'text-emerald-400' : 'text-neutral-400'
            }`}
          >
            {diff > 0 ? `+${diff}` : diff} {unit}
          </span>
        </div>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="mt-3 h-28 w-full overflow-visible">
        <defs>
          <linearGradient id={`grad-${title}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.32" />
            <stop offset="100%" stopColor={color} stopOpacity="0.0" />
          </linearGradient>
        </defs>
        <polygon points={area} fill={`url(#grad-${title})`} />
        <polyline
          fill="none"
          stroke={color}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={polyline}
        />
        {coords.map((c, i) => (
          <circle key={i} cx={c.x} cy={c.y} r="3.8" fill="#000000" stroke={color} strokeWidth="2.4">
            <title>{`${c.label}: ${c.value} ${unit}`}</title>
          </circle>
        ))}
      </svg>

      <div className="mt-1 flex justify-between text-[10px] font-semibold text-neutral-500 tabular-nums">
        <span>{first.label}</span>
        <span>{latest.label}</span>
      </div>
    </div>
  );
}
