type WorkoutSetInput = { weight_kg: string | number; reps: string | number };

function numericInput(value: string | number) {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && value.trim() ? Number(value) : NaN;
}

export function validateWorkoutSet({ weight_kg, reps }: WorkoutSetInput) {
  if (typeof weight_kg === 'string' && !weight_kg.trim()) {
    return { valid: false, field: 'weight_kg', message: '还没填重量。无额外负重请输入 0。' } as const;
  }
  const weight = numericInput(weight_kg);
  if (!Number.isFinite(weight) || weight < 0) {
    return { valid: false, field: 'weight_kg', message: '请输入有效重量。无额外负重可填 0 kg。' } as const;
  }

  const count = numericInput(reps);
  if (!Number.isSafeInteger(count) || count < 1 || !Number.isFinite(weight * count)) {
    return { valid: false, field: 'reps', message: '次数必须是大于 0 的整数。' } as const;
  }

  return { valid: true, weight_kg: weight, reps: count } as const;
}
