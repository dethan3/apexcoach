import type {
  BodyMetricRecord,
  DailyLogRecord,
  NutritionPlanRecord,
  ReviewReportRecord,
  TrainingPlanRecord,
  UserProfileRecord,
  WorkoutSessionRecord,
} from '@apexcoach/shared';
import type { CardioSchedule, FatLossChallenge } from './fatLossChallenge';

const DB_NAME = 'apexcoach_local_v1';
const DB_VERSION = 2;
export const LOCAL_USER_META_KEY = 'local_account';

export const BACKUP_KEYS = {
  profiles: 'user_id',
  training_plans: 'plan_id',
  nutrition_plans: 'plan_id',
  workout_sessions: 'session_id',
  daily_logs: 'log_id',
  body_metrics: 'metric_id',
  review_reports: 'report_id',
  meta: 'key',
} as const;

export type StoreName = keyof typeof BACKUP_KEYS;
const BACKUP_STORES = Object.keys(BACKUP_KEYS) as StoreName[];
const RECOVERY_STORE = 'restore_points';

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
    req.onupgradeneeded = (event) => {
      const db = req.result;
      if (event.oldVersion === 0) {
        for (const store of BACKUP_STORES) db.createObjectStore(store, { keyPath: BACKUP_KEYS[store] });
      }
      if (event.oldVersion < 2) {
        const tx = req.transaction!;
        const dailyLogs = tx.objectStore('daily_logs');
        if (!dailyLogs.indexNames.contains('by_user_date')) {
          dailyLogs.createIndex('by_user_date', ['user_id', 'log_date']);
        }
        const workoutSessions = tx.objectStore('workout_sessions');
        if (!workoutSessions.indexNames.contains('by_user_date')) {
          workoutSessions.createIndex('by_user_date', ['user_id', 'session_date', 'created_at']);
        }
        if (!db.objectStoreNames.contains(RECOVERY_STORE)) {
          db.createObjectStore(RECOVERY_STORE);
        }
      }
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => {
        req.result.close();
        dbPromise = null;
      };
      resolve(req.result);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('无法打开本地数据库'));
    };
  });
  return dbPromise;
}

export async function idbRecent<T>(store: 'daily_logs' | 'workout_sessions', userId: string, count: number): Promise<T[]> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store);
    const range = IDBKeyRange.bound([userId], [userId, []]);
    const request = tx.objectStore(store).index('by_user_date').openCursor(range, 'prev');
    const records: T[] = [];
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      records.push(cursor.value as T);
      if (records.length < count) cursor.continue();
    };
    tx.oncomplete = () => resolve(records);
    tx.onabort = () => reject(tx.error);
  });
}

export async function countWorkoutSessions(userId: string): Promise<number> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const range = IDBKeyRange.bound([userId], [userId, []]);
    const request = db.transaction('workout_sessions').objectStore('workout_sessions').index('by_user_date').count(range);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function idbDateRange<T>(store: 'daily_logs' | 'workout_sessions', userId: string, from: string, to: string): Promise<T[]> {
  if (to < from) return [];
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const range = IDBKeyRange.bound([userId, from], [userId, to, []]);
    const request = db.transaction(store).objectStore(store).index('by_user_date').getAll(range);
    request.onsuccess = () => resolve(request.result as T[]);
    request.onerror = () => reject(request.error);
  });
}

function suspendedRegularPlans(records: TrainingPlanRecord[], challenge: FatLossChallenge, challengeCard: string) {
  const regular = records.filter((row) => row.payload.source_card_id !== challengeCard);
  const suspendedIds = challenge.suspendedPlanIds;
  if (suspendedIds) {
    return regular.filter((row) => suspendedIds.includes(row.plan_id));
  }
  if (challenge.previousPlanId !== undefined) {
    return regular.filter((row) => row.plan_id === challenge.previousPlanId);
  }
  const challengePlan = records.find((row) => row.plan_id === challenge.planId);
  if (!challengePlan) return [];
  return regular.sort((a, b) => b.version - a.version || b.created_at.localeCompare(a.created_at))
    .filter((row) => row.version < challengePlan.version).slice(0, 1);
}

export async function commitFatLossChallenge(
  key: string,
  enrollment: FatLossChallenge,
  schedule: CardioSchedule,
  profile: UserProfileRecord | null,
  challengeCard: string,
  intent: 'join' | 'edit' | 'migrate',
): Promise<FatLossChallenge> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    let reason: Error | undefined;
    const tx = db.transaction(['meta', 'profiles', 'training_plans'], 'readwrite');
    const meta = tx.objectStore('meta');
    const plans = tx.objectStore('training_plans');
    let result: FatLossChallenge;
    const request = meta.get(key);
    request.onsuccess = () => {
      const current = request.result?.value as FatLossChallenge | undefined;
      if (intent === 'migrate' && current?.mode === 'cardio') {
        result = current;
        return;
      }
      const active = current && !current.withdrawnOn;
      if ((intent === 'join' && active) || (intent === 'edit' && !active) || (intent === 'migrate' && !current)) {
        reason = new Error('挑战状态已更新，请重新打开专题');
        tx.abort();
        return;
      }
      if (profile) {
        tx.objectStore('profiles').add(profile);
        const account = meta.get(LOCAL_USER_META_KEY);
        account.onsuccess = () => {
          if (account.result) meta.put({
            key: LOCAL_USER_META_KEY,
            value: { ...account.result.value, display_name: profile.display_name },
          });
        };
      }
      const save = () => {
        result = {
          userId: enrollment.userId,
          mode: 'cardio',
          startDate: current?.startDate ?? enrollment.startDate,
          planId: null,
          cardio: current?.cardio ?? {},
          cardioSchedule: schedule,
          withdrawnOn: intent === 'migrate' ? current?.withdrawnOn ?? null : null,
        };
        meta.put({ key, value: result });
      };
      if (current && current.mode !== 'cardio') {
        const plansRequest = plans.getAll();
        plansRequest.onsuccess = () => {
          const own = (plansRequest.result as TrainingPlanRecord[]).filter((row) => row.user_id === current.userId);
          for (const row of own) {
            if (row.status === 'active' && row.payload.source_card_id === challengeCard) {
              plans.put({ ...row, status: 'archived' });
            }
          }
          if (active && current.mode === 'challenge') {
            for (const row of suspendedRegularPlans(own, current, challengeCard)) {
              plans.put({ ...row, status: 'active' });
            }
          }
          save();
        };
      } else {
        save();
      }
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(reason ?? tx.error ?? new Error('挑战保存失败，请重试'));
  });
}

export async function exitFatLossChallenge(key: string, date: string): Promise<FatLossChallenge> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('meta', 'readwrite');
    const meta = tx.objectStore('meta');
    let result: FatLossChallenge;
    const enrollment = meta.get(key);
    enrollment.onsuccess = () => {
      const current = enrollment.result?.value as FatLossChallenge | undefined;
      if (current?.mode !== 'cardio') {
        tx.abort();
        return;
      }
      result = { ...current, withdrawnOn: current.withdrawnOn ?? date };
      meta.put({ key, value: result });
    };
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error ?? new Error('退出失败，请重试'));
  });
}

export async function setSavedTrainingPlanScheduled(userId: string, planId: string, challengeCard: string, scheduled: boolean): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('training_plans', 'readwrite');
    const store = tx.objectStore('training_plans');
    const request = store.getAll();
    request.onsuccess = () => {
      const own = (request.result as TrainingPlanRecord[]).filter((row) => row.user_id === userId);
      const selected = own.find((row) => row.plan_id === planId && row.payload.source_card_id !== challengeCard);
      if (!selected) {
        tx.abort();
        return;
      }
      store.put({ ...selected, status: scheduled ? 'active' : 'archived' });
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('无法启用这份训练计划'));
  });
}

export async function saveActiveTrainingPlan(plan: TrainingPlanRecord, requireCurrent = false): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('training_plans', 'readwrite');
    const store = tx.objectStore('training_plans');
    const request = store.getAll();
    request.onsuccess = () => {
      const own = (request.result as TrainingPlanRecord[]).filter((row) => row.user_id === plan.user_id);
      if (requireCurrent && !own.some((row) => row.plan_id === plan.plan_id && row.status === 'active')) {
        tx.abort();
        return;
      }
      store.put({ ...plan, status: 'active' });
    };
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('当前训练计划已更换，请重新打开训练页'));
  });
}

export async function commitProfileAndPlans(input: {
  profile?: Omit<UserProfileRecord, 'created_at' | 'updated_at'>;
  trainingPlan: TrainingPlanRecord;
  nutritionPlan?: NutritionPlanRecord | null;
}): Promise<{
  profile: UserProfileRecord | null;
  training_plan: TrainingPlanRecord;
  nutrition_plan: NutritionPlanRecord | null;
}> {
  const db = await openDb();
  const now = new Date().toISOString();
  const tp: TrainingPlanRecord = {
    ...input.trainingPlan,
    status: 'active',
    updated_at: now,
  };
  const np: NutritionPlanRecord | null = input.nutritionPlan
    ? {
        ...input.nutritionPlan,
        status: 'active',
        updated_at: now,
      }
    : null;

  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      ['profiles', 'training_plans', 'nutrition_plans', 'meta'],
      'readwrite',
    );
    const profiles = tx.objectStore('profiles');
    const trainingStore = tx.objectStore('training_plans');
    const nutritionStore = tx.objectStore('nutrition_plans');
    const meta = tx.objectStore('meta');
    let savedProfile: UserProfileRecord | null = null;
    let reason: Error | null = null;

    if (input.profile) {
      const payload = input.profile;
      const existingReq = profiles.get(payload.user_id);
      existingReq.onsuccess = () => {
        try {
          const existing = existingReq.result as UserProfileRecord | undefined;
          savedProfile = {
            ...payload,
            display_name: existing?.display_name ?? payload.display_name,
            created_at: existing?.created_at ?? now,
            updated_at: now,
          };
          profiles.put(savedProfile);
          if (!existing && savedProfile.display_name) {
            const accountReq = meta.get(LOCAL_USER_META_KEY);
            accountReq.onsuccess = () => {
              if (accountReq.result) {
                meta.put({
                  key: LOCAL_USER_META_KEY,
                  value: { ...accountReq.result.value, display_name: savedProfile!.display_name },
                });
              }
            };
          }
        } catch (err) {
          reason = err instanceof Error ? err : new Error(String(err));
          tx.abort();
        }
      };
    }

    try {
      trainingStore.put(tp);
    } catch (err) {
      reason = err instanceof Error ? err : new Error(String(err));
      tx.abort();
    }

    if (np) {
      const allNutritionReq = nutritionStore.getAll();
      allNutritionReq.onsuccess = () => {
        try {
          const rows = allNutritionReq.result as NutritionPlanRecord[];
          for (const row of rows) {
            if (row.user_id === np.user_id && row.plan_id !== np.plan_id && row.status === 'active') {
              nutritionStore.put({ ...row, status: 'archived' as const });
            }
          }
          nutritionStore.put(np);
        } catch (err) {
          reason = err instanceof Error ? err : new Error(String(err));
          tx.abort();
        }
      };
    }

    tx.oncomplete = () =>
      resolve({
        profile: savedProfile,
        training_plan: tp,
        nutrition_plan: np,
      });
    tx.onabort = () => reject(reason ?? tx.error ?? new Error('保存档案与训练计划失败，请重试'));
  });
}

export async function saveChallengeCardio(key: string, date: string, minutes: number): Promise<FatLossChallenge> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('meta', 'readwrite');
    const store = tx.objectStore('meta');
    const request = store.get(key);
    let enrollment: FatLossChallenge;
    request.onsuccess = () => {
      if (!request.result) {
        tx.abort();
        return;
      }
      const current = request.result.value as FatLossChallenge;
      if (current.withdrawnOn) {
        tx.abort();
        return;
      }
      enrollment = { ...current, cardio: { ...current.cardio, [date]: minutes } };
      store.put({ key, value: enrollment });
    };
    tx.oncomplete = () => resolve(enrollment);
    tx.onabort = () => reject(tx.error ?? new Error('未能保存有氧记录'));
  });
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

export async function saveLocalIdentity<T extends { user_id: string; display_name: string }>(
  accountKey: string,
  fallback: T,
  update: (account: T) => T,
): Promise<T> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['meta', 'profiles'], 'readwrite');
    const meta = tx.objectStore('meta');
    const profiles = tx.objectStore('profiles');
    const accountRequest = meta.get(accountKey);
    let updated: T;
    accountRequest.onsuccess = () => {
      const account = (accountRequest.result as { value: T } | undefined)?.value ?? fallback;
      updated = update(account);
      meta.put({ key: accountKey, value: updated });
      const profileRequest = profiles.get(updated.user_id);
      profileRequest.onsuccess = () => {
        const profile = profileRequest.result as UserProfileRecord | undefined;
        if (profile && profile.display_name !== updated.display_name) {
          profiles.put({ ...profile, display_name: updated.display_name, updated_at: new Date().toISOString() });
        }
      };
    };
    tx.oncomplete = () => resolve(updated);
    tx.onabort = () => reject(tx.error ?? new Error('个人资料保存失败'));
  });
}

export async function upsertDailyLog(
  userId: string,
  date: string,
  update: (existing: DailyLogRecord | undefined) => DailyLogRecord,
): Promise<DailyLogRecord> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('daily_logs', 'readwrite');
    const store = tx.objectStore('daily_logs');
    const request = store.index('by_user_date').get([userId, date]);
    let log: DailyLogRecord;
    request.onsuccess = () => {
      log = update(request.result as DailyLogRecord | undefined);
      store.put(log);
    };
    tx.oncomplete = () => resolve(log);
    tx.onabort = () => reject(tx.error ?? new Error('晨起记录保存失败'));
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


function readSnapshot(tx: IDBTransaction, ready: (snapshot: LocalBackupPayload) => void) {
  const data = {} as LocalBackupPayload['data'];
  let remaining = BACKUP_STORES.length;
  for (const store of BACKUP_STORES) {
    const request = tx.objectStore(store).getAll();
    request.onsuccess = () => {
      Object.assign(data, { [store]: request.result });
      if (--remaining === 0) ready({
        schema_version: 1,
        exported_at: new Date().toISOString(),
        app: 'ApexCoach',
        data,
      });
    };
  }
}

export async function exportLocalBackup(): Promise<LocalBackupPayload> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(BACKUP_STORES);
    let snapshot: LocalBackupPayload;
    readSnapshot(tx, (result) => { snapshot = result; });
    tx.oncomplete = () => resolve(snapshot);
    tx.onabort = () => reject(tx.error ?? new Error('备份读取失败'));
  });
}

export async function getLocalRestorePoint(): Promise<LocalBackupPayload | undefined> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(RECOVERY_STORE);
    const request = tx.objectStore(RECOVERY_STORE).get('previous');
    tx.oncomplete = () => resolve(request.result as LocalBackupPayload | undefined);
    tx.onabort = () => reject(tx.error ?? new Error('无法读取恢复前副本'));
  });
}

export async function hasLocalRestorePoint(): Promise<boolean> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(RECOVERY_STORE).objectStore(RECOVERY_STORE).count('previous');
    request.onsuccess = () => resolve(request.result > 0);
    request.onerror = () => reject(request.error);
  });
}

export async function replaceLocalData(payload: LocalBackupPayload): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([...BACKUP_STORES, RECOVERY_STORE], 'readwrite');
    readSnapshot(tx, (current) => {
      tx.objectStore(RECOVERY_STORE).put(current, 'previous');
      for (const name of BACKUP_STORES) {
        const store = tx.objectStore(name);
        store.clear();
        for (const item of payload.data[name]) store.add(item);
      }
    });
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(new Error('恢复失败，当前数据已保留'));
  });
}
