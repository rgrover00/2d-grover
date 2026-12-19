import * as THREE from "three";
import { FLOORS, PROPS_ATLAS } from "../../config.js";
import { pixelArt } from "../textures.js";
import { buildFloor } from "./buildFloor.js";

const fetchJson = (url) =>
  fetch(url).then((res) => {
    if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
    return res.json();
  });

/** The furniture atlas: one texture and where each sprite sits in it. */
async function loadAtlas(loader) {
  const atlas = await fetchJson(PROPS_ATLAS);
  const texture = await loader.loadAsync(new URL(atlas.image, new URL(PROPS_ATLAS, document.baseURI)).href);
  const material = new THREE.MeshBasicMaterial({
    map: pixelArt(texture),
    alphaTest: 0.5,
    vertexColors: true,
    side: THREE.DoubleSide,
  });
  return { ...atlas, material };
}

/** Load every floor's art and Tiled data and build its geometry once. */
export async function loadFloors({ anisotropy = 1 } = {}) {
  const loader = new THREE.TextureLoader();
  const atlasReady = loadAtlas(loader);
  const floors = await Promise.all(
    FLOORS.map(async ({ name, art, map }) => {
      const [texture, mapData, atlas] = await Promise.all([loader.loadAsync(art), fetchJson(map), atlasReady]);
      pixelArt(texture, { mipmaps: true, anisotropy });
      return buildFloor({ name, texture, mapData, atlas });
    })
  );
  const [first] = floors;
  if (floors.some((f) => f.width !== first.width || f.depth !== first.depth)) {
    throw new Error("All floors must be the same size");
  }
  return floors;
}
