import type Database from 'better-sqlite3';
import type {
  BodyMetricRecord,
  NutritionPlanPayload,
  NutritionPlanRecord,
  ReviewReportPayload,
  ReviewReportRecord,
  TrainingPlanPayload,
  TrainingPlanRecord,
  WorkoutSessionRecord,
  WorkoutSetRecord,
} from '@apexcoach/shared';
import type { TrainingRepository } from '../interfaces.js';

function parseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export class SqliteTrainingRepository implements TrainingRepository {
  constructor(private readonly db: Database.Database) {}

  saveTrainingPlan(plan: TrainingPlanRecord, archivePrevious = true): void {
    const tx = this.db.transaction(() => {
      if (archivePrevious && plan.status === 'active') {
        this.db
          .prepare(
            `UPDATE training_plans SET status = 'archived', updated_at = ? WHERE user_id = ? AND status = 'active' AND plan_id != ?`,
          )
          .run(plan.updated_at, plan.user_id, plan.plan_id);
      }

      this.db
        .prepare(`
          INSERT INTO training_plans (
            plan_id, user_id, version, title, status, goal, split_type,
            payload_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(plan_id) DO UPDATE SET
            version = excluded.version,
            title = excluded.title,
            status = excluded.status,
            goal = excluded.goal,
            split_type = excluded.split_type,
            payload_json = excluded.payload_json,
            updated_at = excluded.updated_at
        `)
        .run(
          plan.plan_id,
          plan.user_id,
          plan.version,
          plan.title,
          plan.status,
          plan.goal,
          plan.split_type,
          JSON.stringify(plan.payload),
          plan.created_at,
          plan.updated_at,
        );
    });
    tx();
  }

  getActiveTrainingPlan(userId: string): TrainingPlanRecord | null {
    const row = this.db
      .prepare(
        `SELECT * FROM training_plans WHERE user_id = ? AND status = 'active' ORDER BY version DESC, updated_at DESC LIMIT 1`,
      )
      .get(userId) as Record<string, unknown> | undefined;
    return row ? this.mapTrainingPlan(row) : null;
  }

  listTrainingPlans(userId: string): TrainingPlanRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM training_plans WHERE user_id = ? ORDER BY version DESC, created_at DESC`)
      .all(userId) as Record<string, unknown>[];
    return rows.map((r) => this.mapTrainingPlan(r));
  }

  saveNutritionPlan(plan: NutritionPlanRecord, archivePrevious = true): void {
    const tx = this.db.transaction(() => {
      if (archivePrevious && plan.status === 'active') {
        this.db
          .prepare(
            `UPDATE nutrition_plans SET status = 'archived', updated_at = ? WHERE user_id = ? AND status = 'active' AND plan_id != ?`,
          )
          .run(plan.updated_at, plan.user_id, plan.plan_id);
      }

      this.db
        .prepare(`
          INSERT INTO nutrition_plans (
            plan_id, user_id, version, title, status, goal,
            payload_json, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(plan_id) DO UPDATE SET
            version = excluded.version,
            title = excluded.title,
            status = excluded.status,
            goal = excluded.goal,
            payload_json = excluded.payload_json,
            updated_at = excluded.updated_at
        `)
        .run(
          plan.plan_id,
          plan.user_id,
          plan.version,
          plan.title,
          plan.status,
          plan.goal,
          JSON.stringify(plan.payload),
          plan.created_at,
          plan.updated_at,
        );
    });
    tx();
  }

  getActiveNutritionPlan(userId: string): NutritionPlanRecord | null {
    const row = this.db
      .prepare(
        `SELECT * FROM nutrition_plans WHERE user_id = ? AND status = 'active' ORDER BY version DESC, updated_at DESC LIMIT 1`,
      )
      .get(userId) as Record<string, unknown> | undefined;
    return row ? this.mapNutritionPlan(row) : null;
  }

  listNutritionPlans(userId: string): NutritionPlanRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM nutrition_plans WHERE user_id = ? ORDER BY version DESC, created_at DESC`)
      .all(userId) as Record<string, unknown>[];
    return rows.map((r) => this.mapNutritionPlan(r));
  }

  saveWorkoutSession(session: WorkoutSessionRecord): void {
    const tx = this.db.transaction(() => {
      this.db
        .prepare(`
          INSERT INTO workout_sessions (
            session_id, user_id, plan_id, day_index, day_label, session_date,
            duration_min, overall_rpe, total_tonnage_kg, pain_reported, notes, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(session_id) DO UPDATE SET
            plan_id = excluded.plan_id,
            day_index = excluded.day_index,
            day_label = excluded.day_label,
            session_date = excluded.session_date,
            duration_min = excluded.duration_min,
            overall_rpe = excluded.overall_rpe,
            total_tonnage_kg = excluded.total_tonnage_kg,
            pain_reported = excluded.pain_reported,
            notes = excluded.notes
        `)
        .run(
          session.session_id,
          session.user_id,
          session.plan_id,
          session.day_index,
          session.day_label,
          session.session_date,
          session.duration_min,
          session.overall_rpe,
          session.total_tonnage_kg,
          session.pain_reported ? 1 : 0,
          session.notes,
          session.created_at,
        );

      this.db.prepare(`DELETE FROM workout_sets WHERE session_id = ?`).run(session.session_id);
      const insertSet = this.db.prepare(`
        INSERT INTO workout_sets (
          set_id, session_id, exercise_key, exercise_name, set_number,
          weight_kg, reps, rpe, is_warmup, pain_flag, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const s of session.sets) {
        insertSet.run(
          s.set_id,
          session.session_id,
          s.exercise_key,
          s.exercise_name,
          s.set_number,
          s.weight_kg,
          s.reps,
          s.rpe,
          s.is_warmup ? 1 : 0,
          s.pain_flag ? 1 : 0,
          s.notes,
        );
      }
    });
    tx();
  }

  getWorkoutSession(sessionId: string): WorkoutSessionRecord | null {
    const row = this.db
      .prepare(`SELECT * FROM workout_sessions WHERE session_id = ?`)
      .get(sessionId) as Record<string, unknown> | undefined;
    if (!row) return null;
    const sets = this.getSetsForSession(sessionId);
    return this.mapWorkoutSession(row, sets);
  }

  deleteWorkoutSession(userId: string, sessionId: string): boolean {
    const res = this.db
      .prepare(`DELETE FROM workout_sessions WHERE session_id = ? AND user_id = ?`)
      .run(sessionId, userId);
    return Number(res.changes ?? 0) > 0;
  }

  listWorkoutSessions(
    userId: string,
    options?: { sinceDate?: string; limit?: number },
  ): WorkoutSessionRecord[] {
    const limit = options?.limit ?? 50;
    const rows = options?.sinceDate
      ? (this.db
          .prepare(
            `SELECT * FROM workout_sessions WHERE user_id = ? AND session_date >= ? ORDER BY session_date DESC, created_at DESC LIMIT ?`,
          )
          .all(userId, options.sinceDate, limit) as Record<string, unknown>[])
      : (this.db
          .prepare(
            `SELECT * FROM workout_sessions WHERE user_id = ? ORDER BY session_date DESC, created_at DESC LIMIT ?`,
          )
          .all(userId, limit) as Record<string, unknown>[]);

    return rows.map((r) => this.mapWorkoutSession(r, this.getSetsForSession(String(r.session_id))));
  }

  upsertBodyMetric(metric: BodyMetricRecord): void {
    this.db
      .prepare(`
        INSERT INTO body_metrics (
          metric_id, user_id, measured_date, weight_kg, body_fat_pct,
          waist_cm, chest_cm, arm_cm, thigh_cm, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id, measured_date) DO UPDATE SET
          weight_kg = excluded.weight_kg,
          body_fat_pct = excluded.body_fat_pct,
          waist_cm = excluded.waist_cm,
          chest_cm = excluded.chest_cm,
          arm_cm = excluded.arm_cm,
          thigh_cm = excluded.thigh_cm,
          notes = excluded.notes
      `)
      .run(
        metric.metric_id,
        metric.user_id,
        metric.measured_date,
        metric.weight_kg,
        metric.body_fat_pct,
        metric.waist_cm,
        metric.chest_cm,
        metric.arm_cm,
        metric.thigh_cm,
        metric.notes,
        metric.created_at,
      );
  }

  listBodyMetrics(userId: string, limit = 30): BodyMetricRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM body_metrics WHERE user_id = ? ORDER BY measured_date DESC LIMIT ?`)
      .all(userId, limit) as Record<string, unknown>[];
    return rows.map((r) => ({
      metric_id: String(r.metric_id),
      user_id: String(r.user_id),
      measured_date: String(r.measured_date),
      weight_kg: r.weight_kg != null ? Number(r.weight_kg) : null,
      body_fat_pct: r.body_fat_pct != null ? Number(r.body_fat_pct) : null,
      waist_cm: r.waist_cm != null ? Number(r.waist_cm) : null,
      chest_cm: r.chest_cm != null ? Number(r.chest_cm) : null,
      arm_cm: r.arm_cm != null ? Number(r.arm_cm) : null,
      thigh_cm: r.thigh_cm != null ? Number(r.thigh_cm) : null,
      notes: String(r.notes ?? ''),
      created_at: String(r.created_at),
    }));
  }

  saveReviewReport(report: ReviewReportRecord): void {
    this.db
      .prepare(`
        INSERT INTO review_reports (
          report_id, user_id, period_type, start_date, end_date, payload_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(report_id) DO UPDATE SET
          payload_json = excluded.payload_json
      `)
      .run(
        report.report_id,
        report.user_id,
        report.period_type,
        report.start_date,
        report.end_date,
        JSON.stringify(report.payload),
        report.created_at,
      );
  }

  listReviewReports(userId: string, limit = 20): ReviewReportRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM review_reports WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`)
      .all(userId, limit) as Record<string, unknown>[];
    return rows.map((r) => ({
      report_id: String(r.report_id),
      user_id: String(r.user_id),
      period_type: String(r.period_type) as '10_day' | '4_week',
      start_date: String(r.start_date),
      end_date: String(r.end_date),
      payload: parseJson<ReviewReportPayload>(
        String(r.payload_json ?? '{}'),
        {} as ReviewReportPayload,
      ),
      created_at: String(r.created_at),
    }));
  }

  private getSetsForSession(sessionId: string): WorkoutSetRecord[] {
    const rows = this.db
      .prepare(`SELECT * FROM workout_sets WHERE session_id = ? ORDER BY rowid ASC`)
      .all(sessionId) as Record<string, unknown>[];
    return rows.map((r) => ({
      set_id: String(r.set_id),
      session_id: String(r.session_id),
      exercise_key: String(r.exercise_key),
      exercise_name: String(r.exercise_name),
      set_number: Number(r.set_number),
      weight_kg: Number(r.weight_kg),
      reps: Number(r.reps),
      rpe: r.rpe != null ? Number(r.rpe) : null,
      is_warmup: Boolean(r.is_warmup),
      pain_flag: Boolean(r.pain_flag),
      notes: String(r.notes ?? ''),
    }));
  }

  private mapTrainingPlan(r: Record<string, unknown>): TrainingPlanRecord {
    return {
      plan_id: String(r.plan_id),
      user_id: String(r.user_id),
      version: Number(r.version),
      title: String(r.title),
      status: r.status === 'archived' ? 'archived' : 'active',
      goal: String(r.goal),
      split_type: String(r.split_type),
      payload: parseJson<TrainingPlanPayload>(
        String(r.payload_json ?? '{}'),
        {} as TrainingPlanPayload,
      ),
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    };
  }

  private mapNutritionPlan(r: Record<string, unknown>): NutritionPlanRecord {
    return {
      plan_id: String(r.plan_id),
      user_id: String(r.user_id),
      version: Number(r.version),
      title: String(r.title),
      status: r.status === 'archived' ? 'archived' : 'active',
      goal: String(r.goal),
      payload: parseJson<NutritionPlanPayload>(
        String(r.payload_json ?? '{}'),
        {} as NutritionPlanPayload,
      ),
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
    };
  }

  private mapWorkoutSession(
    r: Record<string, unknown>,
    sets: WorkoutSetRecord[],
  ): WorkoutSessionRecord {
    return {
      session_id: String(r.session_id),
      user_id: String(r.user_id),
      plan_id: r.plan_id ? String(r.plan_id) : null,
      day_index: r.day_index != null ? Number(r.day_index) : null,
      day_label: String(r.day_label),
      session_date: String(r.session_date),
      duration_min: r.duration_min != null ? Number(r.duration_min) : null,
      overall_rpe: r.overall_rpe != null ? Number(r.overall_rpe) : null,
      total_tonnage_kg: Number(r.total_tonnage_kg ?? 0),
      pain_reported: Boolean(r.pain_reported),
      notes: String(r.notes ?? ''),
      created_at: String(r.created_at),
      sets,
    };
  }
}
