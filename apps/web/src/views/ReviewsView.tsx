import { useState } from 'react';
import {
  Award,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Pencil,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import type { WorkoutSessionRecord } from '@apexcoach/shared';
import { api } from '../api';
import { BottomSheet } from '../components/BottomSheet';
import { showToast } from '../components/Toast';
import { TrendChart } from '../components/TrendChart';
import { WorkoutEditSheet } from '../components/workout/WorkoutEditSheet';
import { useCachedQuery } from '../hooks/useCachedQuery';

interface Props {
  userId: string;
}

export function ReviewsView({ userId }: Props) {
  const { data, loading, reload: load } = useCachedQuery<Awaited<ReturnType<typeof api.getReviews>>>({
    cacheKey: `reviews:${userId}`,
    query: () => api.getReviews(userId),
    deps: [userId],
    onError: (err) =>
      showToast(err instanceof Error ? err.message : '加载训练进度失败，请稍后重试', 'error'),
  });
  const [running, setRunning] = useState(false);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [editSession, setEditSession] = useState<WorkoutSessionRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string; date: string } | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);

  async function handleRunReview(period: '10_day' | '4_week') {
    setRunning(true);
    try {
      await api.generateReview(userId, period);
      showToast(period === '10_day' ? '10 天阶段小结已更新' : '4 周阶段小结已更新', 'success');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '生成小结失败，请稍后重试', 'error');
    } finally {
      setRunning(false);
    }
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deleteWorkout(deleteTarget.id);
      setDeleteTarget(null);
      showToast('已删除该次训练记录', 'info');
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : '删除失败，请重试', 'error');
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 animate-pulse rounded-[20px] bg-surface" />
        <div className="h-56 animate-pulse rounded-[20px] bg-surface" />
      </div>
    );
  }

  const latestReport = data?.reports[0];
  const sessionCount = data?.sessions.length ?? 0;

  const weightPoints = [...(data?.recent_logs ?? [])]
    .filter((l) => l.weight_kg != null)
    .reverse()
    .map((l) => ({ label: l.log_date.slice(5), value: l.weight_kg! }));

  const tonnagePoints = [...(data?.sessions ?? [])]
    .reverse()
    .map((s) => ({ label: s.session_date.slice(5), value: Math.round(s.total_tonnage_kg) }));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <h2 className="text-[22px] font-bold tracking-tight text-fg">训练进度与变化</h2>
          <p className="mt-0.5 text-[13px] text-muted">力量增长与体重变化趋势</p>
        </div>
        {sessionCount >= 3 && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => handleRunReview('10_day')}
              disabled={running}
              className="volt-btn inline-flex min-h-9 items-center gap-1.5 rounded-full px-4 text-[13px] disabled:opacity-50"
            >
              <ClipboardCheck className="size-3.5" />
              <span>10 天小结</span>
            </button>
            <button
              onClick={() => handleRunReview('4_week')}
              disabled={running}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full bg-surface px-4 text-[13px] font-semibold text-fg transition active:bg-raised disabled:opacity-50"
            >
              <Award className="size-3.5 text-accent" />
              <span>4 周小结</span>
            </button>
          </div>
        )}
      </div>

      {sessionCount < 3 && !latestReport && (
        <div className="apple-card p-6 text-center">
          <div className="text-[16px] font-bold text-fg">已完成 {sessionCount} 次训练</div>
          <p className="mx-auto mt-1 text-[13px] text-muted">满 3 次训练解锁阶段小结</p>
          <div className="mx-auto mt-4 flex max-w-[200px] items-center justify-center gap-2">
            {[1, 2, 3].map((step) => (
              <div
                key={step}
                className={`h-1.5 flex-1 rounded-full ${
                  sessionCount >= step ? 'bg-[#CCFF00]' : 'bg-raised'
                }`}
              />
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <TrendChart title="空腹体重趋势" unit="kg" points={weightPoints} color="var(--app-success)" />
        <TrendChart title="单次训练有效容量" unit="kg" points={tonnagePoints} />
      </div>

      {latestReport ? (
        <div>
          <div className="mb-2.5 flex items-center justify-between px-1">
            <span className="text-[13px] font-semibold text-muted">
              {latestReport.period_type === '10_day' ? '10 天小结' : '4 周小结'} ·{' '}
              {latestReport.start_date} ~ {latestReport.end_date}
            </span>
            <span className="text-[12px] text-faint tabular-nums">
              {latestReport.created_at.slice(5, 16).replace('T', ' ')}
            </span>
          </div>
          <div className="apple-card p-5 sm:p-6">
            <div className="grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
              <div className="rounded-xl bg-raised p-3.5">
                <div className="text-[12px] font-medium text-muted">完成次数</div>
                <div className="mt-1 text-[24px] font-bold leading-none text-fg">
                  {latestReport.payload.sessions_completed}
                </div>
              </div>
              <div className="rounded-xl bg-raised p-3.5">
                <div className="text-[12px] font-medium text-muted">累计容量</div>
                <div className="mt-1 text-[24px] font-bold leading-none text-fg">
                  {Math.round(latestReport.payload.total_tonnage_kg).toLocaleString()}
                  <span className="ml-0.5 text-[12px] font-medium text-muted">kg</span>
                </div>
              </div>
              <div className="rounded-xl bg-raised p-3.5">
                <div className="text-[12px] font-medium text-muted">体重变化</div>
                <div className="mt-1 text-[24px] font-bold leading-none text-success">
                  {latestReport.payload.weight_trend.delta_kg != null
                    ? `${latestReport.payload.weight_trend.delta_kg > 0 ? '+' : ''}${latestReport.payload.weight_trend.delta_kg}`
                    : '--'}
                </div>
              </div>
              <div className="rounded-xl bg-raised p-3.5">
                <div className="text-[12px] font-medium text-muted">恢复状态</div>
                <div className="mt-1.5 text-[16px] font-bold text-fg">
                  {latestReport.payload.fatigue.light === 'green'
                    ? '良好'
                    : latestReport.payload.fatigue.light === 'yellow'
                      ? '轻度疲劳'
                      : '建议插休'}
                </div>
              </div>
            </div>

            <p className="mt-4 text-[13px] leading-relaxed text-subtle">
              <strong className="font-semibold text-fg">体成分趋势：</strong>
              {latestReport.payload.weight_trend.verdict}
            </p>

            <div className="mt-4 border-t border-contrast/[0.06] pt-4">
              <div className="mb-2 text-[13px] font-semibold text-muted">下阶段建议</div>
              <ul className="space-y-2 text-[14px]">
                {latestReport.payload.prescriptions.map((p, i) => (
                  <li key={i} className="flex items-start gap-2 text-secondary">
                    <CheckCircle className="mt-0.5 size-4 shrink-0 text-accent" />
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </div>

          {latestReport.payload.exercise_progress.length > 0 && (
            <div className="mt-5 overflow-x-auto">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-subtle">
                <TrendingUp className="h-4 w-4 text-accent" />
                <span>估算 1RM 力量变化</span>
              </div>
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-contrast/10 text-faint">
                    <th className="py-2">动作</th>
                    <th className="py-2">次数</th>
                    <th className="py-2">期初 1RM</th>
                    <th className="py-2">最新 1RM</th>
                    <th className="py-2">变化</th>
                    <th className="py-2">结论</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-contrast/[0.06]">
                  {latestReport.payload.exercise_progress.map((ep) => (
                    <tr key={ep.exercise_key}>
                      <td className="py-3 font-bold text-fg">{ep.exercise_name}</td>
                      <td className="py-3 text-subtle">{ep.sessions_count}</td>
                      <td className="py-3 text-muted">{ep.first_est_1rm} kg</td>
                      <td className="py-3 font-black text-accent">{ep.latest_est_1rm} kg</td>
                      <td className="py-3 text-secondary">
                        {ep.delta_1rm_kg >= 0 ? '+' : ''}
                        {ep.delta_1rm_kg} kg ({ep.delta_1rm_pct}%)
                      </td>
                      <td className="py-3">
                        <span
                          className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                            ep.progression_status === 'progressing'
                              ? 'bg-[#CCFF00]/20 text-accent'
                              : ep.progression_status === 'pain_flag'
                                ? 'bg-[#FA114F]/20 text-danger'
                                : 'bg-contrast/10 text-subtle'
                          }`}
                        >
                          {ep.progression_status === 'progressing'
                            ? '稳步递进'
                            : ep.progression_status === 'pain_flag'
                              ? '痛感需排查'
                              : ep.progression_status === 'regressing'
                                ? '略有回落'
                                : '巩固期'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          </div>
        </div>
      ) : sessionCount >= 3 ? (
        <div className="apple-card p-6 text-center text-[13px] text-muted">
          已完成 {sessionCount} 次训练，点右上角生成阶段小结
        </div>
      ) : null}

      <div>
        <div className="mb-2.5 flex items-center justify-between px-1 text-[13px] font-semibold text-muted">
          <span>近期训练记录 · {data?.sessions.length ?? 0}</span>
          {(data?.sessions.length ?? 0) > 0 && (
            <span className="text-[12px] font-normal text-faint">点击展开明细</span>
          )}
        </div>
        <div className="apple-card divide-y divide-contrast/[0.06] px-4">
          {data?.sessions.length ? (
            data.sessions.map((s) => {
              const isOpen = expandedSessionId === s.session_id;
              const grouped = new Map<string, typeof s.sets>();
              for (const set of s.sets) {
                const list = grouped.get(set.exercise_name) ?? [];
                list.push(set);
                grouped.set(set.exercise_name, list);
              }
              return (
                <div key={s.session_id} className="py-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-[13px] tabular-nums">
                    <button
                      type="button"
                      onClick={() => setExpandedSessionId(isOpen ? null : s.session_id)}
                      className="flex flex-1 flex-wrap items-center justify-between gap-2 text-left"
                    >
                      <div>
                        <span className="text-[15px] font-semibold text-fg">{s.day_label}</span>
                        <span className="ml-2 text-[12px] text-faint">{s.session_date}</span>
                      </div>
                      <div className="flex items-center gap-3 text-muted">
                        <span>{s.sets.length} 组</span>
                        <span className="font-semibold text-fg">{s.total_tonnage_kg} kg</span>
                        {s.pain_reported && <span className="font-medium text-danger">不适</span>}
                        {isOpen ? (
                          <ChevronUp className="size-4 text-faint" />
                        ) : (
                          <ChevronDown className="size-4 text-faint" />
                        )}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditSession(s)}
                      aria-label="编辑此次记录"
                      title="编辑此次记录"
                      className="ml-1 flex size-8 shrink-0 items-center justify-center rounded-full text-faint transition hover:text-fg"
                    >
                      <Pencil className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setDeleteTarget({
                          id: s.session_id,
                          label: s.day_label,
                          date: s.session_date,
                        })
                      }
                      aria-label="删除此次记录"
                      title="删除此次记录"
                      className="flex size-8 shrink-0 items-center justify-center rounded-full text-faint transition hover:text-danger"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>

                  {isOpen && (
                    <div className="space-y-2.5 pb-3 pt-1 text-[13px]">
                      {Array.from(grouped.entries()).map(([exName, exSets]) => (
                        <div key={exName} className="space-y-1">
                          <div className="font-semibold text-secondary">{exName}</div>
                          <div className="flex flex-wrap gap-1.5 tabular-nums">
                            {exSets.map((st) => (
                              <span
                                key={st.set_id}
                                className={`rounded-lg px-2.5 py-1 text-[12px] ${
                                  st.pain_flag
                                    ? 'bg-[#FF453A]/15 text-danger'
                                    : 'bg-raised text-subtle'
                                }`}
                              >
                                {st.weight_kg}kg × {st.reps}
                                {st.rpe != null ? ` · RPE ${st.rpe}` : ''}
                                {st.pain_flag ? ' ⚠' : ''}
                              </span>
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="py-5 text-center text-[13px] text-faint">暂无训练记录</div>
          )}
        </div>
      </div>

      {editSession && (
        <WorkoutEditSheet
          session={editSession}
          onSaved={() => void load()}
          onClose={() => setEditSession(null)}
        />
      )}

      {deleteTarget && (
        <BottomSheet
          title="删除训练记录"
          onClose={() => setDeleteTarget(null)}
          desktopCentered
          swipeToClose
        >
          <div className="safe-pb space-y-5 px-5 pt-4">
            <p className="text-[14px] leading-relaxed text-muted">
              将删除 {deleteTarget.date} 的「{deleteTarget.label}」及所有组数明细，删除后无法恢复。
            </p>
            <div className="space-y-2.5 pb-1">
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="min-h-12 w-full rounded-full bg-[#FF453A] text-[15px] font-semibold text-white disabled:opacity-50"
              >
                {deleting ? '删除中...' : '确认删除'}
              </button>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="min-h-11 w-full rounded-full bg-raised text-[14px] font-semibold text-fg"
              >
                取消
              </button>
            </div>
          </div>
        </BottomSheet>
      )}
    </div>
  );
}
