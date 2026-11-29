import { makeRng, hashString, randInt } from '../util/rng';
import { MOTIFS } from '../audio/motifs';
import { validateStage, type StageFile } from './schema';
import { TIERS, stageId } from './tiers';

const KNOWN = new Set(MOTIFS.map((m) => m.id));

/** Every stage file in /stages, keyed by id. Loaded at build time. */
const files = import.meta.glob<StageFile>('../../stages/*.json', { eager: true, import: 'default' });

export const STAGES: ReadonlyMap<string, StageFile> = new Map(
  Object.values(files).map((s) => {
    validateStage(s, KNOWN);
    return [s.id, s];
  }),
);

/** The stage ids available for each tier, in variant order. */
export function variantsOf(tier: number): string[] {
  const spec = TIERS.find((t) => t.tier === tier);
  if (!spec) return [];
  return spec.seeds.map((_, v) => stageId(tier, v, spec.seeds.length)).filter((id) => STAGES.has(id));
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
