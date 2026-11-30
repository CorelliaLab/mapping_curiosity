import { RotationController, KEY_BINDINGS } from '../game/rotation';
import { SphereView } from '../game/sphereView';
import { StageRun } from '../game/stageRun';
import { EventBus } from '../game/events';
import { SoundPlayer } from '../audio/player';
import { playNote, midiToHz } from '../audio/synth';
import { Hud } from '../hud/hud';
import { loadStage, type LoadedStage } from '../stages/runtime';
import type { StageFile } from '../stages/schema';
import { CubeSphere } from '../world/cubesphere';
import type { Vec3 } from '../world/vec';
import { patchColors, visualSeedOf } from '../world/paint';
import type { TurnKey } from '../game/rotation';

/** What the participant is doing right now, for the recorder. */
export interface Probe {
  /** Stage index, or -1 between stages. */
  stage: number;
  /** Sphere orientation quaternion [x, y, z, w]. */
  q: [number, number, number, number];
  /** Cursor position in the canvas, 0..1 on each axis, or null when outside. */
  screen: [number, number] | null;
  /** Point under the cursor on the unit sphere (sphere frame), or null. */
  point: Vec3 | null;
  /** Cell under the cursor, or -1. */
  cell: number;
  /** Turn keys held. */
  held: TurnKey[];
}

const FOUND_COLOR = '#f2c14e';
const CLUE_DELAY = 0.7; // seconds after a stage appears before its clue plays
const STAGE_PAUSE = 1.8; // seconds of celebration before the next stage

/**
 * Runs a list of stages in order: sphere, controls, sound and HUD, emitting
 * GameEvents as it goes. Knows nothing about start or end screens.
 */
export class Game {
  readonly events = new EventBus();
  readonly rotation = new RotationController();
  readonly view: SphereView;
  readonly hud: Hud;
  private readonly sound = new SoundPlayer();
  private stage!: LoadedStage;
  private run!: StageRun;
  private index = -1;
  private pointer: { x: number; y: number } | null = null;
  private hit: Vec3 | null = null;
  private input = false;
  /** When true, real mouse and keyboard input is ignored (the demo player is driving). */
  locked = false;
  private last = performance.now();
  private resolveDone: (() => void) | null = null;
  private timers: number[] = [];

  constructor(
    private readonly canvas: HTMLCanvasElement,
    hudParent: HTMLElement,
    private readonly stages: readonly StageFile[],
  ) {
    const world = new CubeSphere(stages[0].gridSize);
    this.view = new SphereView(canvas, world, this.rotation);
    this.hud = new Hud(hudParent, () => this.playClue(true));
    this.hud.show(false);
    this.bindInput();
    requestAnimationFrame(this.frame);
  }

  get current(): { stage: LoadedStage; run: StageRun; index: number } | null {
    return this.index >= 0 ? { stage: this.stage, run: this.run, index: this.index } : null;
  }

  get hoveredCell(): number {
    return this.view.hoveredCell;
  }

  /** True while the current stage accepts clicks and turning. */
  get accepting(): boolean {
    return this.input;
  }

  /** Where the pointer is, in client pixels (or null when off the canvas). */
  get pointerPos(): { x: number; y: number } | null {
    return this.pointer;
  }

  /** Move the pointer as if the mouse moved (used by the demo player). */
  pointerAt(x: number, y: number): void {
    this.pointer = { x, y };
  }

  /** Click at a client position as if the mouse was pressed there (used by the demo player). */
  pressAt(x: number, y: number): void {
    this.pointer = { x, y };
    const hit = this.view.pick(x, y);
    if (hit) this.click(this.view.world.cellAt(hit));
  }

  probe(): Probe {
    const q = this.rotation.orientation;
    const r = this.canvas.getBoundingClientRect();
    const screen: [number, number] | null = this.pointer
      ? [(this.pointer.x - r.left) / r.width, (this.pointer.y - r.top) / r.height]
      : null;
    return {
      stage: this.input ? this.index : -1,
      q: [q.x, q.y, q.z, q.w],
      screen,
      point: this.hit,
      cell: this.view.hoveredCell,
      held: [...this.rotation.held],
    };
  }

  /** Play every stage; resolves when the last one is complete. */
  play(): Promise<void> {
    this.hud.show(true);
    this.startStage(0);
    return new Promise((resolve) => (this.resolveDone = resolve));
  }

  private startStage(index: number): void {
    this.index = index;
    this.stage = loadStage(this.stages[index]);
    this.run = new StageRun(this.stage);
    const patches = patchColors(this.stage.world, visualSeedOf(this.stage.file));
    for (const c of this.stage.world.cells) this.view.setCellColor(c.id, patches[c.id]);
    this.rotation.releaseAll();
    this.rotation.orientation.set(...this.stage.file.start);
    this.hud.setSlots(this.run.found.map((_, slot) => this.run.motifOf(slot)));
    this.hud.setProgress(index, this.stages.length);
    this.hud.setNext(this.stage.file.ordered ? 0 : -1);
    this.input = true;
    this.events.emit({ type: 'stage-start', stage: this.stage.file.id, index });
    this.later(CLUE_DELAY, () => this.playClue(false));
  }

  private playClue(replay: boolean): void {
    if (!this.input) return;
    const secs = this.sound.playEvents(this.stage.clue);
    this.hud.setPlaying(true);
    this.later(secs, () => this.hud.setPlaying(false));
    this.events.emit({ type: 'clue', stage: this.stage.file.id, replay });
  }

  private click(cell: number): void {
    if (!this.input) return;
    const result = this.run.click(cell);
    this.view.flash(cell);
    this.sound.playCell(this.stage.field[cell], this.stage.motifs);
    this.events.emit({ type: 'click', stage: this.stage.file.id, result });
    if (result.kind === 'early') this.hud.nudge(result.slot);
    if (result.kind !== 'key') return;
    this.view.setCellColor(cell, FOUND_COLOR);
    this.hud.fill(result.slot);
    this.hud.setNext(this.stage.file.ordered ? this.run.nextSlot : -1);
    if (result.complete) this.finishStage();
  }

  private finishStage(): void {
    this.input = false;
    this.rotation.releaseAll();
    const waitForMotif = 0.9;
    this.later(waitForMotif, () => {
      this.hud.celebrate();
      chime();
    });
    this.events.emit({ type: 'stage-end', stage: this.stage.file.id, index: this.index });
    this.later(waitForMotif + STAGE_PAUSE, () => {
      if (this.index + 1 < this.stages.length) this.startStage(this.index + 1);
      else {
        this.index = -1;
        this.hud.show(false);
        this.resolveDone?.();
      }
    });
  }

  private later(seconds: number, fn: () => void): void {
    this.timers.push(window.setTimeout(fn, seconds * 1000));
  }

  private bindInput(): void {
    const { canvas } = this;
    addEventListener('resize', () => this.view.resize());
    canvas.addEventListener('pointermove', (e) => !this.locked && (this.pointer = { x: e.clientX, y: e.clientY }));
    canvas.addEventListener('pointerleave', () => !this.locked && (this.pointer = null));
    canvas.addEventListener('pointerdown', (e) => {
      if (this.locked) return;
      this.pressAt(e.clientX, e.clientY);
    });
    addEventListener('keydown', (e) => {
      if (this.locked) return;
      if (e.code === 'Space') {
        e.preventDefault();
        if (!e.repeat) this.playClue(true);
        return;
      }
      const k = KEY_BINDINGS[e.code];
      if (!k || this.locked) return;
      e.preventDefault();
      if (this.input) this.rotation.press(k);
    });
    addEventListener('keyup', (e) => {
      const k = KEY_BINDINGS[e.code];
      if (k && !this.locked) this.rotation.release(k);
    });
    addEventListener('blur', () => !this.locked && this.rotation.releaseAll());
  }

  /** Hover follows the cursor and the turning sphere every frame. */
  private readonly frame = (now: number): void => {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.rotation.update(dt);
    const hit = this.input && this.pointer ? this.view.pick(this.pointer.x, this.pointer.y) : null;
    this.hit = hit;
    this.view.setHover(hit ? this.view.world.cellAt(hit) : -1);
    this.view.render(dt);
    requestAnimationFrame(this.frame);
  };
}

/** A short rising arpeggio for a finished stage. */
function chime(): void {
  [72, 76, 79, 84].forEach((m, k) => playNote({ freq: midiToHz(m), at: k * 0.09, dur: 0.5, gain: 0.16, wave: 'triangle' }));
}
