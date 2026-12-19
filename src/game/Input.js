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
 * destination the player walks to on their own, around walls and furniture.
 * Tapping an object walks up to it and touches it.
 */
export class Input {
  /** Ignore all input while false (e.g. while a dialogue is open). */
  enabled = true;
  /** Where a tap is sending the player (the spot they will stand on), or null. */
  destination = null;

  #keys = new Set();
  #scroll = 0; // tiles still to walk from the wheel; negative = up (north)
  #pointer = null; // { x, y, startX, startY, startTime, id } while pressed
  #dest = new THREE.Vector3();
  #tap = null; // a tap waiting to be turned into a route on the next frame
  #tapPoint = new THREE.Vector3();
  #tapOnObject = false; // the tap hit furniture or a wall, not the floor
  #hitObject = false;
  #route = []; // waypoints still to walk
  #touch = null; // the tapped object's position: after the route, walk into it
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
  #targets;
  #findPath;
  #groundY = 0;
  #onTap;

  /**
   * @param {HTMLCanvasElement} canvas
   * @param {THREE.Camera} camera
   * @param {() => THREE.Object3D[]} targets meshes a tap or press can land on
   * @param {object} [options]
   * @param {() => void} [options.onTap] called inside the tap's event handler (for haptics)
   * @param {(from, to) => {x: number, z: number}[] | null} [options.findPath] route around obstacles
   */
  constructor(canvas, camera, targets, { onTap, findPath } = {}) {
    this.#canvas = canvas;
    this.#camera = camera;
    this.#targets = targets;
    this.#findPath = findPath;
    this.#onTap = onTap;
    const signal = this.#abort.signal;

    window.addEventListener("keydown", (e) => {
      const dir = KEYMAP[e.code];
      if (!dir || !this.enabled) return;
      this.#keys.add(dir);
      this.#cancelWalk();
      if (e.code.startsWith("Arrow")) e.preventDefault();
    }, { signal });
    window.addEventListener("keyup", (e) => this.#keys.delete(KEYMAP[e.code]), { signal });
    window.addEventListener("blur", () => this.reset(), { signal });

    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      if (!this.enabled) return;
      this.#cancelWalk();
      this.#scroll = THREE.MathUtils.clamp(this.#scroll + e.deltaY * WHEEL_TILES_PER_PIXEL, -MAX_SCROLL, MAX_SCROLL);
    }, { passive: false, signal });

    canvas.addEventListener("pointerdown", (e) => {
      if (e.button !== 0 || !this.enabled || this.#pointer) return;
      this.#pointer = { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, startTime: e.timeStamp, id: e.pointerId };
      this.#cancelWalk();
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
    this.#cancelWalk();
  }

  #cancelWalk() {
    this.destination = null;
    this.#tap = null;
    this.#route.length = 0;
    this.#touch = null;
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

    // 3. Tap: follow the route, then step into the tapped object if there was one.
    if (this.#tap) this.#planRoute(from);
    if (this.destination) {
      const target = this.#route[0] ?? this.#touch;
      if (!target) {
        this.#cancelWalk();
        return m;
      }
      const dist = Math.hypot(target.x - from.x, target.z - from.z);
      this.#stuck = this.#lastDist - dist < distance * 0.25 ? this.#stuck + 1 : 0;
      this.#lastDist = dist;
      if (dist < ARRIVE_DISTANCE || this.#stuck > STUCK_FRAMES) {
        this.#lastDist = Infinity;
        this.#stuck = 0;
        if (this.#route.length) this.#route.shift();
        else this.#touch = null; // reached (or bumped into) the object
        if (!this.#route.length && !this.#touch) this.#cancelWalk();
        return m;
      }
      return this.#towards(target, distance, from);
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
    this.#cancelWalk();
    this.#tap = this.#tapPoint.copy(target); // routed on the next frame, when the player's position is known
    this.#tapOnObject = this.#hitObject;
    this.#onTap?.();
  }

  #planRoute(from) {
    const tap = this.#tap;
    this.#tap = null;
    const route = this.#findPath?.(from, tap);
    this.#route = route?.length ? route : [{ x: tap.x, z: tap.z }]; // no route: just try walking there
    const end = this.#route.at(-1);
    // The route stops at the nearest free spot. If the tap was on an object
    // (not the floor), finish by walking into it, which touches it.
    this.#touch = this.#tapOnObject ? { x: tap.x, z: tap.z } : null;
    this.#dest.set(end.x, 0, end.z);
    this.destination = this.#dest;
    this.#lastDist = Infinity;
    this.#stuck = 0;
  }

  #pointerTarget(clientX, clientY) {
    const rect = this.#canvas.getBoundingClientRect();
    this.#ndc.set(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.#raycaster.setFromCamera(this.#ndc, this.#camera);
    const hit = this.#raycaster.intersectObjects(this.#targets(), false)[0];
    // floor and stair treads face up; furniture, walls and wall art do not, or are not ground
    this.#hitObject = Boolean(hit) && !(hit.object.userData.ground && hit.face.normal.y > 0.5);
    if (hit) return this.#point.copy(hit.point);
    this.#plane.constant = -this.#groundY; // off the floor: aim at the player's height
    return this.#raycaster.ray.intersectPlane(this.#plane, this.#point);
  }
}
