import { ArrowRight, ChevronRight } from 'lucide-react';
import { parseDayLabel } from '../../local/dayLabel';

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
    <div className="space-y-5">
      <section className="apple-card p-6 sm:p-7">
        <div className="text-[13px] text-muted">
          {todayFormatted ? `${todayFormatted} · ` : ''}
          {hasCardio ? '力量休息日' : '休息日'}
        </div>
        <h2 className="mt-3 text-[24px] font-bold tracking-tight text-fg sm:text-[26px]">
          今日休息
        </h2>
        <p className="mt-1.5 text-[14px] text-muted">恢复体力，状态好可随时加练</p>

        <button
          type="button"
          onClick={onStartNextWorkout}
          className="volt-btn mt-6 flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-[15px]"
        >
          <span>提前开始下一练</span>
          <ArrowRight className="size-4" aria-hidden="true" />
        </button>
      </section>

      <div className={`grid gap-3 ${onGoToMorningLogs ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <button
          type="button"
          onClick={onGoToRestNutrition}
          className="apple-card flex min-h-13 items-center justify-between px-4 text-left text-[14px] font-semibold text-fg transition active:bg-raised"
        >
          <span>休息日饮食</span>
          <ChevronRight className="size-4 text-faint" aria-hidden="true" />
        </button>
        {onGoToMorningLogs && (
          <button
            type="button"
            onClick={onGoToMorningLogs}
            className="apple-card flex min-h-13 items-center justify-between px-4 text-left text-[14px] font-semibold text-fg transition active:bg-raised"
          >
            <span>晨起记录</span>
            <ChevronRight className="size-4 text-faint" aria-hidden="true" />
          </button>
        )}
      </div>

      {availableDays.length > 0 && (
        <div>
          <div className="mb-2.5 px-1 text-[13px] font-medium text-muted">任选一个训练日</div>
          <section className="apple-card divide-y divide-contrast/[0.06] px-4">
            {availableDays.map((d) => {
              const parsed = parseDayLabel(d.day_label);
              return (
                <button
                  key={`${d.plan_id}:${d.day_index}`}
                  type="button"
                  onClick={() => onSelectDay(d.plan_id, d.day_index)}
                  className="flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left transition active:opacity-70"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      {parsed.dayTag && (
                        <span className="shrink-0 rounded-md bg-raised px-1.5 py-0.5 text-[11px] font-semibold text-subtle">
                          {parsed.dayTag}
                        </span>
                      )}
                      <span className="truncate text-[15px] font-semibold text-fg">
                        {multipleRoutines ? `${d.plan_title} · ${parsed.title}` : parsed.title}
                      </span>
                    </div>
                    {(parsed.muscles.length > 0 || d.focus) && (
                      <div className="mt-1 truncate text-[12px] text-muted">
                        {parsed.muscles.length > 0 ? parsed.muscles.join(' · ') : d.focus}
                      </div>
                    )}
                  </div>
                  <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
                </button>
              );
            })}
          </section>
        </div>
      )}
    </div>
  );
}
