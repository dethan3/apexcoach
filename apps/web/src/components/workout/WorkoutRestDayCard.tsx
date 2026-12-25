import { ChevronRight } from 'lucide-react';

export interface AvailableWorkoutDay {
  plan_id: string;
  plan_title: string;
  day_index: number;
  day_label: string;
  focus: string;
}

interface Props {
  todayFormatted: string;
  hasCardio: boolean;
  availableDays: AvailableWorkoutDay[];
  multipleRoutines: boolean;
  onStartNextWorkout: () => void;
  onSelectDay: (planId: string, dayIndex: number) => void;
  onGoToMorningLogs?: () => void;
  onGoToRestNutrition: () => void;
}

export function WorkoutRestDayCard({
  todayFormatted,
  hasCardio,
  availableDays,
  multipleRoutines,
  onStartNextWorkout,
  onSelectDay,
  onGoToMorningLogs,
  onGoToRestNutrition,
}: Props) {
  return (
    <div className="space-y-6">
      <section className="apple-card p-5 sm:p-6">
        <div className="text-[13px] font-medium text-muted">
          {todayFormatted ? `${todayFormatted} · ` : ''}
          {hasCardio ? '力量休息日' : '计划休息日'}
        </div>
        <h2 className="mt-2 text-[24px] font-bold tracking-tight text-fg">今日休息</h2>
        <p className="mt-1 text-[14px] text-muted">恢复体力，也可提前加练</p>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onStartNextWorkout}
            className="volt-btn inline-flex min-h-11 items-center rounded-full px-6 text-[14px]"
          >
            提前开始下一练 →
          </button>
          <button
            type="button"
            onClick={onGoToRestNutrition}
            className="inline-flex min-h-11 items-center gap-0.5 px-2 text-[14px] font-medium text-muted transition hover:text-fg"
          >
            <span>休息日饮食</span>
            <ChevronRight className="size-4" />
          </button>
          {onGoToMorningLogs && (
            <button
              type="button"
              onClick={onGoToMorningLogs}
              className="inline-flex min-h-11 items-center gap-0.5 px-2 text-[14px] font-medium text-muted transition hover:text-fg"
            >
              <span>晨起记录</span>
              <ChevronRight className="size-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </section>

      {availableDays.length > 0 && (
        <div>
          <div className="mb-2.5 px-1 text-[13px] font-semibold text-muted">或任选一个训练日</div>
          <section className="apple-card divide-y divide-contrast/[0.06] px-4">
            {availableDays.map((d) => (
              <button
                key={`${d.plan_id}:${d.day_index}`}
                type="button"
                onClick={() => onSelectDay(d.plan_id, d.day_index)}
                className="flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left transition active:opacity-70"
              >
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-semibold text-fg">
                    {multipleRoutines ? `${d.plan_title} · ${d.day_label}` : d.day_label}
                  </div>
                  <div className="mt-0.5 truncate text-[13px] text-muted">{d.focus}</div>
                </div>
                <ChevronRight className="size-4 shrink-0 text-faint" />
              </button>
            ))}
          </section>
        </div>
      )}
    </div>
  );
}
