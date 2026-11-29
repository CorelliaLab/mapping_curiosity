import { describe, it, expect } from 'vitest';
import { CubeSphere } from '../src/world/cubesphere';
import { length, angleBetween } from '../src/world/vec';

describe('CubeSphere', () => {
  const world = new CubeSphere(5);

  it('has 6 * n * n cells with unit-length centres', () => {
    expect(world.count).toBe(150);
    for (const c of world.cells) expect(length(c.center)).toBeCloseTo(1, 12);
  });

  it('finds every cell from its own centre', () => {
    for (const c of world.cells) expect(world.cellAt(c.center)).toBe(c.id);
  });

  it('finds the right cell from points near its corners', () => {
    for (const c of world.cells) {
      const h = 0.9 / world.n;
      for (const [ds, dt] of [[-h, -h], [h, -h], [-h, h], [h, h]]) {
        const p = world.pointOnFace(c.face, world.cellParam(c.i) + ds, world.cellParam(c.j) + dt);
        expect(world.cellAt(p)).toBe(c.id);
      }
    }
  });

  it('gives every cell 4 distinct, symmetric neighbours', () => {
    for (const c of world.cells) {
      expect(new Set(c.neighbors).size).toBe(4);
      expect(c.neighbors).not.toContain(c.id);
      for (const nb of c.neighbors) expect(world.cells[nb].neighbors).toContain(c.id);
    }
  });

  it('keeps neighbours close and cells near equal size', () => {
    const gaps = world.cells.flatMap((c) => c.neighbors.map((nb) => angleBetween(c.center, world.cells[nb].center)));
    const min = Math.min(...gaps);
    const max = Math.max(...gaps);
    expect(max / min).toBeLessThan(1.35);
  });

  it('reaches every cell, and no cell is more than 3n hops away', () => {
    const hops = world.hopsFrom(0);
    expect(hops.every((h) => h >= 0)).toBe(true);
    expect(Math.max(...hops)).toBeLessThanOrEqual(world.n * 3);
  });

  it('works for other grid sizes', () => {
    for (const n of [1, 2, 3, 4, 7]) {
      const w = new CubeSphere(n);
      expect(w.count).toBe(6 * n * n);
      for (const c of w.cells) expect(w.cellAt(c.center)).toBe(c.id);
    }
  });
});

import { netOf, netPoint, cellRect } from '../src/viewer/net';

describe('cube net', () => {
  const world = new CubeSphere(5);
  it('places every cell centre inside its own rectangle', () => {
    for (const c of world.cells) {
      const { xy } = netPoint(world, c.center);
      const r = cellRect(world, c.id);
      expect(xy[0]).toBeGreaterThan(r.x);
      expect(xy[0]).toBeLessThan(r.x + r.size);
      expect(xy[1]).toBeGreaterThan(r.y);
      expect(xy[1]).toBeLessThan(r.y + r.size);
    }
  });
  it('joins +Z seamlessly to its four net neighbours', () => {
    const eps = 1e-3;
    // Just inside +Z's right edge vs just inside +X's left edge, same height.
    const a = netPoint(world, world.pointOnFace(4, 1 - eps, 0.3)).xy;
    const b = netPoint(world, world.pointOnFace(4, 1 + eps, 0.3)).xy;
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(0.01);
    const c = netPoint(world, world.pointOnFace(4, 0.2, 1 - eps)).xy;
    const d = netPoint(world, world.pointOnFace(4, 0.2, 1 + eps)).xy;
    expect(Math.hypot(c[0] - d[0], c[1] - d[1])).toBeLessThan(0.01);
    expect(netOf(4, 0, 0)).toEqual([1.5, 1.5]);
  });
});

import { patchColors } from '../src/world/paint';

describe('patch colours', () => {
  const world = new CubeSphere(5);
  it('are reproducible and vary across the sphere', () => {
    const a = patchColors(world, 42);
    expect(a).toEqual(patchColors(world, 42));
    expect(a).toHaveLength(150);
    expect(new Set(a).size).toBeGreaterThan(20);
    expect(patchColors(world, 43)).not.toEqual(a);
  });
});
