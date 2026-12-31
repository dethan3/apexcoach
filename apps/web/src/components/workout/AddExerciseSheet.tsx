import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import type { PlannedExercise } from '@apexcoach/shared';
import { BottomSheet } from '../BottomSheet';

const QUICK_EXERCISES: Array<{ name: string; target_muscle: string; sets: number; rep_range: string; rest_sec: number }> = [
  { name: '哑铃平板卧推', target_muscle: '胸大肌', sets: 4, rep_range: '8-12', rest_sec: 90 },
  { name: '蝴蝶机夹胸', target_muscle: '胸大肌', sets: 3, rep_range: '12-15', rest_sec: 60 },
  { name: '引体向上', target_muscle: '背阔肌', sets: 4, rep_range: '6-10', rest_sec: 120 },
  { name: '面拉（Face Pull）', target_muscle: '三角肌后束', sets: 3, rep_range: '15-20', rest_sec: 60 },
  { name: '哑铃弯举', target_muscle: '肱二头肌', sets: 3, rep_range: '10-12', rest_sec: 60 },
  { name: '腿屈伸机', target_muscle: '股四头肌', sets: 3, rep_range: '12-15', rest_sec: 75 },
  { name: '腿弯举机', target_muscle: '腘绳肌', sets: 3, rep_range: '12-15', rest_sec: 75 },
  { name: '平板支撑 / 卷腹', target_muscle: '核心肌群', sets: 3, rep_range: '15-20', rest_sec: 60 },
];

export function AddExerciseSheet({
  onAdd,
  onClose,
}: {
  onAdd: (exercise: PlannedExercise) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const [muscle, setMuscle] = useState('');
  const [sets, setSets] = useState(3);

  function createExercise(input: {
    name: string;
    target_muscle: string;
    sets: number;
    rep_range?: string;
    rest_sec?: number;
  }) {
    const cleanName = input.name.trim();
    if (!cleanName) return;
    const key = `custom_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    onAdd({
      exercise_key: key,
      name: cleanName,
      target_muscle: input.target_muscle.trim() || '临时加练',
      sets: Math.max(1, Math.min(10, input.sets)),
      rep_range: input.rep_range ?? '8-12',
      target_rpe: 'RPE 8',
      rest_sec: input.rest_sec ?? 90,
      progression_rule: '稳健控制轨迹完成',
      cues: ['保持核心稳定与全程控制'],
    });
    onClose();
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    createExercise({ name, target_muscle: muscle, sets });
  }

  return (
    <BottomSheet title="临时加练动作" onClose={onClose} tall desktopCentered swipeToClose>
      <div className="subtle-scroll safe-pb min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pt-4">
        <form onSubmit={handleSubmit} className="space-y-3 rounded-[18px] bg-raised p-4">
          <div className="text-[13px] font-semibold text-muted">自定义动作</div>
          <input
            type="text"
            required
            maxLength={40}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="动作名称，如 龙门架夹胸"
            className="h-12 w-full rounded-xl bg-surface px-3.5 text-[15px] font-medium text-fg outline-none focus:ring-1 focus:ring-accent"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              maxLength={20}
              value={muscle}
              onChange={(e) => setMuscle(e.target.value)}
              placeholder="目标肌群（选填）"
              className="h-11 rounded-xl bg-surface px-3.5 text-[14px] text-fg outline-none focus:ring-1 focus:ring-accent"
            />
            <div className="flex h-11 items-center justify-between rounded-xl bg-surface px-3 text-[14px]">
              <span className="text-muted">组数</span>
              <div className="flex items-center gap-2 tabular-nums">
                <button
                  type="button"
                  onClick={() => setSets((s) => Math.max(1, s - 1))}
                  className="size-7 rounded-lg bg-raised font-bold text-fg"
                >
                  −
                </button>
                <span className="w-5 text-center font-bold text-fg">{sets}</span>
                <button
                  type="button"
                  onClick={() => setSets((s) => Math.min(10, s + 1))}
                  className="size-7 rounded-lg bg-raised font-bold text-fg"
                >
                  +
                </button>
              </div>
            </div>
          </div>
          <button
            type="submit"
            disabled={!name.trim()}
            className="volt-btn flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full text-[14px] disabled:opacity-45"
          >
            <Plus className="size-4" />
            <span>加入本次训练</span>
          </button>
        </form>

        <div>
          <div className="mb-2 px-1 text-[13px] font-semibold text-muted">常用动作快捷添加</div>
          <div className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised">
            {QUICK_EXERCISES.map((item) => (
              <button
                key={item.name}
                type="button"
                onClick={() => createExercise(item)}
                className="flex min-h-13 w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition active:bg-contrast/[0.06]"
              >
                <div className="min-w-0">
                  <div className="text-[15px] font-semibold text-fg">{item.name}</div>
                  <div className="mt-0.5 text-[12px] text-muted tabular-nums">
                    {item.target_muscle} · {item.sets} 组 × {item.rep_range} 次
                  </div>
                </div>
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface text-accent">
                  <Plus className="size-4" />
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}
