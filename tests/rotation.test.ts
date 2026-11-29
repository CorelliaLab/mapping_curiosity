import { describe, it, expect } from 'vitest';
import { Ray, Vector3 } from 'three';
import { RotationController } from '../src/game/rotation';
import { hitSphere } from '../src/game/picking';

const front = () => new Vector3(0, 0, 1);

describe('RotationController', () => {
  it('stays still with no keys held', () => {
    const r = new RotationController();
    expect(r.update(0.1)).toBe(false);
    expect(r.orientation.equals(new RotationController().orientation)).toBe(true);
  });

  it('W moves the front of the sphere downward', () => {
    const r = new RotationController({ rampTime: 0 });
    r.press('down');
    r.update(0.1);
    const p = front().applyQuaternion(r.orientation);
    expect(p.y).toBeLessThan(0);
  });

  it('D moves the front of the sphere to the right', () => {
    const r = new RotationController({ rampTime: 0 });
    r.press('right');
    r.update(0.1);
    const p = front().applyQuaternion(r.orientation);
    expect(p.x).toBeGreaterThan(0);
  });

  it('turns at the configured top speed once ramped', () => {
    const r = new RotationController({ maxSpeed: 1, rampTime: 0 });
    r.press('left');
    for (let k = 0; k < 10; k++) r.update(0.05);
    const p = front().applyQuaternion(r.orientation);
    expect(Math.atan2(-p.x, p.z)).toBeCloseTo(0.5, 6);
  });

  it('eases to a stop after release', () => {
    const r = new RotationController({ rampTime: 0.2 });
    r.press('up');
    for (let k = 0; k < 20; k++) r.update(1 / 60);
    r.release('up');
    expect(r.update(1 / 60)).toBe(true);
    for (let k = 0; k < 30; k++) r.update(1 / 60);
    expect(r.moving).toBe(false);
  });
});

describe('hitSphere', () => {
  it('hits the front of the sphere straight ahead', () => {
    const r = new RotationController();
    const ray = new Ray(new Vector3(0, 0, 5), new Vector3(0, 0, -1));
    const p = hitSphere(ray, r.orientation)!;
    expect(p[2]).toBeCloseTo(1, 9);
  });

  it('reports the hit in the sphere frame after rotation', () => {
    const r = new RotationController({ maxSpeed: Math.PI / 2, rampTime: 0 });
    r.press('right');
    r.update(1); // quarter turn: the sphere's -X side now faces the camera
    const ray = new Ray(new Vector3(0, 0, 5), new Vector3(0, 0, -1));
    const p = hitSphere(ray, r.orientation)!;
    expect(p[0]).toBeCloseTo(-1, 6);
  });

  it('misses outside the sphere', () => {
    const r = new RotationController();
    expect(hitSphere(new Ray(new Vector3(2, 0, 5), new Vector3(0, 0, -1)), r.orientation)).toBeNull();
  });
});
