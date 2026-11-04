import { LEVEL, STOREY_HEIGHT } from "../../config.js";

/**
 * Ground height at a world z: flat on each floor, a straight ramp down the
 * stairs to the next floor. Floor i sits at y = -i * STOREY_HEIGHT.
 */
export function createHeightFn(depth) {
  const flat = LEVEL.bottom - LEVEL.top;
  const rampLength = depth - flat;
  return (z) => {
    const i = Math.floor(z / depth);
    const local = z - i * depth;
    if (local >= LEVEL.bottom) return -(i + (local - LEVEL.bottom) / rampLength) * STOREY_HEIGHT;
    if (local < LEVEL.top) return -(i - 1 + (local + depth - LEVEL.bottom) / rampLength) * STOREY_HEIGHT;
    return -i * STOREY_HEIGHT;
  };
}
