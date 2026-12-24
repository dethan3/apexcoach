import { useState, type FormEvent } from 'react';
import type { DailyLogRecord } from '@apexcoach/shared';
import { api, type MorningLogValues } from '../api';
import { toLocalIsoDate } from '../local/progress';
import { BottomSheet } from './BottomSheet';
import { showToast } from './Toast';

export const MORNING_METRICS = [
  { key: 'weight_kg', label: '体重', unit: 'kg', placeholder: '例如 70.5', inputMode: 'decimal', min: 0.1 },
  { key: 'sleep_hours', label: '睡眠', unit: '小时', placeholder: '例如 7.5', inputMode: 'decimal', min: 0, max: 24 },
  { key: 'morning_hr', label: '晨脉', unit: '次/分', placeholder: '例如 60', inputMode: 'numeric', min: 1 },
  { key: 'grip_strength_kg', label: '握力', unit: 'kg', placeholder: '例如 30', inputMode: 'decimal', min: 0 },
] as const satisfies ReadonlyArray<{
  key: keyof MorningLogValues;
  label: string;
  unit: string;
  placeholder: string;
  inputMode: 'decimal' | 'numeric';
  min: number;
  max?: number;
}>;

const localDate = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });

export function formatMorningDate(date: string) {
  const day = new Date(`${date}T12:00:00`);
  return Number.isNaN(day.getTime()) ? date : localDate.format(day);
}

export function MorningLogStatus({ recorded }: { recorded: boolean }) {
  return (
    <span className={`shrink-0 rounded-full px-2 py-1 text-xs font-semibold ${recorded ? 'bg-emerald-400/15 text-success' : 'bg-raised text-muted'}`}>
      {recorded ? '今日已记录' : '今日待记录'}
    </span>
  );
}

function formValues(record?: DailyLogRecord): Record<keyof MorningLogValues, string> {
  return {
    weight_kg: record?.weight_kg?.toString() ?? '',
    sleep_hours: record?.sleep_hours?.toString() ?? '',
    morning_hr: record?.morning_hr?.toString() ?? '',
    grip_strength_kg: record?.grip_strength_kg?.toString() ?? '',
  };
}

interface Props {
  userId: string;
  initialDate: string;
  records: DailyLogRecord[];
  chooseDate?: boolean;
  onClose: () => void;
  onSaved: (record: DailyLogRecord) => void;
}

export function MorningLogEditor({ userId, initialDate, records, chooseDate, onClose, onSaved }: Props) {
  const [date, setDate] = useState(initialDate);
  const existing = records.find((record) => record.log_date === date);
  const [values, setValues] = useState(() => formValues(existing));
  const [saving, setSaving] = useState(false);
  const title = chooseDate ? '补记晨起状态' : existing ? '编辑晨起记录' : '记录晨起状态';

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !date) return;
    const numberOrNull = (value: string) => value === '' ? null : Number(value);
    if (Object.values(values).every((value) => value === '')) {
      showToast('请至少填写一项晨起数据', 'info');
      return;
    }

    setSaving(true);
    try {
      const saved = await api.saveDailyLog({
        user_id: userId,
        log_date: date,
        weight_kg: numberOrNull(values.weight_kg),
        sleep_hours: numberOrNull(values.sleep_hours),
        morning_hr: numberOrNull(values.morning_hr),
        grip_strength_kg: numberOrNull(values.grip_strength_kg),
      });
      onSaved(saved);
      showToast('晨起记录已保存', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存失败，请稍后重试', 'error');
    } finally {
      setSaving(false);
    }
  }

  return (
    <BottomSheet title={title} onClose={() => { if (!saving) onClose(); }} desktopCentered>
      <form onSubmit={save} className="subtle-scroll min-h-0 overflow-y-auto overscroll-contain px-5 pt-4 safe-pb sm:px-6">
        <fieldset disabled={saving} className="min-w-0 space-y-5">
          {chooseDate ? (
            <label className="block text-sm font-bold text-fg">
              日期
              <input
                type="date"
                required
                max={toLocalIsoDate()}
                value={date}
                onChange={(event) => {
                  const next = event.target.value;
                  setDate(next);
                  setValues(formValues(records.find((record) => record.log_date === next)));
                }}
                className="mt-1.5 h-12 w-full min-w-0 rounded-xl border border-contrast/15 bg-raised px-3 text-base text-fg"
              />
              {existing && <span className="mt-1 block text-xs font-normal text-muted">这一天已有记录，保存会更新该日数据。</span>}
            </label>
          ) : (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-sm text-muted">{formatMorningDate(date)}</p>
              {date === toLocalIsoDate() && <MorningLogStatus recorded={Boolean(existing)} />}
            </div>
          )}
          {date && (
            <div className="grid grid-cols-2 gap-3">
              {MORNING_METRICS.map(({ key, label, unit, placeholder, inputMode, min, ...limits }) => (
                <label key={key} className="min-w-0 text-sm font-bold text-fg">
                  {label} <span className="text-xs font-normal text-muted">({unit})</span>
                  <input
                    type="number"
                    inputMode={inputMode}
                    step="any"
                    min={min}
                    max={'max' in limits ? limits.max : undefined}
                    placeholder={placeholder}
                    value={values[key]}
                    onChange={(event) => {
                      const value = event.target.value;
                      setValues((previous) => ({ ...previous, [key]: value }));
                    }}
                    className="mt-1.5 h-12 w-full rounded-xl border border-contrast/15 bg-raised px-3 text-base text-fg outline-none focus:border-accent"
                  />
                </label>
              ))}
            </div>
          )}
          <button
            type="submit"
            disabled={!date || saving}
            className="volt-btn mb-2 min-h-12 w-full rounded-full px-5 text-sm disabled:opacity-50"
          >
            {saving ? '保存中…' : '保存记录'}
          </button>
        </fieldset>
      </form>
    </BottomSheet>
  );
}
