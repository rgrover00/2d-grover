import { LEVEL, STOREY_HEIGHT, STEPS_PER_TILE } from "../../config.js";

/**
 * The stairs between floor i and floor i+1, in floor-local tiles.
 * One profile drives both the geometry and how the player moves on it.
 *
 * The player walks a straight slope. Each tread's top sits where that slope
 * leaves the tread (its front edge), so the slope is never below a step:
 * feet and shadow never sink into the stairs.
 */
export function stairProfile(depth) {
  const length = depth - (LEVEL.bottom - LEVEL.top);
  const steps = Math.round(length * STEPS_PER_TILE);
  const tread = length / steps;
  const riser = STOREY_HEIGHT / steps;
  return {
    start: LEVEL.bottom,
    length,
    steps,
    tread,
    riser,
    /** Height of tread k (0 = top step), relative to the upper floor. */
    topOf: (k) => -(k + 1) * riser,
  };
}

/**
 * Where z is relative to the stairs: which flight (the upper floor's index)
 * and how far down it, or null on a flat floor.
 */
function locate(z, depth) {
  const i = Math.floor(z / depth);
  const local = z - i * depth;
  if (local >= LEVEL.bottom) return { flight: i, along: local - LEVEL.bottom };
  if (local < LEVEL.top) return { flight: i - 1, along: local + depth - LEVEL.bottom };
  return { floor: i, along: null };
}

/** Smooth walking height at a world z: flat on each floor, a straight slope on the stairs. */
export function createHeightFn(depth) {
  const { length } = stairProfile(depth);
  return (z) => {
    const p = locate(z, depth);
    if (p.along === null) return -p.floor * STOREY_HEIGHT;
    return -(p.flight + p.along / length) * STOREY_HEIGHT;
  };
}

/** Height of the surface under z (the actual step on the stairs), for the shadow. */
export function createGroundFn(depth) {
  const profile = stairProfile(depth);
  return (z) => {
    const p = locate(z, depth);
    if (p.along === null) return -p.floor * STOREY_HEIGHT;
    const k = Math.min(profile.steps - 1, Math.max(0, Math.floor(p.along / profile.tread)));
    return -p.flight * STOREY_HEIGHT + profile.topOf(k);
  };
}
