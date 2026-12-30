import type { PricePoint } from '@/lib/fantasy-api';

/**
 * Clean vector club jersey icon colored by the player's actual European club kit.
 */
export function ClubJersey({
  primary,
  secondary,
  accent,
  size = 36,
  isGoalkeeper = false,
  className = '',
}: {
  primary: string;
  secondary: string;
  accent?: string;
  size?: number;
  isGoalkeeper?: boolean;
  className?: string;
}) {
  const fill = isGoalkeeper ? '#0EA5E9' : primary;
  const trim = isGoalkeeper ? '#0F172A' : secondary;
  const stroke = fill.toLowerCase() === '#f8fafc' || fill.toLowerCase() === '#ffffff' ? '#94A3B8' : 'rgba(255,255,255,0.22)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {/* Jersey Body */}
      <path
        d="M14 9 L19 7 Q24 12 29 7 L34 9 L43 16 L38 24 L33 21 L33 41 H15 V21 L10 24 L5 16 Z"
        fill={fill}
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Subtle Center Sash / Stripe Accent */}
      {!isGoalkeeper && accent && (
        <path d="M21 10.5 H27 V40.5 H21 Z" fill={trim} fillOpacity="0.22" />
      )}
      {/* Collar V */}
      <path
        d="M19 7 Q24 13.5 29 7"
        fill="none"
        stroke={trim}
        strokeWidth="2.5"
        strokeLinecap="round"
      />
      {/* Sleeve Cuffs */}
      <path d="M6.5 17.5 L11.2 23.2" stroke={trim} strokeWidth="2.2" strokeLinecap="round" />
      <path d="M41.5 17.5 L36.8 23.2" stroke={trim} strokeWidth="2.2" strokeLinecap="round" />
      {/* Goalkeeper Gloves Marker Line */}
      {isGoalkeeper && (
        <path d="M18 26 H30" stroke="#F8FAFC" strokeWidth="1.6" strokeOpacity="0.7" strokeDasharray="3 2" />
      )}
    </svg>
  );
}

/**
 * Compact SVG price history sparkline reflecting real demand/supply price movement.
 */
export function PriceSparkline({
  points,
  width = 88,
  height = 28,
  showArea = false,
}: {
  points: PricePoint[];
  width?: number;
  height?: number;
  showArea?: boolean;
}) {
  if (!points || points.length < 2) {
    return <span className="text-[11px] font-mono text-slate-500">—</span>;
  }

  const values = points.map((p) => p.price);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(0.1, max - min);
  const pad = 3;

  const coords = values.map((v, i) => {
    const x = pad + (i / (values.length - 1)) * (width - pad * 2);
    const y = height - pad - ((v - min) / span) * (height - pad * 2);
    return { x, y };
  });

  const lineD = coords
    .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`)
    .join(' ');
  const isUp = values[values.length - 1] >= values[0];
  const stroke = isUp ? '#22C55E' : '#F43F5E';
  const last = coords[coords.length - 1];
  const areaD = `${lineD} L ${last.x.toFixed(1)} ${height} L ${coords[0].x.toFixed(1)} ${height} Z`;

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className="overflow-visible">
      {showArea && <path d={areaD} fill={stroke} fillOpacity="0.14" />}
      <path
        d={lineD}
        fill="none"
        stroke={stroke}
        strokeWidth={showArea ? 2 : 1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last.x} cy={last.y} r={showArea ? 3 : 2.2} fill={stroke} />
    </svg>
  );
}

/**
 * Unboxed Fixture Difficulty Rating indicator (color + explicit label for accessibility).
 */
export function FdrText({ fdr }: { fdr: 1 | 2 | 3 | 4 | 5 }) {
  const map: Record<1 | 2 | 3 | 4 | 5, { label: string; cls: string }> = {
    1: { label: 'Easy', cls: 'text-emerald-400' },
    2: { label: 'Favorable', cls: 'text-emerald-400' },
    3: { label: 'Balanced', cls: 'text-amber-300' },
    4: { label: 'Tough', cls: 'text-orange-400' },
    5: { label: 'Hard', cls: 'text-rose-400' },
  };
  const info = map[fdr] ?? map[3];
  return (
    <span className={`font-mono text-[11px] tabular-nums whitespace-nowrap ${info.cls}`}>
      FDR {fdr} · {info.label}
    </span>
  );
}

/**
 * Demand vs Supply balance meter showing relative buy/sell volume.
 */
export function DemandSupplyBar({
  buyVolume,
  sellVolume,
  compact = false,
}: {
  buyVolume: number;
  sellVolume: number;
  compact?: boolean;
}) {
  const total = Math.max(1, buyVolume + sellVolume);
  const buyPct = Math.round((buyVolume / total) * 100);
  const sellPct = 100 - buyPct;

  return (
    <div className={compact ? 'w-20' : 'w-full'}>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-rose-500/35">
        <div
          className="h-full bg-[#22C55E] transition-all duration-200"
          style={{ width: `${buyPct}%` }}
        />
      </div>
      {!compact && (
        <div className="mt-1.5 flex items-center justify-between font-mono text-[11px] tabular-nums text-slate-400">
          <span className="text-emerald-400">Demand {buyPct}% ({buyVolume})</span>
          <span className="text-rose-400">Supply {sellPct}% ({sellVolume})</span>
        </div>
      )}
    </div>
  );
}
