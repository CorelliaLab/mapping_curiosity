/** Minimal 3-vector helpers, kept free of Three.js so world logic is testable in Node. */
export type Vec3 = readonly [number, number, number];

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: Vec3): Vec3 => scale(a, 1 / length(a));

/** Great-circle angle in radians between two directions (need not be unit length). */
export function angleBetween(a: Vec3, b: Vec3): number {
  const c = dot(a, b) / (length(a) * length(b));
  return Math.acos(Math.min(1, Math.max(-1, c)));
}
