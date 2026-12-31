import { AlertTriangle, Award, Check, Flame, Timer, Trophy } from 'lucide-react';
import type { api } from '../../api';
import { BottomSheet } from '../BottomSheet';

type LogWorkoutResult = Awaited<ReturnType<typeof api.logWorkout>>;

export function WorkoutSummarySheet({
  result,
  onClose,
}: {
  result: LogWorkoutResult;
  onClose: () => void;
}) {
  const { session, working_sets, total_tonnage_kg, new_prs, pain_alerts } = result;
  const exerciseCount = new Set(session.sets.map((s) => s.exercise_key)).size;

  return (
    <BottomSheet title="训练战报" onClose={onClose} desktopCentered swipeToClose>
      <div className="subtle-scroll safe-pb min-h-0 space-y-5 overflow-y-auto px-5 pt-5">
        {/* Hero Celebration Header */}
        <div className="text-center">
          <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-[#CCFF00] text-black">
            <Trophy className="size-8 stroke-[2.2]" aria-hidden="true" />
          </div>
          <h2 className="mt-3.5 text-[22px] font-bold tracking-tight text-fg">
            {session.day_label}
          </h2>
          <p className="mt-1 text-[13px] text-muted tabular-nums">
            {session.session_date} · {exerciseCount} 个动作
            {session.duration_min ? ` · 用时 ${session.duration_min} 分钟` : ''}
          </p>
        </div>

        {/* Hero Metrics Grid */}
        <div className="grid grid-cols-3 gap-2.5 text-center tabular-nums">
          <div className="rounded-xl bg-raised py-3.5 px-2">
            <div className="text-[12px] text-muted">有效容量</div>
            <div className="mt-1 text-[20px] font-bold text-fg">
              {Math.round(total_tonnage_kg).toLocaleString()}
              <span className="ml-0.5 text-[11px] font-medium text-muted">kg</span>
            </div>
          </div>
          <div className="rounded-xl bg-raised py-3.5 px-2">
            <div className="text-[12px] text-muted">完成组数</div>
            <div className="mt-1 text-[20px] font-bold text-fg">
              {working_sets}
              <span className="ml-0.5 text-[11px] font-medium text-muted">组</span>
            </div>
          </div>
          <div className="rounded-xl bg-raised py-3.5 px-2">
            <div className="text-[12px] text-muted">训练耗时</div>
            <div className="mt-1 flex items-baseline justify-center gap-0.5 text-[20px] font-bold text-fg">
              <Timer className="size-3.5 self-center text-muted" aria-hidden="true" />
              <span>{session.duration_min ?? '--'}</span>
              <span className="text-[11px] font-medium text-muted">分</span>
            </div>
          </div>
        </div>

        {/* New Personal Records */}
        {new_prs.length > 0 && (
          <div>
            <div className="mb-2 flex items-center gap-1.5 px-1 text-[13px] font-semibold text-accent">
              <Award className="size-4" aria-hidden="true" />
              <span>刷新 {new_prs.length} 项估算 1RM 纪录</span>
            </div>
            <div className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised">
              {new_prs.map((pr) => {
                const gain = Math.round((pr.new_est_1rm_kg - pr.previous_best_1rm_kg) * 10) / 10;
                return (
                  <div
                    key={pr.exercise_key}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-[14px] tabular-nums"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <Flame className="size-4 shrink-0 text-accent" aria-hidden="true" />
                      <span className="truncate font-semibold text-fg">{pr.exercise_name}</span>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="font-bold text-fg">{pr.new_est_1rm_kg} kg</span>
                      <span className="ml-1.5 text-[12px] font-semibold text-success">
                        +{gain}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Pain Alerts if any */}
        {pain_alerts.length > 0 && (
          <div className="space-y-1.5 rounded-[18px] bg-[#FF9F0A]/10 p-4 text-[13px] text-warning">
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
              <span>关节不适提醒</span>
            </div>
            {pain_alerts.map((alert, i) => (
              <p key={i} className="leading-relaxed">
                {alert}
              </p>
            ))}
          </div>
        )}

        <button
          type="button"
          onClick={onClose}
          className="volt-btn flex min-h-12 w-full items-center justify-center gap-1.5 rounded-full text-[15px]"
        >
          <Check className="size-4 stroke-[2.6]" aria-hidden="true" />
          <span>收下战报</span>
        </button>
      </div>
    </BottomSheet>
  );
}
