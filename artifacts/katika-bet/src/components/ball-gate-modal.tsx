import { Link } from 'wouter';

export function BallGateModal({
  open,
  onClose,
  expiresAt,
}: {
  open: boolean;
  onClose: () => void;
  expiresAt?: string;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div className="w-full max-w-sm space-y-4 rounded-3xl border border-white/10 bg-[#0E1318] p-6 text-center shadow-2xl">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#22C55E]/15 text-4xl">
          ⚽
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase tracking-widest text-[#35D399]">Free to play</p>
          <h2 className="mt-1 text-xl font-black text-white">Need 1 ⚽ to play</h2>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            SIDEBET PvP runs on daily balls — not real money. You get <strong className="text-white">1 ⚽</strong> every day
            at <strong className="text-white">00:00 UTC</strong>. It bursts at <strong className="text-white">23:59 UTC</strong>.
          </p>
          {expiresAt ? (
            <p className="mt-2 font-mono text-[10px] text-slate-500">Next drop after {expiresAt.slice(0, 10)} 00:00 UTC</p>
          ) : null}
        </div>
        <div className="rounded-2xl border border-white/10 bg-black/40 p-3 text-left text-[11px] text-slate-300">
          <div className="flex justify-between">
            <span>Daily grant</span>
            <span className="font-bold text-white">1 ⚽</span>
          </div>
          <div className="mt-1 flex justify-between">
            <span>Cost per PvP game</span>
            <span className="font-bold text-white">1 ⚽</span>
          </div>
          <div className="mt-1 flex justify-between">
            <span>Cash stakes</span>
            <span className="font-bold text-[#35D399]">Off</span>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-2xl bg-[#22C55E] py-3 text-xs font-black text-black"
        >
          Got it
        </button>
        <Link href="/pvp" onClick={onClose} className="block text-xs text-slate-400 hover:text-white">
          Back to PvP lobby
        </Link>
      </div>
    </div>
  );
}
