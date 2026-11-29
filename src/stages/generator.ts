import { Quaternion, Vector3 } from 'three';
import { MOTIFS, motifById } from '../audio/motifs';
import type { CubeSphere } from '../world/cubesphere';
import { makeRng, randInt, shuffle, type Rng } from '../util/rng';
import type { Landmark, StageFile } from './schema';
import type { TierSpec } from './tiers';

/**
 * Build a stage from a tier spec and a seed. Same inputs, same stage.
 *
 * Landmarks are spread apart so each one owns a patch of the sphere, and the
 * player starts facing a cell outside every key's reach, so the first thing
 * they hear is the neutral "far" tone and they have to go looking.
 */
export function generateStage(world: CubeSphere, spec: TierSpec, seed: number, id: string): StageFile {
  const rng = makeRng(seed);
  const count = spec.keys + spec.signposts;
  if (count > MOTIFS.length) throw new Error(`tier ${spec.tier} needs ${count} motifs, only ${MOTIFS.length} exist`);

  const fixed = (spec.keyMotifs ?? []).map(motifById);
  const motifs = [...fixed, ...shuffle(rng, MOTIFS.filter((m) => !fixed.includes(m)))].slice(0, count);
  const cells = placeSpread(world, rng, count, Math.max(3, spec.reach + 1));
  const landmarks: Landmark[] = cells.map((cell, i) => ({
    cell,
    motif: motifs[i].id,
    role: i < spec.keys ? 'key' : 'signpost',
  }));
  const sequence = shuffle(
    rng,
    landmarks.map((_, i) => i).filter((i) => landmarks[i].role === 'key'),
  );
  const startCell = pickStart(world, rng, landmarks, spec.reach);

  return {
    version: 1,
    id,
    tier: spec.tier,
    gridSize: world.n,
    seed,
    landmarks,
    sequence,
    ordered: spec.ordered,
    clue: spec.clue === 'partial' ? { level: 'partial', notes: spec.clueNotes ?? 2 } : { level: spec.clue },
    field: { reach: spec.reach },
    start: facingQuaternion(world, startCell),
  };
}

/** Pick `count` cells at least `minHops` apart, relaxing the spacing if the sphere is too crowded. */
function placeSpread(world: CubeSphere, rng: Rng, count: number, minHops: number): number[] {
  for (let spacing = minHops; spacing >= 1; spacing--) {
    for (let attempt = 0; attempt < 200; attempt++) {
      const chosen: number[] = [];
      const hopTables: number[][] = [];
      for (const cell of shuffle(rng, world.cells.map((c) => c.id))) {
        if (hopTables.every((h) => h[cell] >= spacing)) {
          chosen.push(cell);
          hopTables.push(world.hopsFrom(cell));
          if (chosen.length === count) return chosen;
        }
      }
    }
  }
  throw new Error(`could not place ${count} landmarks`);
}

/** A start cell outside every key's reach when possible, else the cell furthest from the keys. */
function pickStart(world: CubeSphere, rng: Rng, landmarks: Landmark[], reach: number): number {
  const keyHops = landmarks.filter((l) => l.role === 'key').map((l) => world.hopsFrom(l.cell));
  const landmarkCells = new Set(landmarks.map((l) => l.cell));
  const minKeyHops = (c: number) => Math.min(...keyHops.map((h) => h[c]));
  const outside = world.cells.map((c) => c.id).filter((c) => !landmarkCells.has(c) && minKeyHops(c) > reach);
  if (outside.length > 0) return outside[randInt(rng, 0, outside.length)];
  return world.cells.reduce((best, c) => (minKeyHops(c.id) > minKeyHops(best) ? c.id : best), 0);
}

/** Orientation that turns `cell` to face the camera (+Z), keeping the sphere's +Y roughly up. */
export function facingQuaternion(world: CubeSphere, cell: number): [number, number, number, number] {
  const c = world.cells[cell].center;
  const from = new Vector3(c[0], c[1], c[2]);
  // Yaw first (about Y) to bring the cell to the front meridian, then pitch (about X).
  const yaw = Math.atan2(from.x, from.z);
  const qYaw = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), -yaw);
  const afterYaw = from.clone().applyQuaternion(qYaw);
  const pitch = Math.atan2(afterYaw.y, afterYaw.z);
  const qPitch = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), pitch);
  const q = qPitch.multiply(qYaw);
  const r = (x: number) => Math.round(x * 1e6) / 1e6;
  return [r(q.x), r(q.y), r(q.z), r(q.w)];
}
