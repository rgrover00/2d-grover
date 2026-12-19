import * as THREE from "three";
import { FLOORS } from "../../config.js";
import { pixelArt } from "../textures.js";
import { buildFloor } from "./buildFloor.js";

/** Load every floor's art and Tiled data and build its geometry once. */
export async function loadFloors({ anisotropy = 1 } = {}) {
  const loader = new THREE.TextureLoader();
  const floors = await Promise.all(
    FLOORS.map(async ({ name, art, map }) => {
      const [texture, mapData] = await Promise.all([
        loader.loadAsync(art),
        fetch(map).then((res) => {
          if (!res.ok) throw new Error(`Could not load ${map} (${res.status})`);
          return res.json();
        }),
      ]);
      pixelArt(texture, { mipmaps: true, anisotropy });
      return buildFloor({ name, texture, mapData });
    })
  );
  const [first] = floors;
  if (floors.some((f) => f.width !== first.width || f.depth !== first.depth)) {
    throw new Error("All floors must be the same size");
  }
  return floors;
}
