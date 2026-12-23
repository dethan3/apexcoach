import type {
  BodyMetricRecord,
  CalendarDaySlot,
  DailyLogRecord,
  NutritionPlanRecord,
  ReviewReportRecord,
  TrainingPlanRecord,
  UserProfileRecord,
  VideoDemoLink,
  WorkoutSessionRecord,
} from '@apexcoach/shared';

export interface AuthUser {
  user_id: string;
  username: string;
  display_name: string;
  role: 'admin' | 'member';
  created_at: string;
  last_login_at: string | null;
}

let unauthorizedHandler: (() => void) | null = null;

export function setUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith('/api/auth/')) {
      unauthorizedHandler?.();
    }
    const text = await res.text().catch(() => '');
    let message = text || `HTTP ${res.status}`;
    try {
      const parsed = JSON.parse(text) as { error?: string };
      if (parsed?.error) message = parsed.error;
    } catch {
      // keep raw text
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export const api = {
  authMe: () =>
    request<{
      authenticated: boolean;
      user: AuthUser | null;
      invite_code_required: boolean;
      has_users: boolean;
    }>('/api/auth/me'),

  authRegister: (payload: {
    username: string;
    password: string;
    display_name: string;
    invite_code?: string;
  }) =>
    request<{ user: AuthUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  authLogin: (payload: { username: string; password: string }) =>
    request<{ user: AuthUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  authLogout: () =>
    request<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }),

  authChangePassword: (payload: { current_password: string; new_password: string }) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  authUpdateProfile: (payload: { display_name: string }) =>
    request<{ user: AuthUser }>('/api/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getHealth: () =>
    request<{
      ok: boolean;
      stats: {
        sources: number;
        videos: number;
        concepts: number;
        chunks: number;
        cards: number;
        claims: number;
      };
      llm_configured: boolean;
      llm_model: string | null;
      embedding_configured: boolean;
    }>('/api/health'),

  listProfiles: () => request<{ profiles: UserProfileRecord[] }>('/api/profiles'),

  saveProfile: (payload: Partial<UserProfileRecord> & { display_name: string }) =>
    request<{ profile: UserProfileRecord }>('/api/profiles', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPlans: (userId: string) =>
    request<{
      training_plan: TrainingPlanRecord | null;
      nutrition_plan: NutritionPlanRecord | null;
      training_history: Array<{
        plan_id: string;
        version: number;
        title: string;
        status: string;
        created_at: string;
      }>;
    }>(`/api/plans/${userId}`),

  generatePlans: (
    userId: string,
    opts?: {
      days_per_week?: number;
      training_weekdays?: number[];
      session_duration_min?: number;
      weekly_training_hours?: number;
      body_type?: 'easy_gain' | 'balanced' | 'hard_gain';
      is_home_workout?: boolean;
      focus_areas?: string[];
    },
  ) =>
    request<{ training_plan: TrainingPlanRecord; nutrition_plan: NutritionPlanRecord }>(
      `/api/plans/${userId}/generate`,
      { method: 'POST', body: JSON.stringify(opts ?? {}) },
    ),

  previewPlans: (
    userId: string,
    payload: {
      profile: Omit<UserProfileRecord, 'created_at' | 'updated_at'>;
      days_per_week?: number;
      training_weekdays?: number[];
      session_duration_min?: number;
      weekly_training_hours?: number;
      body_type?: 'easy_gain' | 'balanced' | 'hard_gain';
      is_home_workout?: boolean;
      focus_areas?: string[];
    },
  ) =>
    request<{ training_plan: TrainingPlanRecord; nutrition_plan: NutritionPlanRecord }>(
      `/api/plans/${userId}/preview`,
      { method: 'POST', body: JSON.stringify(payload) },
    ),

  commitPlans: (
    userId: string,
    payload: {
      profile: Omit<UserProfileRecord, 'created_at' | 'updated_at'>;
      training_plan: TrainingPlanRecord;
      nutrition_plan: NutritionPlanRecord;
    },
  ) =>
    request<{
      profile: UserProfileRecord;
      training_plan: TrainingPlanRecord;
      nutrition_plan: NutritionPlanRecord;
    }>(`/api/plans/${userId}/commit`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  swapExercise: (
    userId: string,
    payload: { day_index: number; exercise_key: string; alternative_name: string },
  ) =>
    request<{ training_plan: TrainingPlanRecord }>(`/api/plans/${userId}/swap-exercise`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updatePlanSchedule: (userId: string, training_weekdays: number[]) =>
    request<{ training_plan: TrainingPlanRecord }>(`/api/plans/${userId}/schedule`, {
      method: 'PATCH',
      body: JSON.stringify({ training_weekdays }),
    }),

  getToday: (userId: string, dayIndex?: number) =>
    request<{
      preview: {
        fatigue: {
          light: 'green' | 'yellow' | 'red';
          headline: string;
          morning_hr_avg: number | null;
          morning_hr_latest: number | null;
          morning_hr_delta: number | null;
          avg_sleep_hours: number | null;
          avg_rpe: number | null;
          grip_drop_pct: number | null;
          reasons: string[];
          recommendation: string;
        };
        has_active_plan: boolean;
        plan_id: string | null;
        plan_title: string | null;
        today_date: string;
        today_weekday_label: string;
        is_today_rest_day: boolean;
        today_completed: boolean;
        weekly_calendar: CalendarDaySlot[];
        available_days: Array<{
          day_index: number;
          day_label: string;
          focus: string;
        }>;
        next_day: TrainingPlanRecord['payload']['days'][number] | null;
        exercise_targets: Record<
          string,
          {
            last_best_set: string | null;
            last_est_1rm_kg: number | null;
            today_suggestion: string;
          }
        >;
      };
      nutrition_plan: NutritionPlanRecord | null;
      recent_logs: DailyLogRecord[];
    }>(`/api/today/${userId}${dayIndex ? `?day_index=${dayIndex}` : ''}`),

  deleteWorkout: (sessionId: string) =>
    request<{ ok: boolean }>(`/api/workouts/${encodeURIComponent(sessionId)}`, {
      method: 'DELETE',
    }),

  logWorkout: (payload: {
    user_id: string;
    plan_id?: string | null;
    day_index?: number | null;
    day_label: string;
    session_date?: string;
    duration_min?: number | null;
    overall_rpe?: number | null;
    notes?: string;
    sets: Array<{
      exercise_key: string;
      exercise_name: string;
      set_number: number;
      weight_kg: number;
      reps: number;
      rpe?: number | null;
      is_warmup?: boolean;
      pain_flag?: boolean;
      notes?: string;
    }>;
  }) =>
    request<{
      session: WorkoutSessionRecord;
      working_sets: number;
      total_tonnage_kg: number;
      new_prs: Array<{
        exercise_key: string;
        exercise_name: string;
        new_est_1rm_kg: number;
        previous_best_1rm_kg: number;
      }>;
      pain_alerts: string[];
      summary_message: string;
    }>('/api/workouts', { method: 'POST', body: JSON.stringify(payload) }),

  troubleshootExercise: (exercise_name: string, symptom: string) =>
    request<{
      diagnoses: Array<{
        card_id: string;
        title: string;
        domain: string;
        summary: string;
        video_demo?: VideoDemoLink;
      }>;
      alternatives: Array<{
        card_id: string;
        title: string;
        cues: string[];
        video_demo?: VideoDemoLink;
      }>;
    }>('/api/troubleshoot', { method: 'POST', body: JSON.stringify({ exercise_name, symptom }) }),

  saveDailyLog: (payload: {
    user_id: string;
    log_date: string;
    weight_kg?: number | null;
    morning_hr?: number | null;
    grip_strength_kg?: number | null;
    sleep_hours?: number | null;
    rpe?: number | null;
    notes?: string;
  }) =>
    request<{ log: DailyLogRecord; recent_logs: DailyLogRecord[] }>('/api/daily-logs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getReviews: (userId: string) =>
    request<{
      reports: ReviewReportRecord[];
      metrics: BodyMetricRecord[];
      sessions: WorkoutSessionRecord[];
      recent_logs: DailyLogRecord[];
    }>(`/api/reviews/${userId}`),

  generateReview: (userId: string, period_type: '10_day' | '4_week') =>
    request<{ report: ReviewReportRecord }>(`/api/reviews/${userId}/generate`, {
      method: 'POST',
      body: JSON.stringify({ period_type }),
    }),

  convertTools: (payload: Record<string, number | undefined>) =>
    request<{
      sodium: {
        sodium_mg: number;
        salt_g: number;
        light_soy_sauce_ml_equiv: number;
        dark_soy_sauce_g_equiv: number;
      } | null;
      rice: { raw_rice_g: number; cooked_rice_g: number; carbs_g: number } | null;
      strength: {
        one_rep_max: { estimated_1rm_kg: number; effective_reps: number };
        recommendation: { recommended_kg: number; rir: number } | null;
      } | null;
    }>('/api/calculators/conversions', { method: 'POST', body: JSON.stringify(payload) }),

  searchKnowledge: (q: string, domain?: string) => {
    const params = new URLSearchParams({ q });
    if (domain) params.set('domain', domain);
    return request<{
      query: string;
      cards: Array<{
        card: {
          card_id: string;
          card_type: string;
          domain: string;
          title: string;
          concepts: string[];
          payload: Record<string, unknown>;
        };
        video_demo: VideoDemoLink | null;
      }>;
      claims: Array<{
        claim: {
          claim_id: string;
          domain: string;
          concept: string;
          stance: string;
          applicable_context: string;
          evidence_tier: number;
        };
        citation: { tag: string; video_url?: string; video_title?: string };
      }>;
    }>(`/api/knowledge/search?${params.toString()}`);
  },

  listBooks: () =>
    request<{ books: Array<{ id: string; title: string; size_kb: number }> }>('/api/knowledge/books'),

  getBook: (bookId: string) =>
    request<{ id: string; title: string; content: string }>(
      `/api/knowledge/books/${encodeURIComponent(bookId)}`,
    ),

  askCoach: (payload: {
    question: string;
    user_id?: string;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  }) =>
    request<{
      mode: 'llm' | 'offline_retrieval';
      model?: string;
      text: string;
      citations: string[];
    }>('/api/coach/ask', { method: 'POST', body: JSON.stringify(payload) }),

  askCoachStream: async (
    payload: {
      question: string;
      user_id?: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    },
    onDelta: (delta: string) => void,
  ): Promise<void> => {
    const res = await fetch('/api/coach/ask/stream', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      if (res.status === 401) unauthorizedHandler?.();
      const text = await res.text().catch(() => '');
      throw new Error(text || `HTTP ${res.status}`);
    }
    const reader = res.body?.getReader();
    if (!reader) throw new Error('浏览器不支持流式响应');

    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const events = buffer.split('\n\n');
      buffer = events.pop() ?? '';
      for (const evt of events) {
        const line = evt.split('\n').find((l) => l.startsWith('data: '));
        if (!line) continue;
        const raw = line.slice(6).trim();
        if (!raw) continue;
        const parsed = JSON.parse(raw) as { delta?: string; error?: string; done?: boolean };
        if (parsed.error) throw new Error(parsed.error);
        if (parsed.delta) onDelta(parsed.delta);
      }
    }
  },
};
