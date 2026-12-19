import * as THREE from "three";
import { STOREY_HEIGHT, COLORS } from "../../config.js";

const mod = (n, m) => ((n % m) + m) % m;
const SOLID_MATERIAL = new THREE.MeshLambertMaterial({ vertexColors: true });

/**
 * Keeps the floors near the player built, and recycles the rest.
 * Floor index i can be any integer: content repeats through the floor list,
 * and it sits at y = -i * STOREY_HEIGHT, z = i * depth.
 *
 * Lookups the game needs every frame (colliders, interactables, tap targets,
 * gem slots) are rebuilt only when the player changes floor.
 */
export class ChunkManager {
  colliders = [];
  interactables = [];
  /** Every mesh a tap can land on: floors, walls and furniture. */
  pickables = [];
  /** The area the colliders cover (the floors around the player). */
  bounds = { x0: 0, x1: 0, z0: 0, z1: 0 };

  #scene;
  #floors;
  #radius;
  #onChange;
  #chunks = new Map(); // index -> group
  #index = null;
  #gems;
  #gemSlots = [];
  #dummy = new THREE.Object3D();

  constructor(scene, floors, { radius = 2, onChange } = {}) {
    this.#scene = scene;
    this.#floors = floors;
    this.#radius = radius;
    this.#onChange = onChange;
    this.depth = floors[0].depth;

    const perFloor = Math.max(1, ...floors.map((f) => f.interactables.length));
    this.#gems = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.16),
      new THREE.MeshBasicMaterial({ color: COLORS.gem }),
      perFloor * (radius * 2 + 1)
    );
    this.#gems.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.#gems.frustumCulled = false; // instances move between floors
    this.#gems.count = 0;
    scene.add(this.#gems);
  }

  get count() {
    return this.#chunks.size;
  }

  floorAt(index) {
    return this.#floors[mod(index, this.#floors.length)];
  }

  indexAt(z) {
    return Math.floor(z / this.depth);
  }

  /** Call every frame; only does work when the player changes floor. */
  update(z) {
    const index = this.indexAt(z);
    if (index === this.#index) return;
    this.#index = index;

    for (let i = index - this.#radius; i <= index + this.#radius; i++) {
      if (!this.#chunks.has(i)) this.#spawn(i);
    }
    for (const [i, chunk] of this.#chunks) {
      if (Math.abs(i - index) > this.#radius) {
        this.#scene.remove(chunk); // geometry and materials are shared per floor
        this.#chunks.delete(i);
      }
    }
    this.#rebuildLookups(index);
    this.#onChange?.(index, this.floorAt(index));
  }

  /** Spin and bob the gold gems. */
  animate(time, motion = true) {
    const d = this.#dummy;
    this.#gemSlots.forEach((slot, k) => {
      d.position.set(slot.x, slot.y + (motion ? Math.sin(time * 2.5 + slot.x) * 0.08 : 0), slot.z);
      d.rotation.y = motion ? time * 1.5 : 0.6;
      d.updateMatrix();
      this.#gems.setMatrixAt(k, d.matrix);
    });
    this.#gems.count = this.#gemSlots.length;
    this.#gems.instanceMatrix.needsUpdate = true;
  }

  #spawn(index) {
    const floor = this.floorAt(index);
    const group = new THREE.Group();
    group.position.set(0, -index * STOREY_HEIGHT, index * this.depth);
    const art = new THREE.Mesh(floor.artGeometry, floor.artMaterial);
    art.userData.ground = true; // floor, stair treads and wall art: see Input
    group.add(
      art,
      new THREE.Mesh(floor.solidGeometry, SOLID_MATERIAL)
    );
    if (floor.propGeometry) group.add(new THREE.Mesh(floor.propGeometry, floor.propMaterial));
    group.updateMatrixWorld(true); // so raycasts work before the next render
    this.#scene.add(group);
    this.#chunks.set(index, group);
  }

  #rebuildLookups(index) {
    this.colliders = [];
    this.interactables = [];
    for (let i = index - 1; i <= index + 1; i++) {
      const dz = i * this.depth;
      const floor = this.floorAt(i);
      for (const b of floor.colliders) this.colliders.push({ ...b, z0: b.z0 + dz, z1: b.z1 + dz });
      for (const b of floor.interactables) {
        this.interactables.push({ ...b, key: `${i}:${b.name}`, z0: b.z0 + dz, z1: b.z1 + dz });
      }
    }

    this.bounds = { x0: 0, x1: this.#floors[0].width, z0: (index - 1) * this.depth, z1: (index + 2) * this.depth };
    this.pickables = [...this.#chunks.values()].flatMap((group) => group.children);

    this.#gemSlots = [];
    for (const [i] of this.#chunks) {
      for (const it of this.floorAt(i).interactables) {
        this.#gemSlots.push({
          x: it.markerX,
          y: it.markerY - i * STOREY_HEIGHT,
          z: it.markerZ + i * this.depth,
        });
      }
    }
  }
}
