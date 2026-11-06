import * as THREE from "three";
import { CHUNK_RADIUS, COLORS, PLAYER, STOREY_HEIGHT } from "../config.js";
import { DIALOGUE } from "../content/dialogue.js";
import { openDialogue } from "../ui/dialogue.js";
import { floorLabel, setFloorLabel } from "../ui/hud.js";
import { CameraRig } from "./CameraRig.js";
import { Input } from "./Input.js";
import { Player } from "./Player.js";
import { moveWithCollisions, overlaps } from "./physics.js";
import { ChunkManager } from "./world/ChunkManager.js";
import { createGroundFn, createHeightFn } from "./world/height.js";
import { loadFloors } from "./world/loadFloors.js";

const MAX_FRAME_TIME = 0.1; // seconds; longer frames (tab switch, hitch) are capped
const TOUCH_PADDING = 0.06; // how close counts as "walked into" an object

export class Game {
  #canvas;
  #renderer;
  #scene = new THREE.Scene();
  #rig = new CameraRig();
  #timer = new THREE.Timer();
  #reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  #player;
  #chunks;
  #input;
  #heightAt;
  #groundAt;
  #heading = "down"; // last vertical direction walked, for the floor label
  #labelY = NaN;
  #labelHeading = null;
  #inDialogue = false;
  #touching = new Set();
  #touchingNext = new Set();

  constructor(canvas) {
    this.#canvas = canvas;
    this.#renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.#renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

    const scene = this.#scene;
    scene.background = new THREE.Color(COLORS.background);
    scene.fog = new THREE.Fog(COLORS.background, 16, 34);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3a48, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(4, 10, 6);
    scene.add(sun);

    window.addEventListener("resize", () => this.#resize());
    this.#resize();
  }

  async start() {
    const [floors, player] = await Promise.all([
      loadFloors({ anisotropy: this.#renderer.capabilities.getMaxAnisotropy() }),
      Player.create(),
    ]);
    this.#player = player;
    this.#heightAt = createHeightFn(floors[0].depth);
    this.#groundAt = createGroundFn(floors[0].depth);
    this.#chunks = new ChunkManager(this.#scene, floors, { radius: CHUNK_RADIUS });

    const spawn = floors[0].spawn ?? { x: floors[0].width / 2, z: floors[0].depth / 2 };
    player.x = spawn.x;
    player.z = spawn.z;
    this.#scene.add(player.object);
    this.#chunks.update(player.z);
    this.#rig.snap(player.x, this.#heightAt(player.z) + 0.5, player.z);

    this.#input = new Input(this.#canvas, this.#rig.camera, () => this.#chunks.walkables);
    this.#timer.connect(document); // pauses cleanly while the tab is hidden
    this.#renderer.setAnimationLoop((timestamp) => this.#tick(timestamp));

    if (import.meta.env.DEV) this.#exposeForDebugging();
  }

  #tick(timestamp) {
    this.#timer.update(timestamp);
    const dt = Math.min(this.#timer.getDelta(), MAX_FRAME_TIME);
    const player = this.#player;

    if (!this.#inDialogue) {
      const groundY = this.#heightAt(player.z);
      const move = this.#input.read(PLAYER.speed * dt, player, groundY);
      if (move.direction) {
        player.walk(move.direction);
        moveWithCollisions(player, move.dx, move.dz, this.#chunks.colliders);
        if (move.dz) this.#heading = move.dz < 0 ? "up" : "down";
      } else {
        player.idle();
      }
    }

    this.#chunks.update(player.z);
    this.#checkInteractions();

    const y = this.#heightAt(player.z);
    player.update(dt, y, this.#groundAt(player.z));
    if (y !== this.#labelY || this.#heading !== this.#labelHeading) {
      this.#labelY = y;
      this.#labelHeading = this.#heading;
      setFloorLabel(floorLabel(-y / STOREY_HEIGHT, (i) => this.#chunks.floorAt(i), this.#heading));
    }
    this.#chunks.animate(this.#timer.getElapsed(), !this.#reducedMotion.matches);
    this.#rig.follow(dt, player.x, y + 0.5, player.z);
    this.#renderer.render(this.#scene, this.#rig.camera);
  }

  /** Walking into a named object opens its dialogue, once per touch. */
  #checkInteractions() {
    const next = this.#touchingNext;
    next.clear();
    for (const it of this.#chunks.interactables) {
      if (!overlaps(this.#player, it, TOUCH_PADDING)) continue;
      next.add(it.key);
      if (this.#touching.has(it.key) || this.#inDialogue) continue;
      const text = DIALOGUE[it.name];
      if (!text) continue;
      this.#inDialogue = true;
      this.#input.reset();
      this.#player.idle();
      openDialogue(text).then(() => (this.#inDialogue = false));
    }
    [this.#touching, this.#touchingNext] = [next, this.#touching];
  }

  #resize() {
    const { innerWidth: w, innerHeight: h } = window;
    this.#renderer.setSize(w, h);
    this.#rig.resize(w, h);
  }

  #exposeForDebugging() {
    const game = this;
    window.__game = {
      THREE,
      renderer: this.#renderer,
      scene: this.#scene,
      camera: this.#rig.camera,
      player: this.#player,
      chunks: this.#chunks,
      heightAt: this.#heightAt,
      get inDialogue() {
        return game.#inDialogue;
      },
    };
  }
}
