import { Color } from 'three';
import { makeRng, hashString, shuffle } from '../util/rng';
import type { CubeSphere } from './cubesphere';
import { angleBetween, normalize, type Vec3 } from './vec';

/**
 * Coloured patches on the sphere, so a player can tell one side from another
 * (the job the random colours did in the original prototype).
 *
 * The patches are regions around a handful of random points, each a muted
 * colour, with a little per-cell variation. They are chosen independently of
 * the sound, so they help with orientation without giving away where keys are.
 */
export const PATCH_PALETTE = ['#d9cfa6', '#9fc79a', '#d6a58a', '#8fb5d6', '#c79ac4', '#8cc7bb', '#e0b98c', '#a7a6dd', '#c4c98a'];

export function patchColors(world: CubeSphere, seed: number, patches = 9): string[] {
  const rng = makeRng(seed ^ 0x5eed);
  const centres: Vec3[] = Array.from({ length: patches }, () => {
    // Uniform random direction.
    const z = rng() * 2 - 1;
    const a = rng() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    return normalize([r * Math.cos(a), r * Math.sin(a), z]);
  });
  // Each patch gets its own colour (a shuffled palette), so neighbours never match.
  const order = shuffle(rng, PATCH_PALETTE.map((_, i) => i));
  const colours = centres.map((_, i) => PATCH_PALETTE[order[i % order.length]]);
  return world.cells.map((c) => {
    let best = 0;
    for (let k = 1; k < centres.length; k++) if (angleBetween(c.center, centres[k]) < angleBetween(c.center, centres[best])) best = k;
    const col = new Color(colours[best]);
    const hsl = { h: 0, s: 0, l: 0 };
    col.getHSL(hsl);
    col.setHSL(hsl.h, hsl.s, Math.min(0.92, Math.max(0.5, hsl.l + (rng() - 0.5) * 0.06)));
    return `#${col.getHexString()}`;
  });
}

/** The seed a stage's patches use: its own visualSeed, else a hash of its id. */
export const visualSeedOf = (stage: { id: string; visualSeed?: number }): number => stage.visualSeed ?? hashString(stage.id);
