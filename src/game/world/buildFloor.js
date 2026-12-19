import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  TILE_PX,
  LEVEL,
  STAIR,
  STOREY_HEIGHT,
  WALL_HEIGHT,
  LEDGE_HEIGHT,
  WALL_THICKNESS,
  STEPS_PER_TILE,
  COLORS,
} from "../../config.js";
import { alphaReader } from "../textures.js";
import { buildProps } from "./buildProps.js";
import { stairProfile } from "./height.js";

const SLAB_DEPTH = 0.6;
const tmpColor = new THREE.Color();

/** Give a geometry a flat vertex colour so many solids can share one material and draw call. */
function paint(geometry, hex) {
  geometry.deleteAttribute("uv");
  tmpColor.set(hex); // converted to linear by three's colour management
  const count = geometry.attributes.position.count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    data[i * 3] = tmpColor.r;
    data[i * 3 + 1] = tmpColor.g;
    data[i * 3 + 2] = tmpColor.b;
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(data, 3));
  return geometry;
}

function block(x0, y0, z0, x1, y1, z1, hex) {
  const g = new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0);
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return paint(g, hex);
}

/** A quad facing +z that shows the map tiles [x0,x1) x [z0,z1) of the art. */
function artQuad(width, height, [x0, z0, x1, z1], mapW, mapH) {
  const g = new THREE.PlaneGeometry(width, height);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(
      i,
      (x0 + uv.getX(i) * (x1 - x0)) / mapW,
      1 - (z1 - uv.getY(i) * (z1 - z0)) / mapH
    );
  }
  return g;
}

/**
 * Turn one floor (pixel-art PNG + Tiled JSON) into reusable 3D data:
 * merged geometries (flat art, vertex-coloured solids, 3D furniture), the
 * collision boxes and the interactable objects, all in floor-local tiles.
 */
export function buildFloor({ name, texture, mapData, atlas }) {
  const W = mapData.width;
  const D = mapData.height;
  const alpha = alphaReader(texture.image);
  const objects = (layer) => mapData.layers.find((l) => l.name === layer)?.objects ?? [];

  const isStairCol = (c) => c >= STAIR.x0 && c < STAIR.x1;
  const inFlatRows = (r) => r >= LEVEL.top && r < LEVEL.bottom;
  const isFloor = (c, r) =>
    inFlatRows(r) && c >= 0 && c < W && alpha(c * TILE_PX + TILE_PX / 2, r * TILE_PX + TILE_PX / 2) > 0;
  // A neighbour is "open" if you can walk onto it: floor, or the stairs.
  const isOpen = (c, r) => isFloor(c, r) || (isStairCol(c) && !inFlatRows(r));

  // Collision boxes from the Tiled boundaries layer (the 2D game's data).
  const colliders = objects("boundaries")
    .filter((b) => b.width > 0 && b.height > 0)
    .map((b) => ({
      x0: b.x / TILE_PX,
      z0: b.y / TILE_PX,
      x1: (b.x + b.width) / TILE_PX,
      z1: (b.y + b.height) / TILE_PX,
      name: b.name || null,
      lift: (b.lift ?? 0) / TILE_PX, // how tall the furniture is, for its marker
    }))
    // Things hanging on the back wall sit inside it; let them reach just in
    // front of the wall so the player can walk up and touch them.
    .map((b) => (b.name && b.z1 < LEVEL.top + 1.15 ? { ...b, z1: LEVEL.top + 1.15 } : b));

  const tiledBoxes = [...colliders]; // before generated walls are added
  const art = [];
  const solids = [];
  const T = WALL_THICKNESS;
  const addWall = (x0, z0, x1, z1, height, hex) => {
    solids.push(block(x0, -SLAB_DEPTH, z0, x1, height, z1, hex));
    colliders.push({ x0, z0, x1, z1, name: null });
  };

  // 1. Floor art across the flat rows, on a solid slab.
  const floor = artQuad(W, LEVEL.bottom - LEVEL.top, [0, LEVEL.top, W, LEVEL.bottom], W, D);
  floor.rotateX(-Math.PI / 2);
  floor.translate(W / 2, 0, (LEVEL.top + LEVEL.bottom) / 2);
  art.push(floor);

  // 2. Walls wherever the floor art meets the void: tall at the sides and
  //    back, a low ledge at the front so the camera can see in.
  for (let r = LEVEL.top; r < LEVEL.bottom; r++) {
    for (let c = 0; c < W; c++) {
      if (!isFloor(c, r)) continue;
      solids.push(block(c, -SLAB_DEPTH, r, c + 1, -0.01, r + 1, COLORS.slab)); // just under the art
      if (!isOpen(c - 1, r)) addWall(c - T, r, c, r + 1, WALL_HEIGHT, COLORS.wall);
      if (!isOpen(c + 1, r)) addWall(c + 1, r, c + 1 + T, r + 1, WALL_HEIGHT, COLORS.wall);
      // front/back edges reach round the corner only where the side is a wall too
      const x0 = isOpen(c - 1, r) ? c : c - T;
      const x1 = isOpen(c + 1, r) ? c + 1 : c + 1 + T;
      if (!isOpen(c, r + 1)) addWall(x0, r + 1, x1, r + 1 + T, LEDGE_HEIGHT, COLORS.ledge);
      if (r > LEVEL.top && !isOpen(c, r - 1)) addWall(x0, r - T, x1, r, WALL_HEIGHT, COLORS.wall);
    }
  }

  // 3. Back walls: the top floor row of each room is raised, with its
  //    pixel art (frames, diplomas) painted on the front.
  for (let c = 0; c < W; ) {
    if (!isFloor(c, LEVEL.top) || isStairCol(c)) {
      c++;
      continue;
    }
    let end = c;
    while (end < W && isFloor(end, LEVEL.top) && !isStairCol(end)) end++;
    addWall(c, LEVEL.top, end, LEVEL.top + 1, WALL_HEIGHT, COLORS.wall);
    solids.push(block(c, WALL_HEIGHT, LEVEL.top, end, WALL_HEIGHT + 0.04, LEVEL.top + 1, COLORS.wallCap));
    const front = artQuad(end - c, WALL_HEIGHT, [c, LEVEL.top, end, LEVEL.top + 1], W, D);
    front.translate((c + end) / 2, WALL_HEIGHT / 2, LEVEL.top + 1 + 0.003);
    art.push(front);
    c = end;
  }

  // 4. Walls between the rooms and the stairwell: the thin boundaries,
  //    clipped to the flat rows (on the stairs they become rails).
  for (const b of tiledBoxes) {
    if (b.name || b.lift || (b.x1 - b.x0 >= 0.5 && b.z1 - b.z0 >= 0.5)) continue; // furniture is not a wall
    const z0 = Math.max(b.z0, LEVEL.top);
    const z1 = Math.min(b.z1, LEVEL.bottom);
    if (z1 > z0) solids.push(block(b.x0, 0, z0, b.x1, WALL_HEIGHT, z1, COLORS.wall));
  }

  // 5. Stairs down to the next floor, with rails (shape shared with height.js).
  const stairs = stairProfile(D);
  const rampLength = stairs.length;
  const stairW = STAIR.x1 - STAIR.x0;
  for (let k = 0; k < stairs.steps; k++) {
    const top = stairs.topOf(k);
    const z0 = stairs.start + k * stairs.tread;
    solids.push(block(STAIR.x0, top - SLAB_DEPTH, z0, STAIR.x1, top, z0 + stairs.tread, COLORS.step));
    // reuse the hallway floor art, cycling through a tile's rows
    const zt = 7 + (k % STEPS_PER_TILE) / STEPS_PER_TILE;
    const tread = artQuad(stairW, stairs.tread, [STAIR.x0, zt, STAIR.x1, zt + 1 / STEPS_PER_TILE], W, D);
    tread.rotateX(-Math.PI / 2);
    tread.translate(STAIR.x0 + stairW / 2, top, z0 + stairs.tread / 2);
    art.push(tread);
  }
  const railLength = Math.hypot(rampLength, STOREY_HEIGHT);
  const railTilt = new THREE.Matrix4().makeRotationX(Math.atan2(STOREY_HEIGHT, rampLength));
  for (const x of [STAIR.x0 + 0.04, STAIR.x1 - 0.04]) {
    const rail = paint(new THREE.BoxGeometry(0.08, 0.5, railLength), COLORS.rail);
    rail.applyMatrix4(railTilt);
    rail.translate(x, -STOREY_HEIGHT / 2 + 0.45, LEVEL.bottom + rampLength / 2);
    solids.push(rail);
  }

  // 6. Interactables float a gold gem above them (higher if on the back wall).
  const interactables = colliders
    .filter((b) => b.name)
    .map((b) => ({
      ...b,
      markerX: (b.x0 + b.x1) / 2,
      markerY: b.lift ? b.lift + 0.45 : b.z0 < LEVEL.top + 1 ? WALL_HEIGHT + 0.35 : 1.0,
      markerZ: (b.z0 + b.z1) / 2,
    }));

  const spawn = objects("spawnpoints").find((o) => o.name === "player");

  const artGeometry = mergeGeometries(art);
  const solidGeometry = mergeGeometries(solids);
  [...art, ...solids].forEach((g) => g.dispose());

  return {
    name,
    width: W,
    depth: D,
    colliders,
    interactables,
    spawn: spawn ? { x: spawn.x / TILE_PX, z: (spawn.y + 3) / TILE_PX } : null,
    artGeometry,
    solidGeometry,
    // furniture standing on the floor (see buildProps.js)
    propGeometry: mapData.props?.length ? buildProps(mapData.props, atlas) : null,
    propMaterial: atlas.material,
    artMaterial: new THREE.MeshBasicMaterial({
      map: texture,
      alphaTest: 0.5,
      alphaToCoverage: true, // smooth cut-out edges with MSAA
      // art lies on solid faces (floor on slab, treads on steps): always draw it on top
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
    }),
  };
}
