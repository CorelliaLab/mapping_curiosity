import type { CubeSphere } from '../world/cubesphere';
import { motifById } from './motifs';

/**
 * The sound field: what every cell plays, computed from the stage's landmarks.
 *
 * A landmark cell plays its whole motif. Cells within `reach` hops of their
 * nearest landmark play the first few notes of that motif, fewer and duller
 * the further away they are. Cells beyond reach all play the same soft "far"
 * tone, which carries no direction. Walking toward a landmark therefore means
 * hearing more of its motif, more brightly.
 */

export interface FieldLandmark {
  cell: number;
  motif: string;
}

export type CellSound =
  | { kind: 'landmark'; landmark: number; hops: 0; notes: number; gain: number; brightness: number }
  | { kind: 'fragment'; landmark: number; hops: number; notes: number; gain: number; brightness: number }
  | { kind: 'far'; landmark: number; hops: number; notes: 0; gain: number; brightness: number };

export const FAR_NOTE = 48; // C3, played softly with a sine
export const FAR_GAIN = 0.08;
export const FULL_GAIN = 0.28;
const TIE_EPS = 1e-9;

/** How many notes of a motif of `len` notes a cell `hops` away plays, given the reach. */
export function fragmentLength(len: number, hops: number, reach: number): number {
  if (hops === 0) return len;
  if (hops > reach) return 0;
  return Math.max(1, Math.round(len * (1 - hops / (reach + 1))));
}

export function computeField(world: CubeSphere, landmarks: readonly FieldLandmark[], reach: number): CellSound[] {
  const hopTables = landmarks.map((l) => world.hopsFrom(l.cell));
  return world.cells.map((cell) => {
    if (landmarks.length === 0) return { kind: 'far', landmark: -1, hops: Infinity, notes: 0, gain: FAR_GAIN, brightness: 0 };
    // Nearest landmark by hops; ties broken by great-circle distance, then by index.
    // (TIE_EPS makes exact geometric ties resolve by index on every platform.)
    let best = 0;
    for (let k = 1; k < landmarks.length; k++) {
      const dh = hopTables[k][cell.id] - hopTables[best][cell.id];
      if (dh < 0 || (dh === 0 && world.distance(cell.id, landmarks[k].cell) < world.distance(cell.id, landmarks[best].cell) - TIE_EPS)) {
        best = k;
      }
    }
    const hops = hopTables[best][cell.id];
    const len = motifById(landmarks[best].motif).notes.length;
    const t = hops / (reach + 1);
    if (hops === 0) return { kind: 'landmark', landmark: best, hops: 0, notes: len, gain: FULL_GAIN, brightness: 1 };
    if (hops > reach) return { kind: 'far', landmark: best, hops, notes: 0, gain: FAR_GAIN, brightness: 0 };
    return {
      kind: 'fragment',
      landmark: best,
      hops,
      notes: fragmentLength(len, hops, reach),
      gain: FULL_GAIN * (1 - 0.55 * t),
      brightness: 1 - 0.75 * t,
    };
  });
}
