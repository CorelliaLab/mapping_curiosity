import type { StageFile } from '../stages/schema';
import type { ClickResult } from '../game/stageRun';

/**
 * The session file: everything one participant did, self-contained (it embeds
 * the stage files it used) so it can be analysed without this codebase.
 */
export const SESSION_FORMAT = 'mapping-curiosity-session';

/** Column order of each row in `samples`. */
export const SAMPLE_FIELDS = [
  't', // ms since session start
  'stage', // stage index, -1 between stages
  'qx', 'qy', 'qz', 'qw', // sphere orientation
  'sx', 'sy', // cursor in canvas, 0..1 (null when outside)
  'px', 'py', 'pz', // point under cursor on the unit sphere, sphere frame (null when off the sphere)
  'cell', // cell under cursor, -1 if none
  'keys', // bitmask of turn keys held: 1 up, 2 down, 4 left, 8 right
] as const;

export type SampleRow = (number | null)[];

export type SessionEvent =
  | { t: number; type: 'session-start' }
  | { t: number; type: 'stage-start'; stage: number }
  | { t: number; type: 'clue'; stage: number; replay: boolean }
  | { t: number; type: 'click'; stage: number; result: ClickResult }
  | { t: number; type: 'stage-end'; stage: number }
  | { t: number; type: 'session-end' };

export interface SessionFile {
  format: typeof SESSION_FORMAT;
  version: 1;
  participant: string;
  build: string;
  startedAt: string;
  screen: { width: number; height: number; dpr: number };
  userAgent: string;
  sampleRate: number;
  sampleFields: readonly string[];
  /** Stage ids in play order. */
  stages: string[];
  stageFiles: Record<string, StageFile>;
  samples: SampleRow[];
  events: SessionEvent[];
  /** False if the session file was saved before the participant finished. */
  complete: boolean;
}

export const KEY_BITS = { up: 1, down: 2, left: 4, right: 8 } as const;

/** Read one named column from a sample row. */
export function col(row: SampleRow, name: (typeof SAMPLE_FIELDS)[number]): number | null {
  return row[SAMPLE_FIELDS.indexOf(name)];
}
