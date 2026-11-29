import { Quaternion, Vector3 } from 'three';

/**
 * Turns the sphere while keys are held. Rotation is about camera-space axes, so
 * "W" always moves the visible surface downward no matter how the sphere is
 * already turned.
 *
 *   W: surface moves down   S: surface moves up
 *   A: surface moves left   D: surface moves right
 */
export type TurnKey = 'up' | 'down' | 'left' | 'right';

export const KEY_BINDINGS: Readonly<Record<string, TurnKey>> = {
  KeyW: 'down',
  KeyS: 'up',
  KeyA: 'left',
  KeyD: 'right',
  ArrowDown: 'down',
  ArrowUp: 'up',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

export interface RotationOptions {
  /** Top angular speed in radians per second. */
  maxSpeed: number;
  /** Seconds to reach top speed from rest (and to stop from top speed). */
  rampTime: number;
}

export const DEFAULT_ROTATION: RotationOptions = { maxSpeed: Math.PI / 2, rampTime: 0.18 };

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);

export class RotationController {
  readonly orientation = new Quaternion();
  readonly held = new Set<TurnKey>();
  /** Current angular velocity about camera X and Y, radians per second. */
  private vx = 0;
  private vy = 0;
  private readonly opts: RotationOptions;
  private readonly step = new Quaternion();

  constructor(opts: Partial<RotationOptions> = {}) {
    this.opts = { ...DEFAULT_ROTATION, ...opts };
  }

  press(k: TurnKey): void {
    this.held.add(k);
  }

  release(k: TurnKey): void {
    this.held.delete(k);
  }

  releaseAll(): void {
    this.held.clear();
  }

  get moving(): boolean {
    return this.vx !== 0 || this.vy !== 0;
  }

  /** Advance by dt seconds. Returns true if the orientation changed. */
  update(dt: number): boolean {
    const { maxSpeed, rampTime } = this.opts;
    const tx = ((this.held.has('down') ? 1 : 0) - (this.held.has('up') ? 1 : 0)) * maxSpeed;
    const ty = ((this.held.has('right') ? 1 : 0) - (this.held.has('left') ? 1 : 0)) * maxSpeed;
    const accel = rampTime > 0 ? (maxSpeed / rampTime) * dt : Infinity;
    this.vx = approach(this.vx, tx, accel);
    this.vy = approach(this.vy, ty, accel);
    if (!this.moving) return false;
    // Pre-multiply so rotation is about fixed camera axes.
    this.step.setFromAxisAngle(X, this.vx * dt);
    this.orientation.premultiply(this.step);
    this.step.setFromAxisAngle(Y, this.vy * dt);
    this.orientation.premultiply(this.step);
    this.orientation.normalize();
    return true;
  }
}

function approach(v: number, target: number, maxDelta: number): number {
  if (Math.abs(target - v) <= maxDelta) return target;
  return v + Math.sign(target - v) * maxDelta;
}
