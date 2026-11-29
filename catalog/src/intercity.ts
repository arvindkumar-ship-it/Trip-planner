/**
 * Estimated road travel between Raahgir's cities, for multi-city trips.
 *
 * These are hand-curated estimates for a private car on normal highways,
 * rounded to the nearest 5 minutes. They are not live traffic and not
 * verified against a road source: show them as "Estimated" and never as
 * "Live" or "Verified". Pairs with no direct road below are joined through
 * the shortest chain of direct roads, and say so in `via`.
 */

export interface IntercityLeg {
  from: string;
  to: string;
  km: number;
  minutes: number;
  /** True when the pair is a curated direct road rather than a chain of them. */
  direct: boolean;
  /** City ids passed through, in order, when the leg is a chain. */
  via: string[];
  basis: 'estimated';
}

/** Direct roads: [city, city, km, minutes]. Each pair is listed once and works both ways. */
export const DIRECT_ROADS: Array<[string, string, number, number]> = [
  ['jaipur', 'pushkar-ajmer', 135, 150],
  ['jaipur', 'alwar-sariska', 150, 180],
  ['jaipur', 'bharatpur', 185, 210],
  ['jaipur', 'shekhawati', 140, 165],
  ['jaipur', 'ranthambore', 160, 180],
  ['jaipur', 'kota', 245, 240],
  ['jaipur', 'bikaner', 330, 330],
  ['jaipur', 'jodhpur', 335, 330],
  ['jaipur', 'udaipur', 395, 390],
  ['pushkar-ajmer', 'jodhpur', 200, 210],
  ['pushkar-ajmer', 'udaipur', 270, 270],
  ['pushkar-ajmer', 'chittorgarh', 190, 180],
  ['pushkar-ajmer', 'bundi', 195, 210],
  ['pushkar-ajmer', 'bikaner', 270, 270],
  ['udaipur', 'chittorgarh', 115, 120],
  ['udaipur', 'mount-abu', 165, 180],
  ['udaipur', 'jodhpur', 255, 270],
  ['jodhpur', 'jaisalmer', 285, 285],
  ['jodhpur', 'bikaner', 250, 270],
  ['jodhpur', 'mount-abu', 260, 270],
  ['jaisalmer', 'bikaner', 330, 330],
  ['chittorgarh', 'bundi', 150, 180],
  ['chittorgarh', 'kota', 170, 180],
  ['bundi', 'kota', 40, 60],
  ['bundi', 'ranthambore', 150, 180],
  ['kota', 'ranthambore', 160, 180],
  ['bharatpur', 'alwar-sariska', 125, 150],
  ['bharatpur', 'ranthambore', 175, 210],
  ['bikaner', 'shekhawati', 215, 240],
];

const neighbours = new Map<string, Array<{ to: string; km: number; minutes: number }>>();
for (const [a, b, km, minutes] of DIRECT_ROADS) {
  neighbours.set(a, [...(neighbours.get(a) ?? []), { to: b, km, minutes }]);
  neighbours.set(b, [...(neighbours.get(b) ?? []), { to: a, km, minutes }]);
}

/** Estimated drive between two city ids, or undefined when either is unknown or they are not connected. */
export function intercityLeg(from: string, to: string): IntercityLeg | undefined {
  if (!neighbours.has(from) || !neighbours.has(to)) return undefined;
  if (from === to) return { from, to, km: 0, minutes: 0, direct: true, via: [], basis: 'estimated' };

  const best = new Map<string, { minutes: number; km: number; path: string[] }>([[from, { minutes: 0, km: 0, path: [from] }]]);
  const open = new Set([from]);
  while (open.size > 0) {
    let current = '';
    for (const id of open) if (current === '' || best.get(id)!.minutes < best.get(current)!.minutes) current = id;
    open.delete(current);
    const here = best.get(current)!;
    for (const next of neighbours.get(current) ?? []) {
      const minutes = here.minutes + next.minutes;
      const km = here.km + next.km;
      const known = best.get(next.to);
      // Equal times prefer the shorter road, so the answer is the same in both directions.
      if (known === undefined || minutes < known.minutes || (minutes === known.minutes && km < known.km)) {
        best.set(next.to, { minutes, km, path: [...here.path, next.to] });
        open.add(next.to);
      }
    }
  }

  const found = best.get(to);
  if (found === undefined) return undefined;
  return { from, to, km: found.km, minutes: found.minutes, direct: found.path.length === 2, via: found.path.slice(1, -1), basis: 'estimated' };
}

/** "5 h 30 min" style text for a drive, so screens do not repeat the formatting. */
export function driveText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
