import type {
  BodyMetricRecord,
  DailyLogRecord,
  NutritionPlanRecord,
  ReviewReportRecord,
  TrainingPlanRecord,
  UserProfileRecord,
  WorkoutSessionRecord,
} from '@apexcoach/shared';

const DB_NAME = 'apexcoach_local_v1';
const DB_VERSION = 1;

export type StoreName =
  | 'profiles'
  | 'training_plans'
  | 'nutrition_plans'
  | 'workout_sessions'
  | 'daily_logs'
  | 'body_metrics'
  | 'review_reports'
  | 'meta';

export interface LocalBackupPayload {
  schema_version: 1;
  exported_at: string;
  app: 'ApexCoach';
  data: {
    profiles: UserProfileRecord[];
    training_plans: TrainingPlanRecord[];
    nutrition_plans: NutritionPlanRecord[];
    workout_sessions: WorkoutSessionRecord[];
    daily_logs: DailyLogRecord[];
    body_metrics: BodyMetricRecord[];
    review_reports: ReviewReportRecord[];
    meta: Array<{ key: string; value: unknown }>;
  };
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('profiles')) {
        db.createObjectStore('profiles', { keyPath: 'user_id' });
      }
      if (!db.objectStoreNames.contains('training_plans')) {
        db.createObjectStore('training_plans', { keyPath: 'plan_id' });
      }
      if (!db.objectStoreNames.contains('nutrition_plans')) {
        db.createObjectStore('nutrition_plans', { keyPath: 'plan_id' });
      }
      if (!db.objectStoreNames.contains('workout_sessions')) {
        db.createObjectStore('workout_sessions', { keyPath: 'session_id' });
      }
      if (!db.objectStoreNames.contains('daily_logs')) {
        db.createObjectStore('daily_logs', { keyPath: 'log_id' });
      }
      if (!db.objectStoreNames.contains('body_metrics')) {
        db.createObjectStore('body_metrics', { keyPath: 'metric_id' });
      }
      if (!db.objectStoreNames.contains('review_reports')) {
        db.createObjectStore('review_reports', { keyPath: 'report_id' });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('无法打开本地数据库'));
  });
  return dbPromise;
}

export async function idbGetAll<T>(storeName: StoreName): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve((req.result as T[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet<T>(storeName: StoreName, key: IDBValidKey): Promise<T | null> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function idbPut<T>(storeName: StoreName, value: T): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).put(value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbDelete(storeName: StoreName, key: IDBValidKey): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbClear(storeName: StoreName): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    tx.objectStore(storeName).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function exportLocalBackup(): Promise<LocalBackupPayload> {
  const [
    profiles,
    training_plans,
    nutrition_plans,
    workout_sessions,
    daily_logs,
    body_metrics,
    review_reports,
    meta,
  ] = await Promise.all([
    idbGetAll<UserProfileRecord>('profiles'),
    idbGetAll<TrainingPlanRecord>('training_plans'),
    idbGetAll<NutritionPlanRecord>('nutrition_plans'),
    idbGetAll<WorkoutSessionRecord>('workout_sessions'),
    idbGetAll<DailyLogRecord>('daily_logs'),
    idbGetAll<BodyMetricRecord>('body_metrics'),
    idbGetAll<ReviewReportRecord>('review_reports'),
    idbGetAll<{ key: string; value: unknown }>('meta'),
  ]);
  return {
    schema_version: 1,
    exported_at: new Date().toISOString(),
    app: 'ApexCoach',
    data: {
      profiles,
      training_plans,
      nutrition_plans,
      workout_sessions,
      daily_logs,
      body_metrics,
      review_reports,
      meta,
    },
  };
}

export async function importLocalBackup(payload: LocalBackupPayload): Promise<{
  sessions: number;
  plans: number;
  logs: number;
}> {
  if (!payload || payload.app !== 'ApexCoach' || !payload.data) {
    throw new Error('备份文件格式不正确，请选择 ApexCoach 导出的 JSON 文件');
  }
  const stores: StoreName[] = [
    'profiles',
    'training_plans',
    'nutrition_plans',
    'workout_sessions',
    'daily_logs',
    'body_metrics',
    'review_reports',
    'meta',
  ];
  for (const s of stores) {
    await idbClear(s);
    const items = payload.data[s] ?? [];
    for (const item of items) {
      await idbPut(s, item);
    }
  }
  return {
    sessions: payload.data.workout_sessions?.length ?? 0,
    plans: payload.data.training_plans?.length ?? 0,
    logs: payload.data.daily_logs?.length ?? 0,
  };
}
