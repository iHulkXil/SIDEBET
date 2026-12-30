import { useState } from 'react';
import {
  ArrowLeftRight,
  Check,
  Loader2,
  Shield,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import {
  FORMATION_SLOTS,
  formatM,
  type FormationKey,
  type ManagerSquadRecord,
  type PlayerPosition,
  type PlayerPublicView,
} from '@/lib/fantasy-api';
import { ClubJersey } from './fantasy-shared';

interface PitchViewProps {
  squad: ManagerSquadRecord;
  playersById: Map<string, PlayerPublicView>;
  formations: FormationKey[];
  busy: boolean;
  onAutoFill: () => void;
  onSaveLineup: (payload: {
    formation: FormationKey;
    startingIds: string[];
    benchIds: string[];
    captainId: string;
    viceCaptainId: string;
  }) => Promise<void>;
  onSelectPlayer: (player: PlayerPublicView) => void;
  onBrowsePosition: (pos: PlayerPosition) => void;
}

export function PitchView({
  squad,
  playersById,
  formations,
  busy,
  onAutoFill,
  onSaveLineup,
  onSelectPlayer,
  onBrowsePosition,
}: PitchViewProps) {
  const [formation, setFormation] = useState<FormationKey>(squad.formation);
  const [startingIds, setStartingIds] = useState<string[]>(squad.startingIds);
  const [benchIds, setBenchIds] = useState<string[]>(squad.benchIds);
  const [captainId, setCaptainId] = useState<string>(squad.captainId);
  const [viceCaptainId, setViceCaptainId] = useState<string>(squad.viceCaptainId);
  const [swapSourceId, setSwapSourceId] = useState<string | null>(null);
  const [activeActionId, setActiveActionId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Keep local draft synced when server squad membership changes (e.g. buy/sell/auto-fill)
  const serverKey = `${squad.squadIds.join(',')}|${squad.startingIds.join(',')}|${squad.benchIds.join(',')}|${squad.formation}|${squad.captainId}|${squad.viceCaptainId}`;
  const [lastServerKey, setLastServerKey] = useState(serverKey);
  if (serverKey !== lastServerKey) {
    setLastServerKey(serverKey);
    setFormation(squad.formation);
    setStartingIds(squad.startingIds);
    setBenchIds(squad.benchIds);
    setCaptainId(squad.captainId);
    setViceCaptainId(squad.viceCaptainId);
    setSwapSourceId(null);
    setActiveActionId(null);
  }

  const dirty =
    formation !== squad.formation ||
    captainId !== squad.captainId ||
    viceCaptainId !== squad.viceCaptainId ||
    startingIds.join(',') !== squad.startingIds.join(',') ||
    benchIds.join(',') !== squad.benchIds.join(',');

  const starters = startingIds
    .map((id) => playersById.get(id))
    .filter((p): p is PlayerPublicView => Boolean(p));
  const bench = benchIds
    .map((id) => playersById.get(id))
    .filter((p): p is PlayerPublicView => Boolean(p));

  const rowGK = starters.filter((p) => p.position === 'GK');
  const rowDEF = starters.filter((p) => p.position === 'DEF');
  const rowMID = starters.filter((p) => p.position === 'MID');
  const rowFWD = starters.filter((p) => p.position === 'FWD');

  const req = FORMATION_SLOTS[formation];
  const isFullSquad = squad.squadIds.length === 15;

  const handleFormationChange = (nextFm: FormationKey) => {
    const target = FORMATION_SLOTS[nextFm];
    const allOwned = squad.squadIds
      .map((id) => playersById.get(id))
      .filter((p): p is PlayerPublicView => Boolean(p));

    const sortPref = (a: PlayerPublicView, b: PlayerPublicView) => {
      const aStart = startingIds.includes(a.id) ? 1 : 0;
      const bStart = startingIds.includes(b.id) ? 1 : 0;
      if (aStart !== bStart) return bStart - aStart;
      return b.form - a.form;
    };

    const gks = allOwned.filter((p) => p.position === 'GK').sort(sortPref);
    const defs = allOwned.filter((p) => p.position === 'DEF').sort(sortPref);
    const mids = allOwned.filter((p) => p.position === 'MID').sort(sortPref);
    const fwds = allOwned.filter((p) => p.position === 'FWD').sort(sortPref);

    if (
      gks.length >= 1 &&
      defs.length >= target.def &&
      mids.length >= target.mid &&
      fwds.length >= target.fwd
    ) {
      const nextStart = [
        gks[0].id,
        ...defs.slice(0, target.def).map((p) => p.id),
        ...mids.slice(0, target.mid).map((p) => p.id),
        ...fwds.slice(0, target.fwd).map((p) => p.id),
      ];
      const nextStartSet = new Set(nextStart);
      const nextBench = squad.squadIds.filter((id) => !nextStartSet.has(id));
      setFormation(nextFm);
      setStartingIds(nextStart);
      setBenchIds(nextBench);
      if (!nextStart.includes(captainId)) setCaptainId(nextStart[0] ?? '');
      if (!nextStart.includes(viceCaptainId) || viceCaptainId === captainId) {
        setViceCaptainId(nextStart.find((id) => id !== captainId) ?? '');
      }
      setSwapSourceId(null);
      setActiveActionId(null);
    }
  };

  const canSwap = (aId: string, bId: string): boolean => {
    const pa = playersById.get(aId);
    const pb = playersById.get(bId);
    if (!pa || !pb || aId === bId) return false;
    const aStarts = startingIds.includes(aId);
    const bStarts = startingIds.includes(bId);
    if (aStarts === bStarts) return false;
    // GK can only swap with GK
    if (pa.position === 'GK' || pb.position === 'GK') {
      return pa.position === 'GK' && pb.position === 'GK';
    }
    // Check if resulting counts form any valid formation
    const starterOut = aStarts ? pa : pb;
    const benchIn = aStarts ? pb : pa;
    const counts = {
      def: rowDEF.length,
      mid: rowMID.length,
      fwd: rowFWD.length,
    };
    if (starterOut.position === 'DEF') counts.def -= 1;
    if (starterOut.position === 'MID') counts.mid -= 1;
    if (starterOut.position === 'FWD') counts.fwd -= 1;
    if (benchIn.position === 'DEF') counts.def += 1;
    if (benchIn.position === 'MID') counts.mid += 1;
    if (benchIn.position === 'FWD') counts.fwd += 1;

    return Object.values(FORMATION_SLOTS).some(
      (f) => f.def === counts.def && f.mid === counts.mid && f.fwd === counts.fwd,
    );
  };

  const detectFormation = (nextStartIds: string[]): FormationKey => {
    const list = nextStartIds
      .map((id) => playersById.get(id))
      .filter((p): p is PlayerPublicView => Boolean(p));
    const d = list.filter((p) => p.position === 'DEF').length;
    const m = list.filter((p) => p.position === 'MID').length;
    const f = list.filter((p) => p.position === 'FWD').length;
    const match = (Object.keys(FORMATION_SLOTS) as FormationKey[]).find(
      (key) =>
        FORMATION_SLOTS[key].def === d &&
        FORMATION_SLOTS[key].mid === m &&
        FORMATION_SLOTS[key].fwd === f,
    );
    return match ?? formation;
  };

  const executeSwap = (aId: string, bId: string) => {
    const aStarts = startingIds.includes(aId);
    const outId = aStarts ? aId : bId;
    const inId = aStarts ? bId : aId;
    const nextStart = startingIds.map((id) => (id === outId ? inId : id));
    const nextBench = benchIds.map((id) => (id === inId ? outId : id));
    setStartingIds(nextStart);
    setBenchIds(nextBench);
    setFormation(detectFormation(nextStart));
    if (captainId === outId) setCaptainId(inId);
    if (viceCaptainId === outId) setViceCaptainId(inId);
    setSwapSourceId(null);
    setActiveActionId(null);
  };

  const handleCardClick = (player: PlayerPublicView) => {
    if (swapSourceId) {
      if (swapSourceId === player.id) {
        setSwapSourceId(null);
        return;
      }
      if (canSwap(swapSourceId, player.id)) {
        executeSwap(swapSourceId, player.id);
        return;
      }
    }
    setActiveActionId(activeActionId === player.id ? null : player.id);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveLineup({
        formation,
        startingIds,
        benchIds,
        captainId,
        viceCaptainId,
      });
    } finally {
      setSaving(false);
    }
  };

  const renderSlotCard = (player: PlayerPublicView, isBench = false) => {
    const isCap = captainId === player.id;
    const isVC = viceCaptainId === player.id;
    const isSwapSource = swapSourceId === player.id;
    const isValidTarget = swapSourceId ? canSwap(swapSourceId, player.id) : false;
    const isMenuOpen = activeActionId === player.id && !swapSourceId;
    const fxLabel = player.nextFixture
      ? `${player.nextFixture.opponentShort} (${player.nextFixture.isHome ? 'H' : 'A'})`
      : 'BYE';
    const fdrColor =
      !player.nextFixture
        ? 'text-slate-400'
        : player.nextFixture.fdr <= 2
        ? 'text-emerald-300'
        : player.nextFixture.fdr === 3
        ? 'text-amber-300'
        : 'text-rose-300';

    return (
      <div key={player.id} className="relative flex flex-col items-center">
        <button
          type="button"
          onClick={() => handleCardClick(player)}
          className={`group relative flex w-[92px] sm:w-[112px] flex-col items-center rounded-xl px-1.5 pt-2 pb-1.5 text-center transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#22C55E] ${
            isSwapSource
              ? 'bg-[#22C55E]/25 ring-2 ring-[#22C55E] scale-105'
              : isValidTarget
              ? 'bg-emerald-500/20 ring-2 ring-emerald-400/80 hover:scale-105'
              : isBench
              ? 'bg-[#0B1218]/90 hover:bg-[#121C25] border border-white/10'
              : 'bg-[#08100C]/82 hover:bg-[#0D1A13]/95 border border-white/15 backdrop-blur-sm'
          }`}
        >
          {(isCap || isVC) && (
            <span
              className={`absolute -top-2 -right-1.5 grid h-5 w-5 place-items-center rounded-full font-mono text-[10px] font-bold shadow ${
                isCap
                  ? 'bg-[#FACC15] text-black'
                  : 'bg-slate-200 text-slate-900'
              }`}
              title={isCap ? 'Captain (2× points)' : 'Vice-Captain'}
            >
              {isCap ? 'C' : 'V'}
            </span>
          )}

          <ClubJersey
            primary={player.primaryColor}
            secondary={player.secondaryColor}
            accent={player.accentColor}
            isGoalkeeper={player.position === 'GK'}
            size={36}
            className="transition-transform duration-150 group-hover:-translate-y-0.5"
          />

          <span className="mt-1 w-full truncate text-[11px] font-semibold text-white leading-tight">
            {player.displayName}
          </span>

          <div className="mt-0.5 flex w-full items-center justify-center gap-1 font-mono text-[10px] tabular-nums">
            <span className="text-slate-300">{formatM(player.currentPrice)}</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className={player.lastGwPoints > 0 ? 'text-emerald-400' : 'text-slate-400'}>
              {player.lastGwPoints > 0 ? `${player.lastGwPoints}pt` : player.clubShort}
            </span>
          </div>

          <span className={`mt-0.5 font-mono text-[9.5px] tabular-nums ${fdrColor}`}>
            {fxLabel}
          </span>
        </button>

        {isMenuOpen && (
          <div className="absolute top-full z-30 mt-1.5 w-40 rounded-xl border border-white/15 bg-[#0D141B] p-1.5 shadow-2xl">
            <button
              type="button"
              onClick={() => {
                setSwapSourceId(player.id);
                setActiveActionId(null);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-white hover:bg-white/10"
            >
              <ArrowLeftRight size={13} className="text-emerald-400" />
              <span>{isBench ? 'Sub In' : 'Swap Out'}</span>
            </button>
            {!isBench && !isCap && (
              <button
                type="button"
                onClick={() => {
                  if (viceCaptainId === player.id) setViceCaptainId(captainId);
                  setCaptainId(player.id);
                  setActiveActionId(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-white hover:bg-white/10"
              >
                <Shield size={13} className="text-amber-300" />
                <span>Make Captain (2×)</span>
              </button>
            )}
            {!isBench && !isVC && !isCap && (
              <button
                type="button"
                onClick={() => {
                  setViceCaptainId(player.id);
                  setActiveActionId(null);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-white hover:bg-white/10"
              >
                <Shield size={13} className="text-slate-300" />
                <span>Make Vice-Captain</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setActiveActionId(null);
                onSelectPlayer(player);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-emerald-400 hover:bg-white/10"
            >
              <span>Stats & Trade</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Toolbar: Formation + Squad Status + Save */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1.5 text-xs font-medium text-slate-400">Formation</span>
          <div className="flex flex-wrap items-center gap-1 rounded-xl border border-white/[0.08] bg-[#0D1318] p-1">
            {formations.map((fm) => {
              const active = formation === fm;
              return (
                <button
                  key={fm}
                  type="button"
                  onClick={() => handleFormationChange(fm)}
                  className={`rounded-lg px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#22C55E] text-black'
                      : 'text-slate-400 hover:bg-white/5 hover:text-white'
                  }`}
                >
                  {fm}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {swapSourceId && (
            <button
              type="button"
              onClick={() => setSwapSourceId(null)}
              className="rounded-xl border border-white/15 bg-[#121820] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/10 whitespace-nowrap"
            >
              Cancel Swap
            </button>
          )}
          {squad.squadIds.length < 15 && (
            <button
              type="button"
              disabled={busy}
              onClick={onAutoFill}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/35 bg-[#0F1B14] px-3.5 py-2 text-xs font-semibold text-emerald-400 hover:bg-emerald-500/15 transition-colors disabled:opacity-60 whitespace-nowrap"
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
              <span>Auto-Fill Squad</span>
            </button>
          )}
          <button
            type="button"
            disabled={!dirty || saving || !isFullSquad}
            onClick={handleSave}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#22C55E] px-4 py-2 text-xs font-bold text-black hover:bg-[#16A34A] transition-colors disabled:opacity-40 whitespace-nowrap"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
            <span>{dirty ? 'Save Lineup' : 'Lineup Saved'}</span>
          </button>
        </div>
      </div>

      {swapSourceId && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-500/35 bg-[#0F1B14] px-4 py-2 text-xs text-emerald-300">
          <span>
            Select a highlighted player to swap with{' '}
            <strong className="text-white">{playersById.get(swapSourceId)?.displayName}</strong>.
          </span>
        </div>
      )}

      {/* Interactive Emerald Football Pitch */}
      <div className="relative overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0B2418] p-4 sm:p-6 shadow-xl">
        {/* Striped mowed grass background */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              'repeating-linear-gradient(180deg, rgba(22,101,52,0.34) 0px, rgba(22,101,52,0.34) 56px, rgba(11,36,24,0.45) 56px, rgba(11,36,24,0.45) 112px)',
          }}
        />
        {/* Crisp Pitch Lines SVG */}
        <svg
          aria-hidden="true"
          viewBox="0 0 800 560"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-25"
        >
          <rect x="24" y="16" width="752" height="528" fill="none" stroke="#FFFFFF" strokeWidth="2.5" />
          <line x1="24" y1="280" x2="776" y2="280" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="400" cy="280" r="64" fill="none" stroke="#FFFFFF" strokeWidth="2" />
          <circle cx="400" cy="280" r="4" fill="#FFFFFF" />
          {/* Top penalty box */}
          <rect x="210" y="16" width="380" height="106" fill="none" stroke="#FFFFFF" strokeWidth="2" />
          <rect x="305" y="16" width="190" height="44" fill="none" stroke="#FFFFFF" strokeWidth="2" />
          {/* Bottom penalty box */}
          <rect x="210" y="438" width="380" height="106" fill="none" stroke="#FFFFFF" strokeWidth="2" />
          <rect x="305" y="500" width="190" height="44" fill="none" stroke="#FFFFFF" strokeWidth="2" />
        </svg>

        {squad.squadIds.length === 0 ? (
          <div className="relative z-10 flex min-h-[380px] flex-col items-center justify-center text-center">
            <h3 className="text-lg font-bold text-white">Your pitch is ready</h3>
            <p className="mt-1.5 max-w-md text-xs text-slate-300 leading-relaxed">
              You start with <span className="font-mono text-emerald-400 tabular-nums">$100.0M</span> virtual manager budget to build a 15-player European squad (2 GK · 5 DEF · 5 MID · 3 FWD, max 3 per club).
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={onAutoFill}
                className="inline-flex items-center gap-2 rounded-xl bg-[#22C55E] px-5 py-2.5 text-xs font-bold text-black hover:bg-[#16A34A] transition-colors disabled:opacity-60"
              >
                {busy ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />}
                <span>Auto-Fill Balanced XI</span>
              </button>
              <button
                type="button"
                onClick={() => onBrowsePosition('FWD')}
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-[#0D141B]/90 px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#16212C] transition-colors"
              >
                <UserPlus size={15} />
                <span>Pick Players in Market</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="relative z-10 flex flex-col justify-between gap-6 py-2 min-h-[430px]">
            {/* Forwards */}
            <div className="flex flex-wrap items-center justify-center gap-2.5 sm:gap-5">
              {rowFWD.map((p) => renderSlotCard(p))}
              {!isFullSquad && rowFWD.length < req.fwd && (
                <button
                  type="button"
                  onClick={() => onBrowsePosition('FWD')}
                  className="flex h-[96px] w-[92px] sm:w-[112px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/30 bg-black/25 text-slate-300 hover:border-emerald-400 hover:text-emerald-300 transition-colors"
                >
                  <UserPlus size={16} />
                  <span className="text-[10px] font-medium">Add FWD</span>
                </button>
              )}
            </div>

            {/* Midfielders */}
            <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-4">
              {rowMID.map((p) => renderSlotCard(p))}
              {!isFullSquad && rowMID.length < req.mid && (
                <button
                  type="button"
                  onClick={() => onBrowsePosition('MID')}
                  className="flex h-[96px] w-[92px] sm:w-[112px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/30 bg-black/25 text-slate-300 hover:border-emerald-400 hover:text-emerald-300 transition-colors"
                >
                  <UserPlus size={16} />
                  <span className="text-[10px] font-medium">Add MID</span>
                </button>
              )}
            </div>

            {/* Defenders */}
            <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-4">
              {rowDEF.map((p) => renderSlotCard(p))}
              {!isFullSquad && rowDEF.length < req.def && (
                <button
                  type="button"
                  onClick={() => onBrowsePosition('DEF')}
                  className="flex h-[96px] w-[92px] sm:w-[112px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/30 bg-black/25 text-slate-300 hover:border-emerald-400 hover:text-emerald-300 transition-colors"
                >
                  <UserPlus size={16} />
                  <span className="text-[10px] font-medium">Add DEF</span>
                </button>
              )}
            </div>

            {/* Goalkeeper */}
            <div className="flex flex-wrap items-center justify-center gap-4">
              {rowGK.map((p) => renderSlotCard(p))}
              {!isFullSquad && rowGK.length < 1 && (
                <button
                  type="button"
                  onClick={() => onBrowsePosition('GK')}
                  className="flex h-[96px] w-[92px] sm:w-[112px] flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-white/30 bg-black/25 text-slate-300 hover:border-emerald-400 hover:text-emerald-300 transition-colors"
                >
                  <UserPlus size={16} />
                  <span className="text-[10px] font-medium">Add GK</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Substitutes Bench */}
      {squad.squadIds.length > 0 && (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0D1318] p-4">
          <div className="mb-3 flex items-center justify-between text-xs">
            <span className="font-semibold text-white">Substitutes Bench</span>
            <span className="text-slate-400">Auto-subs cover any starter with 0 min</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-5">
            {bench.map((p) => renderSlotCard(p, true))}
            {bench.length === 0 && (
              <span className="text-xs text-slate-500">
                Add more players from the marketplace to populate your 4 bench slots.
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
