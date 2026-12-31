import { AlertTriangle, Check } from 'lucide-react';
import type { PlannedExercise } from '@apexcoach/shared';
import type { api } from '../../api';
import { BottomSheet } from '../BottomSheet';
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
    <BottomSheet title="确认提交训练" onClose={onClose} desktopCentered swipeToClose>
      <div className="safe-pb min-h-0 space-y-5 overflow-y-auto px-5 pt-4">
        <div className="grid grid-cols-2 gap-2.5 text-center tabular-nums">
          <div className="rounded-xl bg-raised py-3.5">
            <div className="text-[12px] text-muted">有效组数</div>
            <div className="mt-1 text-[22px] font-bold text-fg">{validSetsCount} 组</div>
          </div>
          <div className="rounded-xl bg-raised py-3.5">
            <div className="text-[12px] text-muted">有效容量</div>
            <div className="mt-1 text-[22px] font-bold text-accent">
              {tonnage.toLocaleString()} kg
            </div>
          </div>
        </div>
        {doneSets < totalSets && (
          <p className="rounded-xl bg-[#FF9F0A]/10 px-3.5 py-2.5 text-[13px] text-warning">
            未勾选或已跳过的组不计入本次记录，提交后将自动进入下一循环日。
          </p>
        )}
        <div className="space-y-2.5 pb-1">
          <button
            type="button"
            disabled={submitting}
            onClick={onConfirm}
            className="volt-btn flex min-h-12 w-full items-center justify-center gap-1.5 rounded-full text-[15px] disabled:opacity-50"
          >
            <Check className="size-4 stroke-[2.6]" />
            <span>{submitting ? '正在保存...' : '确认提交'}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-11 w-full rounded-full bg-raised text-[14px] font-semibold text-fg"
          >
            继续训练
          </button>
        </div>
      </div>
    </BottomSheet>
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
    <BottomSheet
      title={`替换 · ${exercise.name.split('（')[0]}`}
      onClose={onClose}
      desktopCentered
      swipeToClose
    >
      <div className="subtle-scroll safe-pb min-h-0 space-y-2.5 overflow-y-auto px-5 pt-4">
        <p className="text-[13px] text-muted">器械被占或状态不佳时，一键切换同部位平替动作</p>
        <div className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised">
          {(exercise.alternatives ?? []).map((alt) => (
            <div key={alt.name} className="space-y-2.5 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold text-fg">{alt.name}</div>
                  <div className="mt-0.5 text-[12px] text-muted">{alt.reason}</div>
                </div>
                <button
                  type="button"
                  disabled={swapping}
                  onClick={() => onSelect(exercise.exercise_key, alt.name)}
                  className="volt-btn shrink-0 rounded-full px-4 py-1.5 text-[12px] disabled:opacity-50"
                >
                  {swapping ? '切换中...' : '使用'}
                </button>
              </div>
              {(alt.video_demo || alt.card_id) && (
                <div>
                  <VideoDemoBadge demo={alt.video_demo} cardId={alt.card_id} compact />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </BottomSheet>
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
    <BottomSheet
      title={`痛感排障 · ${exerciseName.split('（')[0]}`}
      onClose={onClose}
      tall
      desktopCentered
      swipeToClose
    >
      <div className="subtle-scroll safe-pb min-h-0 flex-1 overflow-y-auto px-5 pt-4">
        {loading ? (
          <div className="py-12 text-center text-[14px] text-muted">正在检索诊断与替代动作…</div>
        ) : (
          <div className="space-y-5">
            <div>
              <div className="mb-2 flex items-center gap-1.5 px-1 text-[13px] font-semibold text-danger">
                <AlertTriangle className="size-4" />
                <span>诊断与纠偏</span>
              </div>
              <div className="space-y-2.5">
                {data?.diagnoses.map((d) => (
                  <div key={d.card_id} className="rounded-[18px] bg-raised p-4">
                    <div className="text-[15px] font-semibold text-fg">{d.title}</div>
                    <p className="mt-1 text-[13px] leading-relaxed text-muted">{d.summary}</p>
                    <div className="mt-3">
                      <VideoDemoBadge demo={d.video_demo} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div className="mb-2 px-1 text-[13px] font-semibold text-muted">同部位安全替代</div>
              <div className="space-y-2.5">
                {data?.alternatives.map((a) => (
                  <div key={a.card_id} className="rounded-[18px] bg-raised p-4">
                    <div className="text-[15px] font-semibold text-fg">{a.title}</div>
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
    </BottomSheet>
  );
}

export function BeginnerGlossaryModal({ onClose }: { onClose: () => void }) {
  return (
    <BottomSheet title="新手术语速查" onClose={onClose} tall desktopCentered swipeToClose>
      <div className="subtle-scroll safe-pb min-h-0 flex-1 space-y-3 overflow-y-auto px-5 pt-4">
        <div className="rounded-[18px] bg-raised p-4 text-[13px] leading-relaxed text-subtle">
          每做完一组填好重量和次数点 <strong className="text-fg">完成本组</strong>
          ，系统自动带入下组重量并开启组间休息倒计时。关节刺痛请立刻停组。
        </div>

        <div className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised">
          {BEGINNER_GLOSSARY.map((item) => (
            <div key={item.term} className="p-4 text-[13px]">
              <div className="font-semibold text-fg">{item.term}</div>
              <p className="mt-1 leading-relaxed text-muted">{item.plain}</p>
            </div>
          ))}
        </div>
      </div>
    </BottomSheet>
  );
}
