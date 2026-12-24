import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUpRight, ChevronRight, Dumbbell, Footprints, Moon } from 'lucide-react';
import { api } from '../api';
import { BottomSheet } from '../components/BottomSheet';
import { showToast } from '../components/Toast';
import {
  CARDIO_ACTIVITIES, CHALLENGE_DAYS, CHALLENGE_TITLE, CHALLENGE_VIDEO, DEFAULT_CARDIO_SCHEDULE,
  challengeDay, fatLossChallengeKey, getChallengeProgress, getFatLossChallenge, joinFatLossChallenge,
  recordChallengeCardio, type CardioSchedule, type FatLossChallenge, type ScheduledCardio,
} from '../local/fatLossChallenge';
import { exitFatLossChallenge } from '../local/idb';
import { toLocalIsoDate } from '../local/progress';

interface Props {
  userId: string;
  hasProfile: boolean;
  startSignup: boolean;
  onProfileReady: () => void;
  onProgressChanged: () => void;
  onMorning: () => void;
}

const fieldClass = 'mt-1.5 min-h-11 w-full rounded-xl border border-contrast/15 px-3 text-base text-fg outline-none focus:border-accent';
const choiceClass = 'min-h-11 rounded-xl border border-contrast/15 px-1.5 text-xs font-bold text-fg aria-pressed:border-accent aria-pressed:bg-accent/10';
const weekdays = ['一', '二', '三', '四', '五', '六', '日'];
const activities = Object.entries(CARDIO_ACTIVITIES) as [CardioSchedule['activity'], string][];

export function FatLossChallengeView({ userId, hasProfile, startSignup, onProfileReady, onProgressChanged, onMorning }: Props) {
  const [enrollment, setEnrollment] = useState<FatLossChallenge | null>(null);
  const [progress, setProgress] = useState<Awaited<ReturnType<typeof getChallengeProgress>> | null>(null);
  const [todayCardio, setTodayCardio] = useState<ScheduledCardio | null>(null);
  const [plans, setPlans] = useState<Awaited<ReturnType<typeof api.getPlans>> | null>(null);
  const [choosingStrength, setChoosingStrength] = useState(false);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(startSignup && !hasProfile);
  const [exitOpen, setExitOpen] = useState(false);
  const [schedule, setSchedule] = useState(DEFAULT_CARDIO_SCHEDULE);
  const [name, setName] = useState('');
  const [cardio, setCardio] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void getFatLossChallenge(userId).then((joined) => {
      if (!active) return;
      setEnrollment(joined);
      if (joined?.cardioSchedule) setSchedule(joined.cardioSchedule);
    }).catch(() => {
      if (active) showToast('无法读取挑战状态，请稍后重试', 'error');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [userId]);

  useEffect(() => {
    if (!enrollment) return;
    let active = true;
    void Promise.all([getChallengeProgress(enrollment), api.getToday(userId)]).then(([result, today]) => {
      if (!active) return;
      setProgress(result);
      setTodayCardio(today.preview.today_cardio);
      setCardio(result.cardioToday?.toString() ?? '');
    }).catch(() => {
      if (active) showToast('无法读取今日挑战进度', 'error');
    });
    return () => { active = false; };
  }, [enrollment, userId]);

  useEffect(() => {
    if (!hasProfile) return;
    let active = true;
    void api.getPlans(userId).then((result) => {
      if (active) setPlans(result);
    }).catch(() => {
      if (active) showToast('无法读取力量课表', 'error');
    });
    return () => { active = false; };
  }, [hasProfile, userId]);

  const savedStrength = plans?.training_history.filter((plan) => plan.status === 'archived' && !plan.challenge) ?? [];

  async function addStrength(choice: { planId: string } | { home: boolean }) {
    if (busy) return;
    setBusy(true);
    try {
      if ('planId' in choice) {
        await api.setTrainingPlanScheduled(userId, choice.planId, true);
      } else {
        await api.generatePlans(userId, {
          days_per_week: 3,
          training_weekdays: [1, 3, 5],
          split_preference: 'ppl',
          is_home_workout: choice.home,
          strength_only: true,
        });
      }
      onProgressChanged();
      const [updatedPlans, today] = await Promise.all([api.getPlans(userId), api.getToday(userId)]);
      setPlans(updatedPlans);
      setTodayCardio(today.preview.today_cardio);
      setChoosingStrength(false);
      showToast('力量课表已加入训练表', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '无法添加力量课表，请重试', 'error');
    } finally {
      setBusy(false);
    }
  }

  const enrolled = Boolean(enrollment && !enrollment.withdrawnOn);
  const ended = Boolean(enrollment && challengeDay(enrollment.startDate) > CHALLENGE_DAYS);
  const showForm = !loading && !ended && (editing || (!enrolled && hasProfile));

  async function submitEnrollment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !schedule.weekdays.length || (!hasProfile && !name.trim())) return;
    setBusy(true);
    try {
      const result = await joinFatLossChallenge(userId, schedule, hasProfile ? undefined : { displayName: name }, enrolled);
      setEnrollment(result.enrollment);
      setEditing(false);
      if (result.profileCreated) onProfileReady();
      onProgressChanged();
      showToast(enrolled ? '有氧排期已更新' : '有氧已加入训练表', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '操作失败，请重试', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function confirmExit() {
    setBusy(true);
    try {
      setEnrollment(await exitFatLossChallenge(fatLossChallengeKey(userId), toLocalIsoDate()));
      setExitOpen(false);
      setEditing(false);
      onProgressChanged();
      showToast('已退出挑战', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '退出失败，请重试', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function submitCardio(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!enrollment || !enrolled || busy) return;
    setBusy(true);
    try {
      setEnrollment(await recordChallengeCardio(enrollment, Number(cardio)));
      onProgressChanged();
      showToast('有氧记录已保存', 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '有氧记录保存失败，请重试', 'error');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="relative isolate overflow-hidden rounded-[26px] bg-[#11120e] px-5 pb-6 pt-12 text-white sm:px-8 sm:pt-20">
        <img src="/challenge-fat-loss.webp" alt="" className="absolute inset-0 -z-20 size-full object-cover object-[right_43%]" />
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-tr from-[#080908] via-[#080908]/80 to-[#080908]/20" />
        <div className="text-xs font-bold text-[#CCFF00]">40 天减脂训练</div>
        <h2 className="mt-2 text-3xl font-black tracking-tight sm:text-5xl">{CHALLENGE_TITLE}</h2>
        <p className="mt-2 max-w-xs text-sm leading-relaxed text-white/85">力量照自己的课表练，也可以加一套三分化。原方案每周 6 次有氧，每次 30–40 分钟，首选爬楼。同一天先练力量，再做有氧。</p>
        <a href={CHALLENGE_VIDEO} target="_blank" rel="noopener noreferrer"
          className="mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[#CCFF00]">
          谭成义 · 专题原视频 <ArrowUpRight className="size-4" aria-hidden="true" />
        </a>
      </section>

      {loading && <p className="text-sm text-muted" role="status">正在读取挑战状态…</p>}
      {!loading && !hasProfile && !showForm && !enrolled && !ended && (
        <button type="button" onClick={() => setEditing(true)} className="volt-btn min-h-11 rounded-full px-5 text-sm font-bold">
          按挑战一键建档
        </button>
      )}

      {!loading && hasProfile && !ended && (
        <section className="apple-card space-y-3 p-4 sm:p-5" aria-labelledby="challenge-strength">
          <div className="flex flex-wrap items-center justify-between gap-x-3">
            <h3 id="challenge-strength" className="flex items-center gap-2 text-base font-black text-fg">
              <Dumbbell className="size-4 text-accent" aria-hidden="true" />力量训练
            </h3>
            <button type="button" aria-expanded={choosingStrength} aria-controls={choosingStrength ? 'challenge-strength-options' : undefined}
              disabled={busy} onClick={() => setChoosingStrength((value) => !value)}
              className="min-h-11 text-sm font-bold text-accent disabled:opacity-50">
              {choosingStrength ? '收起' : '添加力量课表'}
            </button>
          </div>
          {plans && (plans.training_plans.length ? (
            <ul className="space-y-1">
              {plans.training_plans.map((plan) => (
                <li key={plan.plan_id} className="break-words text-sm text-fg">{plan.title}</li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">还没有力量课表。可以启用以前的课表，或按场地添加一套三分化。</p>)}
          {choosingStrength && (
            <div id="challenge-strength-options" className="space-y-3 border-t border-contrast/10 pt-3">
              {savedStrength.length > 0 && (
                <ul className="divide-y divide-contrast/10">
                  {savedStrength.map((plan) => (
                    <li key={plan.plan_id} className="flex items-center justify-between gap-3">
                      <span className="min-w-0 break-words text-sm text-fg">{plan.title}</span>
                      <button type="button" disabled={busy} onClick={() => void addStrength({ planId: plan.plan_id })}
                        aria-label={`加入训练表：${plan.title}`} className="min-h-11 shrink-0 text-xs font-bold text-accent disabled:opacity-50">加入训练表</button>
                    </li>
                  ))}
                </ul>
              )}
              <p className="text-xs text-muted">新课表每周 3 练，之后可在训练档案里调整训练日。</p>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" disabled={busy} onClick={() => void addStrength({ home: true })} className={choiceClass}>添加居家三分化</button>
                <button type="button" disabled={busy} onClick={() => void addStrength({ home: false })} className={choiceClass}>添加健身房三分化</button>
              </div>
              {busy && <p role="status" className="text-xs text-muted">正在加入训练表…</p>}
            </div>
          )}
        </section>
      )}

      {enrollment && progress && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-x-4">
            <div className="space-y-1.5">
              <h3 className="text-lg font-black text-fg">
                {enrollment.withdrawnOn ? '已退出挑战' : ended ? '40 天挑战已结束' : `挑战第 ${progress.day} / ${CHALLENGE_DAYS} 天`}
              </h3>
              <p className="text-xs text-muted">{enrollment.startDate} 至 {progress.lastDate}</p>
              {enrolled && !ended && enrollment.cardioSchedule && (
                <p className="text-sm text-fg">每周 {enrollment.cardioSchedule.weekdays.length} 次 · 每次 {enrollment.cardioSchedule.minutes} 分钟</p>
              )}
            </div>
            {enrolled && !ended && !editing && (
              <button type="button" onClick={() => setEditing(true)}
                className="inline-flex min-h-11 items-center gap-1 text-sm font-bold text-accent">
                调整有氧排期 <ChevronRight className="size-4" aria-hidden="true" />
              </button>
            )}
          </div>
          {enrolled && progress.day >= 1 && !ended && !editing && (
            <>
              <div className="apple-card p-4">
                <div className="flex items-center gap-2 text-sm font-bold text-fg">
                  <Footprints className="size-4 text-accent" aria-hidden="true" />
                  {todayCardio ? `今日有氧 · ${CARDIO_ACTIVITIES[todayCardio.activity]} ${todayCardio.minutes} 分钟` : '今天没有排有氧'}
                </div>
                {todayCardio?.afterStrength && <p className="mt-1 text-xs text-muted">排在力量训练之后</p>}
                {progress.cardioToday != null && <p className="mt-1 text-xs font-semibold text-success">已记录 {progress.cardioToday} 分钟</p>}
                <form onSubmit={submitCardio} className="mt-3 flex items-end gap-2">
                  <label className="min-w-0 flex-1 text-sm font-bold text-fg">实际时长（分钟）
                    <input type="number" min="1" max="240" step="1" inputMode="numeric" required
                      value={cardio} onChange={(event) => setCardio(event.target.value)} placeholder="填写实际时长" className={fieldClass} />
                  </label>
                  <button type="submit" disabled={busy || !cardio} className="volt-btn min-h-11 rounded-xl px-4 text-sm font-bold disabled:opacity-50">保存有氧</button>
                </form>
              </div>
              <button type="button" onClick={onMorning} className="flex min-h-12 w-full items-center gap-2 border-y border-contrast/10 text-left text-sm text-fg">
                <Moon className="size-4 text-accent" aria-hidden="true" />
                <span className="flex-1 font-bold">晨起状态</span>
                <span className="text-xs text-muted">{progress.morningRecordedToday ? '已记录' : '待记录'}</span>
                <ChevronRight className="size-4 text-muted" aria-hidden="true" />
              </button>
            </>
          )}
        </section>
      )}

      {showForm && (
        <form onSubmit={submitEnrollment} className="apple-card p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="text-lg font-black text-fg">{!hasProfile ? '创建档案并安排有氧' : '安排有氧'}</h3>
            {editing && <button type="button" onClick={() => {
              setSchedule(enrollment?.cardioSchedule ?? DEFAULT_CARDIO_SCHEDULE);
              setEditing(false);
            }} className="min-h-11 px-2 text-sm font-semibold text-muted">取消</button>}
          </div>
          <fieldset disabled={busy} className="space-y-4">
            {!hasProfile && (
              <label className="block text-sm font-bold text-fg">怎么称呼你
                <input value={name} onChange={(event) => setName(event.target.value)} placeholder="输入昵称" required maxLength={32} className={fieldClass} />
              </label>
            )}
            <fieldset>
              <legend className="mb-2 text-sm font-bold text-fg">有氧方式</legend>
              <div className="grid grid-cols-3 gap-2">
                {activities.map(([activity, label]) => (
                  <button type="button" key={activity} aria-pressed={schedule.activity === activity} className={choiceClass}
                    onClick={() => setSchedule((value) => ({ ...value, activity }))}>{label}</button>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-sm font-bold text-fg">每周哪几天 · 已选 {schedule.weekdays.length} 天</legend>
              <div className="grid grid-cols-7 gap-1.5">
                {weekdays.map((label, index) => {
                  const day = index + 1;
                  const selected = schedule.weekdays.includes(day);
                  return <button type="button" key={label} aria-label={`周${label}`} aria-pressed={selected} className={choiceClass}
                    onClick={() => setSchedule((value) => ({
                      ...value, weekdays: selected ? value.weekdays.filter((item) => item !== day) : [...value.weekdays, day],
                    }))}>{label}</button>;
                })}
              </div>
            </fieldset>
            <fieldset>
              <legend className="mb-2 text-sm font-bold text-fg">每次目标时长</legend>
              <div className="grid grid-cols-3 gap-2">
                {[20, 30, 40].map((minutes) => (
                  <button type="button" key={minutes} aria-pressed={schedule.minutes === minutes} className={choiceClass}
                    onClick={() => setSchedule((value) => ({ ...value, minutes }))}>{minutes} 分钟</button>
                ))}
              </div>
            </fieldset>
            <button type="submit" disabled={!schedule.weekdays.length || (!hasProfile && !name.trim())}
              className="volt-btn min-h-11 w-full rounded-full px-4 text-sm font-bold disabled:opacity-50">
              {busy ? '正在保存…' : enrolled ? '保存有氧排期' : !hasProfile ? '一键建档并加入' : '把有氧加进训练表'}
            </button>
          </fieldset>
        </form>
      )}

      {enrollment && progress && (
        <section className="space-y-2 border-t border-contrast/10 pt-4">
          <h3 className="text-sm font-black text-fg">10 天复盘</h3>
          <div className="divide-y divide-contrast/10">
            {progress.rounds.filter((round) => round.from <= (enrollment.withdrawnOn ?? progress.today)).map((round, index) => (
              <div key={round.from} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2.5 text-sm text-fg">
                <div className="font-bold">第 {index * 10 + 1}–{(index + 1) * 10} 天</div>
                <div className="text-xs text-muted">{round.days ? `有氧 ${round.days} 天 · ${round.cardio} 分钟` : '暂无有氧记录'}
                  {round.weightChange !== null && ` · 体重变化 ${round.weightChange > 0 ? '+' : ''}${round.weightChange.toFixed(1)} kg`}
                </div>
              </div>
            ))}
          </div>
          {enrolled && !ended && <button type="button" onClick={() => setExitOpen(true)} className="min-h-11 text-sm font-semibold text-danger">退出挑战</button>}
        </section>
      )}

      {exitOpen && (
        <BottomSheet title="退出挑战" onClose={() => { if (!busy) setExitOpen(false); }} desktopCentered>
          <div className="safe-pb space-y-4 px-5 pt-4">
            <p className="text-sm leading-relaxed text-muted">退出后，训练表会移除挑战有氧安排。力量课表和已经记录的有氧都保留。</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => setExitOpen(false)} className="min-h-11 rounded-xl border border-contrast/15 text-sm font-bold text-fg">取消</button>
              <button type="button" disabled={busy} onClick={() => void confirmExit()} className="min-h-11 rounded-xl bg-danger/10 text-sm font-bold text-danger disabled:opacity-50">确认退出</button>
            </div>
          </div>
        </BottomSheet>
      )}
    </div>
  );
}
