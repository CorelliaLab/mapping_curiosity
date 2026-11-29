import type { CubeSphere } from '../world/cubesphere';
import type { Vec3 } from '../world/vec';

/**
 * The 2D map: the cube unfolded into a cross, each face a square of side 1.
 *
 *          [+Y]
 *    [-X]  [+Z]  [+X]  [-Z]
 *          [-Y]
 *
 * Face axes were chosen so the middle band and the +Y/-Y caps join
 * seamlessly with +Z. The whole net is 4 wide and 3 tall.
 */
export const NET_W = 4;
export const NET_H = 3;

// Face index order matches FACES: +X, -X, +Y, -Y, +Z, -Z.
const ORIGIN: readonly [number, number][] = [
  [2, 1],
  [0, 1],
  [1, 0],
  [1, 2],
  [1, 1],
  [3, 1],
];

/** Net position (x right, y down) of face parameters. */
export function netOf(face: number, s: number, t: number): [number, number] {
  const [ox, oy] = ORIGIN[face];
  return [ox + (s + 1) / 2, oy + (1 - (t + 1) / 2)];
}

export function netPoint(world: CubeSphere, d: Vec3): { face: number; xy: [number, number] } {
  const { face, s, t } = world.faceCoords(d);
  return { face, xy: netOf(face, s, t) };
}

/** Corners of a cell in net coordinates, for filling it. */
export function cellRect(world: CubeSphere, cell: number): { x: number; y: number; size: number } {
  const c = world.cells[cell];
  const [x, y] = netOf(c.face, world.lineParam(c.i), world.lineParam(c.j + 1));
  return { x, y, size: 1 / world.n };
}

/** The cell at a net position, or -1 if the position is outside the cross. */
export function cellAtNet(world: CubeSphere, x: number, y: number): number {
  const face = ORIGIN.findIndex(([ox, oy]) => x >= ox && x < ox + 1 && y >= oy && y < oy + 1);
  if (face < 0) return -1;
  const [ox, oy] = ORIGIN[face];
  const s = (x - ox) * 2 - 1;
  const t = (1 - (y - oy)) * 2 - 1;
  const i = Math.min(world.n - 1, Math.floor(((s + 1) / 2) * world.n));
  const j = Math.min(world.n - 1, Math.floor(((t + 1) / 2) * world.n));
  return world.idOf(face, i, j);
}
