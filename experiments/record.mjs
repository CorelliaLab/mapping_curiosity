// Record the video segments from the real site: the demo auto-player with sound,
// and the researcher's viewer replaying the sample cohort.
// Usage: node experiments/record.mjs   -> experiments/results/rec/*.webm + rec.json
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, launch, tapAudio, takeAudio } from './browser.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'results', 'rec');
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const SIZE = { width: 1280, height: 720 };
const browser = await launch();
const meta = {};

async function segment(name, url, run) {
  const ctx = await browser.newContext({ viewport: SIZE, recordVideo: { dir: OUT, size: SIZE } });
  const page = await ctx.newPage();
  const videoStart = Date.now();
  await tapAudio(page);
  await page.goto(url);
  const marks = await run(page);
  const audio = await takeAudio(page);
  await ctx.close();
  const video = await page.video().path();
  fs.renameSync(video, path.join(OUT, `${name}.webm`));
  if (audio) fs.writeFileSync(path.join(OUT, `${name}-audio.webm`), audio.data);
  meta[name] = { videoStart, audioStart: audio?.start ?? null, ...marks };
  console.log(name, JSON.stringify(meta[name]));
}

// 1. The tutorial: one key, the clue, then the search.
await segment('1-tutorial', `${BASE}?demo&stage=t1&skill=1`, async (page) => {
  await page.waitForTimeout(800);
  const start = Date.now();
  await page.click('#demo-go');
  await page.waitForFunction(() => !document.getElementById('end').hidden, null, { timeout: 300000, polling: 100 });
  await page.waitForTimeout(600);
  return { start, end: Date.now() };
});

// 2. A harder stage: three keys in order, signposts in between.
await segment('2-follow-the-sound', `${BASE}?demo&stage=t4-a&skill=1`, async (page) => {
  await page.waitForTimeout(800);
  const start = Date.now();
  await page.click('#demo-go');
  await page.waitForFunction(() => !document.getElementById('end').hidden, null, { timeout: 600000, polling: 100 });
  await page.waitForTimeout(600);
  return { start, end: Date.now() };
});

// 3. The researcher's view: replaying a sample session at 16x, then the cohort.
await segment('3-watching-learning', `${BASE}viewer.html?sample`, async (page) => {
  await page.waitForSelector('#cohort:not([hidden])', { timeout: 60000 });
  await page.click('#cohort-table tr[data-i="3"]');
  await page.click('#tabs button:nth-child(3)');
  await page.selectOption('#speed', '16');
  // Narrow the page so the whole replay map fits in a 720p frame.
  await page.addStyleTag({ content: '.main, .top { max-width: 860px !important; }' });
  await page.evaluate(() => document.getElementById('tabs').scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(400);
  const start = Date.now();
  await page.click('#play');
  await page.waitForTimeout(9000);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  await page.waitForTimeout(4000);
  return { start, end: Date.now() };
});

fs.writeFileSync(path.join(OUT, 'rec.json'), JSON.stringify(meta, null, 1));
await browser.close();
