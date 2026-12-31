import { useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Calendar, Dumbbell, TrendingUp } from 'lucide-react';

const SLIDES = [
  {
    title: '你的健身训练助手',
    description: '安排每周训练计划，记录每组重量和次数，回看自己的训练进步。',
    Illustration: WelcomeIllustration,
  },
  {
    title: '安排每周训练',
    description: '按你的训练目标、现有器械和每周可练天数，排好训练和休息。',
    Illustration: ScheduleIllustration,
  },
  {
    title: '记录每一组',
    description: '记下重量和次数，完成一组就开始休息计时。下次练时还能对照上一次的记录。',
    Illustration: SetIllustration,
  },
  {
    title: '看见训练进步',
    description: '回看力量、训练容量和体重的变化，了解这段时间练得怎么样。',
    Illustration: ProgressIllustration,
  },
];

function WelcomeIllustration() {
  return (
    <div className="relative grid h-46 place-items-center sm:h-52">
      <div className="absolute size-39 rounded-full border border-accent/15 bg-[#CCFF00]/5" />
      <div className="absolute size-31 rounded-full border border-accent/25" />
      <img src="/pwa-icon.svg?v=2" alt="" className="intro-brand relative size-22 rounded-[26px] shadow-2xl" />
    </div>
  );
}

function ScheduleIllustration() {
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Calendar className="size-4 text-accent" />
          一周计划
        </div>
        <span className="text-xs font-semibold text-muted">每周 3 练</span>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {['一', '二', '三', '四', '五', '六', '日'].map((day, index) => {
          const trainingDay = index === 0 || index === 2 || index === 4;
          return (
            <div
              key={day}
              className={`flex h-11 flex-col items-center justify-center gap-0.5 rounded-lg text-xs font-bold ${
                trainingDay ? 'bg-[#CCFF00] text-black' : 'bg-contrast/[0.07] text-muted'
              }`}
            >
              <span>{day}</span>
              <span className="text-[10px] font-medium">{trainingDay ? '练' : '休'}</span>
            </div>
          );
        })}
      </div>
      <div>
        <div className="mb-1.5 text-xs font-semibold text-muted">本周安排</div>
        <div className="grid grid-cols-3 gap-1.5 text-center text-xs font-semibold">
          {['上肢训练', '下肢训练', '全身训练'].map((label) => (
            <span key={label} className="rounded-lg bg-contrast/[0.07] px-1 py-2">{label}</span>
          ))}
        </div>
      </div>
    </>
  );
}

function SetIllustration() {
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold">
          <Dumbbell className="size-4 text-accent" />
          哑铃卧推
        </div>
        <span className="text-xs font-semibold text-muted">第 2 组</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {[{ label: '重量', value: '22.5', unit: 'kg' }, { label: '次数', value: '10', unit: '次' }].map(({ label, value, unit }) => (
          <div key={label} className="rounded-xl bg-contrast/[0.07] px-3 py-2">
            <div className="text-xs text-muted">{label}</div>
            <div className="mt-0.5 text-xl font-black tabular-nums">
              {value} <span className="text-xs font-semibold text-muted">{unit}</span>
            </div>
          </div>
        ))}
      </div>
      <div>
        <div className="mb-1.5 flex justify-between text-xs font-semibold text-muted">
          <span>组间休息</span>
          <span className="tabular-nums text-accent">01:30</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-contrast/10">
          <div className="h-full w-2/3 rounded-full bg-[#CCFF00]" />
        </div>
      </div>
    </>
  );
}

function ProgressIllustration() {
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold">
          <TrendingUp className="size-4 text-accent" />
          训练容量
        </div>
        <span className="text-xs font-semibold text-muted">最近 4 周</span>
      </div>
      <div className="grid h-28 grid-cols-4 items-stretch gap-3">
        {[38, 53, 46, 79].map((height, index) => (
          <div key={height} className="flex min-h-0 flex-col items-center gap-1.5">
            <div className="flex w-full min-h-0 flex-1 items-end rounded-lg bg-contrast/[0.07] px-1.5 pb-1.5">
              <span
                style={{ height: `${height}%` }}
                className={`w-full rounded-md ${index === 3 ? 'bg-[#CCFF00]' : 'bg-[#CCFF00]/35'}`}
              />
            </div>
            <span className="text-[10px] text-muted">第 {index + 1} 周</span>
          </div>
        ))}
      </div>
    </>
  );
}

export function LandingView({ onFinish }: { onFinish: (openWizard?: boolean) => void }) {
  const [step, setStep] = useState(0);
  const [direction, setDirection] = useState<'forward' | 'back'>('forward');
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const { title, description, Illustration } = SLIDES[step]!;
  const first = step === 0;
  const last = step === SLIDES.length - 1;

  function moveTo(next: number) {
    setDirection(next > step ? 'forward' : 'back');
    setStep(next);
  }

  return (
    <main className="flex min-h-[100svh] flex-col bg-canvas text-fg safe-pt">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col px-5 sm:px-6">
        <header className="flex items-center justify-between gap-4 pt-3">
          <span className="text-sm font-black italic tracking-tight">
            APEX<span className="text-accent">COACH</span>
          </span>
          <button
            type="button"
            onClick={() => onFinish(false)}
            className="min-h-11 rounded-full px-2 text-sm font-semibold text-subtle transition hover:text-fg"
          >
            跳过
          </button>
        </header>

        <section
          className="flex flex-1 touch-pan-y flex-col justify-center py-5"
          aria-live="polite"
          aria-atomic="true"
          onTouchStart={(event) => {
            const touch = event.changedTouches[0];
            if (touch) touchStart.current = { x: touch.clientX, y: touch.clientY };
          }}
          onTouchCancel={() => { touchStart.current = null; }}
          onTouchEnd={(event) => {
            const start = touchStart.current;
            const touch = event.changedTouches[0];
            touchStart.current = null;
            if (!start || !touch) return;
            const dx = touch.clientX - start.x;
            const dy = touch.clientY - start.y;
            if (Math.abs(dx) < 45 || Math.abs(dx) <= Math.abs(dy)) return;
            if (dx < 0 && !last) moveTo(step + 1);
            if (dx > 0 && !first) moveTo(step - 1);
          }}
        >
          <div className="sr-only">第 {step + 1} 屏，共 {SLIDES.length} 屏</div>
          <div key={step} className="intro-slide space-y-5" data-direction={direction}>
            <div
              aria-hidden="true"
              className={first
                ? 'relative isolate'
                : 'intro-illustration relative isolate flex h-48 flex-col justify-between gap-3 overflow-hidden rounded-[20px] bg-surface p-4 sm:h-52 sm:p-5'}
            >
              <Illustration />
            </div>
            <div className={`space-y-2 ${first ? 'text-center' : ''}`}>
              <h1 className="text-[28px] font-bold tracking-tight sm:text-4xl">{title}</h1>
              <p className="text-[14px] leading-relaxed text-muted sm:text-base">{description}</p>
            </div>
          </div>
        </section>

        {last ? (
          <footer className="safe-pb-dock space-y-2.5">
            <button
              type="button"
              onClick={() => onFinish(true)}
              className="volt-btn flex min-h-12 w-full items-center justify-center gap-2 rounded-full text-[15px]"
            >
              <span>立即定制我的计划</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onFinish(false)}
              className="flex min-h-10 w-full items-center justify-center text-[13px] font-medium text-muted transition hover:text-fg"
            >
              先逛逛首页
            </button>
          </footer>
        ) : (
          <footer className="safe-pb-dock grid grid-cols-[3.5rem_1fr_3.5rem] items-center gap-3">
            {!first ? (
              <button
                type="button"
                aria-label="返回上一步"
                onClick={() => moveTo(step - 1)}
                className="flex size-12 items-center justify-center rounded-full bg-surface text-fg transition active:scale-95"
              >
                <ArrowLeft className="size-5" aria-hidden="true" />
              </button>
            ) : (
              <span />
            )}
            <div aria-hidden="true" className="flex justify-center gap-1.5">
              {SLIDES.map((slide, index) => (
                <span
                  key={slide.title}
                  className={`h-1.5 rounded-full transition-[width,background-color] motion-reduce:transition-none ${
                    step === index ? 'w-5 bg-[#CCFF00]' : 'w-1.5 bg-contrast/25'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              aria-label="继续"
              onClick={() => moveTo(step + 1)}
              className="volt-btn flex size-14 items-center justify-center rounded-full"
            >
              <ArrowRight className="size-6" aria-hidden="true" />
            </button>
          </footer>
        )}
      </div>
    </main>
  );
}
