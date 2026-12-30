import { Link } from 'wouter';
import {
  ArrowRight,
  Gamepad2,
  ShieldCheck,
  Swords,
  Zap,
} from 'lucide-react';

const PVP_GAMES = [
  {
    id: 'pool',
    href: '/games/pool',
    emoji: '🎱',
    badge: '1V1 SKILL',
    subtitle: 'Real-Time Table',
    title: '8-Ball Pool',
    description:
      'Classic billiards physics. Aim cue spin, sink solids or stripes, and pocket the 8-ball. Costs 1 ⚽ per match. Free practice still available.',
    accent: '#22C55E',
    features: ['1 ⚽ per match', 'Free practice', 'No cash stakes'],
    ctaLabel: 'Open 8-Ball Pool',
  },
  {
    id: 'wheel',
    href: '/games/wheel',
    emoji: '🎡',
    badge: '3-MIN CYCLE',
    subtitle: 'Pot Share Pool',
    title: 'Wheel of Fortune',
    description:
      'Enter with 1 ⚽. Wheel auto-spins; free-to-play pot shares — no crypto stakes.',
    accent: '#FACC15',
    features: ['1 ⚽ entry', '3-min rounds', 'No real money'],
    ctaLabel: 'Enter Wheel of Fortune',
  },
  {
    id: 'penalty',
    href: '/games/penalty',
    emoji: '⚽',
    badge: '3D SHOOTOUT',
    subtitle: '5 Kicks + Sudden Death',
    title: 'Penalty Shootout',
    description:
      'Cartoon 3D penalty arena with rigged footballers. Play 5-kick Sudden Death vs AI, Local 2-Player, or Arcade Levels inside.',
    accent: '#38BDF8',
    features: ['1 ⚽ per run', '5 kicks + SD', 'Local 2-player'],
    ctaLabel: 'Enter Penalty Arena',
  },
  {
    id: 'fantasy',
    href: '/fantasy',
    emoji: '🏟️',
    badge: 'EUROPE LEAGUE',
    subtitle: 'Squad & Market',
    title: 'Fantasy Football',
    description:
      'Pick a 15-player European squad for the week ahead, trade players on a live supply-and-demand marketplace, and earn traditional fantasy points.',
    accent: '#22C55E',
    features: ['Free fantasy budget', 'Trade for fun', 'FPL-style scoring'],
    ctaLabel: 'Open Fantasy Football',
  },
] as const;

export function PvPLobby() {
  return (
    <div className="p-4 lg:p-8 max-w-5xl mx-auto space-y-6">
      <div className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0E1318] p-6 lg:p-8 shadow-2xl">
        <div
          className="pointer-events-none absolute -top-24 -left-24 h-64 w-64 rounded-full blur-[100px] opacity-25"
          style={{ background: '#22C55E' }}
        />
        <div
          className="pointer-events-none absolute -bottom-24 -right-24 h-64 w-64 rounded-full blur-[120px] opacity-20"
          style={{ background: '#EC4899' }}
        />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-[#35D399]">
              Free to play · 1 ⚽ / day (00:00–23:59 UTC)
            </p>
            <div className="flex items-center gap-2 mb-2">
              <Swords size={18} className="text-[#22C55E]" />
              <h1 className="text-2xl lg:text-3xl font-black font-display text-white tracking-tight">
                Free PvP · ⚽ daily ball
              </h1>
            </div>
            <p className="text-sm text-slate-400 max-w-lg leading-relaxed">
              Skill games on one daily ball — not cash. Sign in, claim your ⚽ at 00:00 UTC, play before it bursts at 23:59 UTC.
            </p>
          </div>
          <div className="flex flex-col gap-2 shrink-0">
            <div className="rounded-2xl border border-white/10 bg-black/40 px-4 py-3 text-left">
              <p className="text-[10px] font-mono text-slate-500 uppercase">Entry currency</p>
              <p className="text-lg font-black text-white">1 ⚽ / match</p>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {PVP_GAMES.map((game) => (
          <Link
            key={game.id}
            href={game.href}
            className="group rounded-3xl border border-white/[0.08] bg-[#0E1318] p-5 hover:border-[#22C55E]/40 transition-200 flex flex-col justify-between shadow-xl"
          >
            <div>
              <div className="flex items-center justify-between mb-4">
                <span
                  className="rounded-full px-2.5 py-0.5 text-[10px] font-mono font-bold"
                  style={{
                    background: `${game.accent}20`,
                    color: game.accent,
                    border: `1px solid ${game.accent}40`,
                  }}
                >
                  {game.badge}
                </span>
                <span className="text-[11px] font-mono text-slate-400">{game.subtitle}</span>
              </div>

              <div className="flex items-start gap-4">
                <div className="grid h-14 w-14 place-items-center rounded-2xl bg-[#080C0F] border border-white/10 text-3xl shrink-0 shadow-inner group-hover:scale-105 transition-transform">
                  {game.emoji}
                </div>
                <div>
                  <h3 className="text-lg font-extrabold font-display text-white group-hover:text-[#4ADE80] transition-colors">
                    {game.title}
                  </h3>
                  <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">{game.description}</p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {game.features.map((feat) => (
                  <span
                    key={feat}
                    className="rounded-xl border border-white/5 bg-[#080C0F] px-2.5 py-1 text-[10px] font-mono text-slate-300"
                  >
                    {feat}
                  </span>
                ))}
              </div>
            </div>

            <div className="mt-5 pt-4 border-t border-white/5 flex items-center justify-between">
              <span className="text-[11px] font-mono text-slate-400">1 ⚽ entry · free to play</span>
              <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#22C55E] group-hover:bg-[#16A34A] px-4 py-2 text-xs font-black text-black shadow-md shadow-[#22C55E]/20 transition-all">
                <span>{game.ctaLabel}</span>
                <ArrowRight size={14} />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
