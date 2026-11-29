/**
 * Write geometry and sound-field fixtures for the Python analysis tests, so
 * the Python port is checked against this code. Run with `npm run fixtures`.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { CubeSphere } from '../src/world/cubesphere';
import { computeField } from '../src/audio/field';
import type { StageFile } from '../src/stages/schema';

const stage = (id: string): StageFile => JSON.parse(readFileSync(new URL(`../stages/${id}.json`, import.meta.url), 'utf8'));

const world = new CubeSphere(5);
const out = {
  n: 5,
  centers: world.cells.map((c) => c.center),
  neighbors: world.cells.map((c) => c.neighbors),
  fields: Object.fromEntries(
    ['t1', 't3-a', 't5-b'].map((id) => {
      const s = stage(id);
      return [id, computeField(world, s.landmarks, s.field.reach).map((f) => [f.kind, f.landmark, f.hops, f.notes])];
    }),
  ),
};
writeFileSync(new URL('../analysis/tests/fixtures/world.json', import.meta.url), JSON.stringify(out));
console.log('wrote analysis/tests/fixtures/world.json');
