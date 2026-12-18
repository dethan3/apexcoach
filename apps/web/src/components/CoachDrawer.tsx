import { useState } from 'react';
import Markdown from 'react-markdown';
import { MessageSquareText, Send, Sparkles, X } from 'lucide-react';
import { api } from '../api';

interface Props {
  userId: string;
  llmConfigured: boolean;
}

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
}

const QUICK_PROMPTS = [
  '卧推肩前侧紧怎么热身调整？',
  '今晚聚餐吃火锅怎么补救？',
  '一水肌酸减脂期要停吗？',
];

export function CoachDrawer({ userId, llmConfigured }: Props) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      content:
        '随时待命。你的档案、当前课表与近 10 天打卡已同步，遇到动作不适或临时状况直接问我。',
    },
  ]);

  async function handleSend(text?: string) {
    const q = (text ?? input).trim();
    if (!q || loading) return;
    setInput('');
    const nextHistory = [...messages, { role: 'user' as const, content: q }];
    setMessages(nextHistory);
    setLoading(true);
    try {
      const res = await api.askCoach({
        question: q,
        user_id: userId,
        history: messages.slice(-6).map((m) => ({ role: m.role, content: m.content })),
      });
      setMessages([...nextHistory, { role: 'assistant', content: res.text }]);
    } catch (err) {
      setMessages([
        ...nextHistory,
        { role: 'assistant', content: `请求失败：${err instanceof Error ? err.message : String(err)}` },
      ]);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        aria-label="问教练"
        className="volt-btn fixed right-4 bottom-24 z-40 flex items-center gap-2 rounded-full px-4 py-3 text-sm shadow-2xl shadow-[#CCFF00]/20 transition active:scale-95 md:right-6 md:bottom-6"
      >
        <MessageSquareText className="h-4 w-4" />
        <span>问教练</span>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-md">
          <div className="flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#111113] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/[0.08] px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#CCFF00] text-black">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <div className="text-sm font-black tracking-tight text-white">APEX COACH</div>
                  <div className="text-[11px] text-neutral-400">
                    {llmConfigured ? 'AI 私教在线' : '离线知识库直查模式'}
                  </div>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="rounded-full bg-white/10 p-1.5 text-neutral-300 hover:bg-white/20 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {messages.map((m, idx) => (
                <div
                  key={idx}
                  className={`rounded-2xl px-4 py-3 text-sm ${
                    m.role === 'user'
                      ? 'ml-10 bg-[#CCFF00] font-semibold text-black'
                      : 'mr-6 bg-[#1C1C1E] text-neutral-200'
                  }`}
                >
                  {m.role === 'user' ? (
                    m.content
                  ) : (
                    <div className="markdown-body text-sm">
                      <Markdown>{m.content}</Markdown>
                    </div>
                  )}
                </div>
              ))}
              {loading && (
                <div className="mr-6 rounded-2xl bg-[#1C1C1E] px-4 py-3 text-xs text-neutral-400">
                  正在结合档案与多学科知识库分析...
                </div>
              )}
            </div>

            <div className="border-t border-white/[0.08] p-3.5 safe-pb">
              <div className="mb-2.5 flex gap-1.5 overflow-x-auto pb-1">
                {QUICK_PROMPTS.map((qp) => (
                  <button
                    key={qp}
                    onClick={() => handleSend(qp)}
                    className="shrink-0 rounded-full bg-white/[0.07] px-3 py-1.5 text-xs text-neutral-300 hover:bg-white/15 hover:text-white"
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
                  placeholder="问动作、饮食或关节不适..."
                  className="flex-1 rounded-full bg-[#1C1C1E] px-4 py-2.5 text-sm text-white outline-none ring-1 ring-white/10 focus:ring-[#CCFF00]"
                />
                <button
                  type="submit"
                  disabled={loading || !input.trim()}
                  className="volt-btn flex h-10 w-10 items-center justify-center rounded-full disabled:opacity-40"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
