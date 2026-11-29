import type { CellSound } from './field';
import { FAR_NOTE } from './field';
import { motifById } from './motifs';
import type { NoteEvent } from '../stages/clue';
import { NOTE_STEP, phraseLength } from '../stages/clue';
import { midiToHz, phrase, playNote, type Phrase } from './synth';

const MIN_CUTOFF = 350;

/** Plays cell sounds and clues, cutting off whatever was playing before. */
export class SoundPlayer {
  private current: Phrase | null = null;

  /** Play what a cell sounds like. Returns the length in seconds. */
  playCell(sound: CellSound, motifs: readonly string[]): number {
    const p = this.start();
    if (sound.kind === 'far') {
      playNote({ freq: midiToHz(FAR_NOTE), dur: 0.5, gain: sound.gain, wave: 'sine', cutoff: 800, dest: p.dest });
      return 0.5;
    }
    const motif = motifById(motifs[sound.landmark]);
    const cutoff = Math.max(MIN_CUTOFF, motif.timbre.cutoff * sound.brightness);
    motif.notes.slice(0, sound.notes).forEach((midi, k) =>
      playNote({
        freq: midiToHz(midi),
        at: k * NOTE_STEP,
        dur: NOTE_STEP * 1.6,
        gain: sound.gain,
        wave: motif.timbre.wave,
        cutoff,
        dest: p.dest,
      }),
    );
    return sound.notes * NOTE_STEP + 0.2;
  }

  /** Play a scheduled phrase such as the clue. Returns its length in seconds. */
  playEvents(events: readonly NoteEvent[]): number {
    const p = this.start();
    for (const e of events) {
      playNote({
        freq: midiToHz(e.midi),
        at: e.at,
        dur: e.dur,
        gain: e.gain,
        wave: e.timbre.wave,
        cutoff: Math.max(MIN_CUTOFF, e.timbre.cutoff * e.brightness),
        dest: p.dest,
      });
    }
    return phraseLength(events);
  }

  stop(): void {
    this.current?.stop();
    this.current = null;
  }

  private start(): Phrase {
    this.stop();
    this.current = phrase();
    return this.current;
  }
}
