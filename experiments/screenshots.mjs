// Screenshots for the teaser figure: the game mid-search, and the researcher's replay.
// Usage: node experiments/screenshots.mjs   -> experiments/results/shot_sphere.png, shot_viewer.png
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BASE, launch } from './browser.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'results');
const browser = await launch();

// The game playing itself on a three-key stage, once it has found a key.
{
  const page = await browser.newPage({ viewport: { width: 900, height: 720 }, deviceScaleFactor: 2 });
  await page.goto(`${BASE}?demo&stage=t3-a&skill=1`);
  await page.click('#demo-go');
  await page.waitForFunction(() => window.game?.current?.run.found.filter(Boolean).length >= 1, null, { timeout: 300000, polling: 200 });
  await page.waitForTimeout(1800);
  await page.screenshot({ path: path.join(OUT, 'shot_sphere.png') });
  await page.close();
}

// The viewer replaying a sample participant's tier-3 stage.
{
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 }, deviceScaleFactor: 2 });
  await page.goto(`${BASE}viewer.html?sample`);
  await page.waitForSelector('#cohort:not([hidden])', { timeout: 60000 });
  await page.click('#cohort-table tr[data-i="3"]');
  await page.click('#tabs button:nth-child(3)');
  await page.waitForTimeout(500);
  await page.locator('#map').screenshot({ path: path.join(OUT, 'shot_viewer.png') });
  await page.close();
}
await browser.close();
console.log('screenshots written');
