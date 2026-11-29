import type { ClickResult } from './stageRun';

/**
 * Everything the game reports while it runs. Phase 4's recorder listens to
 * these; nothing in the game depends on who is listening.
 */
export type GameEvent =
  | { type: 'session-start'; participant: string; stages: string[] }
  | { type: 'stage-start'; stage: string; index: number }
  | { type: 'clue'; stage: string; replay: boolean }
  | { type: 'click'; stage: string; result: ClickResult }
  | { type: 'stage-end'; stage: string; index: number }
  | { type: 'session-end' };

export type Listener = (e: GameEvent, t: number) => void;

export class EventBus {
  private readonly listeners: Listener[] = [];
  on(l: Listener): void {
    this.listeners.push(l);
  }
  emit(e: GameEvent): void {
    const t = performance.now();
    for (const l of this.listeners) l(e, t);
  }
}
