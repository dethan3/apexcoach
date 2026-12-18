import { useEffect, useState } from 'react';
import Markdown from 'react-markdown';
import { BookOpen, ChevronDown, ChevronUp, Search } from 'lucide-react';
import { api } from '../api';
import { VideoDemoBadge } from '../components/VideoDemoBadge';

const DOMAINS = [
  { id: '', label: '全部学科' },
  { id: 'hypertrophy', label: '力量肌肥大' },
  { id: 'nutrition', label: '运动营养' },
  { id: 'rehab', label: '运动康复' },
  { id: 'recovery', label: '疲劳恢复' },
];

const HOT_QUERIES = ['卧推肩痛', '背阔肌发力', '一水肌酸', '三分化', '足背屈受限', '晨脉疲劳'];

export function WikiView() {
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

  async function runSearch(q = query, d = domain) {
    if (!q.trim()) return;
    setSearching(true);
    try {
      const res = await api.searchKnowledge(q, d || undefined);
      setSearchRes(res);
    } finally {
      setSearching(false);
    }
  }

  useEffect(() => {
    runSearch();
    api.listBooks().then((r) => {
      setBooks(r.books);
      if (r.books[0]) loadBook(r.books[0].id);
    });
  }, []);

  async function loadBook(bookId: string) {
    setLoadingBook(true);
    try {
      const b = await api.getBook(bookId);
      setActiveBook(b);
    } finally {
      setLoadingBook(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="inline-flex rounded-full bg-[#1C1C1E] p-1">
        <button
          onClick={() => setTab('search')}
          className={`flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-bold transition sm:text-sm ${
            tab === 'search' ? 'bg-[#CCFF00] text-black' : 'text-neutral-400 hover:text-white'
          }`}
        >
          <Search className="h-4 w-4" />
          <span>动作与诊断卡片</span>
        </button>
        <button
          onClick={() => setTab('books')}
          className={`flex items-center gap-1.5 rounded-full px-5 py-2 text-xs font-bold transition sm:text-sm ${
            tab === 'books' ? 'bg-[#CCFF00] text-black' : 'text-neutral-400 hover:text-white'
          }`}
        >
          <BookOpen className="h-4 w-4" />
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
              className="min-w-60 flex-1 rounded-full bg-[#1C1C1E] px-5 py-3 text-sm text-white outline-none ring-1 ring-white/10 focus:ring-[#CCFF00]"
            />
            <button type="submit" disabled={searching} className="volt-btn rounded-full px-6 py-3 text-sm">
              {searching ? '检索中...' : '混合检索'}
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
                    ? 'bg-white text-black'
                    : 'bg-[#1C1C1E] text-neutral-400 hover:text-white'
                }`}
              >
                {d.label}
              </button>
            ))}
            <span className="mx-1 text-neutral-700">|</span>
            {HOT_QUERIES.map((hq) => (
              <button
                key={hq}
                onClick={() => {
                  setQuery(hq);
                  runSearch(hq, domain);
                }}
                className="rounded-full bg-white/[0.06] px-3 py-1.5 text-[11px] font-semibold text-neutral-300 hover:bg-[#CCFF00] hover:text-black"
              >
                {hq}
              </button>
            ))}
          </div>

          {searchRes && (
            <div className="grid gap-4 lg:grid-cols-3">
              <div className="space-y-3 lg:col-span-2">
                <div className="text-[11px] font-black uppercase tracking-widest text-neutral-500">
                  KNOWLEDGE CARDS ({searchRes.cards.length})
                </div>
                {searchRes.cards.map((item) => {
                  const isOpen = expandedCard === item.card.card_id;
                  return (
                    <div key={item.card.card_id} className="apple-card p-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#CCFF00]">
                            {item.card.domain} · {item.card.card_type}
                          </span>
                          <h3 className="mt-2 text-base font-extrabold text-white">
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
                              className="rounded-full bg-black/50 px-2.5 py-0.5 text-[11px] text-neutral-400"
                            >
                              #{c}
                            </span>
                          ))}
                        </div>
                        <button
                          onClick={() => setExpandedCard(isOpen ? null : item.card.card_id)}
                          className="inline-flex items-center gap-1 text-xs font-bold text-[#CCFF00]"
                        >
                          <span>{isOpen ? '收起' : '展开要点'}</span>
                          {isOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                        </button>
                      </div>
                      {isOpen && (
                        <div className="mt-3 space-y-2 border-t border-white/[0.08] pt-3 text-xs text-neutral-300">
                          {Object.entries(item.card.payload).map(([k, v]) => (
                            <div key={k} className="rounded-2xl bg-black/50 p-3">
                              <div className="mb-1 text-[10px] font-bold uppercase text-neutral-500">
                                {k}
                              </div>
                              <div className="whitespace-pre-wrap leading-relaxed">
                                {typeof v === 'string' ? v : JSON.stringify(v, null, 2)}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3">
                <div className="text-[11px] font-black uppercase tracking-widest text-neutral-500">
                  ATOMIC CLAIMS ({searchRes.claims.length})
                </div>
                {searchRes.claims.map((cl) => (
                  <div key={cl.claim.claim_id} className="apple-card p-4 text-xs">
                    <div className="flex items-center justify-between font-bold text-[#CCFF00]">
                      <span>{cl.claim.concept}</span>
                      <span className="tabular-nums text-neutral-400">{cl.citation.tag}</span>
                    </div>
                    <p className="mt-1.5 leading-relaxed text-neutral-200">{cl.claim.stance}</p>
                    <div className="mt-2 text-[11px] text-neutral-500">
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
        <div className="grid gap-4 lg:grid-cols-4">
          <div className="flex gap-2 overflow-x-auto pb-1 lg:flex-col">
            {books.map((b) => (
              <button
                key={b.id}
                onClick={() => loadBook(b.id)}
                className={`shrink-0 rounded-2xl px-4 py-3 text-left text-xs font-bold transition lg:w-full ${
                  activeBook?.id === b.id
                    ? 'bg-[#CCFF00] text-black'
                    : 'bg-[#1C1C1E] text-neutral-300 hover:bg-white/10'
                }`}
              >
                <div>{b.title}</div>
                <div
                  className={`mt-0.5 text-[10px] tabular-nums ${
                    activeBook?.id === b.id ? 'text-black/60' : 'text-neutral-500'
                  }`}
                >
                  {b.size_kb} KB
                </div>
              </button>
            ))}
          </div>

          <div className="apple-card max-h-[75vh] overflow-y-auto p-6 sm:p-8 lg:col-span-3">
            {loadingBook ? (
              <div className="py-12 text-center text-sm text-neutral-400">正在加载专题手册...</div>
            ) : activeBook ? (
              <div className="markdown-body text-sm">
                <Markdown>{activeBook.content}</Markdown>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
