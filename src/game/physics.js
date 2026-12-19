const MAX_STEP = 0.2; // tiles; keeps fast moves from tunnelling through thin walls
const EPSILON = 1e-4;

/**
 * Does a body ({x, z, halfX, halfZ}) overlap an axis-aligned box ({x0, x1, z0, z1}),
 * with optional padding?
 */
export function overlaps(body, box, pad = 0) {
  const hx = body.halfX + pad;
  const hz = body.halfZ + pad;
  return body.x + hx > box.x0 && body.x - hx < box.x1 && body.z + hz > box.z0 && body.z - hz < box.z1;
}

function slide(body, axis, delta, colliders) {
  if (!delta) return;
  body[axis] += delta;
  const lo = axis === "x" ? "x0" : "z0";
  const hi = axis === "x" ? "x1" : "z1";
  const half = axis === "x" ? body.halfX : body.halfZ;
  for (const box of colliders) {
    if (!overlaps(body, box)) continue;
    body[axis] = delta > 0 ? box[lo] - half - EPSILON : box[hi] + half + EPSILON;
  }
}

/** Move a body by (dx, dz), sliding along walls, in small sub-steps. */
export function moveWithCollisions(body, dx, dz, colliders) {
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / MAX_STEP));
  for (let i = 0; i < steps; i++) {
    slide(body, "x", dx / steps, colliders);
    slide(body, "z", dz / steps, colliders);
  }
}
