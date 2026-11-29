import { CLUE_TIMBRE, motifById, type Timbre } from '../audio/motifs';
import type { StageFile } from './schema';

/** One note of a scheduled phrase. */
export interface NoteEvent {
  midi: number;
  at: number;
  dur: number;
  gain: number;
  timbre: Timbre;
  brightness: number;
}

export const NOTE_STEP = 0.22;
export const MOTIF_GAP = 0.55;

/**
 * The opening jingle for a stage.
 *  - literal:  each key's whole motif, in its own voice
 *  - revoiced: each key's whole motif, in the neutral clue voice
 *  - partial:  only the first N notes of each key's motif, in the clue voice
 */
export function buildClue(stage: StageFile): NoteEvent[] {
  const events: NoteEvent[] = [];
  let t = 0;
  for (const idx of stage.sequence) {
    const motif = motifById(stage.landmarks[idx].motif);
    const timbre = stage.clue.level === 'literal' ? motif.timbre : CLUE_TIMBRE;
    const notes = stage.clue.level === 'partial' ? motif.notes.slice(0, stage.clue.notes) : motif.notes;
    for (const midi of notes) {
      events.push({ midi, at: t, dur: NOTE_STEP * 1.6, gain: 0.26, timbre, brightness: 1 });
      t += NOTE_STEP;
    }
    t += MOTIF_GAP;
  }
  return events;
}

/** Total length of a phrase in seconds. */
export const phraseLength = (events: readonly NoteEvent[]): number =>
  events.reduce((end, e) => Math.max(end, e.at + e.dur), 0);
