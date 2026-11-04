import * as THREE from "three";
import { pixelTexture } from "./world";

// Same spritesheet frames the 2D game used (39 x 31 frames of 16 px).
const COLS = 39;
const ROWS = 31;
const ANIMS = {
  "idle-down": { from: 936, to: 936 },
  "walk-down": { from: 936, to: 939 },
  "idle-side": { from: 975, to: 975 },
  "walk-side": { from: 975, to: 978 },
  "idle-up": { from: 1014, to: 1014 },
  "walk-up": { from: 1014, to: 1017 },
};
const FPS = 8;

export async function createPlayer() {
  const texture = pixelTexture(await new THREE.TextureLoader().loadAsync("./spritesheet.png"));
  texture.repeat.set(1 / COLS, 1 / ROWS);

  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, alphaTest: 0.5 })
  );
  sprite.center.set(0.5, 0.06); // stand on the feet, not the middle
  sprite.scale.set(1.15, 1.15, 1);

  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.28, 20).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.35, depthWrite: false })
  );

  const object = new THREE.Group();
  object.add(shadow, sprite);
  shadow.position.y = 0.02;

  let anim = "idle-down";
  let time = 0;
  let flipX = false;

  function setFrame(frame) {
    const col = frame % COLS;
    const row = Math.floor(frame / COLS);
    texture.repeat.x = (flipX ? -1 : 1) / COLS;
    texture.offset.set((col + (flipX ? 1 : 0)) / COLS, 1 - (row + 1) / ROWS);
  }

  const player = {
    object,
    x: 0,
    z: 0,
    halfSize: 0.3125, // 10 px collider, as in 2D
    direction: "down",
    isInDialogue: false,
    play(name, flip = flipX) {
      if (name === anim && flip === flipX) return;
      anim = name;
      flipX = flip;
      time = 0;
      setFrame(ANIMS[anim].from);
    },
    idle() {
      if (this.direction === "down") this.play("idle-down");
      else if (this.direction === "up") this.play("idle-up");
      else this.play("idle-side");
    },
    curAnim: () => anim,
    update(dt) {
      time += dt;
      const { from, to } = ANIMS[anim];
      setFrame(from + (Math.floor(time * FPS) % (to - from + 1)));
    },
  };
  setFrame(ANIMS[anim].from);
  return player;
}
