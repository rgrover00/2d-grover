import * as THREE from "three";

const KEYMAP = {
  ArrowLeft: "left",
  KeyA: "left",
  ArrowRight: "right",
  KeyD: "right",
  ArrowUp: "up",
  KeyW: "up",
  ArrowDown: "down",
  KeyS: "down",
};
const WHEEL_TILES_PER_PIXEL = 1 / 60;
const MAX_SCROLL = 6; // tiles queued by the wheel
const TAP_MAX_MS = 260; // a press shorter than this ...
const TAP_MAX_PX = 12; // ... that moved less than this is a tap, not a drag
const ARRIVE_DISTANCE = 0.08; // tiles
const STUCK_FRAMES = 12; // frames without progress before a walk is given up (blocked by a wall)

/**
 * Turns keyboard, wheel/trackpad and pointer (mouse, touch, pen) input into
 * one movement per frame. Everything is reused, so reading it allocates nothing.
 *
 * Pointer: press and hold to steer towards the finger; a quick tap sets a
 * destination the player walks to on their own.
 */
export class Input {
  /** Ignore all input while false (e.g. while a dialogue is open). */
  enabled = true;
  /** Where a tap sent the player, or null. */
  destination = null;

  #keys = new Set();
  #scroll = 0; // tiles still to walk from the wheel; negative = up (north)
  #pointer = null; // { x, y, startX, startY, startTime, id } while pressed
  #dest = new THREE.Vector3();
  #lastDist = Infinity;
  #stuck = 0;
  #raycaster = new THREE.Raycaster();
  #ndc = new THREE.Vector2();
  #plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  #point = new THREE.Vector3();
  #move = { dx: 0, dz: 0, direction: null };
  #abort = new AbortController();
  #canvas;
  #camera;
  #walkables;
  #groundY = 0;
  #onTap;

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {THREE.Camera} camera
   * @param {() => THREE.Object3D[]} walkables meshes a tap can land on
   * @param {{ onTap?: () => void }} [options] called inside the tap's event handler (for haptics)
   */
  constructor(canvas, camera, walkables, { onTap } = {}) {
    this.#canvas = canvas;
    this.#camera = camera;
    this.#walkables = walkables;
    this.#onTap = onTap;
    const signal = this.#abort.signal;

    window.addEventListener("keydown", (e) => {
      const dir = KEYMAP[e.code];
      if (!dir || !this.enabled) return;
      this.#keys.add(dir);
      this.destination = null;
      if (e.code.startsWith("Arrow")) e.preventDefault();
    }, { signal });
    window.addEventListener("keyup", (e) => this.#keys.delete(KEYMAP[e.code]), { signal });
    window.addEventListener("blur", () => this.reset(), { signal });

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (!this.enabled) return;
      this.destination = null;
      this.#scroll = THREE.MathUtils.clamp(this.#scroll + e.deltaY * WHEEL_TILES_PER_PIXEL, -MAX_SCROLL, MAX_SCROLL);
    }, { passive: false, signal });

    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !this.enabled || this.#pointer) return;
      this.#pointer = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, startTime: e.timeStamp, id: e.pointerId };
      this.destination = null;
      canvas.setPointerCapture(e.pointerId);
    }, { signal });
    canvas.addEventListener("pointermove", (e) => {
      const p = this.#pointer;
      if (!p || e.pointerId !== p.id) return;
      p.x = e.clientX;
      p.y = e.clientY;
    }, { signal });
    canvas.addEventListener("pointerup", (e) => {
      const p = this.#pointer;
      if (!p || e.pointerId !== p.id) return;
      this.#pointer = null;
      const isTap =
        e.timeStamp - p.startTime < TAP_MAX_MS && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < TAP_MAX_PX;
      if (isTap && this.enabled) this.#setDestination(e.clientX, e.clientY);
    }, { signal });
    canvas.addEventListener("pointercancel", () => (this.#pointer = null), { signal });
  }

  /** Drop any queued or held movement (e.g. when a dialogue opens). */
  reset() {
    this.#keys.clear();
    this.#scroll = 0;
    this.#pointer = null;
    this.destination = null;
  }

  dispose() {
    this.#abort.abort();
  }

  /**
   * Movement for this frame.
   * @param {number} distance how far the player may move this frame
   * @param {{x: number, z: number}} from player position
   * @param {number} groundY player height, for taps that miss the floor
   */
  read(distance, from, groundY) {
    const m = this.#move;
    m.dx = 0;
    m.dz = 0;
    m.direction = null;
    this.#groundY = groundY;

    // 1. Press and hold: head for the point under the pointer.
    if (this.#pointer) {
      this.#scroll = 0;
      const target = this.#pointerTarget(this.#pointer.x, this.#pointer.y);
      if (target) this.#towards(target, distance, from);
      return m;
    }

    // 2. Keyboard: strict 4-way, exactly one direction held (as in 2D).
    if (this.#keys.size === 1) {
      this.#scroll = 0;
      const [dir] = this.#keys;
      return this.#walk(dir, distance);
    }
    if (this.#keys.size > 1) return m;

    // 3. Tap: walk to the destination; give up if a wall is in the way.
    if (this.destination) {
      const dist = Math.hypot(this.#dest.x - from.x, this.#dest.z - from.z);
      this.#stuck = this.#lastDist - dist < distance * 0.25 ? this.#stuck + 1 : 0;
      this.#lastDist = dist;
      if (dist < ARRIVE_DISTANCE || this.#stuck > STUCK_FRAMES) {
        this.destination = null;
        return m;
      }
      return this.#towards(this.#dest, distance, from);
    }

    // 4. Wheel / trackpad: walk the queued distance up or down.
    if (this.#scroll !== 0) {
      const step = Math.min(Math.abs(this.#scroll), distance);
      this.#walk(this.#scroll < 0 ? "up" : "down", step);
      this.#scroll -= Math.sign(this.#scroll) * step;
    }
    return m;
  }

  #towards(target, distance, from) {
    const m = this.#move;
    const vx = target.x - from.x;
    const vz = target.z - from.z;
    const dist = Math.hypot(vx, vz);
    if (dist < 0.1) return m;
    const step = Math.min(dist, distance);
    m.dx = (vx / dist) * step;
    m.dz = (vz / dist) * step;
    m.direction = Math.abs(vz) > Math.abs(vx) ? (vz < 0 ? "up" : "down") : vx < 0 ? "left" : "right";
    return m;
  }

  #walk(direction, step) {
    const m = this.#move;
    m.direction = direction;
    m.dx = direction === "left" ? -step : direction === "right" ? step : 0;
    m.dz = direction === "up" ? -step : direction === "down" ? step : 0;
    return m;
  }

  #setDestination(clientX, clientY) {
    const target = this.#pointerTarget(clientX, clientY);
    if (!target) return;
    this.#dest.copy(target);
    this.destination = this.#dest;
    this.#lastDist = Infinity;
    this.#stuck = 0;
    this.#onTap?.();
  }

  #pointerTarget(clientX, clientY) {
    const rect = this.#canvas.getBoundingClientRect();
    this.#ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.#raycaster.setFromCamera(this.#ndc, this.#camera);
    const hit = this.#raycaster.intersectObjects(this.#walkables(), false)[0];
    if (hit) return this.#point.copy(hit.point);
    this.#plane.constant = -this.#groundY; // off the floor: aim at the player's height
    return this.#raycaster.ray.intersectPlane(this.#plane, this.#point);
  }
}
