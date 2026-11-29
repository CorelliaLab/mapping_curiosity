import type { Game } from '../play/game';
import type { StageFile } from '../stages/schema';
import { KEY_BITS, SAMPLE_FIELDS, SESSION_FORMAT, type SessionEvent, type SessionFile } from './session';

declare const __BUILD__: string;

const round = (x: number, places: number) => {
  const k = 10 ** places;
  return Math.round(x * k) / k;
};

/**
 * Listens to a Game and samples it at a fixed rate. Call `file()` at any time
 * for the session so far.
 */
export class Recorder {
  private readonly t0 = performance.now();
  private readonly data: SessionFile;
  private timer = 0;

  constructor(
    private readonly game: Game,
    participant: string,
    stages: readonly StageFile[],
    readonly sampleRate = 30,
  ) {
    this.data = {
      format: SESSION_FORMAT,
      version: 1,
      participant,
      build: typeof __BUILD__ === 'string' ? __BUILD__ : 'dev',
      startedAt: new Date().toISOString(),
      screen: { width: innerWidth, height: innerHeight, dpr: devicePixelRatio },
      userAgent: navigator.userAgent,
      sampleRate,
      sampleFields: SAMPLE_FIELDS,
      stages: stages.map((s) => s.id),
      stageFiles: Object.fromEntries(stages.map((s) => [s.id, s])),
      samples: [],
      events: [],
      complete: false,
    };
    const stageIndex = (id: string) => this.data.stages.indexOf(id);
    game.events.on((e, t) => {
      const at = Math.round(t - this.t0);
      let ev: SessionEvent | null = null;
      switch (e.type) {
        case 'session-start':
          ev = { t: at, type: 'session-start' };
          break;
        case 'stage-start':
          ev = { t: at, type: 'stage-start', stage: e.index };
          break;
        case 'clue':
          ev = { t: at, type: 'clue', stage: stageIndex(e.stage), replay: e.replay };
          break;
        case 'click':
          this.sample(); // pin the exact pose at the click
          ev = { t: at, type: 'click', stage: stageIndex(e.stage), result: e.result };
          break;
        case 'stage-end':
          ev = { t: at, type: 'stage-end', stage: e.index };
          break;
        case 'session-end':
          ev = { t: at, type: 'session-end' };
          this.data.complete = true;
          this.stop();
          break;
      }
      if (ev) this.data.events.push(ev);
    });
  }

  start(): void {
    this.timer = window.setInterval(() => this.sample(), 1000 / this.sampleRate);
  }

  stop(): void {
    clearInterval(this.timer);
  }

  file(): SessionFile {
    return this.data;
  }

  private sample(): void {
    const p = this.game.probe();
    const keys = p.held.reduce((m, k) => m | KEY_BITS[k], 0);
    this.data.samples.push([
      Math.round(performance.now() - this.t0),
      p.stage,
      ...p.q.map((x) => round(x, 5)),
      p.screen ? round(p.screen[0], 4) : null,
      p.screen ? round(p.screen[1], 4) : null,
      ...(p.point ? p.point.map((x) => round(x, 4)) : [null, null, null]),
      p.cell,
      keys,
    ]);
  }
}
