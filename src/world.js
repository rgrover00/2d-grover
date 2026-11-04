import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  TILE_PX,
  STOREY_HEIGHT,
  WALL_HEIGHT,
  LEVEL,
  STAIR,
  floors,
} from "./constants";

const mod = (n, m) => ((n % m) + m) % m;

// ------------------------------------------------------------------
// Loading: turn each floor's PNG + Tiled JSON into reusable geometry
// ------------------------------------------------------------------

export function pixelTexture(texture) {
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function alphaReader(image) {
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, image.width, image.height);
  return (x, y) => {
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) return 0;
    return data[(Math.floor(y) * image.width + Math.floor(x)) * 4 + 3];
  };
}

// Remap the UVs of one BoxGeometry face (0..5 = +x,-x,+y,-y,+z,-z) onto a
// rectangle of the map texture given in tile coordinates.
function mapFaceUV(geometry, face, mapW, mapH, x0, z0, x1, z1) {
  const uv = geometry.attributes.uv;
  for (let i = face * 4; i < face * 4 + 4; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    uv.setXY(i, (x0 + u * (x1 - x0)) / mapW, 1 - (z1 - v * (z1 - z0)) / mapH);
  }
  uv.needsUpdate = true;
}

const SHARED = {
  slab: new THREE.MeshLambertMaterial({ color: 0x2b2b31 }),
  wallSide: new THREE.MeshLambertMaterial({ color: 0x6f6f7a }),
  wallTop: new THREE.MeshLambertMaterial({ color: 0x3b3b44 }),
  ledge: new THREE.MeshLambertMaterial({ color: 0x4a4a52 }),
  riser: new THREE.MeshLambertMaterial({ color: 0x5a5a5c }),
  rail: new THREE.MeshLambertMaterial({ color: 0x8b8b96 }),
  gem: new THREE.MeshBasicMaterial({ color: 0xffcc00 }),
};
const GEM_GEOMETRY = new THREE.OctahedronGeometry(0.16);

export async function loadFloors() {
  const loader = new THREE.TextureLoader();
  const loaded = await Promise.all(
    floors.map(async (floor) => {
      const [texture, mapData] = await Promise.all([
        loader.loadAsync(floor.sprite),
        fetch(floor.map).then((r) => r.json()),
      ]);
      return buildFloor(floor.name, pixelTexture(texture), mapData);
    })
  );
  if (loaded.some((f) => f.width !== loaded[0].width || f.depth !== loaded[0].depth)) {
    throw new Error("All floors must be the same size");
  }
  return loaded;
}

function buildFloor(name, texture, mapData) {
  const W = mapData.width;
  const D = mapData.height;
  const alpha = alphaReader(texture.image);
  const layer = (n) => mapData.layers.find((l) => l.name === n)?.objects ?? [];
  const isOpaqueTile = (c, r) => alpha(c * TILE_PX + TILE_PX / 2, r * TILE_PX + TILE_PX / 2) > 0;
  const isStairCol = (c) => c >= STAIR.x0 && c < STAIR.x1;

  // Collision boxes in tile units (same data the 2D game used).
  const boxes = layer("boundaries")
    .filter((b) => b.width > 0 && b.height > 0)
    .map((b) => ({
      x0: b.x / TILE_PX,
      z0: b.y / TILE_PX,
      x1: (b.x + b.width) / TILE_PX,
      z1: (b.y + b.height) / TILE_PX,
      name: b.name || null,
    }));

  const flatTex = new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.5 });

  // 1. Flat floor: the pixel-art map, cropped to the flat rows.
  const floorGeo = new THREE.PlaneGeometry(W, LEVEL.bottom - LEVEL.top);
  floorGeo.rotateX(-Math.PI / 2);
  floorGeo.translate(W / 2, 0, (LEVEL.top + LEVEL.bottom) / 2);
  const fuv = floorGeo.attributes.uv;
  for (let i = 0; i < fuv.count; i++) {
    const v = fuv.getY(i);
    fuv.setY(i, 1 - (LEVEL.bottom - v * (LEVEL.bottom - LEVEL.top)) / D);
  }

  // 2. Slab under every opaque floor tile, so rooms read as solid blocks.
  const slabParts = [];
  for (let r = LEVEL.top; r < LEVEL.bottom; r++) {
    for (let c = 0; c < W; c++) {
      if (!isOpaqueTile(c, r)) continue;
      const g = new THREE.BoxGeometry(1, 0.6, 1);
      g.translate(c + 0.5, -0.301, r + 0.5);
      slabParts.push(g);
    }
  }
  const slabGeo = mergeGeometries(slabParts);

  // 3. Back walls: runs of opaque tiles in the top row become walls, with the
  //    pixel-art wall band (frames, diplomas) painted on the front face.
  const walls = [];
  for (let c = 0; c < W; ) {
    if (!isOpaqueTile(c, LEVEL.top) || isStairCol(c)) { c++; continue; }
    let end = c;
    while (end < W && isOpaqueTile(end, LEVEL.top) && !isStairCol(end)) end++;
    const g = new THREE.BoxGeometry(end - c, WALL_HEIGHT, 1);
    mapFaceUV(g, 4, W, D, c, LEVEL.top, end, LEVEL.top + 1);
    g.translate((c + end) / 2, WALL_HEIGHT / 2, LEVEL.top + 0.5);
    walls.push(g);
    c = end;
  }
  const wallMaterials = [
    SHARED.wallSide, SHARED.wallSide, SHARED.wallTop,
    SHARED.wallTop, flatTex, SHARED.wallSide,
  ];

  // 4. Low ledges along the void edges, from the unnamed, non-thin boundaries
  //    (the top-row ones are already walls; thin ones are invisible rails).
  const ledgeParts = boxes
    .filter((b) => !b.name)
    .filter((b) => b.x1 - b.x0 >= 0.5 && b.z1 - b.z0 >= 0.5)
    .filter((b) => !(b.z0 >= LEVEL.top && b.z1 <= LEVEL.top + 1))
    .map((b) => {
      const g = new THREE.BoxGeometry(b.x1 - b.x0, 0.9, b.z1 - b.z0);
      g.translate((b.x0 + b.x1) / 2, -0.25, (b.z0 + b.z1) / 2);
      return g;
    });
  const ledgeGeo = ledgeParts.length ? mergeGeometries(ledgeParts) : null;

  // 5. Stairs from this floor down to the next one, in the stairwell columns.
  const rampLength = D - (LEVEL.bottom - LEVEL.top);
  const steps = Math.round(rampLength * 2);
  const stepDepth = rampLength / steps;
  const stairW = STAIR.x1 - STAIR.x0;
  const stepParts = [];
  for (let k = 0; k < steps; k++) {
    const top = -((k + 0.5) / steps) * STOREY_HEIGHT;
    const g = new THREE.BoxGeometry(stairW, 0.6, stepDepth);
    // top face shows the hallway floor tile row (half a tile per step)
    const zt = 7 + (k % 2) * 0.5;
    mapFaceUV(g, 2, W, D, STAIR.x0, zt, STAIR.x1, zt + 0.5);
    g.translate(STAIR.x0 + stairW / 2, top - 0.3, LEVEL.bottom + (k + 0.5) * stepDepth);
    stepParts.push(g);
  }
  // (kept as separate meshes: merging would drop the per-face material groups)
  const stairMaterials = [
    SHARED.riser, SHARED.riser, flatTex, SHARED.riser, SHARED.riser, SHARED.riser,
  ];

  const railLen = Math.hypot(rampLength, STOREY_HEIGHT);
  const railGeo = new THREE.BoxGeometry(0.08, 0.5, railLen);
  const railAngle = Math.atan2(STOREY_HEIGHT, rampLength);

  // 6. Interactables: gold markers that float above each named object.
  const interactables = boxes
    .filter((b) => b.name)
    .map((b) => ({
      ...b,
      markerY: b.z0 < LEVEL.top + 1 ? WALL_HEIGHT + 0.35 : 1.0,
    }));

  const spawn = layer("spawnpoints").find((o) => o.name === "player");

  return {
    name,
    width: W,
    depth: D,
    boxes,
    interactables,
    spawn: spawn ? { x: spawn.x / TILE_PX, z: spawn.y / TILE_PX + 3 / TILE_PX } : null,
    parts: {
      floorGeo, slabGeo, walls, wallMaterials, ledgeGeo, stepParts,
      stairMaterials, railGeo, railAngle, rampLength, flatTex,
    },
  };
}

// ------------------------------------------------------------------
// Heights: flat on each floor, a ramp down the stairs between floors
// ------------------------------------------------------------------

export function createHeightFn(depth) {
  const rampLength = depth - (LEVEL.bottom - LEVEL.top);
  return (z) => {
    const i = Math.floor(z / depth);
    const local = z - i * depth;
    if (local >= LEVEL.bottom) return -(i + (local - LEVEL.bottom) / rampLength) * STOREY_HEIGHT;
    if (local < LEVEL.top) return -(i - 1 + (local + depth - LEVEL.bottom) / rampLength) * STOREY_HEIGHT;
    return -i * STOREY_HEIGHT;
  };
}

// ------------------------------------------------------------------
// Chunks: one group per floor index, recycled as the player moves
// ------------------------------------------------------------------

export function createChunkManager(scene, loadedFloors, { radius = 2, onChange } = {}) {
  const depth = loadedFloors[0].depth;
  const chunks = new Map(); // index -> { group, walkables, gems }
  let current = null;

  const floorAt = (index) => loadedFloors[mod(index, loadedFloors.length)];

  function spawn(index) {
    const floor = floorAt(index);
    const p = floor.parts;
    const group = new THREE.Group();
    group.position.set(0, -index * STOREY_HEIGHT, index * depth);

    const floorMesh = new THREE.Mesh(p.floorGeo, p.flatTex);
    const stepMeshes = p.stepParts.map((g) => new THREE.Mesh(g, p.stairMaterials));
    group.add(floorMesh, ...stepMeshes, new THREE.Mesh(p.slabGeo, SHARED.slab));
    if (p.ledgeGeo) group.add(new THREE.Mesh(p.ledgeGeo, SHARED.ledge));
    for (const g of p.walls) group.add(new THREE.Mesh(g, p.wallMaterials));

    for (const x of [STAIR.x0 + 0.04, STAIR.x1 - 0.04]) {
      const rail = new THREE.Mesh(p.railGeo, SHARED.rail);
      rail.rotation.x = p.railAngle;
      rail.position.set(x, -STOREY_HEIGHT / 2 + 0.45, LEVEL.bottom + p.rampLength / 2);
      group.add(rail);
    }

    const gems = floor.interactables.map((it) => {
      const gem = new THREE.Mesh(GEM_GEOMETRY, SHARED.gem);
      gem.position.set((it.x0 + it.x1) / 2, it.markerY, (it.z0 + it.z1) / 2);
      gem.userData.baseY = it.markerY;
      group.add(gem);
      return gem;
    });

    scene.add(group);
    chunks.set(index, { group, walkables: [floorMesh, ...stepMeshes], gems });
  }

  function update(z) {
    const index = Math.floor(z / depth);
    if (index === current) return;
    current = index;
    for (let i = index - radius; i <= index + radius; i++) if (!chunks.has(i)) spawn(i);
    for (const [i, chunk] of chunks) {
      if (Math.abs(i - index) > radius) {
        scene.remove(chunk.group); // geometry and materials are shared per floor
        chunks.delete(i);
      }
    }
    onChange?.(index, floorAt(index));
  }

  // Collision boxes and interactables near z, in world tile coordinates.
  function nearby(z) {
    const index = Math.floor(z / depth);
    const boxes = [];
    const interactables = [];
    for (let i = index - 1; i <= index + 1; i++) {
      const floor = floorAt(i);
      const dz = i * depth;
      for (const b of floor.boxes) boxes.push({ ...b, z0: b.z0 + dz, z1: b.z1 + dz });
      for (const b of floor.interactables)
        interactables.push({ ...b, key: `${i}:${b.name}`, z0: b.z0 + dz, z1: b.z1 + dz });
    }
    return { boxes, interactables };
  }

  const walkables = () => [...chunks.values()].flatMap((c) => c.walkables);
  const gems = () => [...chunks.values()].flatMap((c) => c.gems);

  return { update, nearby, walkables, gems, depth, count: () => chunks.size };
}
