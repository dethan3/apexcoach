import { Minus, Plus } from 'lucide-react';
import { stepNumberValue } from './constants';

interface Props {
  label: string;
  ariaLabel: string;
  value: string;
  step: number;
  inputStep?: string | number;
  min: number;
  inputMode: 'decimal' | 'numeric';
  decrementLabel: string;
  incrementLabel: string;
  invalid?: boolean;
  onChange: (nextValue: string) => void;
}

export function WorkoutSetStepper({
  label,
  ariaLabel,
  value,
  step,
  inputStep,
  min,
  inputMode,
  decrementLabel,
  incrementLabel,
  invalid = false,
  onChange,
}: Props) {
  return (
    <div className={`rounded-2xl bg-raised p-3.5 ${invalid ? 'ring-1 ring-danger' : ''}`}>
      <div className="text-center text-[12px] text-muted">{label}</div>
      <div className="mt-2 flex items-center justify-between gap-1">
        <button
          type="button"
          aria-label={decrementLabel}
          onClick={() => onChange(stepNumberValue(value, -step, 0))}
          className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface text-fg transition active:scale-90"
        >
          <Minus className="size-4" />
        </button>
        <input
          type="number"
          inputMode={inputMode}
          min={min}
          step={inputStep ?? step}
          aria-label={ariaLabel}
          aria-invalid={invalid}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="0"
          className="w-full min-w-0 bg-transparent text-center text-[28px] font-bold leading-none text-fg tabular-nums outline-none"
        />
        <button
          type="button"
          aria-label={incrementLabel}
          onClick={() => onChange(stepNumberValue(value, step, 0))}
          className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface text-fg transition active:scale-90"
        >
          <Plus className="size-4" />
        </button>
      </div>
    </div>
  );
}
