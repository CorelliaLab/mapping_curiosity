import { Quaternion, Vector3 } from 'three';
import { MOTIFS, motifById } from '../audio/motifs';
import type { CubeSphere } from '../world/cubesphere';
import { makeRng, randInt, shuffle, type Rng } from '../util/rng';
import type { Landmark, StageFile } from './schema';
import type { TierSpec } from './tiers';

/**
 * Build a stage from a tier spec and a seed. Same inputs, same stage.
 *
 * Landmarks are spread apart so each one owns a territory of the sphere. A few
 * quiet cells (dead zones) are scattered in the outskirts between territories
 * to serve as anchors, and the player starts facing a cell far from every key.
 */
export function generateStage(world: CubeSphere, spec: TierSpec, seed: number, id: string): StageFile {
  const rng = makeRng(seed);
  const count = spec.keys + spec.signposts;
  if (count > MOTIFS.length) throw new Error(`tier ${spec.tier} needs ${count} motifs, only ${MOTIFS.length} exist`);

  const fixed = (spec.keyMotifs ?? []).map(motifById);
  const motifs = [...fixed, ...shuffle(rng, MOTIFS.filter((m) => !fixed.includes(m)))].slice(0, count);
  const cells = placeSpread(world, rng, count, spec.reach === 'all' ? 4 : Math.max(3, spec.reach + 1));
  const landmarks: Landmark[] = cells.map((cell, i) => ({
    cell,
    motif: motifs[i].id,
    role: i < spec.keys ? 'key' : 'signpost',
  }));
  const sequence = shuffle(
    rng,
    landmarks.map((_, i) => i).filter((i) => landmarks[i].role === 'key'),
  );
  const quiet = placeQuiet(world, rng, landmarks, spec.quiet);
  const startCell = pickStart(world, rng, landmarks, quiet);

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
    field: quiet.length ? { reach: spec.reach, quiet } : { reach: spec.reach },
    start: facingQuaternion(world, startCell),
    visualSeed: seed,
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

/** Quiet cells in the outskirts: at least 2 hops from any landmark, at least 3 apart, furthest first. */
function placeQuiet(world: CubeSphere, rng: Rng, landmarks: Landmark[], count: number): number[] {
  if (count <= 0) return [];
  const lmHops = landmarks.map((l) => world.hopsFrom(l.cell));
  const near = (c: number) => Math.min(...lmHops.map((h) => h[c]));
  const candidates = shuffle(rng, world.cells.map((c) => c.id).filter((c) => near(c) >= 2)).sort((a, b) => near(b) - near(a));
  const chosen: number[] = [];
  for (const c of candidates) {
    if (chosen.every((q) => world.hopsFrom(q)[c] >= 3)) chosen.push(c);
    if (chosen.length === count) break;
  }
  return chosen.sort((a, b) => a - b);
}

/** A start cell far from every key: picked at random from the furthest third, never a landmark or quiet cell. */
function pickStart(world: CubeSphere, rng: Rng, landmarks: Landmark[], quiet: number[]): number {
  const keyHops = landmarks.filter((l) => l.role === 'key').map((l) => world.hopsFrom(l.cell));
  const taken = new Set([...landmarks.map((l) => l.cell), ...quiet]);
  const minKeyHops = (c: number) => Math.min(...keyHops.map((h) => h[c]));
  const free = world.cells.map((c) => c.id).filter((c) => !taken.has(c));
  const sorted = free.sort((a, b) => minKeyHops(b) - minKeyHops(a) || a - b);
  const pool = sorted.slice(0, Math.max(1, Math.ceil(sorted.length / 3)));
  return pool[randInt(rng, 0, pool.length)];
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
