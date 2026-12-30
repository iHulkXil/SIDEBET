export const FANTASY_ENTRY = {
  fee: 0,
  currency: "FREE",
  label: "Free Entry",
  description: "Pick your 15-player European squad and trade freely with a virtual $100.0M budget.",
} as const;

export function getFantasyEntryFee(): number {
  return FANTASY_ENTRY.fee;
}
