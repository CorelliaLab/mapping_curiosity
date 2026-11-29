import { attentionPoint, metricsCsv, sessionMetrics, type StageMetrics } from '../metrics/metrics';
import { col, SESSION_FORMAT, type SessionFile } from '../record/session';
import { listLocal, loadLocal } from '../record/storage';
import { cellRect, netPoint } from './net';
import { drawStageMap } from './drawMap';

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

// ---- sample data ----------------------------------------------------------------

interface SampleIndex {
  note: string;
  sessions: { file: string; participant: string; skill?: number[] }[];
}
let cohort: { session: SessionFile; metrics: StageMetrics[] }[] = [];

void fetch('./sample/index.json')
  .then((r) => (r.ok ? (r.json() as Promise<SampleIndex>) : null))
  .then((index) => {
    if (!index?.sessions.length) return;
    const go = () => void loadSample(index);
    $('sample').hidden = false;
    $('sample').addEventListener('click', go);
    $('sample-empty').hidden = false;
    $('sample-empty').querySelector('button')!.addEventListener('click', go);
    if (new URLSearchParams(location.search).has('sample')) go();
  })
  .catch(() => {});

async function loadSample(index: SampleIndex): Promise<void> {
  $('sample').textContent = 'Loading…';
  const files = await Promise.all(index.sessions.map((s) => fetch(`./sample/${s.file}`).then((r) => r.json() as Promise<SessionFile>)));
  $('sample').textContent = 'Sample data';
  cohort = files.map((session) => ({ session, metrics: sessionMetrics(session) }));
  $('cohort-note').textContent = `· ${files.length} simulated participants (not real data)`;
  $('cohort').hidden = false;
  renderCohort();
  open(files[0]);
}

/** Path efficiency by tier: one faint line per participant, the mean in gold. */
function renderCohort(): void {
  const tiers = [...new Set(cohort.flatMap((c) => c.metrics.map((m) => m.tier)))].sort((a, b) => a - b);
  const W = 640, H = 200, left = 36, right = 16, top = 14, bottom = 30;
  const x = (t: number) => left + ((tiers.indexOf(t) + 0.5) / tiers.length) * (W - left - right);
  const y = (v: number) => top + (1 - v) * (H - top - bottom);
  const lines = cohort.map((c) => c.metrics.filter((m) => m.efficiency !== null).map((m) => [x(m.tier), y(m.efficiency!)] as const));
  const mean = tiers.map((t) => {
    const vals = cohort.flatMap((c) => c.metrics.filter((m) => m.tier === t && m.efficiency !== null).map((m) => m.efficiency!));
    return { t, v: vals.reduce((a, b) => a + b, 0) / Math.max(1, vals.length), n: vals.length };
  });
  const poly = (pts: readonly (readonly [number, number])[]) => pts.map((p) => p.join(',')).join(' ');
  $('cohort-chart').innerHTML =
    `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Path efficiency by tier for each participant and the mean">` +
    [0, 0.5, 1].map((v) => `<line class="axis" x1="${left}" x2="${W - right}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join('') +
    tiers.map((t) => `<text x="${x(t)}" y="${H - 10}" text-anchor="middle">tier ${t}</text>`).join('') +
    lines.map((pts, i) => `<polyline class="person" data-i="${i}" points="${poly(pts)}"><title>${escape(cohort[i].session.participant)}</title></polyline>`).join('') +
    `<polyline class="mean" points="${poly(mean.map((m) => [x(m.t), y(m.v)]))}"/>` +
    mean.map((m) => `<circle class="mean-dot" cx="${x(m.t)}" cy="${y(m.v)}" r="5"><title>Tier ${m.t}: mean efficiency ${m.v.toFixed(2)} (${m.n} participants)</title></circle>`).join('') +
    `<text class="val" x="${x(tiers[tiers.length - 1]) + 8}" y="${y(mean[mean.length - 1].v) + 4}">mean</text>` +
    `</svg><p class="quiet" style="margin:4px 0 0">Path efficiency (ideal ÷ actual, 1 = perfect) by tier. Faint lines are participants; hover for names. Click a row below to replay that session.</p>`;
  const head = `<tr><th>Participant</th>${tiers.map((t) => `<th>Tier ${t}</th>`).join('')}<th>Total time</th></tr>`;
  $('cohort-table').innerHTML =
    head +
    cohort
      .map((c, i) => {
        const cells = tiers.map((t) => {
          const m = c.metrics.find((k) => k.tier === t);
          return `<td>${m?.efficiency == null ? '–' : m.efficiency.toFixed(2)}</td>`;
        });
        const total = c.metrics.reduce((a, m) => a + (m.durationMs ?? 0), 0);
        return `<tr data-i="${i}" tabindex="0"><td>${escape(c.session.participant)}</td>${cells.join('')}<td>${fmtSecs(total)}</td></tr>`;
      })
      .join('');
  $('cohort-table').querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) => {
    const pick = () => open(cohort[Number(tr.dataset.i)].session);
    tr.addEventListener('click', pick);
    tr.addEventListener('keydown', (e) => e.key === 'Enter' && pick());
  });
}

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
  $('cohort-table').querySelectorAll<HTMLTableRowElement>('tr[data-i]').forEach((tr) =>
    tr.classList.toggle('current', cohort[Number(tr.dataset.i)]?.session === s),
  );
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
  const { world, u, ctx: g } = drawStageMap($<HTMLCanvasElement>('map'), file);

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
