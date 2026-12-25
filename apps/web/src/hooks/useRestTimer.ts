import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { showToast } from '../components/Toast';

export const REST_PRESETS = [30, 60, 90, 120, 180] as const;
export const REST_MIN_SECONDS = 15;
export const REST_MAX_SECONDS = 600;

const ACTIVE_TIMER_KEY = 'apexcoach_rest_timer_active_v1';

export function parseRestPreset(raw: string | null): number | null {
  const seconds = Number(raw);
  return Number.isInteger(seconds) && seconds >= REST_MIN_SECONDS && seconds <= REST_MAX_SECONDS
    ? seconds
    : null;
}

// ===== Shared Audio & Wake Lock =====

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  return sharedAudioCtx;
}

function unlockAudioContext() {
  try {
    const ctx = getAudioContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume();
    }
  } catch {
    // ignore audio unlock errors
  }
}

function playRestCompleteCue() {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([70, 50, 110]);
    }
  } catch {
    // ignore vibration errors
  }

  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      void ctx.resume();
    }
    const now = ctx.currentTime;
    const notes = [880, 1174.66];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      const start = now + i * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.11, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.3);
    });
  } catch {
    // ignore audio synthesis errors
  }
}

interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
}

// ===== Global Persistent Rest Timer Store =====

interface PersistedRestTimer {
  userId: string;
  endAt: number;
  total: number;
  contextLabel?: string;
}

interface RestTimerSnapshot {
  userId: string | null;
  endAt: number | null;
  total: number;
  seconds: number;
  contextLabel?: string;
}

const EMPTY_SNAPSHOT: RestTimerSnapshot = {
  userId: null,
  endAt: null,
  total: 90,
  seconds: 0,
  contextLabel: undefined,
};

function loadInitialSnapshot(): RestTimerSnapshot {
  if (typeof window === 'undefined') return EMPTY_SNAPSHOT;
  try {
    const raw = localStorage.getItem(ACTIVE_TIMER_KEY);
    if (!raw) return EMPTY_SNAPSHOT;
    const parsed = JSON.parse(raw) as Partial<PersistedRestTimer>;
    if (
      typeof parsed.userId !== 'string' ||
      typeof parsed.endAt !== 'number' ||
      typeof parsed.total !== 'number'
    ) {
      return EMPTY_SNAPSHOT;
    }
    const remaining = Math.max(0, Math.ceil((parsed.endAt - Date.now()) / 1000));
    if (remaining <= 0) {
      localStorage.removeItem(ACTIVE_TIMER_KEY);
      return EMPTY_SNAPSHOT;
    }
    return {
      userId: parsed.userId,
      endAt: parsed.endAt,
      total: Math.max(parsed.total, remaining),
      seconds: remaining,
      contextLabel: typeof parsed.contextLabel === 'string' ? parsed.contextLabel : undefined,
    };
  } catch {
    return EMPTY_SNAPSHOT;
  }
}

let snapshot: RestTimerSnapshot = loadInitialSnapshot();
const listeners = new Set<() => void>();
let tickInterval: number | null = null;
let wakeLockSentinel: WakeLockSentinelLike | null = null;
let visibilityBound = false;

function persistSnapshot(next: RestTimerSnapshot) {
  try {
    if (next.endAt && next.userId) {
      const payload: PersistedRestTimer = {
        userId: next.userId,
        endAt: next.endAt,
        total: next.total,
        contextLabel: next.contextLabel,
      };
      localStorage.setItem(ACTIVE_TIMER_KEY, JSON.stringify(payload));
    } else {
      localStorage.removeItem(ACTIVE_TIMER_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function releaseWakeLock() {
  const lock = wakeLockSentinel;
  wakeLockSentinel = null;
  if (lock && !lock.released) {
    void lock.release().catch(() => {});
  }
}

function acquireWakeLock() {
  if (typeof navigator === 'undefined') return;
  const wl = (navigator as Navigator & {
    wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
  }).wakeLock;
  if (!wl || wakeLockSentinel) return;
  void wl
    .request('screen')
    .then((sentinel) => {
      wakeLockSentinel = sentinel;
    })
    .catch(() => {});
}

function emit() {
  for (const listener of listeners) listener();
}

function stopLoop() {
  if (tickInterval !== null) {
    window.clearInterval(tickInterval);
    tickInterval = null;
  }
  releaseWakeLock();
}

function syncTick(playCueOnComplete = true) {
  if (!snapshot.endAt) {
    stopLoop();
    return;
  }
  const remaining = Math.max(0, Math.ceil((snapshot.endAt - Date.now()) / 1000));
  if (remaining <= 0) {
    snapshot = EMPTY_SNAPSHOT;
    persistSnapshot(snapshot);
    stopLoop();
    emit();
    if (playCueOnComplete) playRestCompleteCue();
    return;
  }
  if (remaining !== snapshot.seconds) {
    snapshot = { ...snapshot, seconds: remaining };
    emit();
  }
}

function ensureLoopRunning() {
  if (typeof window === 'undefined' || !snapshot.endAt) return;
  if (tickInterval === null) {
    tickInterval = window.setInterval(() => syncTick(true), 250);
  }
  if (!visibilityBound) {
    visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && snapshot.endAt) {
        syncTick(true);
        acquireWakeLock();
      }
    });
  }
}

if (snapshot.endAt) {
  ensureLoopRunning();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (snapshot.endAt) ensureLoopRunning();
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return snapshot;
}

export function startGlobalRestTimer(
  userId: string,
  seconds: number,
  contextLabel?: string,
) {
  if (seconds <= 0) {
    snapshot = EMPTY_SNAPSHOT;
    persistSnapshot(snapshot);
    stopLoop();
    emit();
    return;
  }
  unlockAudioContext();
  snapshot = {
    userId,
    endAt: Date.now() + seconds * 1000,
    total: seconds,
    seconds,
    contextLabel,
  };
  persistSnapshot(snapshot);
  acquireWakeLock();
  ensureLoopRunning();
  emit();
}

export function adjustGlobalRestTimer(deltaSec: number) {
  if (!snapshot.endAt || !snapshot.userId) return;
  const now = Date.now();
  const nextEnd = snapshot.endAt + deltaSec * 1000;
  if (nextEnd <= now) {
    skipGlobalRestTimer();
    return;
  }
  const remaining = Math.ceil((nextEnd - now) / 1000);
  snapshot = {
    ...snapshot,
    endAt: nextEnd,
    seconds: remaining,
    total: Math.max(snapshot.total, remaining),
  };
  persistSnapshot(snapshot);
  emit();
}

export function skipGlobalRestTimer() {
  snapshot = EMPTY_SNAPSHOT;
  persistSnapshot(snapshot);
  stopLoop();
  emit();
}

// ===== React Hook =====

export function useRestTimer(userId: string | null | undefined) {
  const state = useSyncExternalStore(subscribe, getSnapshot, () => EMPTY_SNAPSHOT);
  const restPresetKey = userId ? `apexcoach_rest_preset_${userId}` : null;

  const [restPreset, setRestPreset] = useState<number | null>(() => {
    if (!restPresetKey) return null;
    try {
      return parseRestPreset(localStorage.getItem(restPresetKey));
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!restPresetKey) {
      setRestPreset(null);
      return;
    }
    try {
      setRestPreset(parseRestPreset(localStorage.getItem(restPresetKey)));
    } catch {
      setRestPreset(null);
    }
  }, [restPresetKey]);

  const activeForUser = Boolean(userId && state.userId === userId && state.seconds > 0);

  const start = useCallback(
    (seconds: number, contextLabel?: string) => {
      if (!userId) return;
      startGlobalRestTimer(userId, seconds, contextLabel);
    },
    [userId],
  );

  const adjust = useCallback((deltaSec: number) => {
    adjustGlobalRestTimer(deltaSec);
  }, []);

  const skip = useCallback(() => {
    skipGlobalRestTimer();
  }, []);

  const savePreset = useCallback(
    (seconds: number | null) => {
      setRestPreset(seconds);
      if (!restPresetKey) return;
      try {
        if (seconds === null) localStorage.removeItem(restPresetKey);
        else localStorage.setItem(restPresetKey, String(seconds));
      } catch {
        showToast('休息时长已应用，本机保存失败', 'info');
      }
    },
    [restPresetKey],
  );

  return {
    restPreset,
    restSeconds: activeForUser ? state.seconds : 0,
    restTotal: activeForUser ? state.total : 90,
    restEndAt: activeForUser ? state.endAt : null,
    contextLabel: activeForUser ? state.contextLabel : undefined,
    isResting: activeForUser,
    start,
    adjust,
    skip,
    savePreset,
  };
}
