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

/**
 * Turns keyboard, wheel/trackpad and pointer (mouse, touch, pen) input into
 * one movement per frame. Everything is reused, so reading it allocates nothing.
 */
export class Input {
  #keys = new Set();
  #scroll = 0; // tiles still to walk from the wheel; negative = up (north)
  #pointer = null; // { x, y } in CSS px while pressed
  #raycaster = new THREE.Raycaster();
  #ndc = new THREE.Vector2();
  #plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  #point = new THREE.Vector3();
  #move = { dx: 0, dz: 0, direction: null };
  #abort = new AbortController();
  #canvas;
  #camera;
  #walkables;

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {THREE.Camera} camera
   * @param {() => THREE.Object3D[]} walkables meshes a tap can land on
   */
  constructor(canvas, camera, walkables) {
    this.#canvas = canvas;
    this.#camera = camera;
    this.#walkables = walkables;
    const signal = this.#abort.signal;

    window.addEventListener("keydown", (e) => {
      const dir = KEYMAP[e.code];
      if (!dir) return;
      this.#keys.add(dir);
      if (e.code.startsWith("Arrow")) e.preventDefault();
    }, { signal });
    window.addEventListener("keyup", (e) => this.#keys.delete(KEYMAP[e.code]), { signal });
    window.addEventListener("blur", () => this.reset(), { signal });

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      this.#scroll = THREE.MathUtils.clamp(this.#scroll + e.deltaY * WHEEL_TILES_PER_PIXEL, -MAX_SCROLL, MAX_SCROLL);
    }, { passive: false, signal });

    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0) return;
      this.#pointer = { x: e.clientX, y: e.clientY };
      canvas.setPointerCapture(e.pointerId);
    }, { signal });
    canvas.addEventListener("pointermove", (e) => {
      if (this.#pointer) this.#pointer = { x: e.clientX, y: e.clientY };
    }, { signal });
    const release = () => (this.#pointer = null);
    canvas.addEventListener("pointerup", release, { signal });
    canvas.addEventListener("pointercancel", release, { signal });
  }

  /** Drop any queued or held movement (e.g. when a dialogue opens). */
  reset() {
    this.#keys.clear();
    this.#scroll = 0;
    this.#pointer = null;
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

    // 1. Tap / click and hold: head for the point under the pointer.
    if (this.#pointer) {
      this.#scroll = 0;
      const target = this.#pointerTarget(groundY);
      if (!target) return m;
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

    // 2. Keyboard: strict 4-way, exactly one direction held (as in 2D).
    if (this.#keys.size === 1) {
      this.#scroll = 0;
      const [dir] = this.#keys;
      return this.#walk(dir, distance);
    }
    if (this.#keys.size > 1) return m;

    // 3. Wheel / trackpad: walk the queued distance up or down.
    if (this.#scroll !== 0) {
      const step = Math.min(Math.abs(this.#scroll), distance);
      this.#walk(this.#scroll < 0 ? "up" : "down", step);
      this.#scroll -= Math.sign(this.#scroll) * step;
    }
    return m;
  }

  #walk(direction, step) {
    const m = this.#move;
    m.direction = direction;
    m.dx = direction === "left" ? -step : direction === "right" ? step : 0;
    m.dz = direction === "up" ? -step : direction === "down" ? step : 0;
    return m;
  }

  #pointerTarget(groundY) {
    const rect = this.#canvas.getBoundingClientRect();
    this.#ndc.set(
      ((this.#pointer.x - rect.left) / rect.width) * 2 - 1,
      -((this.#pointer.y - rect.top) / rect.height) * 2 + 1
    );
    this.#raycaster.setFromCamera(this.#ndc, this.#camera);
    const hit = this.#raycaster.intersectObjects(this.#walkables(), false)[0];
    if (hit) return hit.point;
    this.#plane.constant = -groundY; // off the floor: aim at the player's height
    return this.#raycaster.ray.intersectPlane(this.#plane, this.#point);
  }
}
