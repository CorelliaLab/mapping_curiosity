/**
 * Scripted scenes for the project video. Not part of the study and not linked
 * from the participant page.
 *
 *   film.html?scene=tutorial   one of the names in SCENES
 *
 * experiments/film.mjs loads this page with a fake clock, starts the scene with
 * window.film.start(), and grabs one frame per tick until window.film.done.
 * Sounds are logged (window.film.sound) instead of played, then rendered
 * offline on the same clock, so picture and sound cannot drift apart.
 */
import { captureSound } from '../audio/synth';
import type { SessionFile } from '../record/session';
import { makeRng } from '../util/rng';
import { Film } from './overlay';
import { SCENES } from './scenes';

const params = new URLSearchParams(location.search);
const name = params.get('scene') ?? 'tutorial';
const scene = SCENES[name];
if (!scene) throw new Error(`no scene "${name}". Known: ${Object.keys(SCENES).join(', ')}`);

// Simulated players use Math.random; seed it so every render is identical.
Math.random = makeRng(Number(params.get('seed') ?? 7));

const film = new Film();
const sound = captureSound();
const state = {
  scene: name,
  sound,
  captions: film.captions,
  done: false,
  session: null as SessionFile | null,
  error: null as string | null,
  start() {
    const input = (window as unknown as { __filmInput?: Record<string, SessionFile> }).__filmInput ?? {};
    scene({ film, canvas: document.getElementById('stage') as HTMLCanvasElement, hud: document.getElementById('hud-root')!, input })
      .then((s) => {
        state.session = s ?? null;
        state.done = true;
      })
      .catch((e: unknown) => {
        state.error = String((e as Error)?.stack ?? e);
        state.done = true;
      });
  },
};
Object.assign(window, { film: state });

// The pixel cursor follows the scripted pointer.
const cursor = document.getElementById('cursor')!;
const tick = () => {
  const p = film.game?.pointerPos;
  if (p) cursor.style.transform = `translate(${p.x}px, ${p.y}px)`;
  cursor.style.opacity = p ? '1' : '0';
  requestAnimationFrame(tick);
};
tick();
