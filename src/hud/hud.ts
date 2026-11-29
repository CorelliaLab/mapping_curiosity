import { drawSprite, spriteFor } from './sprites';

/**
 * The participant's heads-up display: one pixel slot per key, a speaker
 * button that replays the clue, and dots for stage progress. No words.
 */
export class Hud {
  readonly root: HTMLElement;
  private readonly slotsEl: HTMLElement;
  private readonly progressEl: HTMLElement;
  private readonly speaker: HTMLButtonElement;
  private slots: HTMLElement[] = [];

  constructor(parent: HTMLElement, onReplay: () => void) {
    this.root = el('div', 'hud');
    this.speaker = el('button', 'hud-speaker') as HTMLButtonElement;
    this.speaker.type = 'button';
    this.speaker.setAttribute('aria-label', 'Play the tune again');
    this.speaker.appendChild(speakerIcon());
    this.speaker.addEventListener('click', (e) => {
      e.stopPropagation();
      onReplay();
    });
    this.slotsEl = el('div', 'hud-slots');
    this.progressEl = el('div', 'hud-progress');
    const bar = el('div', 'hud-bar');
    bar.append(this.speaker, this.slotsEl);
    this.root.append(bar, this.progressEl);
    parent.appendChild(this.root);
  }

  /** Show empty slots for a new stage. */
  setSlots(motifs: readonly string[]): void {
    this.slotsEl.replaceChildren();
    this.slots = motifs.map((m) => {
      const slot = el('div', 'hud-slot');
      const c = document.createElement('canvas');
      drawSprite(c, spriteFor(m));
      slot.appendChild(c);
      this.slotsEl.appendChild(slot);
      return slot;
    });
  }

  fill(slot: number): void {
    this.slots[slot]?.classList.add('filled');
  }

  /** In ordered stages, mark which slot comes next. */
  setNext(slot: number): void {
    this.slots.forEach((s, i) => s.classList.toggle('next', i === slot));
  }

  /** A short shake on a slot, for a key found out of turn. */
  nudge(slot: number): void {
    const s = this.slots[slot];
    if (!s) return;
    s.classList.remove('nudge');
    void s.offsetWidth; // restart the animation
    s.classList.add('nudge');
  }

  celebrate(): void {
    this.slotsEl.classList.remove('done');
    void this.slotsEl.offsetWidth;
    this.slotsEl.classList.add('done');
  }

  setProgress(current: number, total: number): void {
    this.progressEl.replaceChildren(
      ...Array.from({ length: total }, (_, i) => el('span', i < current ? 'dot past' : i === current ? 'dot now' : 'dot')),
    );
  }

  setPlaying(playing: boolean): void {
    this.speaker.classList.toggle('playing', playing);
  }

  show(visible: boolean): void {
    this.root.hidden = !visible;
  }
}

function el(tag: string, cls: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

/** A 9x9 pixel speaker drawn on a canvas. */
function speakerIcon(): HTMLCanvasElement {
  const rows = ['.........', '....#....', '...##..#.', '####.#..#', '#..#..#.#', '####.#..#', '...##..#.', '....#....', '.........'];
  const c = document.createElement('canvas');
  c.width = 9;
  c.height = 9;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e8e4d8';
  rows.forEach((r, y) => [...r].forEach((ch, x) => ch === '#' && g.fillRect(x, y, 1, 1)));
  return c;
}
