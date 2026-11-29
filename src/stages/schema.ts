/**
 * A stage file describes one world: where the landmarks are, what they sound
 * like, which of them are keys, and how the clue is given. Stage files are
 * plain JSON (see /stages) so the generator, the designer and a text editor
 * can all produce them.
 */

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
  field: { reach: number };
  /** Sphere orientation at stage start, as a quaternion [x, y, z, w]. */
  start: [number, number, number, number];
}

/** Throws with a readable message if a stage file is malformed. */
export function validateStage(s: StageFile, knownMotifs: ReadonlySet<string>): void {
  const fail = (msg: string) => {
    throw new Error(`stage ${s.id ?? '?'}: ${msg}`);
  };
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
  if (!(s.field.reach >= 0)) fail('reach must be >= 0');
  if (s.clue.level === 'partial' && !(s.clue.notes && s.clue.notes >= 1)) fail('partial clue needs notes >= 1');
  if (s.start.length !== 4) fail('start must be a quaternion [x, y, z, w]');
}
