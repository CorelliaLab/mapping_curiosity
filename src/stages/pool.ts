import { makeRng, hashString, randInt } from '../util/rng';
import { validateStage, type StageFile } from './schema';
import { TIERS } from './tiers';

/** Every stage file in /stages, keyed by id. Loaded at build time. */
const files = import.meta.glob<StageFile>('../../stages/*.json', { eager: true, import: 'default' });

export const STAGES: ReadonlyMap<string, StageFile> = new Map(
  Object.values(files).map((s) => {
    validateStage(s);
    return [s.id, s];
  }),
);

/** Pool ids look like "t1" or "t3-b". Other stage files (designer experiments) load but are never assigned. */
const POOL_ID = /^t(\d+)(-[a-z])?$/;

/** The stage ids in the pool for a tier, sorted: every file named t<tier> or t<tier>-<letter>. */
export function variantsOf(tier: number): string[] {
  return [...STAGES.values()]
    .filter((s) => POOL_ID.test(s.id) && Number(POOL_ID.exec(s.id)![1]) === tier && s.tier === tier)
    .map((s) => s.id)
    .sort();
}

/**
 * The stage sequence for one participant: one variant per tier, in tier order.
 * Deterministic in the participant id, so a session can always be re-created.
 */
export function assignStages(participantId: string): string[] {
  const rng = makeRng(hashString(participantId));
  return TIERS.map((t) => {
    const ids = variantsOf(t.tier);
    return ids[randInt(rng, 0, ids.length)];
  }).filter(Boolean);
}
