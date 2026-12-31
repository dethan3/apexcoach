import type { FormEvent } from 'react';
import { openFloatingVideo } from '../FloatingVideoPlayer';
import { BottomSheet } from '../BottomSheet';
import {
  CARDIO_ACTIVITIES,
  CHALLENGE_DAYS,
  CHALLENGE_VIDEO,
  type CardioSchedule,
} from '../../local/fatLossChallenge';

export const WEEKDAY_CHARS = ['一', '二', '三', '四', '五', '六', '日'];
export const ACTIVITIES = Object.entries(CARDIO_ACTIVITIES) as [CardioSchedule['activity'], string][];
export const DURATION_PRESETS = [20, 30, 40] as const;

export function openChallengeVideo() {
  openFloatingVideo({
    demo: {
      video_id: 'BV1HCU2zgE6t',
      platform: 'bilibili',
      creator_name: '谭成义',
      video_title: '紧急减脂完整方案（年前减脂大作战）',
      url: CHALLENGE_VIDEO,
      jump_url: CHALLENGE_VIDEO,
      publish_date: '2026-12-23',
      start_ts: '00:00',
      end_ts: '00:00',
      citation_tag: '[2026-12-23 00:00]',
      timestamp_hint: '站内播放',
    },
    exerciseName: '年前减脂大作战 · 专题原视频',
    cues: [
      '力量训练照常执行，同一天先练力量再做有氧',
      '原方案每周 6 次中低强度有氧，每次 30–40 分钟，首选爬楼',
      '每 10 天对照体重与有氧打卡做一次阶段复盘',
    ],
  });
}

export function cleanPlanName(raw: string): string {
  return raw
    .replace(/^.+?\s+的\s+/, '')
    .replace(/\s*\(v\d+\)\s*$/i, '')
    .trim();
}

export function ChallengeScheduleSheet({
  enrolled,
  hasProfile,
  busy,
  name,
  schedule,
  onNameChange,
  onScheduleChange,
  onSubmit,
  onClose,
}: {
  enrolled: boolean;
  hasProfile: boolean;
  busy: boolean;
  name: string;
  schedule: CardioSchedule;
  onNameChange: (val: string) => void;
  onScheduleChange: (updater: (prev: CardioSchedule) => CardioSchedule) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet
      title={enrolled ? '调整有氧排期' : !hasProfile ? '建档并开启挑战' : '安排每周有氧'}
      onClose={onClose}
      desktopCentered
      swipeToClose
    >
      <form
        onSubmit={onSubmit}
        className="subtle-scroll safe-pb min-h-0 space-y-5 overflow-y-auto px-5 pt-4"
      >
        <fieldset disabled={busy} className="space-y-5">
          {!hasProfile && (
            <div>
              <label className="block text-[13px] font-semibold text-muted">怎么称呼你</label>
              <input
                value={name}
                onChange={(event) => onNameChange(event.target.value)}
                placeholder="输入昵称"
                required
                maxLength={32}
                className="mt-2 min-h-12 w-full rounded-xl bg-raised px-4 text-[15px] text-fg outline-none focus:ring-1.5 focus:ring-accent"
              />
            </div>
          )}

          <div>
            <div className="mb-2 text-[13px] font-semibold text-muted">首选有氧方式</div>
            <div className="grid grid-cols-3 gap-2">
              {ACTIVITIES.map(([activity, label]) => {
                const active = schedule.activity === activity;
                return (
                  <button
                    type="button"
                    key={activity}
                    aria-pressed={active}
                    onClick={() => onScheduleChange((value) => ({ ...value, activity }))}
                    className={`min-h-11 rounded-xl px-2 text-[13px] font-semibold transition active:scale-[0.98] ${
                      active ? 'bg-[#CCFF00] text-black' : 'bg-raised text-subtle hover:text-fg'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between text-[13px]">
              <span className="font-semibold text-muted">每周打卡日</span>
              <span className="text-muted tabular-nums">已选 {schedule.weekdays.length} 天</span>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {WEEKDAY_CHARS.map((label, index) => {
                const day = index + 1;
                const selected = schedule.weekdays.includes(day);
                return (
                  <button
                    type="button"
                    key={label}
                    aria-label={`周${label}`}
                    aria-pressed={selected}
                    onClick={() =>
                      onScheduleChange((value) => ({
                        ...value,
                        weekdays: selected
                          ? value.weekdays.filter((item) => item !== day)
                          : [...value.weekdays, day].sort((a, b) => a - b),
                      }))
                    }
                    className={`flex aspect-square items-center justify-center rounded-full text-[13px] font-semibold transition active:scale-95 ${
                      selected ? 'bg-[#CCFF00] text-black' : 'bg-raised text-muted hover:text-fg'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="mb-2 text-[13px] font-semibold text-muted">每次目标时长</div>
            <div className="grid grid-cols-3 gap-2">
              {DURATION_PRESETS.map((minutes) => {
                const active = schedule.minutes === minutes;
                return (
                  <button
                    type="button"
                    key={minutes}
                    aria-pressed={active}
                    onClick={() => onScheduleChange((value) => ({ ...value, minutes }))}
                    className={`min-h-11 rounded-xl text-[13px] font-semibold tabular-nums transition active:scale-[0.98] ${
                      active ? 'bg-[#CCFF00] text-black' : 'bg-raised text-subtle hover:text-fg'
                    }`}
                  >
                    {minutes} 分钟
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="submit"
            disabled={!schedule.weekdays.length || (!hasProfile && !name.trim())}
            className="volt-btn flex min-h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] disabled:opacity-50"
          >
            <span>
              {busy
                ? '正在保存…'
                : enrolled
                  ? '保存有氧排期'
                  : !hasProfile
                    ? `建档并开启 ${CHALLENGE_DAYS} 天挑战`
                    : `开启 ${CHALLENGE_DAYS} 天挑战`}
            </span>
          </button>
        </fieldset>
      </form>
    </BottomSheet>
  );
}

export function ChallengeStrengthSheet({
  busy,
  savedStrength,
  onAddStrength,
  onClose,
}: {
  busy: boolean;
  savedStrength: Array<{ plan_id: string; title: string }>;
  onAddStrength: (choice: { planId: string } | { home: boolean }) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet title="搭配力量训练" onClose={onClose} desktopCentered swipeToClose>
      <div className="subtle-scroll safe-pb min-h-0 space-y-5 overflow-y-auto px-5 pt-4">
        <p className="text-[13px] leading-relaxed text-muted">
          减脂期保留每周 3 次力量训练有助于保住肌肉量。系统会自动将同一天的有氧排在力量之后。
        </p>

        {savedStrength.length > 0 && (
          <div>
            <div className="mb-2 px-1 text-[12px] font-semibold text-muted">恢复已有计划</div>
            <div className="divide-y divide-contrast/[0.06] overflow-hidden rounded-[18px] bg-raised">
              {savedStrength.map((plan) => (
                <button
                  key={plan.plan_id}
                  type="button"
                  disabled={busy}
                  onClick={() => onAddStrength({ planId: plan.plan_id })}
                  className="flex min-h-13 w-full items-center justify-between gap-3 px-4 py-3 text-left transition active:bg-contrast/[0.06]"
                >
                  <span className="truncate text-[14px] font-semibold text-fg">
                    {cleanPlanName(plan.title)}
                  </span>
                  <span className="shrink-0 text-[13px] font-semibold text-accent">启用</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="mb-2 px-1 text-[12px] font-semibold text-muted">
            一键生成三分化力量计划（每周 3 练）
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={() => onAddStrength({ home: true })}
              className="flex min-h-14 flex-col items-center justify-center rounded-2xl bg-raised px-3 py-3 text-center transition active:scale-[0.98]"
            >
              <span className="text-[14px] font-semibold text-fg">居家三分化</span>
              <span className="mt-0.5 text-[11px] text-muted">哑铃 / 徒手</span>
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => onAddStrength({ home: false })}
              className="flex min-h-14 flex-col items-center justify-center rounded-2xl bg-raised px-3 py-3 text-center transition active:scale-[0.98]"
            >
              <span className="text-[14px] font-semibold text-fg">健身房三分化</span>
              <span className="mt-0.5 text-[11px] text-muted">推 / 拉 / 腿</span>
            </button>
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}

export function ChallengeExitSheet({
  busy,
  onConfirm,
  onClose,
}: {
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet title="退出本次挑战" onClose={onClose} desktopCentered swipeToClose>
      <div className="safe-pb space-y-5 px-5 pt-4">
        <p className="text-[14px] leading-relaxed text-muted">
          退出后，摘要页和训练页将不再提醒挑战有氧；你原本的力量训练计划以及已打卡的有氧记录都会完整保留。
        </p>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="min-h-12 rounded-full bg-raised text-[15px] font-semibold text-fg transition active:scale-[0.98]"
          >
            继续坚持
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="min-h-12 rounded-full bg-danger/15 text-[15px] font-semibold text-danger transition active:scale-[0.98] disabled:opacity-50"
          >
            {busy ? '退出中…' : '确认退出'}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
