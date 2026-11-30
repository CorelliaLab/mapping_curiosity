import { CubeSphere } from '../world/cubesphere';
import { computeField } from '../audio/field';
import { viewCenter } from '../metrics/metrics';
import type { StageFile } from '../stages/schema';
import { cellRect, NET_H, NET_W } from './net';

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
export const FIELD_HUES = [30, 205, 120, 300, 0, 180, 60, 260];

export interface MapView {
  world: CubeSphere;
  /** CSS pixels per cube face. */
  u: number;
  ctx: CanvasRenderingContext2D;
}

/**
 * Draw a stage on the unfolded cube: the sound field as tints, keys (red,
 * numbered in clue order), signposts (blue), quiet cells (hatched) and the
 * start view (dashed).
 * Shared by the viewer and the designer.
 */
export function drawStageMap(
  canvas: HTMLCanvasElement,
  file: StageFile,
  opts: { selected?: number; hover?: number } = {},
): MapView {
  const world = new CubeSphere(file.gridSize);
  const dpr = devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = (w * NET_H) / NET_W;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const g = canvas.getContext('2d')!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const u = w / NET_W;
  g.clearRect(0, 0, w, h);

  const field = computeField(world, file.landmarks, file.field);
  const quiet = new Set(file.field.quiet ?? []);
  for (const c of world.cells) {
    const r = cellRect(world, c.id);
    const f = field[c.id];
    g.fillStyle =
      f.kind === 'far' ? css('--panel') : `hsla(${FIELD_HUES[f.landmark % FIELD_HUES.length]}, 55%, 55%, ${0.08 + 0.3 * f.brightness})`;
    g.fillRect(r.x * u, r.y * u, r.size * u, r.size * u);
    if (quiet.has(c.id)) {
      // Quiet cell (dead zone): cross-hatched.
      g.strokeStyle = css('--quiet');
      g.lineWidth = 1;
      g.beginPath();
      for (let k = 1; k < 4; k++) {
        const t = (k / 4) * r.size * u;
        g.moveTo(r.x * u + t, r.y * u);
        g.lineTo(r.x * u, r.y * u + t);
        g.moveTo(r.x * u + r.size * u, r.y * u + t);
        g.lineTo(r.x * u + t, r.y * u + r.size * u);
      }
      g.stroke();
    }
    g.strokeStyle = css('--line');
    g.lineWidth = 1;
    g.strokeRect(r.x * u, r.y * u, r.size * u, r.size * u);
  }
  file.landmarks.forEach((l) => {
    const r = cellRect(world, l.cell);
    g.strokeStyle = css(l.role === 'key' ? '--key' : '--sign');
    g.lineWidth = 3;
    g.strokeRect(r.x * u + 2, r.y * u + 2, r.size * u - 4, r.size * u - 4);
  });
  file.sequence.forEach((li, slot) => {
    const r = cellRect(world, file.landmarks[li].cell);
    g.fillStyle = css('--key');
    g.font = `600 ${Math.max(10, u / 10)}px system-ui`;
    g.fillText(String(slot + 1), r.x * u + 6, r.y * u + Math.max(14, u / 8));
  });
  const sr = cellRect(world, world.cellAt(viewCenter(file.start)));
  g.setLineDash([4, 4]);
  g.strokeStyle = css('--quiet');
  g.lineWidth = 2;
  g.strokeRect(sr.x * u + 3, sr.y * u + 3, sr.size * u - 6, sr.size * u - 6);
  g.setLineDash([]);

  for (const [cell, color, width] of [
    [opts.hover, css('--quiet'), 1.5],
    [opts.selected, css('--gold'), 3],
  ] as const) {
    if (cell === undefined || cell < 0) continue;
    const r = cellRect(world, cell);
    g.strokeStyle = color;
    g.lineWidth = width;
    g.strokeRect(r.x * u - 1, r.y * u - 1, r.size * u + 2, r.size * u + 2);
  }
  return { world, u, ctx: g };
}
