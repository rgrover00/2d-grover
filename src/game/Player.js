import * as THREE from "three";
import { PLAYER } from "../config.js";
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

/** The player: the original pixel-art sprite standing upright, with a blob shadow. */
export class Player {
  x = 0;
  z = 0;
  halfSize = PLAYER.halfSize;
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

    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, alphaTest: 0.5 }));
    sprite.center.set(0.5, 0.06); // stand on the feet
    sprite.scale.set(1.15, 1.15, 1);
    sprite.renderOrder = 2; // after the shadow

    // Drawn over whatever is under the player, so stair edges never cut it.
    this.#shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.28, 20).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
        depthTest: false,
      })
    );
    this.#shadow.renderOrder = 1;

    this.object.add(this.#shadow, sprite);
    this.#show(ANIMS[this.#anim][0]);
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
   * @param {number} groundY the surface right under the feet (the step), for the shadow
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
