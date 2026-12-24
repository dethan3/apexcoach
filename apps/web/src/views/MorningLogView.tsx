import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronRight, ClipboardList, Plus } from 'lucide-react';
import type { DailyLogRecord } from '@apexcoach/shared';
import { api } from '../api';
import { BottomSheet } from '../components/BottomSheet';
import { formatMorningDate, MORNING_METRICS, MorningLogEditor, MorningLogStatus } from '../components/MorningLogEditor';
import { toLocalIsoDate } from '../local/progress';

const PAGE_SIZE = 30;

type Selection =
  | { mode: 'details' | 'edit'; date: string }
  | { mode: 'backfill' };

function RecordRow({ record, onOpen }: { record: DailyLogRecord; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left">
      <span className="min-w-0 flex-1">
        <time dateTime={record.log_date} className="block text-sm font-bold text-fg">{formatMorningDate(record.log_date)}</time>
        <span className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted tabular-nums">
          {MORNING_METRICS.filter(({ key }) => record[key] != null).map(({ key, label, unit }) => (
            <span key={key}>{label} {record[key]} {unit}</span>
          ))}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-faint" aria-hidden="true" />
    </button>
  );
}

export function MorningLogView({ userId, onLogSaved }: { userId: string; onLogSaved: () => void }) {
  const [records, setRecords] = useState<DailyLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [selection, setSelection] = useState<Selection | null>(null);
  const today = toLocalIsoDate();

  useEffect(() => {
    let active = true;
    api.listDailyLogs(userId).then(
      (logs) => {
        if (!active) return;
        setRecords(logs);
        setLoading(false);
      },
      () => {
        if (!active) return;
        setLoadFailed(true);
        setLoading(false);
      },
    );
    return () => { active = false; };
  }, [userId, reload]);

  const todayRecord = records.find((record) => record.log_date === today);
  const history = records.filter((record) => record.log_date !== today);
  const detail = selection?.mode === 'details'
    ? records.find((record) => record.log_date === selection.date)
    : undefined;

  function onSaved(record: DailyLogRecord) {
    setRecords((previous) => [...previous.filter((old) => old.log_date !== record.log_date), record]
      .sort((a, b) => b.log_date.localeCompare(a.log_date)));
    setSelection(null);
    onLogSaved();
  }

  if (loading) return <p className="mx-auto max-w-xl px-2 py-6 text-sm text-muted">正在读取晨起记录…</p>;
  if (loadFailed) {
    return (
      <section className="apple-card mx-auto max-w-xl space-y-3 p-5">
        <p className="text-sm text-muted">暂时无法读取晨起记录。</p>
        <button type="button" className="text-sm font-bold text-accent" onClick={() => {
          setLoading(true);
          setLoadFailed(false);
          setReload((value) => value + 1);
        }}>重试</button>
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-xl space-y-5 pb-[calc(3.5rem+env(safe-area-inset-bottom,0px))]">
      <section className="apple-card overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-4 pt-4">
          <h2 className="text-base font-black text-fg">今天</h2>
          <MorningLogStatus recorded={Boolean(todayRecord)} />
        </div>
        {todayRecord ? (
          <RecordRow record={todayRecord} onOpen={() => setSelection({ mode: 'details', date: today })} />
        ) : (
          <p className="px-4 pb-4 pt-2 text-sm text-muted">{formatMorningDate(today)}</p>
        )}
      </section>

      <section>
        <div className="flex items-center justify-between gap-2 px-1">
          <h2 className="text-base font-black text-fg">历史记录</h2>
          <button type="button" onClick={() => setSelection({ mode: 'backfill' })} className="min-h-11 px-1 text-sm font-bold text-accent">
            补记
          </button>
        </div>
        {history.length ? (
          <div className="apple-card divide-y divide-contrast/10 overflow-hidden">
            {history.slice(0, visible).map((record) => (
              <RecordRow key={record.log_date} record={record} onOpen={() => setSelection({ mode: 'details', date: record.log_date })} />
            ))}
            {history.length > visible && (
              <button type="button" onClick={() => setVisible((count) => count + PAGE_SIZE)} className="min-h-11 w-full text-sm font-bold text-accent">
                查看更早的记录
              </button>
            )}
          </div>
        ) : <p className="px-1 py-4 text-sm text-muted">还没有过去的晨起记录。</p>}
      </section>

      {createPortal(
        <div className="safe-pb-dock fixed inset-x-0 bottom-0 z-20 border-t border-contrast/10 bg-canvas/95 px-4 pt-3 backdrop-blur-md">
          <div className="mx-auto max-w-xl">
            <button
              type="button"
              onClick={() => setSelection({ mode: todayRecord ? 'details' : 'edit', date: today })}
              className="volt-btn flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-5 text-sm font-bold"
            >
              {todayRecord ? <ClipboardList className="size-4" aria-hidden="true" /> : <Plus className="size-5" aria-hidden="true" />}
              {todayRecord ? '查看今日记录' : '记录今天'}
            </button>
          </div>
        </div>,
        document.body,
      )}

      {detail && (
        <BottomSheet title="晨起记录详情" onClose={() => setSelection(null)} desktopCentered>
          <div className="min-h-0 space-y-4 overflow-y-auto px-5 pt-4 safe-pb">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <p className="text-sm text-muted">{formatMorningDate(detail.log_date)}</p>
              {detail.log_date === today && <MorningLogStatus recorded />}
            </div>
            <dl className="grid grid-cols-2 gap-2.5">
              {MORNING_METRICS.map(({ key, label, unit }) => (
                <div key={key} className="rounded-xl bg-raised p-3">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="mt-0.5 text-base font-bold tabular-nums text-fg">
                    {detail[key] == null ? '未记录' : `${detail[key]} ${unit}`}
                  </dd>
                </div>
              ))}
            </dl>
            <button
              type="button"
              onClick={() => setSelection({ mode: 'edit', date: detail.log_date })}
              className="volt-btn mb-2 min-h-11 w-full rounded-full px-5 text-sm font-bold"
            >
              编辑记录
            </button>
          </div>
        </BottomSheet>
      )}
      {(selection?.mode === 'edit' || selection?.mode === 'backfill') && (
        <MorningLogEditor
          userId={userId}
          initialDate={selection.mode === 'edit' ? selection.date : ''}
          records={records}
          chooseDate={selection.mode === 'backfill'}
          onClose={() => setSelection(null)}
          onSaved={onSaved}
        />
      )}
    </div>
  );
}
