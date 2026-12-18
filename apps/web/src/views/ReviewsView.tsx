import { useEffect, useState } from 'react';
import { Award, BarChart3, CheckCircle, ClipboardCheck, TrendingUp } from 'lucide-react';
import { api } from '../api';
import { TrendChart } from '../components/TrendChart';

interface Props {
  userId: string;
}

export function ReviewsView({ userId }: Props) {
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getReviews>> | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await api.getReviews(userId);
      setData(res);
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
      await load();
    } finally {
      setRunning(false);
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

  const weightPoints = [...(data?.recent_logs ?? [])]
    .filter((l) => l.weight_kg != null)
    .reverse()
    .map((l) => ({ label: l.log_date.slice(5), value: l.weight_kg! }));

  const tonnagePoints = [...(data?.sessions ?? [])]
    .reverse()
    .map((s) => ({ label: s.session_date.slice(5), value: Math.round(s.total_tonnage_kg) }));

  return (
    <div className="space-y-5">
      <div className="nike-hero flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
        <div>
          <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#CCFF00]">
            PERFORMANCE AUDIT
          </div>
          <h2 className="mt-1 text-2xl font-black tracking-tight text-white">
            训练成果检验与周期复盘
          </h2>
          <p className="mt-1 text-xs text-neutral-400">
            自动验收 1RM 递进、滑动平均体重与客观疲劳漂移，输出下周期调整处方
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => handleRunReview('10_day')}
            disabled={running}
            className="volt-btn inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 text-xs transition active:scale-95 disabled:opacity-50"
          >
            <ClipboardCheck className="h-4 w-4" />
            <span>10 天微周期检验</span>
          </button>
          <button
            onClick={() => handleRunReview('4_week')}
            disabled={running}
            className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-5 py-2.5 text-xs font-bold text-white transition hover:bg-white/20 active:scale-95 disabled:opacity-50"
          >
            <Award className="h-4 w-4 text-[#CCFF00]" />
            <span>4 周中周期验收</span>
          </button>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <TrendChart title="空腹体重趋势" unit="kg" points={weightPoints} color="#00E5FF" />
        <TrendChart title="单次训练有效容量" unit="kg" points={tonnagePoints} color="#CCFF00" />
      </div>

      {latestReport ? (
        <div className="apple-card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-base font-black text-white">
              <BarChart3 className="h-5 w-5 text-[#CCFF00]" />
              <span>
                {latestReport.period_type === '10_day' ? '10 天微周期' : '4 周中周期'}验收报告（
                {latestReport.start_date} ~ {latestReport.end_date}）
              </span>
            </div>
            <span className="text-xs text-neutral-500 tabular-nums">
              {latestReport.created_at.slice(0, 16).replace('T', ' ')}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 tabular-nums sm:grid-cols-4">
            <div className="rounded-2xl bg-black/50 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                SESSIONS
              </div>
              <div className="mt-1 text-3xl font-black text-white">
                {latestReport.payload.sessions_completed}
              </div>
            </div>
            <div className="rounded-2xl bg-black/50 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#CCFF00]">
                TOTAL VOLUME
              </div>
              <div className="mt-1 text-3xl font-black text-[#CCFF00]">
                {latestReport.payload.total_tonnage_kg}
                <span className="ml-0.5 text-xs">kg</span>
              </div>
            </div>
            <div className="rounded-2xl bg-black/50 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#00E5FF]">
                WEIGHT DELTA
              </div>
              <div className="mt-1 text-3xl font-black text-[#00E5FF]">
                {latestReport.payload.weight_trend.delta_kg != null
                  ? `${latestReport.payload.weight_trend.delta_kg > 0 ? '+' : ''}${latestReport.payload.weight_trend.delta_kg}`
                  : '--'}
              </div>
            </div>
            <div className="rounded-2xl bg-black/50 p-4">
              <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-500">
                READINESS
              </div>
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
            <div className="mb-2.5 text-[11px] font-black uppercase tracking-widest text-[#CCFF00]">
              NEXT CYCLE PRESCRIPTIONS · 下阶段调整处方
            </div>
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
              <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-black uppercase tracking-widest text-neutral-400">
                <TrendingUp className="h-4 w-4 text-[#CCFF00]" />
                <span>ESTIMATED 1RM PROGRESSION</span>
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
      ) : (
        <div className="apple-card p-10 text-center text-sm text-neutral-400">
          完成训练与打卡后，点击上方「10 天微周期检验」即可生成专业验收报告。
        </div>
      )}

      <div className="apple-card p-5">
        <div className="mb-3 text-xs font-black uppercase tracking-widest text-neutral-400">
          RECENT SESSIONS · 近期训练记录 ({data?.sessions.length ?? 0})
        </div>
        {data?.sessions.length ? (
          <div className="space-y-2">
            {data.sessions.map((s) => (
              <div
                key={s.session_id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-black/45 px-4 py-3 text-xs tabular-nums"
              >
                <div>
                  <span className="font-bold text-white">{s.day_label}</span>
                  <span className="ml-2 text-neutral-500">{s.session_date}</span>
                </div>
                <div className="flex items-center gap-3 text-neutral-300">
                  <span>{s.sets.length} 组</span>
                  <span className="font-bold text-[#CCFF00]">{s.total_tonnage_kg} kg</span>
                  {s.pain_reported && <span className="font-bold text-[#FA114F]">⚠ 痛感</span>}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-xs text-neutral-500">暂无训练记录</div>
        )}
      </div>
    </div>
  );
}
