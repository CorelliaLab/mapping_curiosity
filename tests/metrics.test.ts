import { describe, it, expect } from 'vitest';
import { CubeSphere } from '../src/world/cubesphere';
import { arcLength, idealPath, stageMetrics, viewCenter, metricsCsv } from '../src/metrics/metrics';
import { SAMPLE_FIELDS, SESSION_FORMAT, type SessionFile, type SampleRow } from '../src/record/session';
import { STAGES } from '../src/stages/pool';
import type { Vec3 } from '../src/world/vec';

const world = new CubeSphere(5);

describe('geometry helpers', () => {
  it('arcLength of a quarter great circle is pi/2', () => {
    const pts: Vec3[] = Array.from({ length: 11 }, (_, i) => [Math.sin((i / 10) * Math.PI / 2), 0, Math.cos((i / 10) * Math.PI / 2)]);
    expect(arcLength(pts)).toBeCloseTo(Math.PI / 2, 6);
  });

  it('idealPath picks the best order only when unordered', () => {
    const start: Vec3 = [0, 0, 1];
    const near: Vec3 = [1, 0, 1];
    const far: Vec3 = [0, 0, -1];
    expect(idealPath(start, [far, near], true)).toBeCloseTo(Math.PI + Math.PI * 3 / 4, 6);
    expect(idealPath(start, [far, near], false)).toBeCloseTo(Math.PI, 6);
  });

  it('viewCenter of the identity orientation is +Z', () => {
    expect(viewCenter([0, 0, 0, 1]).map((x) => +x.toFixed(9))).toEqual([0, 0, 1]);
  });
});

/** A fake session: one stage, cursor walks along given cells and clicks some. */
function fakeSession(stageId: string, walk: number[], clickAt: Set<number>): SessionFile {
  const file = STAGES.get(stageId)!;
  const keySlot = new Map(file.sequence.map((li, slot) => [file.landmarks[li].cell, slot]));
  const samples: SampleRow[] = [];
  const events: SessionFile['events'] = [{ t: 0, type: 'session-start' }, { t: 0, type: 'stage-start', stage: 0 }];
  const found = new Set<number>();
  walk.forEach((cell, i) => {
    const t = i * 100;
    const p = world.cells[cell].center;
    samples.push([t, 0, ...file.start, 0.5, 0.5, ...p, cell, 0]);
    if (clickAt.has(i)) {
      const slot = keySlot.get(cell);
      const result =
        slot === undefined
          ? { kind: 'sound' as const, cell }
          : found.has(slot)
            ? { kind: 'repeat' as const, cell, slot }
            : (found.add(slot), { kind: 'key' as const, cell, slot, complete: found.size === file.sequence.length });
      events.push({ t, type: 'click', stage: 0, result });
    }
  });
  events.push({ t: walk.length * 100, type: 'stage-end', stage: 0 });
  return {
    format: SESSION_FORMAT, version: 1, participant: 'T', build: 'test', startedAt: '2026-01-01T00:00:00Z',
    screen: { width: 1, height: 1, dpr: 1 }, userAgent: 'test', sampleRate: 10, sampleFields: SAMPLE_FIELDS,
    stages: [stageId], stageFiles: { [stageId]: file }, samples, events, complete: true,
  };
}

describe('stageMetrics', () => {
  const t1 = STAGES.get('t1')!;
  const key = t1.landmarks[0].cell;
  // Start cell = the one the stage starts facing.
  const startCell = world.cellAt(viewCenter(t1.start));

  /** Shortest walk of cells from a to b using neighbour steps. */
  function walkTo(a: number, b: number): number[] {
    const hops = world.hopsFrom(b);
    const path = [a];
    while (path.at(-1) !== b) {
      const here = path.at(-1)!;
      path.push(world.cells[here].neighbors.reduce((best, n) => (hops[n] < hops[best] ? n : best)));
    }
    return path;
  }

  it('scores a direct walk as efficient and every move as toward the key', () => {
    const walk = walkTo(startCell, key);
    const clicks = new Set(walk.map((_, i) => i));
    const m = stageMetrics(fakeSession('t1', walk, clicks), 0);
    expect(m.keysFound).toBe(1);
    expect(m.durationMs).toBe(walk.length * 100);
    expect(m.missClicks).toBe(walk.length - 1);
    expect(m.towardRate).toBe(1);
    expect(m.efficiency!).toBeGreaterThan(0.65); // a hop path zigzags, so it is longer than the great circle
    expect(m.revisits).toBe(0);
  });

  it('scores a detour as less efficient', () => {
    const direct = walkTo(startCell, key);
    const away = world.cells[startCell].neighbors.find((n) => world.hopsFrom(key)[n] > world.hopsFrom(key)[startCell])!;
    const detour = [startCell, away, startCell, away, ...walkTo(startCell, key)];
    const a = stageMetrics(fakeSession('t1', direct, new Set([direct.length - 1])), 0);
    const b = stageMetrics(fakeSession('t1', detour, new Set([1, 2, 3, detour.length - 1])), 0);
    expect(b.efficiency!).toBeLessThan(a.efficiency!);
    expect(b.revisits).toBe(1);
    expect(b.towardRate!).toBeLessThan(1);
  });

  it('exports CSV with one row per stage', () => {
    const walk = walkTo(startCell, key);
    const csv = metricsCsv(fakeSession('t1', walk, new Set([walk.length - 1])));
    const lines = csv.trim().split('\n');
    expect(lines).toHaveLength(2);
    expect(lines[0].startsWith('participant,index,stage')).toBe(true);
  });
});
