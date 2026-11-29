import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  WebGLRenderer,
} from 'three';
import type { CubeSphere } from '../world/cubesphere';
import type { Vec3 } from '../world/vec';
import { hitSphere } from './picking';
import type { RotationController } from './rotation';

/** Sub-divisions per cell edge, so each cell bulges with the sphere instead of looking flat. */
const SUBDIV = 6;

export interface Palette {
  background: string;
  cell: string;
  hover: string;
  flash: string;
  grid: string;
}

export const DEFAULT_PALETTE: Palette = {
  background: '#1d2030',
  cell: '#d9d4c7',
  hover: '#f2c14e',
  flash: '#ffffff',
  grid: '#3a3f55',
};

/**
 * Renders the cube-sphere and answers "which cell is under this screen point?".
 * Knows nothing about sound or game rules.
 */
export class SphereView {
  readonly renderer: WebGLRenderer;
  readonly camera: PerspectiveCamera;
  readonly scene = new Scene();
  readonly group = new Group();
  private readonly colors: Float32Array;
  private readonly cellColor: Color[];
  private readonly base: Color;
  private readonly hoverColor: Color;
  private readonly flashColor: Color;
  private readonly vertsPerCell = (SUBDIV + 1) * (SUBDIV + 1);
  private readonly mesh: Mesh;
  private readonly raycaster = new Raycaster();
  private readonly flashes = new Map<number, number>(); // cell -> seconds left
  private hovered = -1;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly world: CubeSphere,
    readonly rotation: RotationController,
    readonly palette: Palette = DEFAULT_PALETTE,
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.scene.background = new Color(palette.background);
    this.camera = new PerspectiveCamera(36, 1, 0.1, 50);
    this.camera.position.set(0, 0, 4);
    this.camera.lookAt(0, 0, 0);

    this.base = new Color(palette.cell);
    this.hoverColor = new Color(palette.hover);
    this.flashColor = new Color(palette.flash);
    this.cellColor = world.cells.map(() => this.base.clone());

    const geometry = this.buildGeometry();
    this.colors = (geometry.getAttribute('color') as BufferAttribute).array as Float32Array;
    this.mesh = new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true }));
    this.group.add(this.mesh);
    this.group.add(this.buildGrid());
    this.scene.add(this.group);

    this.scene.add(new AmbientLight(0xffffff, 1.6));
    const key = new DirectionalLight(0xffffff, 1.6);
    key.position.set(-2, 3, 4);
    this.scene.add(key);

    for (let c = 0; c < world.count; c++) this.paintCell(c);
    this.resize();
  }

  /** Set a cell's resting colour (used later by the designer and debug views). */
  setCellColor(cell: number, color: Color | string): void {
    this.cellColor[cell].set(color);
    this.paintCell(cell);
  }

  resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keep the whole sphere in view on narrow screens.
    const fit = Math.max(1, (1 / this.camera.aspect) * 1.0);
    this.camera.position.z = 4 * fit;
    this.camera.updateProjectionMatrix();
  }

  /** Point on the sphere (sphere frame) under a client-space point, or null. */
  pick(clientX: number, clientY: number): Vec3 | null {
    const r = this.canvas.getBoundingClientRect();
    const ndc = new Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    return hitSphere(this.raycaster.ray, this.rotation.orientation);
  }

  setHover(cell: number): void {
    if (cell === this.hovered) return;
    const prev = this.hovered;
    this.hovered = cell;
    if (prev >= 0) this.paintCell(prev);
    if (cell >= 0) this.paintCell(cell);
  }

  get hoveredCell(): number {
    return this.hovered;
  }

  flash(cell: number, seconds = 0.35): void {
    this.flashes.set(cell, seconds);
    this.paintCell(cell);
  }

  render(dt: number): void {
    for (const [cell, left] of this.flashes) {
      const next = left - dt;
      if (next <= 0) this.flashes.delete(cell);
      else this.flashes.set(cell, next);
      this.paintCell(cell);
    }
    this.group.quaternion.copy(this.rotation.orientation);
    this.renderer.render(this.scene, this.camera);
  }

  private paintCell(cell: number): void {
    const c = this.cellColor[cell].clone();
    if (cell === this.hovered) c.lerp(this.hoverColor, 0.55);
    const f = this.flashes.get(cell);
    if (f !== undefined) c.lerp(this.flashColor, Math.min(1, f / 0.35));
    const start = cell * this.vertsPerCell * 3;
    for (let k = 0; k < this.vertsPerCell; k++) {
      this.colors[start + k * 3] = c.r;
      this.colors[start + k * 3 + 1] = c.g;
      this.colors[start + k * 3 + 2] = c.b;
    }
    (this.mesh.geometry.getAttribute('color') as BufferAttribute).needsUpdate = true;
  }

  private buildGeometry(): BufferGeometry {
    const { world } = this;
    const side = SUBDIV + 1;
    const positions = new Float32Array(world.count * this.vertsPerCell * 3);
    const colors = new Float32Array(positions.length);
    const index: number[] = [];
    for (const cell of world.cells) {
      const s0 = world.lineParam(cell.i);
      const s1 = world.lineParam(cell.i + 1);
      const t0 = world.lineParam(cell.j);
      const t1 = world.lineParam(cell.j + 1);
      const vbase = cell.id * this.vertsPerCell;
      for (let b = 0; b < side; b++) {
        for (let a = 0; a < side; a++) {
          const p = world.pointOnFace(cell.face, s0 + ((s1 - s0) * a) / SUBDIV, t0 + ((t1 - t0) * b) / SUBDIV);
          positions.set(p, (vbase + b * side + a) * 3);
        }
      }
      for (let b = 0; b < SUBDIV; b++) {
        for (let a = 0; a < SUBDIV; a++) {
          const v00 = vbase + b * side + a;
          const v10 = v00 + 1;
          const v01 = v00 + side;
          const v11 = v01 + 1;
          index.push(v00, v10, v11, v00, v11, v01);
        }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(positions, 3));
    // On a unit sphere the normal is the position.
    g.setAttribute('normal', new BufferAttribute(positions.slice(), 3));
    g.setAttribute('color', new BufferAttribute(colors, 3));
    g.setIndex(index);
    return g;
  }

  private buildGrid(): LineSegments {
    const { world } = this;
    const pts: number[] = [];
    const lift = 1.002;
    const steps = SUBDIV * world.n;
    for (let f = 0; f < 6; f++) {
      for (let k = 0; k <= world.n; k++) {
        const fixed = world.lineParam(k);
        for (let m = 0; m < steps; m++) {
          const a = -1 + (2 * m) / steps;
          const b = -1 + (2 * (m + 1)) / steps;
          // Line along s at t = fixed, and along t at s = fixed.
          for (const [p, q] of [
            [world.pointOnFace(f, a, fixed), world.pointOnFace(f, b, fixed)],
            [world.pointOnFace(f, fixed, a), world.pointOnFace(f, fixed, b)],
          ]) {
            pts.push(p[0] * lift, p[1] * lift, p[2] * lift, q[0] * lift, q[1] * lift, q[2] * lift);
          }
        }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pts), 3));
    return new LineSegments(g, new LineBasicMaterial({ color: this.palette.grid }));
  }
}
