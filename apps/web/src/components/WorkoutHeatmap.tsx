import { useEffect, useMemo, useState } from 'react';
import type { DailyLogRecord, WorkoutSessionRecord } from '@apexcoach/shared';
import { api } from '../api';

interface Props {
  userId: string;
}

interface DayCell {
  iso: string;
  label: string;
  isToday: boolean;
  isFuture: boolean;
  level: 0 | 1 | 2 | 3;
  sessionCount: number;
  totalSets: number;
  totalTonnage: number;
  dayTitle: string | null;
  weightKg: number | null;
}

function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function WorkoutHeatmap({ userId }: Props) {
  const [sessions, setSessions] = useState<WorkoutSessionRecord[]>([]);
  const [logs, setLogs] = useState<DailyLogRecord[]>([]);
  const [selectedIso, setSelectedIso] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .getReviews(userId)
      .then((res) => {
        if (!alive) return;
        setSessions(res.sessions);
        setLogs(res.recent_logs);
      })
      .catch(() => {
        // silent fallback
      });
    return () => {
      alive = false;
    };
  }, [userId]);

  const { weeks, totalSessionsInRange, activeDaysInRange, cellByIso } = useMemo(() => {
    const WEEKS = 15;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayIso = toIsoDate(today);

    // Align end of grid to the Sunday of the current week (Mon = 0 .. Sun = 6)
    const todayDow = (today.getDay() + 6) % 7;
    const endOfWeek = new Date(today);
    endOfWeek.setDate(today.getDate() + (6 - todayDow));

    const startDate = new Date(endOfWeek);
    startDate.setDate(endOfWeek.getDate() - (WEEKS * 7 - 1));

    const sessionMap = new Map<
      string,
      { count: number; sets: number; tonnage: number; title: string }
    >();
    for (const s of sessions) {
      const cur = sessionMap.get(s.session_date) ?? {
        count: 0,
        sets: 0,
        tonnage: 0,
        title: s.day_label,
      };
      cur.count += 1;
      cur.sets += s.sets.filter((st) => !st.is_warmup).length;
      cur.tonnage += Math.round(s.total_tonnage_kg ?? 0);
      cur.title = s.day_label;
      sessionMap.set(s.session_date, cur);
    }

    const weightMap = new Map<string, number>();
    for (const l of logs) {
      if (l.weight_kg != null) weightMap.set(l.log_date, l.weight_kg);
    }

    const cols: DayCell[][] = [];
    const lookup = new Map<string, DayCell>();
    let totalCount = 0;
    let activeDays = 0;

    for (let w = 0; w < WEEKS; w++) {
      const col: DayCell[] = [];
      for (let d = 0; d < 7; d++) {
        const cur = new Date(startDate);
        cur.setDate(startDate.getDate() + w * 7 + d);
        const iso = toIsoDate(cur);
        const isFuture = cur.getTime() > today.getTime();
        const s = sessionMap.get(iso);
        let level: 0 | 1 | 2 | 3 = 0;
        if (s && s.count > 0) {
          totalCount += s.count;
          activeDays += 1;
          if (s.tonnage >= 6000 || s.sets >= 20) level = 3;
          else if (s.tonnage >= 2500 || s.sets >= 12) level = 2;
          else level = 1;
        }
        const cell: DayCell = {
          iso,
          label: `${cur.getMonth() + 1}月${cur.getDate()}日`,
          isToday: iso === todayIso,
          isFuture,
          level,
          sessionCount: s?.count ?? 0,
          totalSets: s?.sets ?? 0,
          totalTonnage: s?.tonnage ?? 0,
          dayTitle: s?.title ?? null,
          weightKg: weightMap.get(iso) ?? null,
        };
        col.push(cell);
        lookup.set(iso, cell);
      }
      cols.push(col);
    }

    return {
      weeks: cols,
      totalSessionsInRange: totalCount,
      activeDaysInRange: activeDays,
      cellByIso: lookup,
    };
  }, [sessions, logs]);

  const selectedCell = selectedIso ? cellByIso.get(selectedIso) ?? null : null;

  function levelClass(cell: DayCell): string {
    if (cell.isFuture) return 'bg-transparent';
    if (cell.level === 3) return 'bg-emerald-400';
    if (cell.level === 2) return 'bg-emerald-500/75';
    if (cell.level === 1) return 'bg-emerald-500/40';
    return 'bg-neutral-500/15';
  }

  return (
    <section className="rounded-3xl border border-white/[0.08] bg-white/[0.03] p-4 sm:apple-card sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className="text-xs font-bold text-white">训练足迹</span>
          <span className="text-[11px] text-neutral-500 tabular-nums">
            近 15 周 · {activeDaysInRange} 天（{totalSessionsInRange} 练）
          </span>
        </div>
        <div className="truncate text-right text-[11px] text-neutral-400 tabular-nums">
          {selectedCell ? (
            selectedCell.sessionCount > 0 ? (
              <span className="text-emerald-400">
                {selectedCell.label} · {selectedCell.dayTitle?.split('（')[0]} ·{' '}
                {selectedCell.totalSets}组
              </span>
            ) : selectedCell.weightKg != null ? (
              <span>
                {selectedCell.label} · 休息 · {selectedCell.weightKg}kg
              </span>
            ) : (
              <span>{selectedCell.label} · 未训练</span>
            )
          ) : (
            <span>点按方块查看</span>
          )}
        </div>
      </div>

      {/* 15 weeks x 7 days compact GitHub-style matrix */}
      <div className="grid grid-cols-[repeat(15,minmax(0,1fr))] gap-1">
        {weeks.map((col, wIdx) => (
          <div key={wIdx} className="grid grid-rows-7 gap-1">
            {col.map((cell) => (
              <button
                key={cell.iso}
                type="button"
                disabled={cell.isFuture}
                onClick={() => setSelectedIso((prev) => (prev === cell.iso ? null : cell.iso))}
                aria-label={`${cell.label}${cell.sessionCount > 0 ? ` 训练${cell.totalSets}组` : ' 未训练'}`}
                className={`aspect-square w-full rounded-[3px] transition ${levelClass(cell)} ${
                  cell.isToday ? 'ring-1 ring-neutral-400' : ''
                } ${selectedIso === cell.iso ? 'scale-110 ring-1 ring-emerald-300' : ''}`}
              />
            ))}
          </div>
        ))}
      </div>

      <div className="mt-2.5 flex items-center justify-between text-[10px] text-neutral-500">
        <span>15 周前</span>
        <div className="flex items-center gap-1">
          <span>少</span>
          <span className="h-2 w-2 rounded-[2px] bg-neutral-500/15" />
          <span className="h-2 w-2 rounded-[2px] bg-emerald-500/40" />
          <span className="h-2 w-2 rounded-[2px] bg-emerald-500/75" />
          <span className="h-2 w-2 rounded-[2px] bg-emerald-400" />
          <span>多</span>
        </div>
      </div>
    </section>
  );
}
