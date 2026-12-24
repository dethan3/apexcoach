import { useEffect, useState } from 'react';
import { api } from '../api';
import { inferTrainingWeekdays } from '../local/progress';
import { showToast } from './Toast';

const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export function TrainingPlanManager({ userId, onChanged }: { userId: string; onChanged: () => void }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof api.getPlans>> | null>(null);
  const [editing, setEditing] = useState<{ planId: string; days: number[] } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    void api.getPlans(userId).then((result) => {
      if (active) setData(result);
    }).catch(() => {
      if (active) showToast('无法读取训练方案', 'error');
    });
    return () => { active = false; };
  }, [userId]);

  async function updatePlan(action: () => Promise<unknown>, message: string) {
    setBusy(true);
    try {
      await action();
      onChanged();
      setEditing(null);
      setData(await api.getPlans(userId));
      showToast(message, 'success');
    } catch (error) {
      showToast(error instanceof Error ? error.message : '无法更新训练方案', 'error');
    } finally {
      setBusy(false);
    }
  }

  const archived = data?.training_history.filter((plan) => plan.status === 'archived') ?? [];

  return (
    <details className="rounded-2xl border border-contrast/10 px-4">
      <summary className="cursor-pointer py-3.5 text-sm font-bold text-fg">管理训练方案</summary>
      {data && (
        <div className="space-y-4 pb-4">
          <section aria-label="当前训练方案">
            <h3 className="text-xs font-bold text-muted">当前方案</h3>
            {!data.training_plans.length && <p className="mt-2 text-sm text-muted">暂无当前训练方案</p>}
            <ul className="divide-y divide-contrast/10">
              {data.training_plans.map((plan) => (
                <li key={plan.plan_id} className="py-2">
                  <div className="flex flex-wrap items-center gap-x-3">
                    <span className="min-w-0 flex-1 break-words text-sm font-semibold text-fg">{plan.title}</span>
                    <button type="button" disabled={busy} className="min-h-11 text-xs font-bold text-accent disabled:opacity-50"
                      onClick={() => setEditing({ planId: plan.plan_id, days: inferTrainingWeekdays(plan) })}>调整排期</button>
                    <button type="button" disabled={busy} className="min-h-11 text-xs font-bold text-muted disabled:opacity-50"
                      onClick={() => void updatePlan(() => api.setTrainingPlanScheduled(userId, plan.plan_id, false), '方案已移出训练表')}>移出训练表</button>
                  </div>
                  {editing?.planId === plan.plan_id && (
                    <div className="mt-2 space-y-2">
                      <div className="grid grid-cols-7 gap-1" role="group" aria-label="选择训练日">
                        {WEEKDAYS.map((day, index) => {
                          const weekday = index + 1;
                          const selected = editing.days.includes(weekday);
                          return (
                            <button key={day} type="button" aria-pressed={selected} disabled={busy}
                              onClick={() => setEditing({
                                ...editing,
                                days: selected ? editing.days.filter((value) => value !== weekday) : [...editing.days, weekday],
                              })}
                              className="min-h-11 rounded-xl border border-contrast/10 text-xs font-bold text-muted aria-pressed:border-accent aria-pressed:bg-accent/10 aria-pressed:text-fg">
                              {day}
                            </button>
                          );
                        })}
                      </div>
                      <div className="flex justify-end gap-3">
                        <button type="button" disabled={busy} onClick={() => setEditing(null)} className="min-h-11 px-2 text-xs text-muted">取消</button>
                        <button type="button" disabled={busy || !editing.days.length}
                          onClick={() => void updatePlan(() => api.updatePlanSchedule(userId, editing.days, plan.plan_id), '训练排期已更新')}
                          className="min-h-11 px-2 text-xs font-bold text-accent disabled:opacity-50">保存排期</button>
                      </div>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
          {archived.length > 0 && (
            <details className="border-t border-contrast/10 pt-2">
              <summary className="cursor-pointer py-2 text-sm font-bold text-fg">历史方案</summary>
              <ul className="divide-y divide-contrast/10">
                {archived.map((plan) => (
                  <li key={plan.plan_id} className="flex min-h-11 items-center gap-3">
                    <span className="min-w-0 flex-1 break-words text-sm text-fg">{plan.title}</span>
                    {!plan.challenge && (
                      <button type="button" disabled={busy}
                        onClick={() => void updatePlan(() => api.setTrainingPlanScheduled(userId, plan.plan_id, true), '方案已加入训练表')}
                        className="min-h-11 shrink-0 text-xs font-bold text-accent disabled:opacity-50">重新启用</button>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </details>
  );
}
