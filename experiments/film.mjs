// Render the video's scripted scenes (film.html) frame by frame, with sound.
//
//   npm run build && npx vite preview --port 4173 &
//   node experiments/film.mjs            # all scenes
//   node experiments/film.mjs tutorial   # just one
//
// The page runs on Playwright's fake clock. Each frame advances it by 1/30 s,
// syncs CSS animations to it, and takes a screenshot, so frames are evenly
// spaced in page time however slow the machine is. The game logs every note
// on the same clock instead of playing it, and the log is rendered offline
// with Web Audio, so sound and picture line up exactly.
//
// Writes experiments/results/film/<scene>.mp4 (picture), <scene>.wav (sound),
// <scene>.json (timing) and, for simulated players, <scene>.session.json.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BASE, launch } from './browser.mjs';

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'results', 'film');
fs.mkdirSync(OUT, { recursive: true });
const FPS = 30;
const SIZE = { width: 1280, height: 720 };
const RATE = 44100;
const ALL = ['tutorial', 'many-keys', 'beginner', 'expert', 'paths'];
const scenes = process.argv.slice(2).length ? process.argv.slice(2) : ALL;
const MAX_SECONDS = 120;

const browser = await launch();

async function capture(scene) {
  const ctx = await browser.newContext({ viewport: SIZE, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.error(scene, 'page error:', e.message));
  if (scene === 'paths') {
    const input = Object.fromEntries(
      ['beginner', 'expert'].map((n) => [n, JSON.parse(fs.readFileSync(path.join(OUT, `${n}.session.json`), 'utf8'))]),
    );
    await page.addInitScript((i) => (window.__filmInput = i), input);
  }
  await page.clock.install({ time: 0 });
  await page.goto(`${BASE}film.html?scene=${scene}`);
  // Stop time flowing on its own: from here it only moves when we say so.
  await page.clock.pauseAt(1000);
  for (let i = 0; i < 200 && !(await page.evaluate(() => !!window.film)); i++) await page.clock.runFor(50);
  await page.evaluate(() => document.fonts.ready);
  await page.clock.runFor(200);
  const t0 = await page.evaluate(() => {
    window.film.start();
    return performance.now();
  });

  const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', path.join(OUT, `${scene}.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] });
  let frames = 0;
  for (;;) {
    await page.clock.runFor(1000 / FPS);
    const done = await page.evaluate(() => {
      // CSS animations and transitions run on real time; pin them to the page clock.
      const t = performance.now();
      for (const a of document.getAnimations()) {
        if (a.__t0 === undefined) a.__t0 = t;
        a.pause();
        a.currentTime = t - a.__t0;
      }
      return window.film.done;
    });
    const jpg = await page.screenshot({ type: 'jpeg', quality: 92 });
    if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once('drain', r));
    frames++;
    if (done || frames > MAX_SECONDS * FPS) break;
  }
  ff.stdin.end();
  await new Promise((r) => ff.on('close', r));
  const res = await page.evaluate(() => ({ captions: window.film.captions, sound: window.film.sound, session: window.film.session, error: window.film.error }));
  if (res.error) throw new Error(`${scene}: ${res.error}`);
  await ctx.close();
  const seconds = frames / FPS;
  // Frame k shows the page at t0 + (k + 1) / FPS; shift the sound to match.
  const shift = (t0 + 1000 / FPS) / 1000;
  const notes = res.sound.notes.map((n) => ({ ...n, t: n.t - shift }));
  const stops = res.sound.stops.map(([b, t]) => [b, t - shift]);
  fs.writeFileSync(path.join(OUT, `${scene}.json`), JSON.stringify({ scene, frames, fps: FPS, seconds, notes: notes.length, captions: res.captions.map((c) => ({ ...c, t: +(c.t - shift).toFixed(3) })) }, null, 1));
  if (res.session) fs.writeFileSync(path.join(OUT, `${scene}.session.json`), JSON.stringify(res.session));
  await renderSound(scene, notes, stops, seconds);
  console.log(scene, `${frames} frames, ${seconds.toFixed(1)} s, ${notes.length} notes`);
}

/** Play the logged notes into an OfflineAudioContext, the same way synth.ts plays them live. */
async function renderSound(scene, notes, stops, seconds) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const b64 = await page.evaluate(
    async ({ notes, stops, seconds, rate }) => {
      const ac = new OfflineAudioContext(2, Math.ceil(seconds * rate), rate);
      const master = ac.createGain();
      master.gain.value = 0.6;
      master.connect(ac.destination);
      const buses = new Map([[0, master]]);
      const bus = (id) => {
        if (!buses.has(id)) {
          const g = ac.createGain();
          g.connect(master);
          buses.set(id, g);
        }
        return buses.get(id);
      };
      for (const [id, t] of stops) {
        if (t < 0) continue;
        const g = bus(id).gain;
        g.setValueAtTime(1, t);
        g.linearRampToValueAtTime(0, t + 0.06);
      }
      for (const n of notes) {
        if (n.t < 0 || n.t > seconds) continue;
        const osc = ac.createOscillator();
        const filter = ac.createBiquadFilter();
        const env = ac.createGain();
        osc.type = n.wave;
        osc.frequency.value = n.freq;
        filter.type = 'lowpass';
        filter.frequency.value = n.cutoff;
        env.gain.setValueAtTime(0, n.t);
        env.gain.linearRampToValueAtTime(n.gain, n.t + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0001, n.t + n.dur);
        osc.connect(filter).connect(env).connect(bus(n.bus));
        osc.start(n.t);
        osc.stop(n.t + n.dur + 0.05);
      }
      const buf = await ac.startRendering();
      // 16-bit PCM WAV.
      const L = buf.getChannelData(0);
      const R = buf.getChannelData(1);
      const out = new DataView(new ArrayBuffer(44 + L.length * 4));
      const str = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
      str(0, 'RIFF');
      out.setUint32(4, 36 + L.length * 4, true);
      str(8, 'WAVEfmt ');
      out.setUint32(16, 16, true);
      out.setUint16(20, 1, true);
      out.setUint16(22, 2, true);
      out.setUint32(24, rate, true);
      out.setUint32(28, rate * 4, true);
      out.setUint16(32, 4, true);
      out.setUint16(34, 16, true);
      str(36, 'data');
      out.setUint32(40, L.length * 4, true);
      for (let i = 0; i < L.length; i++) {
        out.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 0x7fff, true);
        out.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 0x7fff, true);
      }
      const u = new Uint8Array(out.buffer);
      let s = '';
      for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return btoa(s);
    },
    { notes, stops, seconds, rate: RATE },
  );
  fs.writeFileSync(path.join(OUT, `${scene}.wav`), Buffer.from(b64, 'base64'));
  await ctx.close();
}

for (const s of scenes) await capture(s);
await browser.close();
