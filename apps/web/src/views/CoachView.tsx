import { useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Send, Sparkles } from 'lucide-react';
import { api } from '../api';

interface Props {
  userId: string;
}

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
}

const QUICK_PROMPTS = [
  '卧推肩前侧紧怎么热身调整？',
  '今晚聚餐吃火锅，明天碳水怎么调整？',
  '一水肌酸减脂期要停吗？',
  '深蹲脚后跟容易抬起怎么办？',
];

export function CoachView({ userId }: Props) {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      content:
        '你好，你的训练档案、当前课表与近期打卡已同步。遇到动作不适、器械替换或饮食调整，直接告诉我。',
    },
  ]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  async function handleSend(text?: string) {
    const q = (text ?? input).trim();
    if (!q || loading) return;
    setInput('');
    const historySnapshot = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
    setMessages([
      ...messages,
      { role: 'user', content: q },
      { role: 'assistant', content: '' },
    ]);
    setLoading(true);
    try {
      let acc = '';
      await api.askCoachStream(
        {
          question: q,
          user_id: userId,
          history: historySnapshot,
        },
        (delta) => {
          acc += delta;
          setMessages((prev) => {
            if (prev.length === 0) return prev;
            const copy = [...prev];
            copy[copy.length - 1] = { role: 'assistant', content: acc };
            return copy;
          });
        },
      );
      if (!acc) {
        setMessages((prev) => {
          const copy = [...prev];
          copy[copy.length - 1] = { role: 'assistant', content: '暂无匹配内容，换个问法试试。' };
          return copy;
        });
      }
    } catch (err) {
      setMessages((prev) => {
        const copy = [...prev];
        copy[copy.length - 1] = {
          role: 'assistant',
          content: `请求失败：${err instanceof Error ? err.message : String(err)}`,
        };
        return copy;
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="apple-card mx-auto flex h-[calc(100vh-11rem)] max-w-3xl flex-col overflow-hidden md:h-[calc(100vh-8.5rem)]">
      {/* Header */}
      <div className="flex shrink-0 items-center gap-3 border-b border-white/[0.08] px-5 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#CCFF00] text-black">
          <Sparkles className="h-4 w-4" />
        </div>
        <div>
          <div className="text-sm font-black tracking-tight text-white">智能私教</div>
          <div className="text-[11px] text-neutral-400">
            结合你的档案、课表与多学科知识库实时解答
          </div>
        </div>
      </div>

      {/* Centered Message Stream */}
      <div className="subtle-scroll flex-1 space-y-3.5 overflow-y-auto px-5 py-5">
        {messages.map((m, idx) => (
          <div
            key={idx}
            className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm ${
                m.role === 'user'
                  ? 'bg-[#CCFF00] font-semibold text-black'
                  : 'border border-white/[0.08] bg-white/[0.03] text-neutral-200'
              }`}
            >
              {m.role === 'user' ? (
                m.content
              ) : (
                <div className="markdown-body text-sm">
                  <Markdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      table: ({ children }) => (
                        <div className="my-3 overflow-x-auto rounded-xl border border-white/10">
                          <table>{children}</table>
                        </div>
                      ),
                    }}
                  >
                    {m.content}
                  </Markdown>
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && messages[messages.length - 1]?.content === '' && (
          <div className="inline-block rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-xs text-neutral-400">
            正在结合档案与知识库分析...
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input Footer */}
      <div className="shrink-0 border-t border-white/[0.08] p-4">
        <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto pb-0.5">
          {QUICK_PROMPTS.map((qp) => (
            <button
              key={qp}
              type="button"
              onClick={() => handleSend(qp)}
              className="shrink-0 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs text-neutral-300 transition hover:border-[#CCFF00]/40 hover:text-white"
            >
              {qp}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="输入训练、饮食或动作不适问题..."
            className="h-11 flex-1 rounded-full border border-white/10 bg-white/[0.04] px-4 text-sm text-white outline-none focus:border-[#CCFF00]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="发送"
            className="volt-btn flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition active:scale-95 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
