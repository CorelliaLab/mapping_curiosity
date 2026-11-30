import type { ClueLevel } from './schema';

/**
 * The difficulty table. Every tier plays the keys' own jingles, in full and in
 * order, as the clue (pilot feedback: indirect clues were too hard); difficulty
 * grows with more keys, more signposts and a required order. These are starting values for
 * pilots: change them here and regenerate with `npm run stages`.
 */
export interface TierSpec {
  tier: number;
  keys: number;
  signposts: number;
  clue: ClueLevel;
  /** Notes per motif in a partial clue. */
  clueNotes?: number;
  /** How many hops a landmark's sound reaches; "all" covers the whole sphere. */
  reach: number | 'all';
  /** How many quiet cells (dead zones that play only the far tone) to scatter. */
  quiet: number;
  ordered: boolean;
  /** Fixed motifs for the keys (optional); otherwise drawn at random. */
  keyMotifs?: string[];
  /** Variant seeds; one stage file per seed. Tier 1 has exactly one (the shared tutorial). */
  seeds: number[];
}

export const TIERS: readonly TierSpec[] = [
  { tier: 1, keys: 1, signposts: 0, clue: 'literal', reach: 'all', quiet: 2, ordered: false, keyMotifs: ['rise'], seeds: [101] },
  { tier: 2, keys: 2, signposts: 1, clue: 'literal', reach: 'all', quiet: 3, ordered: false, seeds: [201, 202, 203] },
  { tier: 3, keys: 3, signposts: 2, clue: 'literal', reach: 'all', quiet: 3, ordered: false, seeds: [301, 302, 303] },
  { tier: 4, keys: 3, signposts: 3, clue: 'literal', reach: 'all', quiet: 3, ordered: true, seeds: [401, 402, 403] },
  { tier: 5, keys: 4, signposts: 4, clue: 'literal', reach: 'all', quiet: 4, ordered: true, seeds: [501, 502, 503] },
];

export const stageId = (tier: number, variant: number, variants: number): string =>
  variants === 1 ? `t${tier}` : `t${tier}-${String.fromCharCode(97 + variant)}`;
