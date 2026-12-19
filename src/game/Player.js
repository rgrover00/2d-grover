import * as THREE from "three";
import { CAMERA, PLAYER } from "../config.js";
import { pixelArt } from "./textures.js";

// Same spritesheet frames the 2D game used (39 x 31 frames of 16 px).
const COLS = 39;
const ROWS = 31;
const FPS = 8;
const ANIMS = {
  "idle-down": [936, 936],
  "walk-down": [936, 939],
  "idle-side": [975, 975],
  "walk-side": [975, 978],
  "idle-up": [1014, 1014],
  "walk-up": [1014, 1017],
};

const SIZE = 1.15; // tiles, how big the sprite looks
const FEET = 0.06; // fraction of the frame below the feet
// The camera looks down at a fixed angle, which squashes anything upright.
// Stretching the upright sprite by this much makes it look square-on again.
const STRETCH = Math.hypot(CAMERA.offset[1], CAMERA.offset[2]) / CAMERA.offset[2];
const SHADOW_RADIUS = 0.28;

/**
 * The player: the original pixel-art sprite as an upright cut-out standing on
 * its feet. Because it is truly upright (not a camera-facing billboard, which
 * leans back), it never pokes into the wall or furniture behind it.
 */
export class Player {
  x = 0;
  z = 0;
  halfX = PLAYER.halfWidth;
  halfZ = PLAYER.halfDepth;
  direction = "down";
  object = new THREE.Group();

  #texture;
  #shadow;
  #anim = "idle-down";
  #flip = false;
  #time = 0;
  #frame = -1;

  static async create(url = "./spritesheet.png") {
    const texture = await new THREE.TextureLoader().loadAsync(url);
    return new Player(pixelArt(texture));
  }

  constructor(texture) {
    this.#texture = texture;
    texture.repeat.set(1 / COLS, 1 / ROWS);

    const height = SIZE * STRETCH;
    const geometry = new THREE.PlaneGeometry(SIZE, height).translate(0, height * (0.5 - FEET), 0);
    const body = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ map: texture, alphaTest: 0.5 }));

    // A pale silhouette of the player, drawn only where something is in front
    // of them, so they are never lost behind tall furniture or a wall.
    const ghostMaterial = new THREE.MeshBasicMaterial({
      map: texture,
      alphaTest: 0.5,
      color: 0xdfe8ff,
      transparent: true,
      opacity: 0.5,
      depthFunc: THREE.GreaterDepth,
      depthWrite: false,
      fog: false,
    });
    // use only the sprite's shape, not its colours
    ghostMaterial.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <map_fragment>",
        "diffuseColor.a *= texture2D( map, vMapUv ).a;"
      );
    };
    const ghost = new THREE.Mesh(geometry, ghostMaterial);
    ghost.renderOrder = 10; // after the world, so there is something to be behind

    // Sits on the ground and is hidden by anything in front of it.
    this.#shadow = new THREE.Mesh(
      new THREE.CircleGeometry(SHADOW_RADIUS, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        polygonOffset: true, // win against the floor art it lies on
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -8,
      })
    );
    this.#shadow.renderOrder = 1;

    this.object.add(this.#shadow, body, ghost);
    this.#show(ANIMS[this.#anim][0]);
  }

  /** How far the shadow reaches, so the caller can find the ground under all of it. */
  get shadowRadius() {
    return SHADOW_RADIUS;
  }

  /** Walk animation for a direction: "up" | "down" | "left" | "right". */
  walk(direction) {
    this.direction = direction;
    if (direction === "left" || direction === "right") this.#play("walk-side", direction === "left");
    else this.#play(`walk-${direction}`, this.#flip);
  }

  idle() {
    const side = this.direction === "left" || this.direction === "right";
    this.#play(side ? "idle-side" : `idle-${this.direction}`, this.#flip);
  }

  /**
   * Advance the animation and place the player.
   * @param {number} y walking height (smooth, also on stairs)
   * @param {number} groundY the highest surface under the shadow (the step, on stairs)
   */
  update(dt, y, groundY = y) {
    this.#time += dt;
    const [from, to] = ANIMS[this.#anim];
    this.#show(from + (Math.floor(this.#time * FPS) % (to - from + 1)));
    this.object.position.set(this.x, y, this.z);
    this.#shadow.position.y = groundY - y + 0.02;
  }

  #play(anim, flip) {
    if (anim === this.#anim && flip === this.#flip) return;
    this.#anim = anim;
    this.#flip = flip;
    this.#time = 0;
    this.#frame = -1;
  }

  #show(frame) {
    if (frame === this.#frame) return;
    this.#frame = frame;
    const col = frame % COLS;
    const row = Math.floor(frame / COLS);
    this.#texture.repeat.x = (this.#flip ? -1 : 1) / COLS;
    this.#texture.offset.set((col + (this.#flip ? 1 : 0)) / COLS, 1 - (row + 1) / ROWS);
  }
}
