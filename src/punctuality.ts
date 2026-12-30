// Shared display and diary classification. Never infer missing delay as zero.
export type DepartureTier = 'ontime' | 'minor-delay' | 'delayed' | 'unknown';
export function departureTier(minutes: number | null | undefined): DepartureTier {
  if (typeof minutes !== 'number' || !Number.isFinite(minutes)) return 'unknown';
  if (minutes < 15) return 'ontime';
  return minutes <= 30 ? 'minor-delay' : 'delayed';
}
export function isDiaryDelayed(minutes: number | null | undefined): boolean {
  const tier = departureTier(minutes);
  return tier === 'minor-delay' || tier === 'delayed';
}
// The severe sub-style does not change the statistical category.
export function departureTone(minutes: number | null | undefined) {
  return typeof minutes === 'number' && Number.isFinite(minutes) && minutes >= 180
    ? 'severe' : departureTier(minutes);
}

// Early departures are known on-time outcomes with zero wasted minutes.
// Missing or invalid values remain unknown, rather than a recorded zero.
export function knownDelayMinutes(minutes:number|null|undefined):number|null {
 return typeof minutes==='number'&&Number.isFinite(minutes)?Math.max(0,minutes):null;
}
