import { ArrowLeft, Check, CheckCircle2, Loader2 } from 'lucide-react';
import type { NutritionPlanRecord, ProfileSex, TrainingPlanRecord } from '@apexcoach/shared';
import { parseDayLabel } from '../../local/dayLabel';
import { TrainingPlanManager } from '../TrainingPlanManager';

export function ProfileGenerating({
  stages,
  currentStage,
}: {
  stages: string[];
  currentStage: number;
}) {
  return (
    <div className="apple-card mx-auto max-w-xl space-y-6 p-7 sm:p-8">
      <div className="flex items-center gap-3.5">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-raised text-accent">
          <Loader2 className="size-5 animate-spin" />
        </div>
        <div>
          <h2 className="text-[18px] font-bold tracking-tight text-fg">正在生成你的方案</h2>
          <p className="mt-0.5 text-[13px] text-muted">按你的器械与目标适配训练和饮食</p>
        </div>
      </div>

      <div className="space-y-2.5">
        {stages.map((label, idx) => {
          const done = idx < currentStage;
          const active = idx === currentStage;
          return (
            <div
              key={label}
              className={`flex items-center gap-3 rounded-2xl px-4 py-3 text-[13px] transition ${
                done || active ? 'bg-raised text-fg' : 'text-faint'
              }`}
            >
              {done ? (
                <CheckCircle2 className="size-4 shrink-0 text-accent" />
              ) : active ? (
                <Loader2 className="size-4 shrink-0 animate-spin text-accent" />
              ) : (
                <span className="size-2 shrink-0 rounded-full bg-contrast/20" />
              )}
              <span className="font-medium">{label}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function ProfilePlanPreview({
  trainingPlan: tp,
  nutritionPlan: np,
  trainingDaysCount,
  sessionDurationMin,
  embedded,
  sheetActionsClass,
  committing,
  onBack,
  onConfirm,
}: {
  trainingPlan: TrainingPlanRecord;
  nutritionPlan: NutritionPlanRecord;
  trainingDaysCount: number;
  sessionDurationMin: number | null;
  embedded: boolean;
  sheetActionsClass: string;
  committing: boolean;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const summary = tp.payload.assessment_summary;
  return (
    <div className={`mx-auto max-w-2xl space-y-5 ${embedded ? '' : 'apple-card p-6 sm:p-7'}`}>
      <div>
        <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-accent">
          <CheckCircle2 className="size-3.5" />
          <span>方案预览 · 确认后启用</span>
        </div>
        <h2 className="mt-2 text-[22px] font-bold tracking-tight text-fg">
          {tp.payload.split_type}
        </h2>
        <p className="mt-1 text-[13px] text-muted">{tp.payload.weekly_frequency}</p>
      </div>

      <div className="grid grid-cols-3 divide-x divide-contrast/[0.06] rounded-[18px] bg-raised py-3.5 text-center tabular-nums">
        <div className="px-2">
          <div className="text-[11px] text-muted">练前热身</div>
          <div className="mt-1 text-[14px] font-semibold text-fg">
            {(summary?.warmup_duration_min ?? '8–10 分钟').split('（')[0]}
          </div>
        </div>
        <div className="px-2">
          <div className="text-[11px] text-muted">单次时长</div>
          <div className="mt-1 text-[14px] font-semibold text-fg">
            约 {summary?.session_duration_min ?? sessionDurationMin} 分
          </div>
        </div>
        <div className="px-2">
          <div className="text-[11px] text-muted">训练日热量</div>
          <div className="mt-1 text-[14px] font-semibold text-fg">
            {np.payload.training_day.calories_kcal} kcal
          </div>
        </div>
      </div>

      {summary?.recommended_split_reason && (
        <div className="rounded-[18px] bg-raised p-4 text-[13px] leading-relaxed text-secondary">
          <p>{summary.recommended_split_reason}</p>
          {summary.coach_note && <p className="mt-1.5 text-muted">{summary.coach_note}</p>}
        </div>
      )}

      {summary?.equipment_adaptations && summary.equipment_adaptations.length > 0 && (
        <div className="space-y-1 rounded-[18px] bg-raised p-4 text-[13px] text-secondary">
          <div className="font-semibold text-accent">已按器械自动平替</div>
          {summary.equipment_adaptations.map((ad, idx) => (
            <div key={idx} className="text-muted">
              · {ad}
            </div>
          ))}
        </div>
      )}

      <div className="space-y-2.5">
        <div className="px-1 text-[13px] font-medium text-muted">
          循环结构 · 共 {tp.payload.days.length} 个训练日，每周 {trainingDaysCount} 练
        </div>
        <div className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised px-4">
          {tp.payload.days.map((d) => {
            const parsed = parseDayLabel(d.day_label);
            return (
              <div key={d.day_index} className="py-3.5">
                <div className="flex items-center gap-2">
                  {parsed.dayTag && (
                    <span className="rounded-md bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-subtle">
                      {parsed.dayTag}
                    </span>
                  )}
                  <span className="text-[14px] font-semibold text-fg">{parsed.title}</span>
                </div>
                <div className="mt-1 text-[12px] text-muted">
                  {d.exercises.map((e) => e.name.split('（')[0]).join(' · ')}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div
        className={`space-y-2.5 border-t border-contrast/[0.06] ${
          embedded ? sheetActionsClass : 'pt-4'
        }`}
      >
        <button
          type="button"
          disabled={committing}
          onClick={onConfirm}
          className="volt-btn flex min-h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] disabled:opacity-50"
        >
          {committing ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Check className="size-4 stroke-[2.8]" />
          )}
          <span>{committing ? '正在启用...' : '确认并启用这套计划'}</span>
        </button>
        <button
          type="button"
          onClick={onBack}
          className="flex min-h-10 w-full items-center justify-center gap-1.5 rounded-full text-[13px] font-medium text-muted transition hover:text-fg"
        >
          <ArrowLeft className="size-3.5" />
          <span>返回微调档案</span>
        </button>
      </div>
    </div>
  );
}

export function ProfileSummary({
  userId,
  displayName,
  sexLabel,
  age,
  heightCm,
  weightKg,
  hasActivePlan,
  goalLabel,
  levelLabel,
  sessionDurationMin,
  primarySceneLabel,
  backupSceneLabels,
  trainingDaysCount,
  weekdayText,
  splitLabel,
  focusAreas,
  injuries,
  embedded,
  onEdit,
  onPlansChanged,
}: {
  userId: string;
  displayName: string;
  sex: ProfileSex | null;
  sexLabel: string;
  age: string;
  heightCm: string;
  weightKg: string;
  hasActivePlan: boolean;
  goalLabel: string;
  levelLabel: string;
  sessionDurationMin: number | null;
  primarySceneLabel: string;
  backupSceneLabels: string[];
  trainingDaysCount: number;
  weekdayText: string;
  splitLabel: string;
  focusAreas: string[];
  injuries: string[];
  embedded: boolean;
  onEdit: () => void;
  onPlansChanged: () => void;
}) {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div className="flex items-center gap-3.5 px-1">
        <div className="flex size-12 shrink-0 items-center justify-center rounded-full bg-[#CCFF00] text-[16px] font-bold text-black">
          {(displayName || '学').slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-[20px] font-bold tracking-tight text-fg">
              {displayName || '学员'}
            </h2>
            {hasActivePlan ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-md bg-raised px-2 py-0.5 text-[11px] font-semibold text-accent">
                <CheckCircle2 className="size-3" />
                <span>执行中</span>
              </span>
            ) : (
              <span className="inline-flex shrink-0 items-center rounded-md bg-raised px-2 py-0.5 text-[11px] font-medium text-muted">
                未启用计划
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[13px] text-muted tabular-nums">
            {sexLabel}
            {age ? ` · ${age} 岁` : ''}
            {heightCm ? ` · ${heightCm} cm` : ''}
            {weightKg ? ` · ${weightKg} kg` : ''}
          </p>
        </div>
      </div>

      <section
        className={`grid grid-cols-3 divide-x divide-contrast/[0.06] py-4 text-center ${
          embedded ? 'rounded-[18px] bg-raised' : 'apple-card'
        }`}
      >
        <div className="px-2">
          <div className="text-[11px] text-muted">当前目标</div>
          <div className="mt-1 truncate text-[14px] font-semibold text-fg">{goalLabel}</div>
        </div>
        <div className="px-2">
          <div className="text-[11px] text-muted">训练基础</div>
          <div className="mt-1 truncate text-[14px] font-semibold text-fg">{levelLabel}</div>
        </div>
        <div className="px-2">
          <div className="text-[11px] text-muted">单次耗时</div>
          <div className="mt-1 text-[14px] font-semibold text-fg tabular-nums">
            {sessionDurationMin} 分钟
          </div>
        </div>
      </section>

      <section
        className={`divide-y divide-contrast/[0.06] px-4 text-[14px] ${
          embedded ? 'rounded-[18px] bg-raised' : 'apple-card'
        }`}
      >
        <div className="flex items-center justify-between gap-3 py-3.5">
          <span className="shrink-0 text-muted">训练场地</span>
          <span className="text-right font-medium text-fg">
            {primarySceneLabel}
            {backupSceneLabels.length > 0 ? ` · 备选${backupSceneLabels.join('、')}` : ''}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 py-3.5">
          <span className="shrink-0 text-muted">每周练休</span>
          <span className="text-right font-medium text-fg tabular-nums">
            每周 {trainingDaysCount} 练（{weekdayText}）
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 py-3.5">
          <span className="shrink-0 text-muted">分化循环</span>
          <span className="text-right font-medium text-accent">{splitLabel}</span>
        </div>
        <div className="flex items-center justify-between gap-3 py-3.5">
          <span className="shrink-0 text-muted">重点强化</span>
          <span className="text-right font-medium text-fg">
            {focusAreas.length > 0 ? focusAreas.join('、') : '全身均衡'}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 py-3.5">
          <span className="shrink-0 text-muted">关节保护</span>
          <span className="text-right font-medium text-fg">
            {injuries.length > 0 ? (
              <span className="text-danger">{injuries.join('、')}</span>
            ) : (
              '无特殊伤病'
            )}
          </span>
        </div>
      </section>

      <button
        type="button"
        onClick={onEdit}
        className="volt-btn flex min-h-12 w-full items-center justify-center rounded-full text-[15px]"
      >
        {hasActivePlan ? '修改档案 / 重新定制计划' : '添加训练计划'}
      </button>

      <TrainingPlanManager userId={userId} onChanged={onPlansChanged} />
    </div>
  );
}
