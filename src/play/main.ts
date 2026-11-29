import { CubeSphere, FACES } from '../world/cubesphere';
import { RotationController, KEY_BINDINGS } from '../game/rotation';
import { SphereView } from '../game/sphereView';
import { playNote, midiToHz } from '../audio/synth';

const params = new URLSearchParams(location.search);
const debug = params.has('debug');
const gridSize = Number(params.get('n') ?? 5);

const world = new CubeSphere(gridSize);
const rotation = new RotationController();
const canvas = document.getElementById('stage') as HTMLCanvasElement;
const view = new SphereView(canvas, world, rotation);
const debugEl = document.getElementById('debug')!;
debugEl.hidden = !debug;

// Placeholder sound for phase 1: each cell gets a note from a pentatonic scale.
const PENTA = [0, 2, 4, 7, 9];
const testTone = (cell: number) => {
  const step = (cell * 7) % 15;
  playNote({ freq: midiToHz(60 + 12 * Math.floor(step / 5) + PENTA[step % 5]), wave: 'triangle' });
};

let pointer: { x: number; y: number } | null = null;

addEventListener('resize', () => view.resize());
canvas.addEventListener('pointermove', (e) => (pointer = { x: e.clientX, y: e.clientY }));
canvas.addEventListener('pointerleave', () => (pointer = null));
canvas.addEventListener('pointerdown', (e) => {
  pointer = { x: e.clientX, y: e.clientY };
  const hit = view.pick(e.clientX, e.clientY);
  if (!hit) return;
  const cell = world.cellAt(hit);
  view.flash(cell);
  testTone(cell);
});
addEventListener('keydown', (e) => {
  const k = KEY_BINDINGS[e.code];
  if (!k) return;
  e.preventDefault();
  rotation.press(k);
});
addEventListener('keyup', (e) => {
  const k = KEY_BINDINGS[e.code];
  if (k) rotation.release(k);
});
addEventListener('blur', () => rotation.releaseAll());

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  rotation.update(dt);
  // Re-pick every frame: the sphere can turn under a still cursor.
  const hit = pointer ? view.pick(pointer.x, pointer.y) : null;
  const cell = hit ? world.cellAt(hit) : -1;
  view.setHover(cell);
  view.render(dt);
  if (debug) {
    const c = cell >= 0 ? world.cells[cell] : null;
    debugEl.textContent = c
      ? `cell ${c.id}  face ${FACES[c.face].name}  i ${c.i} j ${c.j}\nneighbors ${c.neighbors.join(' ')}`
      : 'cell -';
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Expose for quick console poking during development.
Object.assign(window, { world, rotation, view });
