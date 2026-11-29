import { Color } from 'three';
import { FACES } from '../world/cubesphere';
import { STAGES, assignStages } from '../stages/pool';
import type { StageFile } from '../stages/schema';
import { audio } from '../audio/synth';
import { Game } from './game';
import { Recorder } from '../record/recorder';
import { download, saveLocal } from '../record/storage';
import { loadDraft } from '../designer/drafts';
import { DemoPlayer } from './demo';

/**
 * The participant page.
 *
 *   (no params)          start screen -> participant's 5 assigned stages -> end screen
 *   ?pid=P012            pre-fill the participant id
 *   ?stage=t3-b          skip the start screen and play just that stage
 *   ?stages=t1,t4-a      skip the start screen and play these stages
 *   ?draft=my-stage      play a stage draft saved by the designer in this browser
 *   ?debug               show cell and sound info; ?debug=field also paints the sound field
 *   ?nodownload          don't download the session file automatically at the end
 *   ?download            do download it, even for ?stage / ?stages / ?draft runs
 *   ?cursor              draw a visible cursor (for screen recordings)
 *   ?demo                the game plays itself with a visible cursor; nothing is saved.
 *                        Combine with ?stage / ?stages; ?speed=1.5 plays faster; ?loop restarts at the end;
 *                        ?skill=0.3,0.6,0.9 sets how often it follows the sound, per stage;
 *                        ?record keeps a session file (as window.sessionFile) for making sample data.
 */
const params = new URLSearchParams(location.search);
const debug = params.get('debug');
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const lookup = (id: string): StageFile => {
  const s = STAGES.get(id) ?? (params.get('draft') === id ? loadDraft(id) : null);
  if (!s) throw new Error(`no stage "${id}". Known: ${[...STAGES.keys()].join(', ')}`);
  return s;
};

const fixed = params.get('stage') ?? params.get('stages') ?? params.get('draft');
const demo = params.has('demo');
const startScreen = $('start');
const pidInput = $<HTMLInputElement>('pid');
pidInput.value = params.get('pid') ?? '';

if (demo) {
  startScreen.hidden = true;
  const go = $('demo-go');
  go.hidden = false;
  // Browsers only start audio from a click, so the demo waits for one.
  go.addEventListener('click', () => {
    audio();
    go.hidden = true;
    void begin('demo', fixed ? fixed.split(',').map((s) => s.trim()) : assignStages(params.get('pid') ?? `demo-${Date.now()}`));
  }, { once: true });
} else if (fixed) {
  startScreen.hidden = true;
  void begin('dev', fixed.split(',').map((s) => s.trim()));
} else {
  pidInput.focus();
  $<HTMLFormElement>('start-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const pid = pidInput.value.trim();
    if (!pid) return;
    audio(); // unlock audio inside the click
    startScreen.hidden = true;
    void begin(pid, assignStages(pid));
  });
}

async function begin(participant: string, stageIds: string[]): Promise<void> {
  const stages = stageIds.map(lookup);
  const game = new Game($('stage'), $('hud-root'), stages);
  Object.assign(window, { game });
  $('hint').hidden = false;
  if (debug !== null) attachDebug(game);
  if (demo || params.has('cursor')) attachCursor(game);

  if (demo) {
    $('hint').hidden = true;
    const skill = (params.get('skill') ?? '1').split(',').map(Number).filter((x) => x >= 0 && x <= 1);
    const player = new DemoPlayer(game, Number(params.get('speed')) || 1, skill.length ? skill : [1]);
    const recorder = params.has('record') ? new Recorder(game, params.get('pid') ?? 'demo', stages) : null;
    Object.assign(window, { player, recorder });
    recorder?.start();
    game.events.emit({ type: 'session-start', participant: params.get('pid') ?? 'demo', stages: stageIds });
    void player.run();
    await game.play();
    game.events.emit({ type: 'session-end' });
    player.stop();
    if (recorder) Object.assign(window, { sessionFile: recorder.file() });
    $('end').hidden = false;
    $('save').hidden = true;
    if (params.has('loop')) setTimeout(() => location.reload(), 5000);
    return;
  }

  const recorder = new Recorder(game, participant, stages);
  Object.assign(window, { recorder });
  // Keep a copy in this browser after every stage, so a crash or closed tab loses little.
  game.events.on((e) => e.type === 'stage-end' && saveLocal(recorder.file()));
  addEventListener('pagehide', () => saveLocal(recorder.file()));
  recorder.start();

  game.events.emit({ type: 'session-start', participant, stages: stageIds });
  await game.play();
  game.events.emit({ type: 'session-end' });
  $('hint').hidden = true;
  $('end').hidden = false;

  const file = recorder.file();
  saveLocal(file);
  // Dev and playtest runs (?stage, ?stages, ?draft) don't download unless asked with ?download.
  if (!params.has('nodownload') && (!fixed || params.has('download'))) download(file);
  $('save').addEventListener('click', () => download(file));
}

/** A pixel arrow that follows the pointer (real or the demo's), so screen recordings show where clicks land. */
function attachCursor(game: Game): void {
  const el = $('cursor');
  el.hidden = false;
  document.body.classList.add('show-cursor');
  const tick = () => {
    const p = game.pointerPos;
    if (p) el.style.transform = `translate(${p.x}px, ${p.y}px)`;
    el.style.opacity = p ? '1' : '0';
    requestAnimationFrame(tick);
  };
  tick();
}

function attachDebug(game: Game): void {
  const el = $('debug');
  el.hidden = false;
  if (debug === 'field') game.events.on((e) => e.type === 'stage-start' && requestAnimationFrame(() => paintField(game)));
  const tick = () => {
    const cur = game.current;
    const cell = game.hoveredCell;
    if (cur) {
      const f = cur.stage.file;
      const c = cell >= 0 ? cur.stage.world.cells[cell] : null;
      const s = c ? cur.stage.field[c.id] : null;
      el.textContent =
        `stage ${f.id}  tier ${f.tier}  clue ${f.clue.level}  reach ${f.field.reach}  ${f.ordered ? 'ordered' : 'any order'}\n` +
        `found ${cur.run.found.map((x) => (x ? '#' : '_')).join('')}\n` +
        (c && s
          ? `cell ${c.id}  face ${FACES[c.face].name}  i ${c.i} j ${c.j}  ` +
            `${s.kind}${s.kind === 'far' ? '' : ` ${cur.stage.motifs[s.landmark]} x${s.notes}`}  hops ${s.hops}`
          : 'cell -');
    }
    requestAnimationFrame(tick);
  };
  tick();
}

function paintField(game: Game): void {
  const cur = game.current;
  if (!cur) return;
  const hues = [0.08, 0.58, 0.33, 0.83, 0.0, 0.5, 0.17, 0.7];
  const base = new Color(game.view.palette.cell);
  for (const c of cur.stage.world.cells) {
    const s = cur.stage.field[c.id];
    if (s.kind === 'far') continue;
    const tint = new Color().setHSL(hues[s.landmark % hues.length], 0.65, 0.5);
    game.view.setCellColor(c.id, base.clone().lerp(tint, s.kind === 'landmark' ? 1 : 0.15 + 0.5 * s.brightness));
  }
  for (const [cell, i] of cur.stage.landmarkAt) {
    if (cur.stage.file.landmarks[i].role === 'key') game.view.setCellColor(cell, '#c0392b');
  }
}
