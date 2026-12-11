import { Bitcoin, Landmark, Trophy, Sparkles, Coins } from 'lucide-react';

export const QUICK_STAKE_CHIPS = [0.01, 0.02, 0.05, 0.1, 0.25] as const;
export const QUICK_USD_CHIPS = [1, 2, 5, 10, 25] as const;

export const MARKET_CATEGORIES = [
  'All',
  'Politics',
  'Nigerian Politics',
  'Crypto',
  'Sports',
  'Finance',
  'Lifestyle',
] as const;

export function MarketIcon({ type }: { type?: string }) {
  if (type === 'btc') return <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#facc15]/15 border border-[#facc15]/30 text-[#facc15]"><Bitcoin size={20} /></div>;
  if (type === 'arsenal') return <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#ec4899]/15 border border-[#ec4899]/30 text-[#f472b6]"><Trophy size={20} /></div>;
  if (type === 'sol') return <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#4ade80]/15 border border-[#4ade80]/30 text-[#4ade80]"><Sparkles size={20} /></div>;
  if (type === 'econ') return <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#facc15]/15 border border-[#facc15]/30 text-[#facc15]"><Coins size={20} /></div>;
  return <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#22c55e]/15 border border-[#22c55e]/30 text-[#22c55e]"><Landmark size={20} /></div>;
}
