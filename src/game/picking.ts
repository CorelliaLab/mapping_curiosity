import { Quaternion, Ray, Vector3 } from 'three';
import type { Vec3 } from '../world/vec';

/**
 * Where a ray hits the unit sphere at the origin, as a direction in the
 * sphere's own (unrotated) frame. Returns null on a miss.
 */
export function hitSphere(ray: Ray, orientation: Quaternion): Vec3 | null {
  const hit = new Vector3();
  // Analytic ray / unit sphere intersection, nearest point.
  const o = ray.origin;
  const d = ray.direction;
  const b = o.dot(d);
  const c = o.lengthSq() - 1;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  if (t < 0) return null;
  hit.copy(d).multiplyScalar(t).add(o);
  hit.applyQuaternion(orientation.clone().invert());
  return [hit.x, hit.y, hit.z];
}
