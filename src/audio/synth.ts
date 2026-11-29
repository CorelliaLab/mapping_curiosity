/**
 * Tiny Web Audio synth. The AudioContext is created lazily on the first user
 * gesture, since browsers block audio until then.
 */
import type { Wave } from './motifs';

export interface Note {
  /** Frequency in Hz. */
  freq: number;
  /** Start offset in seconds from "now". */
  at?: number;
  /** Length in seconds. */
  dur?: number;
  /** Peak gain, 0..1. */
  gain?: number;
  wave?: Wave;
  /** Low-pass cutoff in Hz. */
  cutoff?: number;
  /** Where to send the note (defaults to the master bus). */
  dest?: AudioNode;
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

export function audio(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain();
    master.gain.value = 0.6;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

/** Play one note with a short attack/release envelope so it never clicks. */
export function playNote({ freq, at = 0, dur = 0.35, gain = 0.25, wave = 'sine', cutoff = 8000, dest }: Note): void {
  const ac = audio();
  const t0 = ac.currentTime + at;
  const osc = ac.createOscillator();
  const filter = ac.createBiquadFilter();
  const env = ac.createGain();
  osc.type = wave;
  osc.frequency.value = freq;
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  env.gain.setValueAtTime(0, t0);
  env.gain.linearRampToValueAtTime(gain, t0 + 0.012);
  env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  osc.connect(filter).connect(env).connect(dest ?? master!);
  osc.start(t0);
  osc.stop(t0 + dur + 0.05);
}

/** MIDI note number to Hz (A4 = 69 = 440 Hz). */
export const midiToHz = (m: number): number => 440 * Math.pow(2, (m - 69) / 12);

/**
 * A phrase is a group of notes that can be cut short as one, so a new click
 * can silence the previous cell's sound instead of piling on top of it.
 */
export interface Phrase {
  dest: AudioNode;
  stop(): void;
}

export function phrase(): Phrase {
  const ac = audio();
  const g = ac.createGain();
  g.connect(master!);
  return {
    dest: g,
    stop() {
      const t = ac.currentTime;
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + 0.06);
      setTimeout(() => g.disconnect(), 200);
    },
  };
}
