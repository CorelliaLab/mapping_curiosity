/**
 * Motifs: the short melodic "names" of landmarks. Notes are MIDI numbers.
 * The presets are deliberately simple and mostly pentatonic so any two of them
 * sound pleasant together, and each has a distinct contour so they are easy
 * to tell apart once heard a few times.
 */
export type Wave = 'sine' | 'triangle' | 'square' | 'sawtooth';

export interface Timbre {
  wave: Wave;
  /** Low-pass cutoff in Hz at full brightness. */
  cutoff: number;
}

export interface Motif {
  id: string;
  name: string;
  notes: number[];
  timbre: Timbre;
}

export const TIMBRES: Readonly<Record<string, Timbre>> = {
  bell: { wave: 'sine', cutoff: 6000 },
  flute: { wave: 'triangle', cutoff: 3500 },
  reed: { wave: 'square', cutoff: 1800 },
  brass: { wave: 'sawtooth', cutoff: 2200 },
};

/** The voice used for re-voiced and partial clues: never used by a landmark. */
export const CLUE_TIMBRE: Timbre = { wave: 'triangle', cutoff: 1200 };

const m = (id: string, name: string, notes: number[], timbre: keyof typeof TIMBRES): Motif => ({
  id,
  name,
  notes,
  timbre: TIMBRES[timbre],
});

// C4 = 60. Each preset has a different first note or a different first interval,
// so fragments of 1 or 2 notes still point to a single motif within a stage
// (the generator enforces this).
export const MOTIFS: readonly Motif[] = [
  m('rise', 'Rise', [60, 64, 67], 'bell'),
  m('fall', 'Fall', [79, 76, 72], 'bell'),
  m('arch', 'Arch', [62, 67, 69, 67], 'flute'),
  m('valley', 'Valley', [76, 69, 67, 69], 'flute'),
  m('call', 'Call', [67, 67, 74], 'reed'),
  m('echo', 'Echo', [72, 72, 69, 69], 'reed'),
  m('step', 'Step', [64, 65, 67, 69], 'brass'),
  m('leap', 'Leap', [57, 69, 64], 'brass'),
  m('turn', 'Turn', [69, 71, 69, 67], 'bell'),
  m('drop', 'Drop', [74, 62], 'flute'),
  m('knock', 'Knock', [55, 55, 55, 62], 'reed'),
  m('sigh', 'Sigh', [71, 69], 'brass'),
];

/** A motif as written in a stage file: same as Motif but the timbre is named. */
export interface MotifDef {
  id: string;
  name: string;
  notes: number[];
  timbre: string;
}

/** Motifs defined by stage files (made in the designer), by id. */
const custom = new Map<string, Motif>();

export const CUSTOM_PREFIX = 'custom-';

/** Make a stage's own motifs playable. Ids must start with "custom-". Later definitions replace earlier ones. */
export function registerMotifs(defs: readonly MotifDef[] | undefined): void {
  for (const d of defs ?? []) {
    custom.set(d.id, { id: d.id, name: d.name, notes: d.notes.slice(), timbre: TIMBRES[d.timbre] ?? TIMBRES.bell });
  }
}

export const isKnownMotif = (id: string): boolean => MOTIFS.some((x) => x.id === id) || custom.has(id);

export const motifById = (id: string): Motif => {
  const found = MOTIFS.find((x) => x.id === id) ?? custom.get(id);
  if (!found) throw new Error(`unknown motif "${id}"`);
  return found;
};

const NOTE_NAMES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Parse "C4 E4 G4" or "F#3 Bb3" into MIDI numbers. Throws on anything else. */
export function parseNotes(text: string): number[] {
  const out = text
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((tok) => {
      const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(tok);
      if (!m) throw new Error(`"${tok}" is not a note like C4, F#3 or Bb4`);
      const pc = NOTE_NAMES[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
      return 12 * (Number(m[3]) + 1) + pc;
    });
  if (out.length === 0) throw new Error('enter at least one note');
  return out;
}

/** MIDI number to a name like "C4" or "F#3". */
export function noteName(midi: number): string {
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return `${names[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;
}
