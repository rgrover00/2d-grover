import * as THREE from "three";
import { TILE_PX } from "../../config.js";

// How much light each kind of face gets, so shapes read as 3D without real lighting.
const SHADE = { top: 1, front: 0.86, cutout: 1, side: 0.8, back: 0.6 };
const UV_INSET = 0.02; // px, keeps neighbouring atlas pixels from bleeding in

/**
 * Build the furniture of one floor as a single geometry.
 *
 * Each sprite is pixel art drawn in a 3/4 view: its upper rows show the top of
 * the object and its lower rows the front. The sprite's `profile` lists, from
 * the bottom row upwards, how many rows are upright ("f" solid front, "c"
 * cut-out such as legs, screens or plants) or flat ("t" top surface). Folding
 * the sprite along those rows gives a stepped 3D shape: a table is legs, edge
 * and top; a sofa is seat front, seat, backrest and back top.
 *
 * @param {{sprite: string, x: number, front: number, raise?: number}[]} props px: left edge, base
 *   front, and how far off the floor it stands (things on a table)
 * @param {{width: number, height: number, sprites: Record<string, object>}} atlas
 */
export function buildProps(props, atlas) {
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  const quad = (corners, uv, shade) => {
    const base = positions.length / 3;
    for (let i = 0; i < 4; i++) {
      positions.push(...corners[i]);
      uvs.push(uv[i][0] / atlas.width, 1 - uv[i][1] / atlas.height);
      colors.push(shade, shade, shade);
    }
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  };

  for (const { sprite, x, front, raise = 0 } of props) {
    const s = atlas.sprites[sprite];
    if (!s) throw new Error(`Unknown furniture sprite "${sprite}"`);

    const x0 = x / TILE_PX;
    const x1 = (x + s.w) / TILE_PX;
    const u0 = s.x + UV_INSET;
    const u1 = s.x + s.w - UV_INSET;
    const swatch = Array(4).fill(s.side);

    let z = front / TILE_PX; // current depth, moves back over each top
    let y = raise / TILE_PX; // current height, rises over each upright
    let row = s.h; // sprite row cursor, from the bottom up
    const solids = []; // solid uprights, for the side walls

    for (const [kind, rows] of s.profile) {
      const size = rows / TILE_PX;
      const v0 = s.y + row - rows + UV_INSET; // upper sprite row of this band
      const v1 = s.y + row - UV_INSET;
      const uv = [[u0, v0], [u1, v0], [u0, v1], [u1, v1]];
      if (kind === "t") {
        quad([[x0, y, z - size], [x1, y, z - size], [x0, y, z], [x1, y, z]], uv, SHADE.top);
        z -= size;
      } else {
        quad([[x0, y + size, z], [x1, y + size, z], [x0, y, z], [x1, y, z]], uv, kind === "f" ? SHADE.front : SHADE.cutout);
        if (kind === "f") solids.push({ z, y0: y, y1: y + size });
        y += size;
      }
      row -= rows;
    }

    // Close the sides and back of the solid parts with the sprite's side colour.
    const back = z;
    for (const { z: zf, y0, y1 } of solids) {
      if (zf - back < 1e-6) continue;
      for (const xs of [x0, x1]) {
        quad([[xs, y1, back], [xs, y1, zf], [xs, y0, back], [xs, y0, zf]], swatch, SHADE.side);
      }
      quad([[x0, y1, back], [x1, y1, back], [x0, y0, back], [x1, y0, back]], swatch, SHADE.back);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  return geometry;
}
