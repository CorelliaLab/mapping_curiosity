import { Color } from 'three';
import { FACES } from '../world/cubesphere';
import { STAGES, assignStages } from '../stages/pool';
import type { StageFile } from '../stages/schema';
import { audio } from '../audio/synth';
import { Game } from './game';
import { Recorder } from '../record/recorder';
import { download, saveLocal } from '../record/storage';
import { loadDraft } from '../designer/drafts';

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
const startScreen = $('start');
const pidInput = $<HTMLInputElement>('pid');
pidInput.value = params.get('pid') ?? '';

if (fixed) {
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
