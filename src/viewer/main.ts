import { CubeSphere } from '../world/cubesphere';
import { computeField } from '../audio/field';
import { attentionPoint, metricsCsv, sessionMetrics, viewCenter, type StageMetrics } from '../metrics/metrics';
import { col, SESSION_FORMAT, type SessionFile } from '../record/session';
import { listLocal, loadLocal } from '../record/storage';
import { cellRect, netPoint, NET_H, NET_W } from './net';

/**
 * Researcher page: open a session file, see the learning curve across stages,
 * and replay each stage's trajectory on the unfolded sphere.
 */
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

let session: SessionFile | null = null;
let metrics: StageMetrics[] = [];
let stageIdx = 0;
let playhead = 1; // 0..1 through the stage
let playing = false;

// ---- loading ----------------------------------------------------------------

$<HTMLInputElement>('file').addEventListener('change', async (e) => {
  const f = (e.target as HTMLInputElement).files?.[0];
  if (f) open(JSON.parse(await f.text()));
});
const recent = $<HTMLSelectElement>('recent');
for (const name of listLocal()) recent.add(new Option(name, name));
recent.addEventListener('change', () => {
  const s = recent.value && loadLocal(recent.value);
  if (s) open(s);
});
for (const ev of ['dragover', 'dragenter']) addEventListener(ev, (e) => (e.preventDefault(), $('empty').classList.add('drag')));
addEventListener('dragleave', () => $('empty').classList.remove('drag'));
addEventListener('drop', async (e) => {
  e.preventDefault();
  $('empty').classList.remove('drag');
  const f = e.dataTransfer?.files[0];
  if (f) open(JSON.parse(await f.text()));
});
$('csv').addEventListener('click', () => {
  if (!session) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([metricsCsv(session, metrics)], { type: 'text/csv' }));
  a.download = `metrics-${session.participant}.csv`;
  a.click();
});

function open(s: SessionFile): void {
  if (s.format !== SESSION_FORMAT) {
    alertInline('That file is not a session file.');
    return;
  }
  session = s;
  metrics = sessionMetrics(s);
  $('empty').hidden = true;
  $('main').hidden = false;
  $<HTMLButtonElement>('csv').disabled = false;
  renderSummary();
  renderCurve();
  renderTabs();
  selectStage(0);
}

function alertInline(msg: string): void {
  $('empty').hidden = false;
  $('empty').querySelector('p')!.textContent = msg;
}

// ---- summary and learning curve ------------------------------------------------

function renderSummary(): void {
  const s = session!;
  const total = metrics.reduce((a, m) => a + (m.durationMs ?? 0), 0);
  const item = (k: string, v: string) => `<span>${k} <b>${escape(v)}</b></span>`;
  $('summary').innerHTML = [
    item('Participant', s.participant),
    item('Started', new Date(s.startedAt).toLocaleString()),
    item('Stages', s.stages.join(', ')),
    item('Total time', fmtSecs(total)),
    item('Finished', s.complete ? 'yes' : 'no'),
    item('Build', s.build),
  ].join('');
}

function renderCurve(): void {
  const W = 640, H = 180, left = 36, bottom = 34, top = 16;
  const n = metrics.length;
  const bw = Math.min(64, (W - left - 16) / n - 12);
  const x = (i: number) => left + 12 + i * ((W - left - 16) / n);
  const y = (v: number) => top + (1 - v) * (H - top - bottom);
  const bars = metrics
    .map((m, i) => {
      const e = m.efficiency;
      const label = `${m.stage}`;
      const dur = m.durationMs === null ? 'unfinished' : fmtSecs(m.durationMs);
      return (
        (e === null ? '' : `<rect class="bar" x="${x(i)}" y="${y(e)}" width="${bw}" height="${y(0) - y(e)}" rx="2"/>`) +
        `<text class="val" x="${x(i) + bw / 2}" y="${(e === null ? y(0) : y(e)) - 5}" text-anchor="middle">${e === null ? '–' : e.toFixed(2)}</text>` +
        `<text x="${x(i) + bw / 2}" y="${H - 18}" text-anchor="middle">${label}</text>` +
        `<text x="${x(i) + bw / 2}" y="${H - 4}" text-anchor="middle">${dur}</text>`
      );
    })
    .join('');
  $('curve').innerHTML =
    `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Path efficiency by stage">` +
    `<line class="axis" x1="${left}" x2="${W}" y1="${y(0)}" y2="${y(0)}"/>` +
    `<line class="axis" x1="${left}" x2="${W}" y1="${y(1)}" y2="${y(1)}" stroke-dasharray="3 4"/>` +
    `<text x="${left - 6}" y="${y(1) + 4}" text-anchor="end">1</text><text x="${left - 6}" y="${y(0) + 4}" text-anchor="end">0</text>` +
    bars +
    `</svg><p class="quiet" style="margin:4px 0 0">Bars: path efficiency (ideal path ÷ actual path, 1 = perfect). Below: stage and time taken.</p>`;
}

// ---- stage replay -------------------------------------------------------------

function renderTabs(): void {
  $('tabs').replaceChildren(
    ...session!.stages.map((id, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.role = 'tab';
      b.textContent = id;
      b.addEventListener('click', () => selectStage(i));
      return b;
    }),
  );
}

function selectStage(i: number): void {
  stageIdx = i;
  playhead = 1;
  playing = false;
  $('play').textContent = 'Play';
  [...$('tabs').children].forEach((b, k) => b.setAttribute('aria-selected', String(k === i)));
  renderMetrics();
  draw();
}

function stageWindow(): { t0: number; t1: number } {
  const ev = session!.events;
  const t0 = ev.find((e) => e.type === 'stage-start' && e.stage === stageIdx)?.t ?? 0;
  const end = ev.find((e) => e.type === 'stage-end' && e.stage === stageIdx)?.t;
  const rows = session!.samples.filter((r) => col(r, 'stage') === stageIdx);
  const t1 = end ?? (rows.length ? col(rows.at(-1)!, 't')! : t0);
  return { t0, t1 };
}

function renderMetrics(): void {
  const m = metrics[stageIdx];
  const rows: [string, string][] = [
    ['Time', m.durationMs === null ? 'unfinished' : fmtSecs(m.durationMs)],
    ['Keys found', `${m.keysFound} of ${m.keysTotal}`],
    ['Time to each key', m.keyTimesMs.map(fmtSecs).join(', ') || '–'],
    ['Clicks (misses / too early)', `${m.clicks} (${m.missClicks} / ${m.earlyClicks})`],
    ['Distinct cells clicked / revisits', `${m.cellsClicked} / ${m.revisits}`],
    ['Clue replays', String(m.clueReplays)],
    ['Path length / ideal (radians)', `${m.pathLength.toFixed(2)} / ${m.idealPath.toFixed(2)}`],
    ['Path efficiency', m.efficiency === null ? '–' : m.efficiency.toFixed(2)],
    ['Moves toward an unfound key', m.towardRate === null ? '–' : `${Math.round(m.towardRate * 100)}%`],
  ];
  $('metrics').innerHTML = rows.map(([k, v]) => `<tr><th>${k}</th><td>${escape(v)}</td></tr>`).join('');
}

function draw(): void {
  const s = session!;
  const file = s.stageFiles[s.stages[stageIdx]];
  const world = new CubeSphere(file.gridSize);
  const canvas = $<HTMLCanvasElement>('map');
  const dpr = devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = (w * NET_H) / NET_W;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const u = w / NET_W; // pixels per face
  g.clearRect(0, 0, w, h);

  // Cells, tinted by which landmark's sound they carry.
  const field = computeField(world, file.landmarks, file.field.reach);
  const hues = [30, 205, 120, 300, 0, 180, 60, 260];
  for (const c of world.cells) {
    const r = cellRect(world, c.id);
    const f = field[c.id];
    g.fillStyle = f.kind === 'far' ? css('--panel') : `hsla(${hues[f.landmark % hues.length]}, 55%, 55%, ${0.08 + 0.3 * f.brightness})`;
    g.fillRect(r.x * u, r.y * u, r.size * u, r.size * u);
    g.strokeStyle = css('--line');
    g.lineWidth = 1;
    g.strokeRect(r.x * u, r.y * u, r.size * u, r.size * u);
  }
  // Landmarks.
  file.landmarks.forEach((l) => {
    const r = cellRect(world, l.cell);
    g.strokeStyle = css(l.role === 'key' ? '--key' : '--sign');
    g.lineWidth = 3;
    g.strokeRect(r.x * u + 2, r.y * u + 2, r.size * u - 4, r.size * u - 4);
  });
  file.sequence.forEach((li, slot) => {
    const r = cellRect(world, file.landmarks[li].cell);
    g.fillStyle = css('--key');
    g.font = `600 ${Math.max(10, u / 10)}px system-ui`;
    g.fillText(String(slot + 1), r.x * u + 6, r.y * u + Math.max(14, u / 8));
  });
  // Start view.
  const sr = cellRect(world, world.cellAt(viewCenter(file.start)));
  g.setLineDash([4, 4]);
  g.strokeStyle = css('--quiet');
  g.lineWidth = 2;
  g.strokeRect(sr.x * u + 3, sr.y * u + 3, sr.size * u - 6, sr.size * u - 6);
  g.setLineDash([]);

  // Trajectory up to the playhead.
  const { t0, t1 } = stageWindow();
  const tNow = t0 + playhead * (t1 - t0);
  const rows = s.samples.filter((r) => col(r, 'stage') === stageIdx && col(r, 't')! <= tNow);
  g.strokeStyle = css('--path');
  g.lineWidth = 1.5;
  g.globalAlpha = 0.85;
  let prev: { face: number; xy: [number, number] } | null = null;
  g.beginPath();
  for (const row of rows) {
    const p = netPoint(world, attentionPoint(row));
    // Break the line where it jumps between faces that are not side by side in the net.
    const jump = prev && Math.hypot(p.xy[0] - prev.xy[0], p.xy[1] - prev.xy[1]) > 0.5;
    if (!prev || jump) g.moveTo(p.xy[0] * u, p.xy[1] * u);
    else g.lineTo(p.xy[0] * u, p.xy[1] * u);
    prev = p;
  }
  g.stroke();
  g.globalAlpha = 1;
  if (prev) {
    g.fillStyle = css('--path');
    g.beginPath();
    g.arc(prev.xy[0] * u, prev.xy[1] * u, 5, 0, Math.PI * 2);
    g.fill();
  }

  // Clicks up to the playhead.
  for (const e of s.events) {
    if (e.type !== 'click' || e.stage !== stageIdx || e.t > tNow) continue;
    const r = cellRect(world, e.result.cell);
    g.fillStyle = css(e.result.kind === 'key' ? '--gold' : e.result.kind === 'early' ? '--early' : '--quiet');
    g.beginPath();
    g.arc((r.x + r.size / 2) * u, (r.y + r.size / 2) * u, e.result.kind === 'key' ? 6 : 4, 0, Math.PI * 2);
    g.fill();
  }
  $('clock').textContent = `${((tNow - t0) / 1000).toFixed(1)} s`;
  $<HTMLInputElement>('scrub').value = String(Math.round(playhead * 1000));
}

$<HTMLInputElement>('scrub').addEventListener('input', (e) => {
  playhead = Number((e.target as HTMLInputElement).value) / 1000;
  draw();
});
$('play').addEventListener('click', () => {
  if (!session) return;
  playing = !playing;
  if (playing && playhead >= 1) playhead = 0;
  $('play').textContent = playing ? 'Pause' : 'Play';
  last = performance.now();
  if (playing) requestAnimationFrame(tick);
});
let last = 0;
function tick(now: number): void {
  if (!playing) return;
  const { t0, t1 } = stageWindow();
  const speed = Number($<HTMLSelectElement>('speed').value);
  playhead = Math.min(1, playhead + ((now - last) * speed) / Math.max(1, t1 - t0));
  last = now;
  draw();
  if (playhead >= 1) {
    playing = false;
    $('play').textContent = 'Play';
    return;
  }
  requestAnimationFrame(tick);
}
addEventListener('resize', () => session && draw());

function fmtSecs(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}
function escape(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}
