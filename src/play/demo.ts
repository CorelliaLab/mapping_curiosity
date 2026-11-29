import { Vector3 } from 'three';
import type { TurnKey } from '../game/rotation';
import type { Game } from './game';
import { phraseLength } from '../stages/clue';

/**
 * Plays the game by itself, for demos and screen recordings. It behaves like
 * a participant who has already learned the game: it listens to the clue,
 * wanders until it hears a key's motif, then follows the sound uphill. It
 * turns the sphere with the same held keys a person would use and moves a
 * visible cursor to each cell before clicking, so a recording looks real.
 */
export class DemoPlayer {
  private stopped = false;
  private stageIndex = -1;
  private visited = new Set<number>();
  private last = -1;

  /**
   * `skill` (0 to 1, one value per stage or one for all) is the chance of
   * following a key's sound when one is heard; the rest of the time it roams.
   * Low skill also hesitates longer between clicks. Rising values across
   * stages look like a participant learning.
   */
  constructor(
    private readonly game: Game,
    private readonly speed = 1,
    private readonly skill: number[] = [1],
  ) {}

  private get skillNow(): number {
    return this.skill[Math.min(Math.max(0, this.stageIndex), this.skill.length - 1)] ?? 1;
  }

  stop(): void {
    this.stopped = true;
    this.release();
  }

  async run(): Promise<void> {
    this.game.locked = true;
    const canvas = this.game.view.canvas;
    const r = canvas.getBoundingClientRect();
    this.game.pointerAt(r.left + r.width * 0.62, r.top + r.height * 0.7);
    while (!this.stopped) {
      const cur = this.game.current;
      if (!cur || !this.game.accepting) {
        await this.wait(0.2);
        if (!this.game.current && this.stageIndex >= 0) break; // session over
        continue;
      }
      if (cur.index !== this.stageIndex) {
        this.stageIndex = cur.index;
        this.visited = new Set();
        this.last = -1;
        // Let the clue play out first, as a person would.
        await this.wait(0.7 + phraseLength(cur.stage.clue) + 0.6);
        continue;
      }
      const cell = this.choose();
      await this.bringIntoView(cell);
      await this.moveCursorTo(cell);
      if (!this.game.accepting) continue;
      const p = this.game.pointerPos!;
      this.game.pressAt(p.x, p.y);
      const clicked = this.game.hoveredCell >= 0 ? this.game.hoveredCell : cell;
      this.visited.add(clicked);
      this.last = clicked;
      const sound = cur.stage.field[clicked];
      await this.wait(0.35 + 0.22 * Math.max(1, sound.notes) + 0.35 + (1 - this.skillNow) * Math.random() * 1.5);
    }
    this.release();
  }

  /** Pick the next cell: follow a key's sound if one was heard, otherwise roam to somewhere new. */
  private choose(): number {
    const { stage, run } = this.game.current!;
    const { world, file, field } = stage;
    const wanted = file.sequence
      .map((li, slot) => ({ li, slot }))
      .filter(({ slot }) => !run.found[slot])
      .filter(({ slot }, _, all) => !file.ordered || slot === all[0].slot)
      .map(({ li }) => li);
    const from = this.last >= 0 ? this.last : world.cellAt(this.frontPoint());
    const heard = this.last >= 0 ? field[this.last] : null;
    // Running out of patience: head straight for the nearest wanted key.
    const cheat = this.visited.size > 30;
    const follows = Math.random() < this.skillNow;
    // A skilled player also remembers where it heard a wanted key before, and goes back.
    const remembered = [...this.visited].reverse().map((c) => field[c]).find((f) => f.kind !== 'far' && wanted.includes(f.landmark));
    const target =
      follows && heard && heard.kind !== 'far' && wanted.includes(heard.landmark)
        ? heard.landmark
        : follows && remembered
          ? remembered.landmark
          : cheat
            ? wanted[0]
            : -1;
    if (target >= 0) {
      const hops = world.hopsFrom(file.landmarks[target].cell);
      const steps = world.cells[from].neighbors.filter((n) => hops[n] < hops[from]);
      // Two hops at a time when far away, so the demo doesn't crawl.
      if (steps.length) {
        const one = steps[Math.floor(Math.random() * steps.length)];
        const two = world.cells[one].neighbors.filter((n) => hops[n] < hops[one]);
        return hops[from] > 3 && two.length ? two[Math.floor(Math.random() * two.length)] : one;
      }
    }
    // Hearing only landmarks it doesn't want (signposts, keys already found): head for
    // the part of the sphere furthest from all of them, where a wanted key must be.
    if (follows && heard && heard.kind !== 'far') {
      const known = [...new Set([...this.visited].map((c) => field[c]).filter((f) => f.kind !== 'far').map((f) => f.landmark))];
      const tables = known.map((li) => world.hopsFrom(file.landmarks[li].cell));
      const spread = (c: number) => Math.min(...tables.map((t) => t[c]));
      const near = world.hopsFrom(from);
      const options = world.cells
        .map((c) => c.id)
        .filter((c) => !this.visited.has(c) && near[c] >= 2 && near[c] <= 3 && spread(c) > spread(from));
      if (options.length) {
        const scored = options.map((c) => ({ c, v: spread(c) + this.cameraPos(c).z * 0.5 + Math.random() * 0.5 }));
        scored.sort((a, b) => b.v - a.v);
        return scored[0].c;
      }
    }
    // Roam: an unvisited cell 2 to 4 hops away, preferring ones the camera already shows.
    const hops = world.hopsFrom(from);
    const options = world.cells.map((c) => c.id).filter((c) => !this.visited.has(c) && hops[c] >= 2 && hops[c] <= 4);
    if (!options.length) return world.cells[Math.floor(Math.random() * world.count)].id;
    const scored = options.map((c) => ({ c, z: this.cameraPos(c).z + Math.random() * 0.6 }));
    scored.sort((a, b) => b.z - a.z);
    return scored[0].c;
  }

  /** Hold turn keys until the cell is near the middle of the view. */
  private async bringIntoView(cell: number): Promise<void> {
    if (this.cameraPos(cell).z > 0.6) return;
    for (let guard = 0; guard < 400 && !this.stopped && this.game.accepting; guard++) {
      const p = this.cameraPos(cell);
      if (p.z > 0.8) break;
      const want = new Set<TurnKey>();
      if (p.y > 0.12) want.add('down');
      if (p.y < -0.12) want.add('up');
      if (p.x > 0.12) want.add('left');
      if (p.x < -0.12) want.add('right');
      if (p.z < 0 && !want.size) want.add('left');
      for (const k of ['up', 'down', 'left', 'right'] as TurnKey[]) {
        if (want.has(k)) this.game.rotation.press(k);
        else this.game.rotation.release(k);
      }
      await this.frame();
    }
    this.release();
    await this.wait(0.25); // let the turn ease to a stop
  }

  /** Glide the cursor to the cell's current spot on screen. */
  private async moveCursorTo(cell: number): Promise<void> {
    const start = this.game.pointerPos ?? this.screenOf(cell);
    const dur = 0.45 / this.speed;
    const t0 = performance.now();
    for (;;) {
      const k = Math.min(1, (performance.now() - t0) / 1000 / dur);
      const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      const end = this.screenOf(cell);
      this.game.pointerAt(start.x + (end.x - start.x) * e, start.y + (end.y - start.y) * e);
      if (k >= 1) break;
      await this.frame();
    }
    await this.wait(0.12);
  }

  private cameraPos(cell: number): Vector3 {
    const c = this.game.view.world.cells[cell].center;
    return new Vector3(c[0], c[1], c[2]).applyQuaternion(this.game.rotation.orientation);
  }

  private frontPoint(): [number, number, number] {
    const v = new Vector3(0, 0, 1).applyQuaternion(this.game.rotation.orientation.clone().invert());
    return [v.x, v.y, v.z];
  }

  private screenOf(cell: number): { x: number; y: number } {
    const p = this.cameraPos(cell).project(this.game.view.camera);
    const r = this.game.view.canvas.getBoundingClientRect();
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
  }

  private release(): void {
    this.game.rotation.releaseAll();
  }

  private frame(): Promise<void> {
    return new Promise((res) => requestAnimationFrame(() => res()));
  }

  private wait(seconds: number): Promise<void> {
    return new Promise((res) => setTimeout(res, (seconds * 1000) / this.speed));
  }
}
