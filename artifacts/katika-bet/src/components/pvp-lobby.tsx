import { Link } from 'wouter';
import {
  ArrowRight,
  Gamepad2,
  ShieldCheck,
  Swords,
} from 'lucide-react';
import { BallStatusHud } from '@/components/ball-status-pill';

const PVP_GAMES = [
  {
    id: 'pool',
    href: '/games/pool',
    emoji: '🎱',
    meta: '1v1 Skill · 1 ⚽ ranked',
    title: '8-Ball Pool',
    description:
      'Classic billiards physics. Aim cue spin, clear solids or stripes, and pocket the 8-ball. Ranked costs 1 daily ball; practice is always free.',
    features: ['1 ⚽ Daily Ranked Entry', 'Unlimited Free Practice', 'No Real-Money Stakes'],
    ctaLabel: 'Open Pool',
  },
  {
    id: 'wheel',
    href: '/games/wheel',
    emoji: '🎡',
    meta: '3-Min Cycle · Equal Slice',
    title: 'Wheel of Fortune',
    description:
      'Join every 3-minute round with an equal 1-ball slice alongside other players. Winner takes bragging rights — zero real-money stakes.',
    features: ['Equal 1-Ball Odds', '3-Min Auto Spin', 'Practice Round Free'],
    ctaLabel: 'Open Wheel',
  },
  {
    id: 'penalty',
    href: '/games/penalty',
    emoji: '⚽',
    meta: '3D Shootout · 5 Kicks',
    title: 'Penalty Shootout',
    description:
      'Full 3D penalty arena with team kits and kick/save duels. Enter ranked play for 1 daily ball or sharpen your aim in free vs AI practice.',
    features: ['1 ⚽ Ranked Shootout', 'Free vs AI Practice', 'Mobile Touch Controls'],
    ctaLabel: 'Open Penalty',
  },
  {
    id: 'fantasy',
    href: '/fantasy',
    emoji: '🏟️',
    meta: 'European Leagues · Free Entry',
    title: 'Fantasy Football',
    description:
      'Pick a 15-player European squad for the gameweek ahead, trade players on the supply-and-demand market, and earn traditional fantasy points.',
    features: ['Free Entry ($0)', 'Virtual $100.0M Budget', 'Traditional Scoring'],
    ctaLabel: 'Open Fantasy',
  },
] as const;

export function PvPLobby() {
  return (
    <div className="p-4 lg:p-8 max-w-5xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#0E1318] p-6 lg:p-8 shadow-xl space-y-4">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="font-mono text-xs text-[#4ADE80] mb-1.5 flex items-center gap-1.5">
              <Swords size={13} />
              <span>Free-to-Play PvP Arena · 00:00–23:59:59 UTC</span>
            </p>
            <h1 className="text-2xl lg:text-3xl font-extrabold tracking-tight font-display text-white [text-wrap:balance]">
              Choose a Game
            </h1>
            <p className="mt-1.5 text-sm text-slate-300 max-w-xl leading-relaxed">
              Every signed-in player gets 1 free ⚽ ball each UTC day to enter ranked PvP. Unused balls burst at 23:59:59 UTC and refresh at 00:00 UTC.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 font-mono text-xs text-slate-400 whitespace-nowrap shrink-0">
            <ShieldCheck size={14} className="text-[#4ADE80]" />
            No real-money stakes on PvP
          </span>
        </div>

        <BallStatusHud />
      </div>

      {/* Games Grid */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-white flex items-center gap-2">
            <Gamepad2 size={16} className="text-[#4ADE80]" />
            <span>Live Games</span>
          </h2>
          <span className="font-mono text-xs text-slate-400">
            Practice modes cost 0 ⚽
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {PVP_GAMES.map((game) => (
            <Link
              key={game.id}
              href={game.href}
              className="group rounded-2xl border border-white/[0.08] bg-[#0E1318] hover:border-[#22C55E]/50 hover:bg-[#121820] p-6 transition-colors flex flex-col justify-between shadow-lg"
            >
              <div>
                <p className="font-mono text-xs text-slate-400 mb-3">{game.meta}</p>

                <div className="flex items-start gap-4">
                  <div className="grid h-12 w-12 place-items-center rounded-xl bg-[#080C0F] border border-white/[0.08] text-2xl shrink-0">
                    <span aria-hidden="true">{game.emoji}</span>
                  </div>
                  <div>
                    <h3 className="text-lg font-bold font-display text-white group-hover:text-[#4ADE80] transition-colors">
                      {game.title}
                    </h3>
                    <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
                      {game.description}
                    </p>
                  </div>
                </div>

                <p className="mt-4 font-mono text-[11px] text-slate-300">
                  {game.features.join(' · ')}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-white/[0.06] flex items-center justify-between gap-3">
                <span className="font-mono text-[11px] text-slate-400">
                  {game.id === 'fantasy' ? 'Free entry' : '1 ⚽ ranked · 0 ⚽ practice'}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#22C55E] group-hover:bg-[#16A34A] px-4 py-2 text-xs font-bold text-black transition-colors whitespace-nowrap shrink-0">
                  <span>{game.ctaLabel}</span>
                  <ArrowRight size={14} />
                </span>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
