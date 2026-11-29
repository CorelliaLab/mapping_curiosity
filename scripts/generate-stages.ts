/**
 * Regenerate /stages/*.json from the tier table. Run with `npm run stages`.
 * Hand-edited stage files are overwritten, so commit before running.
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { CubeSphere } from '../src/world/cubesphere';
import { generateStage } from '../src/stages/generator';
import { TIERS, stageId } from '../src/stages/tiers';

const world = new CubeSphere(5);
const outDir = new URL('../stages/', import.meta.url);
mkdirSync(outDir, { recursive: true });
for (const spec of TIERS) {
  spec.seeds.forEach((seed, v) => {
    const id = stageId(spec.tier, v, spec.seeds.length);
    const stage = generateStage(world, spec, seed, id);
    writeFileSync(new URL(`${id}.json`, outDir), JSON.stringify(stage, null, 2) + '\n');
    console.log(`wrote stages/${id}.json`);
  });
}
