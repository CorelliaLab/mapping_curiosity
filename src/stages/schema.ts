/**
 * A stage file describes one world: where the landmarks are, what they sound
 * like, which of them are keys, and how the clue is given. Stage files are
 * plain JSON (see /stages) so the generator, the designer and a text editor
 * can all produce them.
 */

import { CUSTOM_PREFIX, MOTIFS, TIMBRES, registerMotifs, type MotifDef } from '../audio/motifs';

export type ClueLevel = 'literal' | 'revoiced' | 'partial';
export type Role = 'key' | 'signpost';

export interface Landmark {
  cell: number;
  motif: string;
  role: Role;
}

export interface StageFile {
  version: 1;
  /** e.g. "t3-b": tier 3, variant b. */
  id: string;
  tier: number;
  gridSize: number;
  /** Seed the generator used (kept for provenance; null when hand-made). */
  seed: number | null;
  landmarks: Landmark[];
  /** Indices into `landmarks` of the keys, in the order the clue plays them. */
  sequence: number[];
  /** If true, keys only count when found in sequence order. */
  ordered: boolean;
  clue: { level: ClueLevel; notes?: number };
  /**
   * reach: hops the sound carries, or "all" so every cell hears its nearest landmark.
   * quiet: cells that always play the neutral far tone (dead zones, usable as anchors).
   */
  field: { reach: number | 'all'; quiet?: number[] };
  /** Seed for the coloured patches painted on the sphere (defaults to a hash of the id). */
  visualSeed?: number;
  /** Sphere orientation at stage start, as a quaternion [x, y, z, w]. */
  start: [number, number, number, number];
  /** Motifs made for this stage in the designer (ids start with "custom-"). */
  customMotifs?: MotifDef[];
}

const PRESET_IDS = new Set(MOTIFS.map((m) => m.id));

/**
 * Throws with a readable message if a stage file is malformed. On success the
 * stage's custom motifs are registered so they can be played.
 */
export function validateStage(s: StageFile): void {
  const fail = (msg: string) => {
    throw new Error(`stage ${s.id ?? '?'}: ${msg}`);
  };
  const knownMotifs = new Set(PRESET_IDS);
  for (const m of s.customMotifs ?? []) {
    if (!m.id.startsWith(CUSTOM_PREFIX)) fail(`custom motif id "${m.id}" must start with "${CUSTOM_PREFIX}"`);
    if (knownMotifs.has(m.id)) fail(`motif id "${m.id}" is used twice`);
    if (!(m.timbre in TIMBRES)) fail(`custom motif "${m.id}" has unknown timbre "${m.timbre}"`);
    if (!Array.isArray(m.notes) || m.notes.length < 1 || m.notes.length > 8) fail(`custom motif "${m.id}" needs 1 to 8 notes`);
    if (m.notes.some((n) => !Number.isInteger(n) || n < 24 || n > 108)) fail(`custom motif "${m.id}" has a note out of range`);
    knownMotifs.add(m.id);
  }
  if (s.version !== 1) fail(`unsupported version ${s.version}`);
  const cells = 6 * s.gridSize * s.gridSize;
  const seen = new Set<number>();
  s.landmarks.forEach((l, i) => {
    if (!Number.isInteger(l.cell) || l.cell < 0 || l.cell >= cells) fail(`landmark ${i} has bad cell ${l.cell}`);
    if (seen.has(l.cell)) fail(`two landmarks on cell ${l.cell}`);
    seen.add(l.cell);
    if (!knownMotifs.has(l.motif)) fail(`landmark ${i} has unknown motif "${l.motif}"`);
    if (l.role !== 'key' && l.role !== 'signpost') fail(`landmark ${i} has bad role "${l.role}"`);
  });
  const keyIdx = s.landmarks.flatMap((l, i) => (l.role === 'key' ? [i] : []));
  if (keyIdx.length === 0) fail('no keys');
  if (s.sequence.length !== keyIdx.length || new Set(s.sequence).size !== s.sequence.length) fail('sequence must list each key once');
  for (const i of s.sequence) if (s.landmarks[i]?.role !== 'key') fail(`sequence entry ${i} is not a key`);
  if (s.field.reach !== 'all' && !(s.field.reach >= 0)) fail('reach must be "all" or a number >= 0');
  for (const q of s.field.quiet ?? []) {
    if (!Number.isInteger(q) || q < 0 || q >= cells) fail(`quiet cell ${q} is not on the sphere`);
    if (seen.has(q)) fail(`cell ${q} is both a landmark and quiet`);
  }
  if (s.clue.level === 'partial' && !(s.clue.notes && s.clue.notes >= 1)) fail('partial clue needs notes >= 1');
  if (s.start.length !== 4) fail('start must be a quaternion [x, y, z, w]');
  registerMotifs(s.customMotifs);
}
