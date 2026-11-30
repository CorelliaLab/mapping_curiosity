// Make the sample dataset in public/sample/: session files recorded by the real
// play page, with the demo auto-player standing in for participants whose skill
// grows from stage to stage. Needs Playwright and a running preview server:
//
//   npm run build && npx vite preview --port 4173 &
//   node scripts/make-sample.mjs http://localhost:4173/ 10 5
//
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const base = process.argv[2] ?? 'http://localhost:4173/';
const count = Number(process.argv[3] ?? 10);
const parallel = Number(process.argv[4] ?? 4);
const out = new URL('../public/sample/', import.meta.url);
mkdirSync(out, { recursive: true });

// A small seeded RNG so the same command makes the same cohort of skill curves.
let s = 20261129;
const rnd = () => ((s = (s * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);

const people = Array.from({ length: count }, (_, i) => {
  const start = 0.1 + 0.4 * rnd();
  const gain = 0.05 + 0.15 * rnd();
  const skill = Array.from({ length: 5 }, (_, k) => Math.min(1, start + gain * k).toFixed(2));
  return { pid: `S${String(i + 1).padStart(2, '0')}`, skill };
});

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const index = [];
async function record({ pid, skill }) {
  const ctx = await browser.newContext({ viewport: { width: 1100, height: 750 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error(pid, e.message));
  await page.goto(`${base}?demo&record&pid=${pid}&skill=${skill.join(',')}`);
  await page.click('#demo-go');
  await page.waitForFunction(() => 'sessionFile' in window, null, { timeout: 30 * 60_000, polling: 1000 });
  const file = await page.evaluate(() => window.sessionFile);
  file.userAgent = `sample data: demo auto-player, skill per stage ${skill.join(' ')}`;
  // 10 samples a second is plenty for a sample and keeps the files small. Events are all kept.
  file.samples = file.samples.filter((_, i) => i % 3 === 0);
  file.sampleRate = 10;
  writeFileSync(new URL(`${pid}.json`, out), JSON.stringify(file));
  index.push({ file: `${pid}.json`, participant: pid, skill: skill.map(Number) });
  console.log(pid, 'done', skill.join(' '));
  await ctx.close();
}
const queue = [...people];
await Promise.all(Array.from({ length: parallel }, async () => { while (queue.length) await record(queue.shift()); }));
await browser.close();
index.sort((a, b) => a.participant.localeCompare(b.participant));
writeFileSync(new URL('index.json', out), JSON.stringify({ note: 'Simulated sessions made by scripts/make-sample.mjs. Not real participants.', sessions: index }, null, 2) + '\n');
