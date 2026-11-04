const MAX_STEP = 0.2; // tiles; keeps fast moves from tunnelling through thin walls
const EPSILON = 1e-4;

/** Does a square body ({x, z, halfSize}) overlap an axis-aligned box, with optional padding? */
export function overlaps(body, box, pad = 0) {
  const h = body.halfSize + pad;
  return body.x + h > box.x0 && body.x - h < box.x1 && body.z + h > box.z0 && body.z - h < box.z1;
}

function slide(body, axis, delta, colliders) {
  if (!delta) return;
  body[axis] += delta;
  const lo = axis === "x" ? "x0" : "z0";
  const hi = axis === "x" ? "x1" : "z1";
  for (const box of colliders) {
    if (!overlaps(body, box)) continue;
    body[axis] = delta > 0 ? box[lo] - body.halfSize - EPSILON : box[hi] + body.halfSize + EPSILON;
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
