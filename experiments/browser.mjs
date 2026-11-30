// Shared helpers for driving the built site in headless Chromium (Playwright).
// Start the site first:  npm run build && npx vite preview --port 4173
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
export const { chromium } = require('playwright');
export const BASE = process.env.SITE ?? 'http://localhost:4173/';
export const launch = () => chromium.launch({ args: ['--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });

/**
 * Taps the page's audio: every connection to the speakers is also sent to a
 * MediaRecorder, so a run can be saved with its sound. Call before goto().
 */
export async function tapAudio(page) {
  await page.addInitScript(() => {
    const Orig = window.AudioContext;
    window.AudioContext = class extends Orig {
      constructor(...a) {
        super(...a);
        this.__tap = this.createMediaStreamDestination();
        const rec = new MediaRecorder(this.__tap.stream, { mimeType: 'audio/webm' });
        window.__chunks = [];
        rec.ondataavailable = (e) => window.__chunks.push(e.data);
        window.__rec = rec;
        window.__recStart = performance.timeOrigin + performance.now();
        rec.start(250);
      }
    };
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function (dest, ...rest) {
      const out = connect.call(this, dest, ...rest);
      if (dest instanceof AudioDestinationNode && this.context.__tap) connect.call(this, this.context.__tap);
      return out;
    };
  });
}

/** Stop the audio tap and return { start: wall-clock ms, data: Buffer (webm) } or null. */
export async function takeAudio(page) {
  const r = await page.evaluate(async () => {
    if (!window.__rec) return null;
    await new Promise((res) => { window.__rec.onstop = res; window.__rec.stop(); });
    const buf = await new Blob(window.__chunks, { type: 'audio/webm' }).arrayBuffer();
    let s = '';
    const u = new Uint8Array(buf);
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return { start: window.__recStart, b64: btoa(s) };
  });
  return r && { start: r.start, data: Buffer.from(r.b64, 'base64') };
}
