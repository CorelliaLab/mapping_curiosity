import { type Vec3, add, scale, normalize, dot, angleBetween } from './vec';

/**
 * A cube-sphere: each of the six cube faces is split into an N x N grid and
 * projected onto the unit sphere with an equi-angular warp, which keeps cells
 * close to equal size (no crowding at the poles, unlike a lat/long grid).
 *
 * Cell ids are stable: id = face * N * N + j * N + i, where i runs along the
 * face's u axis and j along its v axis.
 */

export interface Face {
  readonly name: string;
  readonly normal: Vec3;
  readonly u: Vec3;
  readonly v: Vec3;
}

export const FACES: readonly Face[] = [
  { name: '+X', normal: [1, 0, 0], u: [0, 0, -1], v: [0, 1, 0] },
  { name: '-X', normal: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0] },
  { name: '+Y', normal: [0, 1, 0], u: [1, 0, 0], v: [0, 0, -1] },
  { name: '-Y', normal: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1] },
  { name: '+Z', normal: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] },
  { name: '-Z', normal: [0, 0, -1], u: [-1, 0, 0], v: [0, 1, 0] },
];

export interface Cell {
  readonly id: number;
  readonly face: number;
  readonly i: number;
  readonly j: number;
  /** Unit vector at the cell's centre. */
  readonly center: Vec3;
  /** Edge-adjacent cells, in order: -u, +u, -v, +v. Always 4. */
  readonly neighbors: readonly number[];
}

const QUARTER_PI = Math.PI / 4;

/** Warp a face parameter s in [-1, 1] to a cube coordinate (equi-angular). */
const warp = (s: number): number => Math.tan(s * QUARTER_PI);
const unwarp = (a: number): number => Math.atan(a) / QUARTER_PI;

export class CubeSphere {
  readonly n: number;
  readonly cells: readonly Cell[];

  constructor(n = 5) {
    if (!Number.isInteger(n) || n < 1) throw new Error(`grid size must be a positive integer, got ${n}`);
    this.n = n;
    const cells: (Cell & { neighbors: number[] })[] = [];
    for (let f = 0; f < 6; f++) {
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const id = this.idOf(f, i, j);
          const center = this.pointOnFace(f, this.cellParam(i), this.cellParam(j));
          cells.push({ id, face: f, i, j, center, neighbors: [] });
        }
      }
    }
    // Neighbours: step just past each edge midpoint and see which cell we land in.
    const half = 1 / n;
    const eps = half * 0.5;
    for (const c of cells) {
      const su = this.cellParam(c.i);
      const sv = this.cellParam(c.j);
      c.neighbors = [
        this.cellAt(this.pointOnFace(c.face, su - half - eps, sv)),
        this.cellAt(this.pointOnFace(c.face, su + half + eps, sv)),
        this.cellAt(this.pointOnFace(c.face, su, sv - half - eps)),
        this.cellAt(this.pointOnFace(c.face, su, sv + half + eps)),
      ];
    }
    this.cells = cells;
  }

  get count(): number {
    return this.cells.length;
  }

  idOf(face: number, i: number, j: number): number {
    return face * this.n * this.n + j * this.n + i;
  }

  /** Face parameter in [-1, 1] at the centre of grid index k. */
  cellParam(k: number): number {
    return -1 + (2 * k + 1) / this.n;
  }

  /** Face parameter in [-1, 1] at grid line k (0..n). */
  lineParam(k: number): number {
    return -1 + (2 * k) / this.n;
  }

  /** Unit-sphere point for face parameters (s, t). Values outside [-1, 1] spill onto neighbouring faces. */
  pointOnFace(face: number, s: number, t: number): Vec3 {
    const f = FACES[face];
    return normalize(add(f.normal, add(scale(f.u, warp(s)), scale(f.v, warp(t)))));
  }

  /** Which face a direction falls on, and its face parameters (s, t) in [-1, 1]. */
  faceCoords(d: Vec3): { face: number; s: number; t: number } {
    const ax = Math.abs(d[0]);
    const ay = Math.abs(d[1]);
    const az = Math.abs(d[2]);
    let face: number;
    if (ax >= ay && ax >= az) face = d[0] >= 0 ? 0 : 1;
    else if (ay >= az) face = d[1] >= 0 ? 2 : 3;
    else face = d[2] >= 0 ? 4 : 5;
    const f = FACES[face];
    const dn = dot(d, f.normal);
    return { face, s: unwarp(dot(d, f.u) / dn), t: unwarp(dot(d, f.v) / dn) };
  }

  /** The id of the cell containing direction d (any length > 0). */
  cellAt(d: Vec3): number {
    const { face, s, t } = this.faceCoords(d);
    const clamp = (x: number) => Math.min(this.n - 1, Math.max(0, Math.floor(((x + 1) / 2) * this.n)));
    return this.idOf(face, clamp(s), clamp(t));
  }

  /** Great-circle distance (radians) between two cell centres. */
  distance(a: number, b: number): number {
    return angleBetween(this.cells[a].center, this.cells[b].center);
  }

  /** Graph distance in cell steps (breadth-first over edge neighbours) from one cell to all cells. */
  hopsFrom(start: number): number[] {
    const dist = new Array<number>(this.count).fill(-1);
    dist[start] = 0;
    const queue = [start];
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q];
      for (const nb of this.cells[c].neighbors) {
        if (dist[nb] < 0) {
          dist[nb] = dist[c] + 1;
          queue.push(nb);
        }
      }
    }
    return dist;
  }
}
