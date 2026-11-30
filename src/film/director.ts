import { Quaternion, Vector3 } from 'three';
import type { CellSound } from '../audio/field';
import { motifById } from '../audio/motifs';
import type { TurnKey } from '../game/rotation';
import { spriteFor } from '../hud/sprites';
import type { Game } from '../play/game';
import type { Film } from './overlay';

/**
 * Drives the game like a person would (held turn keys, a gliding cursor,
 * clicks), but along a script, so every scene of the video is the same each
 * time it is rendered.
 */
export class Director {
  visited: number[] = [];

  constructor(
    readonly game: Game,
    readonly film: Film,
  ) {}

  private last: NonNullable<Game['current']>['stage'] | null = null;

  /** The current stage, or the last one once it has ended. */
  get stage() {
    this.last = this.game.current?.stage ?? this.last;
    return this.last!;
  }

  wait(seconds: number): Promise<void> {
    return new Promise((res) => setTimeout(res, seconds * 1000));
  }

  frame(): Promise<void> {
    return new Promise((res) => requestAnimationFrame(() => res()));
  }

  /** Hold turn keys for a while, as a player would. */
  async hold(keys: TurnKey[], seconds: number): Promise<void> {
    for (const k of keys) this.game.rotation.press(k);
    await this.wait(seconds);
    for (const k of keys) this.game.rotation.release(k);
  }

  /** Ease the sphere to an orientation (used to return to a stage's start pose). */
  async turnTo(q: Quaternion, seconds: number): Promise<void> {
    const from = this.game.rotation.orientation.clone();
    const t0 = performance.now();
    for (;;) {
      const k = Math.min(1, (performance.now() - t0) / 1000 / seconds);
      const e = k * k * (3 - 2 * k);
      this.game.rotation.orientation.slerpQuaternions(from, q, e);
      if (k >= 1) return;
      await this.frame();
    }
  }

  cameraPos(cell: number): Vector3 {
    const c = this.game.view.world.cells[cell].center;
    return new Vector3(c[0], c[1], c[2]).applyQuaternion(this.game.rotation.orientation);
  }

  frontCell(): number {
    const v = new Vector3(0, 0, 1).applyQuaternion(this.game.rotation.orientation.clone().invert());
    return this.game.view.world.cellAt([v.x, v.y, v.z]);
  }

  screenOf(cell: number): { x: number; y: number } {
    const p = this.cameraPos(cell).project(this.game.view.camera);
    const r = this.game.view.canvas.getBoundingClientRect();
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
  }

  /** Hold turn keys until the cell is near the middle of the view. */
  async bringIntoView(cell: number, enough = 0.62): Promise<void> {
    if (this.cameraPos(cell).z > enough) return;
    const rot = this.game.rotation;
    for (let guard = 0; guard < 600; guard++) {
      const p = this.cameraPos(cell);
      if (p.z > 0.86) break;
      const want = new Set<TurnKey>();
      if (p.y > 0.1) want.add('down');
      if (p.y < -0.1) want.add('up');
      if (p.x > 0.1) want.add('left');
      if (p.x < -0.1) want.add('right');
      if (p.z < 0 && !want.size) want.add('left');
      for (const k of ['up', 'down', 'left', 'right'] as TurnKey[]) {
        if (want.has(k)) rot.press(k);
        else rot.release(k);
      }
      await this.frame();
    }
    rot.releaseAll();
    await this.wait(0.3);
  }

  /** Glide the cursor onto a cell. */
  async glide(cell: number, seconds = 0.5): Promise<void> {
    const start = this.game.pointerPos ?? this.screenOf(cell);
    const t0 = performance.now();
    for (;;) {
      const k = Math.min(1, (performance.now() - t0) / 1000 / seconds);
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      const end = this.screenOf(cell);
      this.game.pointerAt(start.x + (end.x - start.x) * e, start.y + (end.y - start.y) * e);
      if (k >= 1) break;
      await this.frame();
    }
    await this.wait(0.12);
  }

  /** Turn to a cell, move onto it and click it. Shows what it sounds like. */
  async click(cell: number, label?: (s: CellSound) => string): Promise<CellSound> {
    await this.bringIntoView(cell);
    await this.glide(cell);
    const p = this.game.pointerPos!;
    this.game.pressAt(p.x, p.y);
    const sound = this.stage.field[cell];
    this.visited.push(cell);
    this.film.mark(cell);
    this.film.hear(this.heard(sound, label ? label(sound) : this.describe(sound)));
    return sound;
  }

  describe(s: CellSound): string {
    if (s.kind === 'far') return 'A soft low tone';
    const total = motifById(this.stage.motifs[s.landmark]).notes.length;
    return s.kind === 'landmark' ? `The whole tune, ${total} of ${total} notes` : `${s.notes} of ${total} notes`;
  }

  heard(s: CellSound, label: string) {
    if (s.kind === 'far') return { groups: [{ color: '', total: 1, n: 0 }], label, level: 0.05 };
    const motif = motifById(this.stage.motifs[s.landmark]);
    return {
      groups: [{ color: spriteFor(motif.id).color, total: motif.notes.length, n: s.notes }],
      label,
      level: s.kind === 'landmark' ? 1 : s.brightness,
    };
  }

  /** Show the clue in the "what the player hears" panel, timed to the game's clue. */
  hearClue(label: string): void {
    const f = this.stage.file;
    this.film.hear({
      groups: f.sequence.map((li) => {
        const m = motifById(f.landmarks[li].motif);
        return { color: spriteFor(m.id).color, total: m.notes.length, n: m.notes.length };
      }),
      label,
      level: null,
    });
  }

  hopsTo(cell: number): number[] {
    return this.game.view.world.hopsFrom(cell);
  }

  /**
   * The cell `h` hops from `target`, among those `step` hops from `from`
   * (or the closest such count), that the camera sees best.
   */
  pick(target: number, h: number, from: number, step: number): number {
    const world = this.game.view.world;
    const ht = world.hopsFrom(target);
    const hf = world.hopsFrom(from);
    if (h <= 0) return target;
    const all = world.cells.map((c) => c.id).filter((c) => ht[c] === h);
    const fresh = all.filter((c) => !this.visited.includes(c));
    const cands = fresh.length ? fresh : all;
    let best = -1;
    let score = -Infinity;
    for (const c of cands) {
      const v = -Math.abs(hf[c] - step) * 2 + this.cameraPos(c).z;
      if (v > score) [best, score] = [c, v];
    }
    return best;
  }

  /** Climb the sound toward a cell: two hops at a time while far, then one. */
  async climb(target: number, pause = 0.75): Promise<void> {
    const world = this.game.view.world;
    const ht = world.hopsFrom(target);
    let from = this.visited.at(-1) ?? this.frontCell();
    while (from !== target) {
      const h = ht[from];
      const nh = h > 3 ? h - 2 : h - 1;
      const next = this.pick(target, nh, from, h - nh);
      await this.click(next);
      from = next;
      await this.wait(pause + 0.22 * Math.max(1, this.stage.field[next].notes));
    }
  }
}
