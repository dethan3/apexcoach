import { useEffect, useState } from 'react';
import {
  Award,
  BarChart3,
  CheckCircle,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { api } from '../api';
import { showToast } from '../components/Toast';
import { TrendChart } from '../components/TrendChart';

interface Props {
  userId: string;
}

export function ReviewsView({ userId }: Props) {
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getReviews>> | null>(null);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string; date: string } | null>(
    null,
  );
  const [deleting, setDeleting] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await api.getReviews(userId);
      setData(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '加载训练进度失败，请稍后重试', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [userId]);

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
        <div className="h-28 animate-pulse rounded-[24px] bg-[#1C1C1E]" />
        <div className="h-56 animate-pulse rounded-[24px] bg-[#1C1C1E]" />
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
    <div className="space-y-5">
      <div className="apple-card flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
        <div>
          <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
            训练进度与变化
          </h2>
          <p className="mt-1 text-xs text-neutral-400">
            记录每一次微小累积，观察力量增长与体重变化趋势
          </p>
        </div>
        {sessionCount >= 3 && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => handleRunReview('10_day')}
              disabled={running}
              className="volt-btn inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs transition active:scale-95 disabled:opacity-50"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>10 天小结</span>
            </button>
            <button
              onClick={() => handleRunReview('4_week')}
              disabled={running}
              className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-4 py-2 text-xs font-bold text-white transition hover:bg-white/20 active:scale-95 disabled:opacity-50"
            >
              <Award className="h-3.5 w-3.5 text-[#CCFF00]" />
              <span>4 周小结</span>
            </button>
          </div>
        )}
      </div>

      {sessionCount < 3 && !latestReport && (
        <div className="apple-card border border-white/[0.08] p-6 text-center">
          <div className="text-base font-extrabold text-white">
            已完成 {sessionCount} 次训练记录
          </div>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-neutral-400">
            前期先专注把动作做稳、养成节奏就好。累计完成 3 次训练后，这里会自动为你绘制力量趋势曲线并解锁阶段小结。
          </p>
          <div className="mx-auto mt-4 flex max-w-xs items-center justify-center gap-2">
            {[1, 2, 3].map((step) => (
              <div
                key={step}
                className={`h-2 flex-1 rounded-full ${
                  sessionCount >= step ? 'bg-[#CCFF00]' : 'bg-white/10'
                }`}
              />
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <TrendChart title="空腹体重趋势" unit="kg" points={weightPoints} color="#34D399" />
        <TrendChart title="单次训练有效容量" unit="kg" points={tonnagePoints} color="#CCFF00" />
      </div>

      {latestReport ? (
        <div className="apple-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-base font-black text-white">
              <BarChart3 className="h-5 w-5 text-[#CCFF00]" />
              <span>
                {latestReport.period_type === '10_day' ? '10 天阶段小结' : '4 周阶段小结'}（
                {latestReport.start_date} ~ {latestReport.end_date}）
              </span>
            </div>
            <span className="text-xs text-neutral-500 tabular-nums">
              {latestReport.created_at.slice(0, 16).replace('T', ' ')}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
              <div className="text-[11px] font-medium text-neutral-500">完成次数</div>
              <div className="mt-1 text-2xl font-black text-white">
                {latestReport.payload.sessions_completed}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
              <div className="text-[11px] font-medium text-neutral-500">累计容量</div>
              <div className="mt-1 text-2xl font-black text-[#CCFF00]">
                {latestReport.payload.total_tonnage_kg}
                <span className="ml-0.5 text-xs">kg</span>
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
              <div className="text-[11px] font-medium text-neutral-500">体重变化</div>
              <div className="mt-1 text-2xl font-black text-emerald-400">
                {latestReport.payload.weight_trend.delta_kg != null
                  ? `${latestReport.payload.weight_trend.delta_kg > 0 ? '+' : ''}${latestReport.payload.weight_trend.delta_kg}`
                  : '--'}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4">
              <div className="text-[11px] font-medium text-neutral-500">恢复状态</div>
              <div className="mt-1 text-xl font-black text-white">
                {latestReport.payload.fatigue.light === 'green'
                  ? '● 良好'
                  : latestReport.payload.fatigue.light === 'yellow'
                    ? '● 轻度疲劳'
                    : '● 建议插休'}
              </div>
            </div>
          </div>

          <div className="mt-4 rounded-2xl bg-black/50 p-4 text-xs leading-relaxed text-neutral-300">
            <strong className="text-white">体成分趋势评判：</strong>
            {latestReport.payload.weight_trend.verdict}
          </div>

          <div className="mt-5">
            <div className="mb-2.5 text-xs font-bold text-[#CCFF00]">下阶段调整建议</div>
            <ul className="space-y-2 text-sm">
              {latestReport.payload.prescriptions.map((p, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2.5 rounded-2xl bg-black/45 px-4 py-3 text-neutral-200"
                >
                  <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#CCFF00]" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </div>

          {latestReport.payload.exercise_progress.length > 0 && (
            <div className="mt-5 overflow-x-auto">
              <div className="mb-2.5 flex items-center gap-1.5 text-xs font-bold text-neutral-300">
                <TrendingUp className="h-4 w-4 text-[#CCFF00]" />
                <span>估算 1RM 力量变化</span>
              </div>
              <table className="w-full text-left text-xs tabular-nums">
                <thead>
                  <tr className="border-b border-white/10 text-neutral-500">
                    <th className="py-2">动作</th>
                    <th className="py-2">次数</th>
                    <th className="py-2">期初 1RM</th>
                    <th className="py-2">最新 1RM</th>
                    <th className="py-2">变化</th>
                    <th className="py-2">结论</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {latestReport.payload.exercise_progress.map((ep) => (
                    <tr key={ep.exercise_key}>
                      <td className="py-3 font-bold text-white">{ep.exercise_name}</td>
                      <td className="py-3 text-neutral-300">{ep.sessions_count}</td>
                      <td className="py-3 text-neutral-400">{ep.first_est_1rm} kg</td>
                      <td className="py-3 font-black text-[#CCFF00]">{ep.latest_est_1rm} kg</td>
                      <td className="py-3 text-neutral-200">
                        {ep.delta_1rm_kg >= 0 ? '+' : ''}
                        {ep.delta_1rm_kg} kg ({ep.delta_1rm_pct}%)
                      </td>
                      <td className="py-3">
                        <span
                          className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                            ep.progression_status === 'progressing'
                              ? 'bg-[#CCFF00]/20 text-[#CCFF00]'
                              : ep.progression_status === 'pain_flag'
                                ? 'bg-[#FA114F]/20 text-[#FA114F]'
                                : 'bg-white/10 text-neutral-300'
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
      ) : sessionCount >= 3 ? (
        <div className="apple-card p-8 text-center text-sm text-neutral-400">
          你已累计完成 {sessionCount} 次训练，点右上角「10 天小结」或「4 周小结」即可生成阶段分析。
        </div>
      ) : null}

      <div className="apple-card p-5">
        <div className="mb-3 flex items-center justify-between text-xs font-bold text-neutral-300">
          <span>近期训练记录（{data?.sessions.length ?? 0}）</span>
          {(data?.sessions.length ?? 0) > 0 && (
            <span className="text-[11px] font-normal text-neutral-500">点击展开查看每组明细</span>
          )}
        </div>
        {data?.sessions.length ? (
          <div className="space-y-2">
            {data.sessions.map((s) => {
              const isOpen = expandedSessionId === s.session_id;
              const grouped = new Map<string, typeof s.sets>();
              for (const set of s.sets) {
                const list = grouped.get(set.exercise_name) ?? [];
                list.push(set);
                grouped.set(set.exercise_name, list);
              }
              return (
                <div
                  key={s.session_id}
                  className="overflow-hidden rounded-2xl border border-white/[0.06] bg-black/45"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs tabular-nums">
                    <button
                      type="button"
                      onClick={() => setExpandedSessionId(isOpen ? null : s.session_id)}
                      className="flex flex-1 flex-wrap items-center justify-between gap-2 text-left"
                    >
                      <div>
                        <span className="font-bold text-white">{s.day_label}</span>
                        <span className="ml-2 text-neutral-500">{s.session_date}</span>
                      </div>
                      <div className="flex items-center gap-3 text-neutral-300">
                        <span>{s.sets.length} 组</span>
                        <span className="font-bold text-[#CCFF00]">{s.total_tonnage_kg} kg</span>
                        {s.pain_reported && <span className="font-bold text-[#FA114F]">⚠ 痛感</span>}
                        {isOpen ? (
                          <ChevronUp className="h-3.5 w-3.5 text-neutral-500" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5 text-neutral-500" />
                        )}
                      </div>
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
                      className="ml-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-neutral-500 transition hover:bg-white/10 hover:text-[#FA114F]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  {isOpen && (
                    <div className="space-y-2 border-t border-white/[0.06] px-4 py-3 text-xs">
                      {Array.from(grouped.entries()).map(([exName, exSets]) => (
                        <div key={exName} className="space-y-1">
                          <div className="font-bold text-neutral-200">{exName}</div>
                          <div className="flex flex-wrap gap-1.5 tabular-nums">
                            {exSets.map((st) => (
                              <span
                                key={st.set_id}
                                className={`rounded-lg px-2.5 py-1 text-[11px] ${
                                  st.pain_flag
                                    ? 'bg-[#FA114F]/15 text-[#FA114F]'
                                    : 'bg-white/[0.05] text-neutral-300'
                                }`}
                              >
                                第{st.set_number}组：{st.weight_kg}kg × {st.reps}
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
            })}
          </div>
        ) : (
          <div className="text-xs text-neutral-500">暂无训练记录</div>
        )}
      </div>

      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-4 backdrop-blur-md sm:items-center"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="apple-card w-full max-w-xs p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-base font-extrabold text-white">删除这条训练记录？</h3>
            <p className="mt-2 text-xs leading-relaxed text-neutral-400">
              将删除 {deleteTarget.date} 的「{deleteTarget.label}」及所有组数明细，删除后无法恢复。
            </p>
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-full border border-white/15 py-2.5 text-xs font-bold text-white hover:bg-white/10"
              >
                取消
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDelete}
                className="rounded-full bg-[#FA114F] py-2.5 text-xs font-bold text-white hover:opacity-90 disabled:opacity-50"
              >
                {deleting ? '删除中...' : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
