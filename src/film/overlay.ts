import { Vector3 } from 'three';
import type { Game } from '../play/game';
import { MOTIF_GAP, NOTE_STEP } from '../stages/clue';

/**
 * Explanatory overlays for the video: captions, a panel showing what the
 * player hears, a "hidden from the player" tag, the WASD keys, a click counter
 * and numbered marks on clicked squares. Everything animates on the page
 * clock (performance.now), so frame-by-frame capture is deterministic.
 */

export interface HeardGroup {
  color: string;
  /** Notes in the whole motif. */
  total: number;
  /** Notes heard (0 = the far tone). */
  n: number;
}

export interface Heard {
  groups: HeardGroup[];
  label: string;
  /** Loudness and brightness, 0..1, or null to hide the meter. */
  level: number | null;
  /** Gap between groups in seconds (the clue's gap between motifs). */
  gap?: number;
}

const now = () => performance.now() / 1000;

interface Tween {
  el: HTMLElement;
  from: number;
  to: number;
  t0: number;
  dur: number;
  done?: () => void;
}

export class Film {
  readonly root = document.getElementById('film')!;
  private readonly marksCanvas = document.getElementById('marks') as HTMLCanvasElement;
  private tweens: Tween[] = [];
  private cap: HTMLElement | null = null;
  private ear: HTMLElement | null = null;
  private earBoxes: { el: HTMLElement; at: number; color: string }[] = [];
  private tagEl: HTMLElement | null = null;
  private keysEl: HTMLElement | null = null;
  private countEl: HTMLElement | null = null;
  private marks: number[] = [];
  game: Game | null = null;
  /** Every caption shown, with its page time in seconds (for cutting the video). */
  readonly captions: { t: number; title: string }[] = [];

  constructor() {
    const tick = () => {
      this.update();
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /** Replace the caption (title and one or two sentences). */
  say(title: string, body = ''): void {
    this.captions.push({ t: now(), title });
    if (this.cap) this.fadeOut(this.cap, 0.25);
    const el = div('cap');
    el.append(div('t', title));
    if (body) el.append(div('b', body));
    el.dataset.o = '';
    this.root.append(el);
    this.fade(el, 0, 1, 0.35, 0.2);
    this.cap = el;
  }

  hush(): void {
    if (this.cap) this.fadeOut(this.cap, 0.3);
    this.cap = null;
  }

  /** Show what the player is hearing; boxes light in time with the notes. */
  hear(h: Heard): void {
    if (!this.ear) {
      this.ear = div('ear');
      this.ear.dataset.o = '';
      this.root.append(this.ear);
      this.fade(this.ear, 0, 1, 0.3);
    }
    const t0 = now();
    const head = div('h', 'WHAT THE PLAYER HEARS');
    const row = div('row');
    this.earBoxes = [];
    let t = t0;
    h.groups.forEach((g, gi) => {
      if (gi > 0) row.append(div('gap'));
      if (g.n === 0) {
        const far = div('far');
        row.append(far);
        this.earBoxes.push({ el: far, at: t, color: '#8b8fa6' });
        return;
      }
      for (let k = 0; k < g.total; k++) {
        const b = div('n');
        row.append(b);
        if (k < g.n) {
          this.earBoxes.push({ el: b, at: t, color: g.color });
          t += NOTE_STEP;
        }
      }
      t += h.gap ?? MOTIF_GAP;
    });
    const kids: HTMLElement[] = [head, row, div('lbl', h.label)];
    if (h.level !== null) {
      const meter = div('meter');
      const bar = div('bar');
      const fill = document.createElement('i');
      fill.style.width = `${Math.round(100 * h.level)}%`;
      bar.append(fill);
      meter.append('quiet, dull', bar, 'loud, bright');
      kids.push(meter);
    }
    this.ear.replaceChildren(...kids);
  }

  hideEar(): void {
    if (this.ear) this.fadeOut(this.ear, 0.3);
    this.ear = null;
  }

  /** A red tag for information the player does not have. Null hides it. */
  tag(text: string | null): void {
    if (text === null) {
      if (this.tagEl) this.fadeOut(this.tagEl, 0.3);
      this.tagEl = null;
      return;
    }
    if (!this.tagEl) {
      this.tagEl = div('tag');
      this.tagEl.dataset.o = '';
      this.root.append(this.tagEl);
      this.fade(this.tagEl, 0, 1, 0.3);
    }
    this.tagEl.replaceChildren(div('h', 'HIDDEN FROM THE PLAYER'), text);
  }

  keys(show: boolean): void {
    if (show && !this.keysEl) {
      this.keysEl = div('keys');
      for (const k of ['w', 'a', 's', 'd']) {
        const s = document.createElement('span');
        s.className = k;
        s.textContent = k.toUpperCase();
        this.keysEl.append(s);
      }
      this.keysEl.dataset.o = '';
      this.root.append(this.keysEl);
      this.fade(this.keysEl, 0, 1, 0.3);
    } else if (!show && this.keysEl) {
      this.fadeOut(this.keysEl, 0.3);
      this.keysEl = null;
    }
  }

  count(label: string, n: number): void {
    if (!this.countEl) {
      this.countEl = div('count');
      this.root.append(this.countEl);
    }
    this.countEl.replaceChildren(label);
    const b = document.createElement('b');
    b.textContent = String(n);
    this.countEl.append(b);
  }

  /** Number a clicked square on the sphere. */
  mark(cell: number): void {
    this.marks.push(cell);
  }

  clearMarks(): void {
    this.marks = [];
  }

  /** Fade an element in (to = 1) or out (to = 0) over `dur` seconds, after `delay`. */
  fade(el: HTMLElement, from: number, to: number, dur: number, delay = 0, done?: () => void): void {
    this.tweens = this.tweens.filter((t) => t.el !== el);
    el.style.opacity = String(from);
    this.tweens.push({ el, from, to, t0: now() + delay, dur, done });
  }

  private fadeOut(el: HTMLElement, dur: number): void {
    this.fade(el, Number(el.style.opacity || 1), 0, dur, 0, () => el.remove());
  }

  private update(): void {
    const t = now();
    this.tweens = this.tweens.filter((tw) => {
      const k = Math.min(1, Math.max(0, (t - tw.t0) / tw.dur));
      const e = k * k * (3 - 2 * k);
      tw.el.style.opacity = String(tw.from + (tw.to - tw.from) * e);
      if (k >= 1) tw.done?.();
      return k < 1;
    });
    for (const b of this.earBoxes) {
      const lit = t >= b.at;
      b.el.style.background = lit ? b.color : '';
      b.el.style.borderColor = lit ? b.color : '';
    }
    if (this.keysEl && this.game) {
      const held = this.game.rotation.held;
      const map = { w: 'up', a: 'left', s: 'down', d: 'right' } as const;
      for (const [k, dir] of Object.entries(map)) this.keysEl.querySelector(`.${k}`)!.classList.toggle('on', held.has(dir));
    }
    this.drawMarks();
  }

  private drawMarks(): void {
    const c = this.marksCanvas;
    const w = innerWidth;
    const h = innerHeight;
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, w, h);
    if (!this.game || !this.marks.length) return;
    const view = this.game.view;
    const q = this.game.rotation.orientation;
    g.font = 'bold 13px DejaVu Sans, Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    this.marks.forEach((cell, i) => {
      const p = new Vector3(...view.world.cells[cell].center).multiplyScalar(1.01).applyQuaternion(q);
      if (p.z < 0.25) return;
      const s = p.clone().project(view.camera);
      const x = ((s.x + 1) / 2) * w;
      const y = ((1 - s.y) / 2) * h;
      g.globalAlpha = Math.min(1, (p.z - 0.25) / 0.25);
      g.fillStyle = 'rgba(14, 16, 26, 0.85)';
      g.beginPath();
      g.arc(x, y, 12, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#f3f0e6';
      g.fillText(String(i + 1), x, y + 0.5);
    });
    g.globalAlpha = 1;
  }
}

function div(cls: string, text?: string): HTMLElement {
  const e = document.createElement('div');
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
