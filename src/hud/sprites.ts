import { hashString, makeRng } from '../util/rng';

/**
 * Pixel-art key sprites: an 8x8 mirrored pattern and a colour per motif, so
 * each key has its own little icon without anyone drawing it by hand.
 */
export const SPRITE_SIZE = 8;

const COLORS = ['#f2c14e', '#e76f51', '#2a9d8f', '#8ab17d', '#b388eb', '#5fa8d3', '#f4a261', '#e5989b'];

export interface Sprite {
  /** Row-major, SPRITE_SIZE * SPRITE_SIZE. */
  pixels: boolean[];
  color: string;
}

export function spriteFor(motifId: string): Sprite {
  const seed = hashString(motifId);
  const rng = makeRng(seed);
  const half = SPRITE_SIZE / 2;
  const pixels = new Array<boolean>(SPRITE_SIZE * SPRITE_SIZE).fill(false);
  for (let y = 0; y < SPRITE_SIZE; y++) {
    for (let x = 0; x < half; x++) {
      // Denser towards the centre so sprites read as a shape, not noise.
      const centre = 1 - Math.abs(y - (SPRITE_SIZE - 1) / 2) / SPRITE_SIZE - (half - 1 - x) / (2 * SPRITE_SIZE);
      const on = rng() < 0.3 + 0.45 * centre;
      pixels[y * SPRITE_SIZE + x] = on;
      pixels[y * SPRITE_SIZE + (SPRITE_SIZE - 1 - x)] = on;
    }
  }
  return { pixels, color: COLORS[seed % COLORS.length] };
}

/** Draw a sprite onto a canvas at 1 px per pixel (scale it up with CSS). */
export function drawSprite(canvas: HTMLCanvasElement, sprite: Sprite): void {
  canvas.width = SPRITE_SIZE;
  canvas.height = SPRITE_SIZE;
  const g = canvas.getContext('2d')!;
  g.clearRect(0, 0, SPRITE_SIZE, SPRITE_SIZE);
  g.fillStyle = sprite.color;
  sprite.pixels.forEach((on, i) => {
    if (on) g.fillRect(i % SPRITE_SIZE, Math.floor(i / SPRITE_SIZE), 1, 1);
  });
}
