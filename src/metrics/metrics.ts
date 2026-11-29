import { Quaternion, Vector3 } from 'three';
import { CubeSphere } from '../world/cubesphere';
import { angleBetween, type Vec3 } from '../world/vec';
import { col, type SessionFile, type SampleRow } from '../record/session';
import { registerMotifs } from '../audio/motifs';
import type { StageFile } from '../stages/schema';

/**
 * Per-stage measures computed from a session file. Nothing here runs during
 * play, so definitions can change and old sessions can be re-scored.
 *
 * The "attention point" is where the participant is pointing on the sphere:
 * the point under the cursor when the cursor is on the sphere, otherwise the
 * centre of the view. Path length is how far that point travels, in radians
 * of arc (1 radian = about 1.6 cells on the default 5x5 grid).
 */
export interface StageMetrics {
  index: number;
  stage: string;
  tier: number;
  durationMs: number | null;
  keysTotal: number;
  keysFound: number;
  /** ms from stage start to each key, in the order found. */
  keyTimesMs: number[];
  clicks: number;
  /** Clicks on cells that were not keys. */
  missClicks: number;
  /** Keys clicked before their turn (ordered stages). */
  earlyClicks: number;
  clueReplays: number;
  /** Distinct cells clicked. */
  cellsClicked: number;
  /** Clicks on a cell already clicked in this stage. */
  revisits: number;
  pathLength: number;
  idealPath: number;
  /** idealPath / pathLength, 0..1; null if the stage was not finished. */
  efficiency: number | null;
  /** Share of moves between clicks that got closer to an unfound key (ties ignored). */
  towardRate: number | null;
}

const worlds = new Map<number, CubeSphere>();
const worldFor = (n: number) => {
  let w = worlds.get(n);
  if (!w) worlds.set(n, (w = new CubeSphere(n)));
  return w;
};

/** Centre of view in the sphere frame, for an orientation quaternion. */
export function viewCenter(q: readonly [number, number, number, number]): Vec3 {
  const v = new Vector3(0, 0, 1).applyQuaternion(new Quaternion(...q).invert());
  return [v.x, v.y, v.z];
}

export function attentionPoint(row: SampleRow): Vec3 {
  const px = col(row, 'px');
  if (px !== null) return [px, col(row, 'py')!, col(row, 'pz')!];
  return viewCenter([col(row, 'qx')!, col(row, 'qy')!, col(row, 'qz')!, col(row, 'qw')!]);
}

/** Total arc length along a sequence of points. */
export function arcLength(points: readonly Vec3[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += angleBetween(points[i - 1], points[i]);
  return total;
}

/** Shortest arc path from `start` through every target; in the given order, or the best order. */
export function idealPath(start: Vec3, targets: readonly Vec3[], ordered: boolean): number {
  const orders = ordered ? [targets.map((_, i) => i)] : permutations(targets.length);
  let best = Infinity;
  for (const order of orders) best = Math.min(best, arcLength([start, ...order.map((i) => targets[i])]));
  return targets.length ? best : 0;
}

function permutations(n: number): number[][] {
  if (n <= 1) return [Array.from({ length: n }, (_, i) => i)];
  const out: number[][] = [];
  for (const p of permutations(n - 1)) for (let i = 0; i <= p.length; i++) out.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  return out;
}

export function stageMetrics(session: SessionFile, index: number): StageMetrics {
  const id = session.stages[index];
  const file: StageFile = session.stageFiles[id];
  const world = worldFor(file.gridSize);
  registerMotifs(file.customMotifs);
  const events = session.events.filter((e) => 'stage' in e && e.stage === index);
  const startT = events.find((e) => e.type === 'stage-start')?.t ?? null;
  const endT = events.find((e) => e.type === 'stage-end')?.t ?? null;
  const clicks = events.flatMap((e) => (e.type === 'click' ? [e] : []));
  const keyClicks = clicks.filter((c) => c.result.kind === 'key');
  const rows = session.samples.filter((r) => col(r, 'stage') === index);
  const points = rows.map(attentionPoint);
  const keyCells = file.sequence.map((i) => file.landmarks[i].cell);
  const start = rows.length ? viewCenter([col(rows[0], 'qx')!, col(rows[0], 'qy')!, col(rows[0], 'qz')!, col(rows[0], 'qw')!]) : null;
  const ideal = start ? idealPath(start, keyCells.map((c) => world.cells[c].center), file.ordered) : 0;
  const path = arcLength(points);
  const finished = endT !== null;

  const seen = new Set<number>();
  let revisits = 0;
  for (const c of clicks) {
    if (seen.has(c.result.cell)) revisits++;
    seen.add(c.result.cell);
  }

  // Toward / away: hops from each clicked cell to the nearest key not yet found.
  const keyHops = keyCells.map((c) => world.hopsFrom(c));
  const found = new Set<number>();
  let toward = 0;
  let away = 0;
  let prevCell: number | null = null;
  for (const c of clicks) {
    const unfound = keyCells.map((_, k) => k).filter((k) => !found.has(k));
    if (prevCell !== null && unfound.length) {
      const before = Math.min(...unfound.map((k) => keyHops[k][prevCell!]));
      const after = Math.min(...unfound.map((k) => keyHops[k][c.result.cell]));
      if (after < before) toward++;
      else if (after > before) away++;
    }
    if (c.result.kind === 'key') found.add(c.result.slot);
    prevCell = c.result.cell;
  }

  return {
    index,
    stage: id,
    tier: file.tier,
    durationMs: startT !== null && endT !== null ? endT - startT : null,
    keysTotal: keyCells.length,
    keysFound: keyClicks.length,
    keyTimesMs: startT === null ? [] : keyClicks.map((c) => c.t - startT),
    clicks: clicks.length,
    missClicks: clicks.filter((c) => c.result.kind === 'sound').length,
    earlyClicks: clicks.filter((c) => c.result.kind === 'early').length,
    clueReplays: events.filter((e) => e.type === 'clue' && e.replay).length,
    cellsClicked: seen.size,
    revisits,
    pathLength: path,
    idealPath: ideal,
    efficiency: finished && path > 0 ? Math.min(1, ideal / path) : null,
    towardRate: toward + away ? toward / (toward + away) : null,
  };
}

export function sessionMetrics(session: SessionFile): StageMetrics[] {
  return session.stages.map((_, i) => stageMetrics(session, i));
}

/** Metrics as CSV, one row per stage, for spreadsheets and R/Python. */
export function metricsCsv(session: SessionFile, rows = sessionMetrics(session)): string {
  const cols: (keyof StageMetrics)[] = [
    'index', 'stage', 'tier', 'durationMs', 'keysTotal', 'keysFound', 'clicks', 'missClicks', 'earlyClicks',
    'clueReplays', 'cellsClicked', 'revisits', 'pathLength', 'idealPath', 'efficiency', 'towardRate', 'keyTimesMs',
  ];
  const cell = (v: unknown) => (Array.isArray(v) ? `"${v.join(' ')}"` : v === null ? '' : typeof v === 'number' ? String(+v.toFixed(4)) : String(v));
  return [['participant', ...cols].join(','), ...rows.map((r) => [session.participant, ...cols.map((c) => cell(r[c]))].join(','))].join('\n') + '\n';
}
