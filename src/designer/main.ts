import { Color } from 'three';
import { MOTIFS, TIMBRES, motifById, noteName, parseNotes } from '../audio/motifs';
import { SoundPlayer } from '../audio/player';
import { computeField, type CellSound } from '../audio/field';
import { audio, midiToHz, playNote } from '../audio/synth';
import { NOTE_STEP, buildClue } from '../stages/clue';
import { generateStage } from '../stages/generator';
import { STAGES } from '../stages/pool';
import type { ClueLevel, Role, StageFile } from '../stages/schema';
import { TIERS, stageId } from '../stages/tiers';
import { KEY_BINDINGS, RotationController } from '../game/rotation';
import { SphereView } from '../game/sphereView';
import { FIELD_HUES, drawStageMap } from '../viewer/drawMap';
import { cellAtNet } from '../viewer/net';
import { StageEditor } from './editor';
import { DRAFT_PREFIX, listDrafts, loadDraft, saveDraft } from './drafts';

/**
 * The stage designer: place keys and signposts on the sphere, choose or
 * compose their motifs, set the rules, listen, playtest, and export JSON.
 */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

let ed = new StageEditor(STAGES.get('t2-a')!);
let selected = -1;
let field: CellSound[] = [];
const sound = new SoundPlayer();
const rotation = new RotationController();
const sphereCanvas = $<HTMLCanvasElement>('sphere');
const view = new SphereView(sphereCanvas, ed.world, rotation);
let pointer: { x: number; y: number } | null = null;

// ---- open / new / import -------------------------------------------------------

function fillOpenMenu(): void {
  const open = $<HTMLSelectElement>('open');
  open.replaceChildren(new Option('Open a stage…', ''));
  const pool = document.createElement('optgroup');
  pool.label = 'Stage pool';
  for (const id of STAGES.keys()) pool.appendChild(new Option(id, `pool:${id}`));
  open.appendChild(pool);
  const drafts = listDrafts();
  if (drafts.length) {
    const g = document.createElement('optgroup');
    g.label = 'Drafts in this browser';
    for (const d of drafts) g.appendChild(new Option(d, `draft:${d}`));
    open.appendChild(g);
  }
}
$<HTMLSelectElement>('open').addEventListener('change', (e) => {
  const v = (e.target as HTMLSelectElement).value;
  const file = v.startsWith('pool:') ? STAGES.get(v.slice(5)) : v.startsWith('draft:') ? loadDraft(v.slice(6)) : null;
  if (file) load(file);
  (e.target as HTMLSelectElement).value = '';
});
$('new').addEventListener('click', () => {
  load(StageEditor.blank('my-stage').stage);
});
$<HTMLInputElement>('import').addEventListener('change', async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (!f) return;
  try {
    load(JSON.parse(await f.text()) as StageFile);
  } catch (err) {
    flash(`Could not read that file: ${(err as Error).message}`);
  }
});

function load(file: StageFile): void {
  ed = new StageEditor(file);
  ed.onChange = render;
  selected = -1;
  rotation.orientation.set(...file.start);
  syncRuleInputs();
  render();
}

// ---- sphere and map --------------------------------------------------------------

sphereCanvas.addEventListener('pointermove', (e) => (pointer = { x: e.clientX, y: e.clientY }));
sphereCanvas.addEventListener('pointerleave', () => (pointer = null));
sphereCanvas.addEventListener('pointerdown', (e) => {
  sphereCanvas.focus();
  const hit = view.pick(e.clientX, e.clientY);
  if (hit) select(ed.world.cellAt(hit));
});
sphereCanvas.addEventListener('keydown', (e) => {
  const k = KEY_BINDINGS[e.code];
  if (k) {
    e.preventDefault();
    rotation.press(k);
  }
});
addEventListener('keyup', (e) => {
  const k = KEY_BINDINGS[e.code];
  if (k) rotation.release(k);
});
sphereCanvas.addEventListener('blur', () => rotation.releaseAll());

$<HTMLCanvasElement>('map').addEventListener('pointerdown', (e) => {
  const c = e.currentTarget as HTMLCanvasElement;
  const r = c.getBoundingClientRect();
  const u = r.width / 4;
  const cell = cellAtNet(ed.world, (e.clientX - r.left) / u, (e.clientY - r.top) / u);
  if (cell >= 0) {
    select(cell);
    turnToward(cell);
  }
});

function select(cell: number): void {
  selected = cell;
  audio();
  sound.playCell(field[cell], ed.stage.landmarks.map((l) => l.motif));
  render();
}

/** Smoothly turn the sphere so a cell faces the viewer. */
function turnToward(cell: number): void {
  const target = rotation.orientation.clone().set(...ed.facing(cell));
  const from = rotation.orientation.clone();
  const t0 = performance.now();
  const step = (now: number) => {
    const k = Math.min(1, (now - t0) / 350);
    rotation.orientation.copy(from).slerp(target, k * (2 - k));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

let last = performance.now();
function frame(now: number): void {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  rotation.update(dt);
  const hit = pointer ? view.pick(pointer.x, pointer.y) : null;
  view.setHover(hit ? ed.world.cellAt(hit) : -1);
  view.render(dt);
  requestAnimationFrame(frame);
}
addEventListener('resize', () => {
  view.resize();
  render();
});

// ---- render -------------------------------------------------------------------------

function render(): void {
  field = computeField(ed.world, ed.stage.landmarks, ed.stage.field);
  paintSphere();
  drawStageMap($<HTMLCanvasElement>('map'), ed.stage, { selected });
  renderCell();
  renderLandmarks();
  renderProblems();
}

function paintSphere(): void {
  const base = new Color(view.palette.cell);
  for (const c of ed.world.cells) {
    const s = field[c.id];
    let color = base.clone();
    if (s.kind !== 'far') {
      const tint = new Color().setHSL(FIELD_HUES[s.landmark % FIELD_HUES.length] / 360, 0.55, 0.55);
      color.lerp(tint, s.kind === 'landmark' ? 0.9 : 0.12 + 0.45 * s.brightness);
    }
    const li = ed.landmarkAt(c.id);
    if (li >= 0) color = new Color(ed.stage.landmarks[li].role === 'key' ? '#e05a47' : '#5fa8d3');
    if (ed.isQuiet(c.id)) color = new Color('#3a3d52');
    if (c.id === ed.startCell) color.lerp(new Color('#8b8fa6'), 0.5);
    if (c.id === selected) color.lerp(new Color('#f2c14e'), 0.6);
    view.setCellColor(c.id, color);
  }
}

function describeSound(s: CellSound, cell: number): string {
  if (ed.isQuiet(cell)) return 'only the far tone: it is a quiet cell (a dead zone)';
  if (s.kind === 'far') return 'the far tone (no direction)';
  const m = motifById(ed.stage.landmarks[s.landmark].motif);
  if (s.kind === 'landmark') return `the whole ${m.name} motif`;
  return `${s.notes} of ${m.notes.length} notes of ${m.name}, ${s.hops} cell${s.hops === 1 ? '' : 's'} away`;
}

function renderCell(): void {
  const box = $('cell');
  if (selected < 0) {
    box.innerHTML = '<p class="quiet small">Click a cell on the sphere or the map.</p>';
    return;
  }
  const li = ed.landmarkAt(selected);
  const lm = li >= 0 ? ed.stage.landmarks[li] : null;
  box.innerHTML =
    `<div class="cellinfo"><div>Cell <b>${selected}</b> plays ${esc(describeSound(field[selected], selected))}.</div>` +
    (lm
      ? `<div class="row"><span class="role-${lm.role}">${lm.role === 'key' ? 'Key' : 'Signpost'}</span>` +
        `${motifSelect('cell-motif', lm.motif)}` +
        `<button type="button" data-act="role">${lm.role === 'key' ? 'Make signpost' : 'Make key'}</button>` +
        `<button type="button" data-act="remove">Remove</button></div>`
      : `<div class="row"><button type="button" data-act="key" class="primary">Add key here</button>` +
        `<button type="button" data-act="signpost">Add signpost here</button>` +
        `<button type="button" data-act="quiet">${ed.isQuiet(selected) ? 'Remove quiet' : 'Make quiet'}</button></div>`) +
    `<div class="row"><button type="button" data-act="listen">Listen</button>` +
    `<button type="button" data-act="start">Start the player here</button></div></div>`;
  box.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
    b.addEventListener('click', () => {
      const act = b.dataset.act!;
      if (act === 'key' || act === 'signpost') ed.add(selected, act as Role);
      else if (act === 'remove') ed.remove(selected);
      else if (act === 'quiet') ed.toggleQuiet(selected);
      else if (act === 'role') ed.setRole(selected, lm!.role === 'key' ? 'signpost' : 'key');
      else if (act === 'start') ed.setStart(selected);
      else if (act === 'listen') select(selected);
    }),
  );
  box.querySelector<HTMLSelectElement>('#cell-motif')?.addEventListener('change', (e) => {
    ed.setMotif(selected, (e.target as HTMLSelectElement).value);
    select(selected);
  });
}

function motifSelect(id: string, value: string): string {
  return (
    `<select id="${id}" aria-label="Motif">` +
    ed.motifChoices
      .map((m) => {
        const notes = motifById(m.id).notes.map(noteName).join(' ');
        return `<option value="${esc(m.id)}"${m.id === value ? ' selected' : ''}>${esc(m.name)}: ${notes}</option>`;
      })
      .join('') +
    '</select>'
  );
}

function renderLandmarks(): void {
  const { landmarks, sequence } = ed.stage;
  if (!landmarks.length) {
    $('landmarks').innerHTML = '<p class="quiet small">None yet. Select a cell and add a key.</p>';
    return;
  }
  const rows = [
    ...sequence.map((li, slot) => ({ li, slot })),
    ...landmarks.map((_, li) => ({ li, slot: -1 })).filter((r) => landmarks[r.li].role === 'signpost'),
  ];
  $('landmarks').innerHTML =
    '<table class="lm"><tbody>' +
    rows
      .map(({ li, slot }) => {
        const l = landmarks[li];
        return (
          `<tr data-cell="${l.cell}"><td class="role-${l.role}">${slot >= 0 ? `Key ${slot + 1}` : 'Signpost'}</td>` +
          `<td>cell ${l.cell}</td><td>${motifSelect(`lm-${li}`, l.motif)}</td><td class="row">` +
          (slot >= 0
            ? `<button type="button" data-act="up" data-slot="${slot}" aria-label="Earlier in clue">↑</button>` +
              `<button type="button" data-act="down" data-slot="${slot}" aria-label="Later in clue">↓</button>`
            : '') +
          `<button type="button" data-act="go">Show</button></td></tr>`
        );
      })
      .join('') +
    '</tbody></table>';
  $('landmarks')
    .querySelectorAll<HTMLTableRowElement>('tr')
    .forEach((tr) => {
      const cell = Number(tr.dataset.cell);
      tr.querySelector('select')!.addEventListener('change', (e) => {
        ed.setMotif(cell, (e.target as HTMLSelectElement).value);
        select(cell);
      });
      tr.querySelectorAll<HTMLButtonElement>('button').forEach((b) =>
        b.addEventListener('click', () => {
          if (b.dataset.act === 'up') ed.moveKey(Number(b.dataset.slot), -1);
          else if (b.dataset.act === 'down') ed.moveKey(Number(b.dataset.slot), 1);
          else {
            select(cell);
            turnToward(cell);
          }
        }),
      );
    });
}

function renderProblems(): void {
  const { errors, warnings } = ed.problems();
  $('problems').innerHTML =
    errors.map((e) => `<li class="err">${esc(e)}</li>`).join('') +
    warnings.map((w) => `<li class="warn">${esc(w)}</li>`).join('') +
    (errors.length + warnings.length === 0 ? '<li class="ok">Ready to play.</li>' : '');
  for (const id of ['playtest', 'download', 'copy']) $<HTMLButtonElement>(id).disabled = errors.length > 0;
}

// ---- rules ---------------------------------------------------------------------------

function syncRuleInputs(): void {
  const s = ed.stage;
  $<HTMLInputElement>('sid').value = s.id;
  $<HTMLInputElement>('tier').value = String(s.tier);
  const all = s.field.reach === 'all';
  $<HTMLInputElement>('reach-all').checked = all;
  $<HTMLInputElement>('reach').disabled = all;
  if (!all) $<HTMLInputElement>('reach').value = String(s.field.reach);
  $('reach-out').textContent = all ? 'everywhere' : String(s.field.reach);
  $<HTMLSelectElement>('clue').value = s.clue.level;
  $<HTMLInputElement>('clue-notes').value = String(s.clue.notes ?? 2);
  $('notes-row').hidden = s.clue.level !== 'partial';
  $<HTMLInputElement>('ordered').checked = s.ordered;
}
$<HTMLInputElement>('sid').addEventListener('change', (e) => ed.setId((e.target as HTMLInputElement).value));
$<HTMLInputElement>('tier').addEventListener('change', (e) => ed.setTier(Number((e.target as HTMLInputElement).value)));
$<HTMLInputElement>('reach').addEventListener('input', (e) => {
  ed.setReach(Number((e.target as HTMLInputElement).value));
  $('reach-out').textContent = String(ed.stage.field.reach);
});
$<HTMLInputElement>('reach-all').addEventListener('change', (e) => {
  ed.setReach((e.target as HTMLInputElement).checked ? 'all' : Number($<HTMLInputElement>('reach').value));
  syncRuleInputs();
});
const clueChanged = () => {
  ed.setClue($<HTMLSelectElement>('clue').value as ClueLevel, Number($<HTMLInputElement>('clue-notes').value));
  $('notes-row').hidden = ed.stage.clue.level !== 'partial';
};
$('clue').addEventListener('change', clueChanged);
$('clue-notes').addEventListener('change', clueChanged);
$<HTMLInputElement>('ordered').addEventListener('change', (e) => ed.setOrdered((e.target as HTMLInputElement).checked));
$('play-clue').addEventListener('click', () => {
  if (!ed.stage.sequence.length) return flash('Add a key first.');
  audio();
  sound.playEvents(buildClue(ed.stage));
});

// ---- motif maker ----------------------------------------------------------------

const timbreSel = $<HTMLSelectElement>('m-timbre');
for (const name of Object.keys(TIMBRES)) timbreSel.add(new Option(name, name));
function readMotif(): number[] | null {
  try {
    const notes = parseNotes($<HTMLInputElement>('m-notes').value);
    if (notes.length > 8) throw new Error('use at most 8 notes');
    $('m-msg').textContent = '';
    return notes;
  } catch (e) {
    $('m-msg').textContent = (e as Error).message;
    return null;
  }
}
$('m-listen').addEventListener('click', () => {
  const notes = readMotif();
  if (!notes) return;
  const t = TIMBRES[timbreSel.value];
  notes.forEach((m, k) => playNote({ freq: midiToHz(m), at: k * NOTE_STEP, dur: NOTE_STEP * 1.6, gain: 0.28, wave: t.wave, cutoff: t.cutoff }));
});
$('m-add').addEventListener('click', () => {
  const notes = readMotif();
  if (!notes) return;
  const id = ed.addMotif($<HTMLInputElement>('m-name').value || 'Motif', notes, timbreSel.value);
  const li = selected >= 0 ? ed.landmarkAt(selected) : -1;
  if (li >= 0) ed.setMotif(selected, id);
  else render();
  $('m-msg').textContent = li >= 0 ? 'Added and given to the selected landmark.' : 'Added. Pick it from any landmark’s motif menu.';
});

// ---- generate ----------------------------------------------------------------------

const gTier = $<HTMLSelectElement>('g-tier');
for (const t of TIERS) gTier.add(new Option(`Tier ${t.tier}: ${t.keys} key${t.keys > 1 ? 's' : ''}, ${t.signposts} signposts, ${t.clue} clue, sound ${t.reach === 'all' ? 'everywhere' : `reach ${t.reach}`}, ${t.quiet} quiet`, String(t.tier)));
$<HTMLInputElement>('g-seed').value = String(Math.floor(Math.random() * 1e6));
$('g-go').addEventListener('click', () => {
  const spec = TIERS.find((t) => t.tier === Number(gTier.value))!;
  const seed = Number($<HTMLInputElement>('g-seed').value) || 1;
  load(generateStage(ed.world, spec, seed, `${stageId(spec.tier, 0, 1)}-${seed}`));
  $<HTMLInputElement>('g-seed').value = String(Math.floor(Math.random() * 1e6));
});

// ---- save / export ------------------------------------------------------------------

$('download').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([ed.json()], { type: 'application/json' }));
  a.download = `${ed.stage.id}.json`;
  a.click();
});
$('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(ed.json());
    flash('Copied.');
  } catch {
    flash('The browser blocked copying. Use Download instead.');
  }
});
$('save').addEventListener('click', () => {
  flash(saveDraft(ed.stage) ? `Saved draft "${ed.stage.id}" in this browser.` : 'This browser would not save the draft.');
  fillOpenMenu();
});
$('playtest').addEventListener('click', () => {
  if (!saveDraft(ed.stage)) return flash('This browser would not save the draft, so it can’t be playtested.');
  window.open(`./index.html?draft=${encodeURIComponent(ed.stage.id)}`, '_blank');
});

function flash(msg: string): void {
  $('m-msg').textContent = '';
  const p = $('problems');
  const li = document.createElement('li');
  li.className = 'ok';
  li.textContent = msg;
  p.prepend(li);
  setTimeout(() => li.remove(), 4000);
}

// ---- go -------------------------------------------------------------------------------

fillOpenMenu();
load(ed.stage);
requestAnimationFrame(frame);
Object.assign(window, { editor: () => ed, DRAFT_PREFIX, MOTIFS });
