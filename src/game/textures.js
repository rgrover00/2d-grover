import * as THREE from "three";

/**
 * Configure a texture for crisp pixel art.
 * Close up it stays blocky (nearest magnification). With `mipmaps`, surfaces
 * seen at a grazing angle (the floor) blend smoothly instead of shimmering
 * as the camera moves.
 */
export function pixelArt(texture, { mipmaps = false, anisotropy = 1 } = {}) {
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.magFilter = THREE.NearestFilter;
  texture.generateMipmaps = mipmaps;
  texture.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter;
  texture.anisotropy = mipmaps ? anisotropy : 1;
  return texture;
}

/** Read the alpha channel of an image so the map art can define the floor shape. */
export function alphaReader(image) {
  const canvas =
    typeof OffscreenCanvas === "function"
      ? new OffscreenCanvas(image.width, image.height)
      : Object.assign(document.createElement("canvas"), { width: image.width, height: image.height });
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, image.width, image.height);
  return (x, y) =>
    x < 0 || y < 0 || x >= image.width || y >= image.height
      ? 0
      : data[(Math.floor(y) * image.width + Math.floor(x)) * 4 + 3];
}
