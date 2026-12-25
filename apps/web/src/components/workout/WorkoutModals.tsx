import { AlertTriangle, ArrowLeftRight, HelpCircle, X } from 'lucide-react';
import type { PlannedExercise } from '@apexcoach/shared';
import type { api } from '../../api';
import { ModalOverlay } from '../ModalOverlay';
import { VideoDemoBadge } from '../VideoDemoBadge';
import { BEGINNER_GLOSSARY } from './constants';

export function FinishWorkoutModal({
  validSetsCount,
  doneSets,
  totalSets,
  tonnage,
  submitting,
  onClose,
  onConfirm,
}: {
  validSetsCount: number;
  doneSets: number;
  totalSets: number;
  tonnage: number;
  submitting: boolean;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <ModalOverlay className="items-end p-4 backdrop-blur-md sm:items-center" onClose={onClose}>
      <div
        className="apple-card modal-panel w-full max-w-sm p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="text-base font-extrabold text-fg">确认提交本次训练？</h3>
        <div className="mt-3 grid grid-cols-2 gap-2.5 text-center text-xs tabular-nums">
          <div className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] py-3">
            <div className="text-muted">已记录有效组</div>
            <div className="mt-1 text-lg font-black text-fg">{validSetsCount} 组</div>
          </div>
          <div className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] py-3">
            <div className="text-muted">有效容量</div>
            <div className="mt-1 text-lg font-black text-accent">{tonnage} kg</div>
          </div>
        </div>
        {doneSets < totalSets && (
          <p className="mt-3 rounded-xl border border-warning/25 bg-[#FF9F0A]/[0.08] px-3.5 py-2 text-xs text-warning">
            未标记完成或已跳过的组不会计入本次训练。提交后将进入下一循环日。
          </p>
        )}
        <div className="mt-5 grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full border border-contrast/15 py-2.5 text-xs font-bold text-fg hover:bg-contrast/10"
          >
            继续训练
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={onConfirm}
            className="volt-btn rounded-full py-2.5 text-xs font-black disabled:opacity-50"
          >
            {submitting ? '提交中...' : '确认提交'}
          </button>
        </div>
      </div>
    </ModalOverlay>
  );
}

export function ExerciseSwapModal({
  exercise,
  swapping,
  onSelect,
  onClose,
}: {
  exercise: PlannedExercise;
  swapping: boolean;
  onSelect: (exKey: string, altName: string) => void;
  onClose: () => void;
}) {
  return (
    <ModalOverlay
      className="items-end p-0 backdrop-blur-md sm:items-center sm:p-4"
      onClose={onClose}
    >
      <div
        className="apple-card modal-panel flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-b-none shadow-2xl sm:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-contrast/[0.08] px-6 py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-base font-extrabold text-fg">
              <ArrowLeftRight className="h-4 w-4 text-accent" />
              <span className="truncate">替换动作 · {exercise.name}</span>
            </div>
            <div className="mt-0.5 text-[11px] text-muted">
              器械排队或家里没有时，选择同部位平替动作
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-contrast/10 text-subtle hover:bg-contrast/20 hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="subtle-scroll flex-1 space-y-2.5 overflow-y-auto px-6 py-4">
          {(exercise.alternatives ?? []).map((alt) => (
            <div
              key={alt.name}
              className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-fg">{alt.name}</div>
                  <div className="mt-1 text-xs text-muted">{alt.reason}</div>
                </div>
                <button
                  type="button"
                  disabled={swapping}
                  onClick={() => onSelect(exercise.exercise_key, alt.name)}
                  className="volt-btn shrink-0 rounded-full px-4 py-1.5 text-xs font-black disabled:opacity-50"
                >
                  {swapping ? '切换中...' : '使用此平替'}
                </button>
              </div>
              {(alt.video_demo || alt.card_id) && (
                <div className="mt-3">
                  <VideoDemoBadge demo={alt.video_demo} cardId={alt.card_id} compact />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </ModalOverlay>
  );
}

export function TroubleshootModal({
  exerciseName,
  loading,
  data,
  onClose,
}: {
  exerciseName: string;
  loading: boolean;
  data: Awaited<ReturnType<typeof api.troubleshootExercise>> | null;
  onClose: () => void;
}) {
  return (
    <ModalOverlay
      className="items-end p-0 backdrop-blur-md sm:items-center sm:p-4"
      onClose={onClose}
    >
      <div
        className="apple-card modal-panel flex max-h-[85vh] w-full max-w-xl flex-col overflow-hidden rounded-b-none shadow-2xl sm:rounded-[28px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-contrast/[0.08] px-6 py-4">
          <div className="flex items-center gap-2 text-base font-extrabold text-danger">
            <AlertTriangle className="h-5 w-5" />
            <span>痛感排障 · {exerciseName}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-contrast/10 text-subtle transition hover:bg-contrast/20 hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="subtle-scroll flex-1 overflow-y-auto px-6 py-4">
          {loading ? (
            <div className="py-10 text-center text-sm text-muted">
              正在检索康复诊断卡与安全替代动作...
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <div className="mb-2 text-xs font-bold text-danger">诊断与纠偏（安全优先）</div>
                <div className="space-y-2.5">
                  {data?.diagnoses.map((d) => (
                    <div
                      key={d.card_id}
                      className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] p-4"
                    >
                      <div className="font-bold text-fg">{d.title}</div>
                      <p className="mt-1 text-xs leading-relaxed text-muted">{d.summary}</p>
                      <div className="mt-3">
                        <VideoDemoBadge demo={d.video_demo} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-2 text-xs font-bold text-accent">同部位安全替代动作</div>
                <div className="space-y-2.5">
                  {data?.alternatives.map((a) => (
                    <div
                      key={a.card_id}
                      className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] p-4"
                    >
                      <div className="font-bold text-fg">{a.title}</div>
                      <div className="mt-2.5">
                        <VideoDemoBadge demo={a.video_demo} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </ModalOverlay>
  );
}

export function BeginnerGlossaryModal({ onClose }: { onClose: () => void }) {
  return (
    <ModalOverlay
      className="items-end p-3 backdrop-blur-md sm:items-center sm:p-4"
      onClose={onClose}
    >
      <div
        className="apple-card modal-panel flex max-h-[82vh] w-full max-w-xl flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-contrast/[0.08] px-6 py-4">
          <div className="flex items-center gap-2 text-base font-extrabold text-fg">
            <HelpCircle className="h-5 w-5 text-accent" />
            <span>新手指南与术语速查</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-8 w-8 items-center justify-center rounded-full bg-contrast/10 text-subtle transition hover:bg-contrast/20 hover:text-fg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="subtle-scroll flex-1 overflow-y-auto px-6 py-4">
          <div className="mb-4 rounded-2xl border border-accent/25 bg-[#CCFF00]/[0.08] p-3.5 text-xs leading-relaxed text-secondary">
            <strong className="text-accent">打卡小技巧：</strong>
            每做完一组，填好重量和次数后点击右侧 <strong>完成本组</strong>
            ，系统会自动帮你带入下一组重量，并按该动作的推荐时间开启
            <strong> 组间休息倒计时</strong>（到点提示音+震动提醒）。关节出现刺痛时请立刻停组并点「痛感/排障」。
          </div>

          <div className="space-y-2.5">
            {BEGINNER_GLOSSARY.map((item) => (
              <div
                key={item.term}
                className="rounded-2xl border border-contrast/[0.08] bg-contrast/[0.03] p-3.5 text-xs"
              >
                <div className="font-bold text-accent">{item.term}</div>
                <p className="mt-1 leading-relaxed text-subtle">{item.plain}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </ModalOverlay>
  );
}
