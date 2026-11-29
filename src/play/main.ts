import { Color } from 'three';
import { FACES } from '../world/cubesphere';
import { RotationController, KEY_BINDINGS } from '../game/rotation';
import { SphereView } from '../game/sphereView';
import { SoundPlayer } from '../audio/player';
import { STAGES } from '../stages/pool';
import { loadStage } from '../stages/runtime';

/**
 * Phase 2 sandbox: load any stage with ?stage=<id> (default: the tutorial),
 * click cells to hear the sound field, press Space to hear the clue.
 * ?debug shows the hovered cell; ?debug=field also paints the landmarks and
 * each cell's sound so the gradient can be checked by eye.
 * The full game loop (key collection, HUD, stage flow) arrives in phase 3.
 */
const params = new URLSearchParams(location.search);
const debug = params.get('debug');
const stageId = params.get('stage') ?? 't1';
const file = STAGES.get(stageId);
if (!file) throw new Error(`no stage "${stageId}". Known: ${[...STAGES.keys()].join(', ')}`);
const stage = loadStage(file);
const { world } = stage;

const rotation = new RotationController();
rotation.orientation.set(...file.start);
const canvas = document.getElementById('stage') as HTMLCanvasElement;
const view = new SphereView(canvas, world, rotation);
const debugEl = document.getElementById('debug')!;
debugEl.hidden = debug === null;
const sound = new SoundPlayer();

if (debug === 'field') paintField();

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
  sound.playCell(stage.field[cell], stage.motifs);
});
addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    if (!e.repeat) sound.playEvents(stage.clue);
    return;
  }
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
  const hit = pointer ? view.pick(pointer.x, pointer.y) : null;
  const cell = hit ? world.cellAt(hit) : -1;
  view.setHover(cell);
  view.render(dt);
  if (debug !== null) {
    const c = cell >= 0 ? world.cells[cell] : null;
    const s = c ? stage.field[c.id] : null;
    debugEl.textContent =
      `stage ${file!.id}  tier ${file!.tier}  clue ${file!.clue.level}  reach ${file!.field.reach}\n` +
      (c && s
        ? `cell ${c.id}  face ${FACES[c.face].name}  i ${c.i} j ${c.j}\n` +
          `sound ${s.kind}  ${s.kind === 'far' ? '' : `${stage.motifs[s.landmark]} x${s.notes}  `}hops ${s.hops}`
        : 'cell -');
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

function paintField() {
  const hues = [0.08, 0.58, 0.33, 0.83, 0.0, 0.5, 0.17, 0.7];
  const base = new Color('#d9d4c7');
  for (const c of world.cells) {
    const s = stage.field[c.id];
    if (s.kind === 'far') continue;
    const tint = new Color().setHSL(hues[s.landmark % hues.length], 0.65, 0.5);
    const strength = s.kind === 'landmark' ? 1 : 0.15 + 0.5 * s.brightness;
    view.setCellColor(c.id, base.clone().lerp(tint, strength));
  }
  for (const [cell, i] of stage.landmarkAt) {
    if (file!.landmarks[i].role === 'key') view.setCellColor(cell, '#c0392b');
  }
}

Object.assign(window, { stage, rotation, view, sound });
