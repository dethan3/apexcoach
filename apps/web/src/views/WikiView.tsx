import { useEffect, useMemo, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { BookOpen, ChevronDown, ChevronUp, Search } from 'lucide-react';
import { api } from '../api';
import { showToast } from '../components/Toast';
import { VideoDemoBadge } from '../components/VideoDemoBadge';

const DOMAIN_LABELS: Record<string, string> = {
  hypertrophy: '力量肌肥大',
  nutrition: '运动营养',
  rehab: '运动康复',
  recovery: '疲劳恢复',
  performance: '运动表现',
};

const CARD_TYPE_LABELS: Record<string, string> = {
  exercise: '动作要领',
  diagnosis: '痛感与排障',
  program: '训练方案',
  nutrition_rule: '营养原则',
  supplement: '补剂说明',
  concept: '核心原理',
  recovery: '恢复策略',
};

const PAYLOAD_FIELD_LABELS: Record<string, string> = {
  summary: '核心要点',
  description: '说明',
  target_muscle: '目标肌群',
  target_muscles: '目标肌群',
  primary_muscles: '主要肌群',
  secondary_muscles: '协同肌群',
  equipment: '所需器械',
  cues: '发力与动作提示',
  execution_cues: '动作要领',
  key_cues: '关键提示',
  steps: '执行步骤',
  setup: '准备姿势',
  common_mistakes: '常见错误',
  mistakes: '常见错误',
  pitfalls: '容易踩坑',
  symptom: '常见表现',
  root_cause: '背后原因',
  causes: '常见原因',
  solution: '解决与改善',
  solutions: '改善方法',
  fix: '调整方法',
  rehab_protocol: '康复建议',
  contraindications: '注意事项与禁忌',
  safety: '安全提示',
  safety_notes: '安全提示',
  progression: '进阶方式',
  regression: '退阶方式',
  alternatives: '替代动作',
  dosage: '建议剂量',
  timing: '使用时机',
  mechanism: '作用机制',
  rule: '执行原则',
  rules: '执行原则',
  applicable_context: '适用场景',
  notes: '补充说明',
};

function renderPayloadValue(v: unknown): string[] {
  if (v == null) return [];
  if (typeof v === 'string') {
    const trimmed = v.trim();
    return trimmed ? [trimmed] : [];
  }
  if (typeof v === 'number' || typeof v === 'boolean') {
    return [String(v)];
  }
  if (Array.isArray(v)) {
    return v
      .flatMap((item) => {
        if (typeof item === 'string') return item.trim() ? [item.trim()] : [];
        if (item && typeof item === 'object') {
          const obj = item as Record<string, unknown>;
          const label = obj.name || obj.title || obj.step || obj.cue;
          const detail = obj.detail || obj.desc || obj.note || obj.reason || obj.prescription;
          if (label && detail) return [`${String(label)}：${String(detail)}`];
          if (label) return [String(label)];
          return [
            Object.values(obj)
              .filter((x) => x != null && String(x).trim() !== '')
              .map(String)
              .join(' · '),
          ];
        }
        return [String(item)];
      })
      .filter(Boolean);
  }
  if (typeof v === 'object') {
    return Object.entries(v as Record<string, unknown>)
      .map(([k, val]) => {
        const subLabel = PAYLOAD_FIELD_LABELS[k] ?? k;
        const lines = renderPayloadValue(val);
        return lines.length > 0 ? `${subLabel}：${lines.join('；')}` : '';
      })
      .filter(Boolean);
  }
  return [];
}

interface ParsedBookMarkdown {
  meta: Record<string, string>;
  body: string;
}

function parseBookMarkdown(raw: string): ParsedBookMarkdown {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n*/);
  const meta: Record<string, string> = {};
  let body = raw;
  if (match) {
    for (const line of match[1]!.split(/\r?\n/)) {
      const idx = line.indexOf(':');
      if (idx === -1) continue;
      const key = line.slice(0, idx).trim();
      const val = line
        .slice(idx + 1)
        .trim()
        .replace(/^["']|["']$/g, '');
      if (key && val) meta[key] = val;
    }
    body = raw.slice(match[0].length);
  }
  // Strip trailing Obsidian reference source index section (relative local .md links)
  body = body
    .replace(/(?:\r?\n)+---\s*(?:\r?\n)+##\s+[^\r\n]*参考源文章索引表[\s\S]*$/, '')
    .replace(/(?:\r?\n)+##\s+[^\r\n]*参考源文章索引表[\s\S]*$/, '')
    .trimEnd();
  return { meta, body };
}

const DOMAINS = [
  { id: '', label: '全部学科' },
  { id: 'hypertrophy', label: '力量肌肥大' },
  { id: 'nutrition', label: '运动营养' },
  { id: 'rehab', label: '运动康复' },
  { id: 'recovery', label: '疲劳恢复' },
  { id: 'performance', label: '运动表现' },
];

const HOT_QUERIES = [
  '卧推肩痛',
  '背阔肌发力',
  '深蹲进阶',
  '一水肌酸',
  '增肌减脂同步',
  '三分化',
  '足背屈受限',
  '晨脉疲劳',
];

export function WikiView({ embedded = false }: { embedded?: boolean }) {
  const [tab, setTab] = useState<'search' | 'books'>('search');
  const [query, setQuery] = useState('卧推肩痛');
  const [domain, setDomain] = useState('');
  const [searching, setSearching] = useState(false);
  const [expandedCard, setExpandedCard] = useState<string | null>(null);
  const [searchRes, setSearchRes] = useState<Awaited<ReturnType<typeof api.searchKnowledge>> | null>(
    null,
  );

  const [books, setBooks] = useState<Array<{ id: string; title: string; size_kb: number }>>([]);
  const [activeBook, setActiveBook] = useState<{ id: string; title: string; content: string } | null>(
    null,
  );
  const [loadingBook, setLoadingBook] = useState(false);

  const parsedBook = useMemo(
    () => (activeBook ? parseBookMarkdown(activeBook.content) : null),
    [activeBook],
  );

  async function runSearch(q = query, d = domain) {
    if (!q.trim()) return;
    setSearching(true);
    try {
      const res = await api.searchKnowledge(q, d || undefined);
      setSearchRes(res);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '搜索失败，请稍后重试', 'error');
    } finally {
      setSearching(false);
    }
  }

  useEffect(() => {
    runSearch();
    api
      .listBooks()
      .then((r) => {
        setBooks(r.books);
        if (r.books[0]) loadBook(r.books[0].id);
      })
      .catch((err) => {
        showToast(err instanceof Error ? err.message : '加载专题手册目录失败', 'error');
      });
  }, []);

  async function loadBook(bookId: string) {
    setLoadingBook(true);
    try {
      const b = await api.getBook(bookId);
      setActiveBook(b);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '加载手册内容失败', 'error');
    } finally {
      setLoadingBook(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex w-fit max-w-full rounded-full bg-surface p-1">
        <button
          onClick={() => setTab('search')}
          className={`flex items-center gap-1.5 rounded-full px-3 py-2 text-left text-xs font-bold transition sm:px-5 sm:text-sm ${
            tab === 'search' ? 'bg-[#CCFF00] text-black' : 'text-muted hover:text-fg'
          }`}
        >
          <Search className="h-4 w-4 shrink-0" />
          <span>动作与诊断卡片</span>
        </button>
        <button
          onClick={() => setTab('books')}
          className={`flex items-center gap-1.5 rounded-full px-3 py-2 text-left text-xs font-bold transition sm:px-5 sm:text-sm ${
            tab === 'books' ? 'bg-[#CCFF00] text-black' : 'text-muted hover:text-fg'
          }`}
        >
          <BookOpen className="h-4 w-4 shrink-0" />
          <span>8 本专题知识手册</span>
        </button>
      </div>

      {tab === 'search' && (
        <div className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSearch();
            }}
            className="flex flex-wrap gap-2"
          >
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜动作、代偿痛点、营养规则..."
              className="min-w-0 flex-1 rounded-full bg-surface px-5 py-3 text-base text-fg outline-none ring-1 ring-contrast/10 focus:ring-accent"
            />
            <button type="submit" disabled={searching} className="volt-btn rounded-full px-6 py-3 text-sm">
              {searching ? '搜索中...' : '搜索'}
            </button>
          </form>

          <div className="flex flex-wrap items-center gap-1.5">
            {DOMAINS.map((d) => (
              <button
                key={d.id}
                onClick={() => {
                  setDomain(d.id);
                  runSearch(query, d.id);
                }}
                className={`rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
                  domain === d.id
                    ? 'bg-fg text-canvas'
                    : 'bg-surface text-muted hover:text-fg'
                }`}
              >
                {d.label}
              </button>
            ))}
            <span className="mx-1 text-faint">|</span>
            {HOT_QUERIES.map((hq) => (
              <button
                key={hq}
                onClick={() => {
                  setQuery(hq);
                  runSearch(hq, domain);
                }}
                className="rounded-full bg-contrast/[0.06] px-3 py-1.5 text-[11px] font-semibold text-subtle hover:bg-[#CCFF00] hover:text-black"
              >
                {hq}
              </button>
            ))}
          </div>

          {searchRes && (
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="space-y-3 lg:col-span-2">
                <div className="text-xs font-bold text-muted">
                  相关动作与要点（{searchRes.cards.length}）
                </div>
                {searchRes.cards.map((item) => {
                  const isOpen = expandedCard === item.card.card_id;
                  const domainLabel = DOMAIN_LABELS[item.card.domain] ?? item.card.domain;
                  const typeLabel = CARD_TYPE_LABELS[item.card.card_type] ?? item.card.card_type;
                  const payloadEntries = Object.entries(item.card.payload)
                    .map(([k, v]) => ({
                      key: k,
                      label: PAYLOAD_FIELD_LABELS[k] ?? k,
                      lines: renderPayloadValue(v),
                    }))
                    .filter((entry) => entry.lines.length > 0);
                  return (
                    <div key={item.card.card_id} className="apple-card p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <span className="rounded-full bg-contrast/10 px-2.5 py-0.5 text-[11px] font-bold text-accent">
                            {domainLabel} · {typeLabel}
                          </span>
                          <h3 className="mt-2 text-base font-extrabold text-fg">
                            {item.card.title}
                          </h3>
                        </div>
                        <VideoDemoBadge demo={item.video_demo} />
                      </div>
                      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap gap-1.5">
                          {item.card.concepts.slice(0, 6).map((c) => (
                            <span
                              key={c}
                              className="rounded-full bg-inset px-2.5 py-0.5 text-[11px] text-muted"
                            >
                              #{c}
                            </span>
                          ))}
                        </div>
                        <button
                          onClick={() => setExpandedCard(isOpen ? null : item.card.card_id)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-accent"
                        >
                          <span>{isOpen ? '收起' : '展开要点'}</span>
                          {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                      {isOpen && (
                        <div className="mt-3 space-y-2 border-t border-contrast/[0.08] pt-3 text-xs text-subtle">
                          {payloadEntries.map((entry) => (
                            <div key={entry.key} className="rounded-2xl bg-inset p-3.5">
                              <div className="mb-1.5 text-[11px] font-bold text-accent/90">
                                {entry.label}
                              </div>
                              {entry.lines.length === 1 ? (
                                <div className="leading-relaxed text-secondary">
                                  {entry.lines[0]}
                                </div>
                              ) : (
                                <ul className="list-disc space-y-1 pl-4 leading-relaxed text-secondary">
                                  {entry.lines.map((line, i) => (
                                    <li key={i}>{line}</li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3">
                <div className="text-xs font-bold text-muted">
                  核心结论速览（{searchRes.claims.length}）
                </div>
                {searchRes.claims.map((cl) => (
                  <div key={cl.claim.claim_id} className="apple-card p-4 text-xs">
                    <div className="flex items-center justify-between font-bold text-accent">
                      <span>{cl.claim.concept}</span>
                      <span className="tabular-nums text-muted">{cl.citation.tag}</span>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-secondary">{cl.claim.stance}</p>
                    <div className="mt-2 text-[11px] text-faint">
                      适用：{cl.claim.applicable_context}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'books' && (
        <div className={`grid min-w-0 gap-4 ${embedded ? 'grid-cols-1' : 'lg:grid-cols-4'}`}>
          <div className={`flex min-w-0 gap-2 overflow-x-auto pb-1 ${embedded ? '' : 'lg:flex-col'}`}>
            {books.map((b) => (
              <button
                key={b.id}
                onClick={() => loadBook(b.id)}
                className={`shrink-0 rounded-2xl px-4 py-3 text-left text-xs font-bold transition ${embedded ? '' : 'lg:w-full'} ${
                  activeBook?.id === b.id
                    ? 'bg-[#CCFF00] text-black'
                    : 'bg-surface text-subtle hover:bg-contrast/10'
                }`}
              >
                <div>{b.title}</div>
                <div
                  className={`mt-0.5 text-[10px] tabular-nums ${
                    activeBook?.id === b.id ? 'text-black/60' : 'text-faint'
                  }`}
                >
                  {b.size_kb} KB
                </div>
              </button>
            ))}
          </div>

          <div className={`apple-card subtle-scroll min-w-0 p-6 sm:p-8 ${embedded ? '' : 'max-h-[75vh] overflow-y-auto lg:col-span-3'}`}>
            {loadingBook ? (
              <div className="py-12 text-center text-sm text-muted">正在加载专题手册...</div>
            ) : activeBook && parsedBook ? (
              <div>
                {(parsedBook.meta.category ||
                  parsedBook.meta.date_range ||
                  parsedBook.meta.source_article_count) && (
                  <div className="mb-5 flex flex-wrap items-center gap-2 border-b border-contrast/[0.08] pb-4 text-[11px] font-semibold text-muted">
                    {parsedBook.meta.category && (
                      <span className="rounded-full bg-[#CCFF00]/15 px-3 py-1 font-bold text-accent">
                        {parsedBook.meta.category}
                      </span>
                    )}
                    {parsedBook.meta.source_article_count && (
                      <span className="rounded-full bg-contrast/[0.06] px-3 py-1 text-subtle">
                        整合 {parsedBook.meta.source_article_count} 篇核心教学
                      </span>
                    )}
                    {parsedBook.meta.date_range && (
                      <span className="rounded-full bg-contrast/[0.06] px-3 py-1 tabular-nums text-muted">
                        {parsedBook.meta.date_range}
                      </span>
                    )}
                    {parsedBook.meta.version && (
                      <span className="rounded-full bg-contrast/[0.06] px-2.5 py-1 tabular-nums text-faint">
                        v{parsedBook.meta.version}
                      </span>
                    )}
                  </div>
                )}
                <div className="markdown-body text-sm">
                  <Markdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      table: ({ children }) => (
                        <div className="my-4 overflow-x-auto rounded-2xl border border-contrast/10">
                          <table>{children}</table>
                        </div>
                      ),
                      a: ({ href, children }) => {
                        if (!href || !/^https?:\/\//i.test(href)) {
                          return <span>{children}</span>;
                        }
                        return (
                          <a href={href} target="_blank" rel="noopener noreferrer">
                            {children}
                          </a>
                        );
                      },
                    }}
                  >
                    {parsedBook.body}
                  </Markdown>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
