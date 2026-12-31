import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { WorkoutSessionRecord } from '@apexcoach/shared';
import { api } from '../../api';
import { BottomSheet } from '../BottomSheet';
import { showToast } from '../Toast';

interface EditableSet {
  set_id: string;
  exercise_key: string;
  exercise_name: string;
  set_number: number;
  weight_kg: string;
  reps: string;
  rpe: string;
  is_warmup: boolean;
  pain_flag: boolean;
  notes: string;
}

export function WorkoutEditSheet({
  session,
  onSaved,
  onClose,
}: {
  session: WorkoutSessionRecord;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [sets, setSets] = useState<EditableSet[]>(() =>
    session.sets.map((s) => ({
      set_id: s.set_id,
      exercise_key: s.exercise_key,
      exercise_name: s.exercise_name,
      set_number: s.set_number,
      weight_kg: String(s.weight_kg),
      reps: String(s.reps),
      rpe: s.rpe != null ? String(s.rpe) : '',
      is_warmup: s.is_warmup,
      pain_flag: s.pain_flag,
      notes: s.notes,
    })),
  );
  const [saving, setSaving] = useState(false);

  function updateSet(idx: number, patch: Partial<EditableSet>) {
    setSets((prev) => prev.map((row, i) => (i === idx ? { ...row, ...patch } : row)));
  }

  function removeSet(idx: number) {
    if (sets.length <= 1) return;
    setSets((prev) => prev.filter((_, i) => i !== idx));
  }

  async function handleSave() {
    setSaving(true);
    try {
      await api.updateWorkout(session.session_id, {
        sets: sets.map((s) => ({
          set_id: s.set_id,
          exercise_key: s.exercise_key,
          exercise_name: s.exercise_name,
          set_number: s.set_number,
          weight_kg: Number(s.weight_kg),
          reps: Number(s.reps),
          rpe: s.rpe.trim() ? Number(s.rpe) : null,
          is_warmup: s.is_warmup,
          pain_flag: s.pain_flag,
          notes: s.notes,
        })),
      });
      showToast('训练记录已更新，容量已重新核算', 'success');
      onSaved();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败，请检查数值', 'error');
    } finally {
      setSaving(false);
    }
  }

  // Group indices by exercise name for clean display
  const grouped = new Map<string, Array<{ row: EditableSet; idx: number }>>();
  sets.forEach((row, idx) => {
    const list = grouped.get(row.exercise_name) ?? [];
    list.push({ row, idx });
    grouped.set(row.exercise_name, list);
  });

  return (
    <BottomSheet
      title={`编辑 · ${session.day_label.split('（')[0]}`}
      onClose={onClose}
      tall
      desktopCentered
      swipeToClose
    >
      <div className="subtle-scroll safe-pb min-h-0 flex-1 space-y-5 overflow-y-auto px-5 pt-4">
        <div className="text-[13px] text-muted tabular-nums">
          日期 {session.session_date} · 共 {sets.length} 组
        </div>

        {Array.from(grouped.entries()).map(([exName, entries]) => (
          <div key={exName}>
            <div className="mb-2 px-1 text-[13px] font-semibold text-fg">{exName}</div>
            <div className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised">
              {entries.map(({ row, idx }) => (
                <div key={row.set_id} className="flex items-center gap-2 px-3.5 py-2.5 text-[13px]">
                  <span className="w-10 shrink-0 text-[12px] font-medium text-muted tabular-nums">
                    第{row.set_number}组
                  </span>
                  <label className="flex flex-1 items-center gap-1 rounded-lg bg-surface px-2.5 py-1.5">
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="0.5"
                      value={row.weight_kg}
                      onChange={(e) => updateSet(idx, { weight_kg: e.target.value })}
                      className="w-full min-w-0 bg-transparent text-center font-bold text-fg tabular-nums outline-none"
                    />
                    <span className="text-[11px] text-muted">kg</span>
                  </label>
                  <span className="text-faint">×</span>
                  <label className="flex flex-1 items-center gap-1 rounded-lg bg-surface px-2.5 py-1.5">
                    <input
                      type="number"
                      inputMode="numeric"
                      min={1}
                      step={1}
                      value={row.reps}
                      onChange={(e) => updateSet(idx, { reps: e.target.value })}
                      className="w-full min-w-0 bg-transparent text-center font-bold text-fg tabular-nums outline-none"
                    />
                    <span className="text-[11px] text-muted">次</span>
                  </label>
                  {sets.length > 1 && (
                    <button
                      type="button"
                      aria-label="删除本组"
                      onClick={() => removeSet(idx)}
                      className="flex size-8 shrink-0 items-center justify-center rounded-full text-faint hover:text-danger"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        ))}

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          className="volt-btn min-h-12 w-full rounded-full text-[15px] disabled:opacity-50"
        >
          {saving ? '保存中...' : '保存修改'}
        </button>
      </div>
    </BottomSheet>
  );
}
