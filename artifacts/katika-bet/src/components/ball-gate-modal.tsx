import { Clock, Play, X } from 'lucide-react';
import { useBallEconomy } from '@/hooks/use-ball-economy';

interface BallGateModalProps {
  isOpen: boolean;
  onClose: () => void;
  gameTitle?: string;
  onPractice?: () => void;
}

export function BallGateModal({
  isOpen,
  onClose,
  gameTitle = 'this ranked match',
  onPractice,
}: BallGateModalProps) {
  const { countdownLabel, utcDate, status } = useBallEconomy();

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-sm rounded-2xl border border-white/[0.1] bg-[#0D1217] p-6 text-center shadow-2xl space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="absolute right-3.5 top-3.5 grid h-9 w-9 place-items-center rounded-xl text-slate-400 hover:bg-white/5 hover:text-white transition-colors"
        >
          <X size={16} />
        </button>

        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-amber-400/30 bg-amber-500/10 text-3xl">
          <span aria-hidden="true">⚽</span>
        </div>

        <div className="space-y-1.5">
          <p className="font-mono text-xs text-amber-300">
            Daily pass used · {utcDate}
          </p>
          <h2 className="font-display text-xl font-bold text-white">
            Need 1 daily ball
          </h2>
          <p className="text-xs leading-relaxed text-slate-300">
            Every player receives 1 free ball per UTC day (00:00–23:59:59 UTC) to enter {gameTitle}. Today&apos;s ball has already been spent{status.consumedGame ? ` on ${status.consumedGame}` : ''}.
          </p>
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#070B0E] p-3.5 space-y-2 text-left text-xs">
          <div className="flex items-center justify-between text-slate-400">
            <span>Next ball in</span>
            <span className="inline-flex items-center gap-1.5 font-mono font-semibold text-white tabular-nums">
              <Clock size={12} className="text-amber-300" />
              {countdownLabel} UTC
            </span>
          </div>
          <div className="flex items-center justify-between border-t border-white/[0.06] pt-2 text-slate-400">
            <span>Daily cycle</span>
            <span className="font-mono text-slate-200">00:00–23:59:59 UTC</span>
          </div>
          <div className="flex items-center justify-between border-t border-white/[0.06] pt-2 text-slate-400">
            <span>Practice mode</span>
            <span className="font-semibold text-[#4ADE80]">Unlimited · Free</span>
          </div>
        </div>

        <div className="space-y-2">
          {onPractice && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onPractice();
              }}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#22C55E] px-4 py-2.5 text-xs font-bold text-black hover:bg-[#16A34A] transition-colors whitespace-nowrap"
            >
              <Play size={14} />
              <span>Play Practice (Free)</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] w-full rounded-xl border border-white/[0.08] bg-[#121820] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-[#18222B] transition-colors"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
