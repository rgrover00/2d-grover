import { overlaps } from "./physics.js";

const CELL = 0.25; // tiles per grid cell
const SNAP_RADIUS = 16; // cells searched for the nearest free spot to a blocked target
// Routes keep this far from everything, so walking past an object never
// brushes against it (which would open its dialogue).
const CLEARANCE = 0.12;
const SQRT2 = Math.SQRT2;

/**
 * Finds a walkable route around walls and furniture for tap-to-walk.
 *
 * The world near the player is rasterised into a small grid (rebuilt only
 * when the colliders change, i.e. when the player changes floor). A route is
 * an A* path on that grid, then straightened by line of sight so the player
 * walks in a few clean segments instead of along grid cells.
 */
export class Navigator {
  #body; // { halfX, halfZ } of whoever walks the route
  #source = null; // the collider list the grid was built from
  #colliders = [];
  #x0 = 0;
  #z0 = 0;
  #cols = 0;
  #rows = 0;
  #blocked = new Uint8Array(0);
  #cost = new Float32Array(0);
  #from = new Int32Array(0);
  #closed = new Uint8Array(0);
  #probe = { x: 0, z: 0, halfX: 0, halfZ: 0 };

  constructor(body) {
    this.#body = body;
  }

  /**
   * @param {{x: number, z: number}} from
   * @param {{x: number, z: number}} to
   * @param {object[]} colliders boxes {x0, x1, z0, z1}
   * @param {{x0: number, x1: number, z0: number, z1: number}} bounds area the colliders cover
   * @returns {{x: number, z: number}[] | null} waypoints ending at the free spot nearest `to`
   */
  findPath(from, to, colliders, bounds) {
    if (colliders !== this.#source) this.#rebuild(colliders, bounds);
    const start = this.#nearestFree(from.x, from.z);
    const goal = this.#nearestFree(to.x, to.z);
    if (start < 0 || goal < 0) return null;
    const cells = this.#search(start, goal);
    if (!cells) return null;

    const points = cells.map((c) => this.#centre(c));
    points[0] = { x: from.x, z: from.z };
    if (!this.#isBlockedAt(to.x, to.z)) points.push({ x: to.x, z: to.z }); // finish exactly on the tap
    return this.#straighten(points).slice(1);
  }

  #rebuild(colliders, bounds) {
    this.#source = colliders;
    this.#colliders = colliders;
    this.#x0 = bounds.x0;
    this.#z0 = bounds.z0;
    this.#cols = Math.ceil((bounds.x1 - bounds.x0) / CELL);
    this.#rows = Math.ceil((bounds.z1 - bounds.z0) / CELL);
    const size = this.#cols * this.#rows;
    this.#blocked = new Uint8Array(size);
    this.#cost = new Float32Array(size);
    this.#from = new Int32Array(size);
    this.#closed = new Uint8Array(size);

    // A cell is blocked if the body, centred on it, would touch a collider.
    const halfX = this.#body.halfX + CLEARANCE;
    const halfZ = this.#body.halfZ + CLEARANCE;
    for (const b of colliders) {
      const c0 = Math.max(0, Math.floor((b.x0 - halfX - this.#x0) / CELL - 0.5) + 1);
      const c1 = Math.min(this.#cols - 1, Math.ceil((b.x1 + halfX - this.#x0) / CELL - 0.5) - 1);
      const r0 = Math.max(0, Math.floor((b.z0 - halfZ - this.#z0) / CELL - 0.5) + 1);
      const r1 = Math.min(this.#rows - 1, Math.ceil((b.z1 + halfZ - this.#z0) / CELL - 0.5) - 1);
      for (let r = r0; r <= r1; r++) this.#blocked.fill(1, r * this.#cols + c0, r * this.#cols + c1 + 1);
    }
  }

  #centre(cell) {
    return {
      x: this.#x0 + ((cell % this.#cols) + 0.5) * CELL,
      z: this.#z0 + (Math.floor(cell / this.#cols) + 0.5) * CELL,
    };
  }

  /** Exact test against the real colliders (not the grid), with the same clearance. */
  #isBlockedAt(x, z) {
    const p = this.#probe;
    p.x = x;
    p.z = z;
    p.halfX = this.#body.halfX + CLEARANCE;
    p.halfZ = this.#body.halfZ + CLEARANCE;
    return this.#colliders.some((b) => overlaps(p, b));
  }

  /** The free cell closest to a point, searching outwards in rings. */
  #nearestFree(x, z) {
    const fc = (x - this.#x0) / CELL - 0.5;
    const fr = (z - this.#z0) / CELL - 0.5;
    const c = Math.round(fc);
    const r = Math.round(fr);
    let best = -1;
    let bestDist = Infinity;
    for (let ring = 0; ring <= SNAP_RADIUS; ring++) {
      for (let dr = -ring; dr <= ring; dr++) {
        for (let dc = -ring; dc <= ring; dc++) {
          if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
          const cc = c + dc;
          const rr = r + dr;
          if (cc < 0 || rr < 0 || cc >= this.#cols || rr >= this.#rows) continue;
          const cell = rr * this.#cols + cc;
          if (this.#blocked[cell]) continue;
          const dist = (cc - fc) ** 2 + (rr - fr) ** 2;
          if (dist < bestDist) {
            bestDist = dist;
            best = cell;
          }
        }
      }
      if (best >= 0 && bestDist <= ring * ring) break; // nothing closer can be further out
    }
    return best;
  }

  /** A* over the grid, 8 directions, never cutting a blocked corner. */
  #search(start, goal) {
    const cols = this.#cols;
    const rows = this.#rows;
    const blocked = this.#blocked;
    const cost = this.#cost.fill(Infinity);
    const from = this.#from.fill(-1);
    const closed = this.#closed.fill(0);
    const gc = goal % cols;
    const gr = Math.floor(goal / cols);
    const estimate = (cell) => {
      const dx = Math.abs((cell % cols) - gc);
      const dz = Math.abs(Math.floor(cell / cols) - gr);
      return Math.max(dx, dz) + (SQRT2 - 1) * Math.min(dx, dz);
    };

    // binary heap of [priority, cell] pairs, stored flat
    const heap = [];
    const push = (priority, cell) => {
      let i = heap.length;
      heap.push(priority, cell);
      while (i > 0) {
        const parent = ((i / 2 - 1) >> 1) * 2;
        if (heap[parent] <= heap[i]) break;
        [heap[parent], heap[i], heap[parent + 1], heap[i + 1]] = [heap[i], heap[parent], heap[i + 1], heap[parent + 1]];
        i = parent;
      }
    };
    const pop = () => {
      const cell = heap[1];
      const lastCell = heap.pop();
      const lastPriority = heap.pop();
      if (heap.length) {
        heap[0] = lastPriority;
        heap[1] = lastCell;
        let i = 0;
        for (;;) {
          const left = i * 2 + 2;
          const right = left + 2;
          let small = i;
          if (left < heap.length && heap[left] < heap[small]) small = left;
          if (right < heap.length && heap[right] < heap[small]) small = right;
          if (small === i) break;
          [heap[small], heap[i], heap[small + 1], heap[i + 1]] = [heap[i], heap[small], heap[i + 1], heap[small + 1]];
          i = small;
        }
      }
      return cell;
    };

    cost[start] = 0;
    push(estimate(start), start);
    while (heap.length) {
      const cell = pop();
      if (cell === goal) break;
      if (closed[cell]) continue;
      closed[cell] = 1;
      const c = cell % cols;
      const r = Math.floor(cell / cols);
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const cc = c + dc;
          const rr = r + dr;
          if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
          const next = rr * cols + cc;
          if (blocked[next] || closed[next]) continue;
          if (dr && dc && (blocked[r * cols + cc] || blocked[rr * cols + c])) continue;
          const g = cost[cell] + (dr && dc ? SQRT2 : 1);
          if (g >= cost[next]) continue;
          cost[next] = g;
          from[next] = cell;
          push(g + estimate(next), next);
        }
      }
    }
    if (from[goal] < 0 && goal !== start) return null;
    const path = [];
    for (let cell = goal; cell >= 0; cell = from[cell]) path.push(cell);
    return path.reverse();
  }

  /** Can the body walk straight from a to b? */
  #clear(a, b) {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (CELL / 2));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      if (this.#isBlockedAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
    }
    return true;
  }

  /** Drop every waypoint that can be skipped by walking straight past it. */
  #straighten(points) {
    const out = [points[0]];
    let anchor = 0;
    while (anchor < points.length - 1) {
      let next = points.length - 1;
      while (next > anchor + 1 && !this.#clear(points[anchor], points[next])) next--;
      out.push(points[next]);
      anchor = next;
    }
    return out;
  }
}
