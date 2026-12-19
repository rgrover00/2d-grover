import * as THREE from "three";
import { CAMERA, CHUNK_RADIUS, COLORS, PLAYER, STOREY_HEIGHT } from "../config.js";
import { DIALOGUE } from "../content/dialogue.js";
import { openDialogue } from "../ui/dialogue.js";
import { haptic } from "../ui/haptics.js";
import { floorLabel, setFloorLabel } from "../ui/hud.js";
import { setIntroOpen } from "../ui/intro.js";
import { CameraRig } from "./CameraRig.js";
import { Input } from "./Input.js";
import { Navigator } from "./Navigator.js";
import { Player } from "./Player.js";
import { Quality } from "./Quality.js";
import { TapMarker } from "./TapMarker.js";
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
  #quality;
  #marker = new TapMarker();
  #lastTimestamp = 0;
  #walked = false;
  #reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  #player;
  #chunks;
  #input;
  #heightAt;
  #groundAt;
  #navigator;
  #heading = "down"; // last vertical direction walked, for the floor label
  #labelY = NaN;
  #labelHeading = null;
  #inDialogue = false;
  #touching = new Set();
  #touchingNext = new Set();

  constructor(canvas) {
    this.#canvas = canvas;
    this.#renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    this.#quality = new Quality(this.#renderer);

    const scene = this.#scene;
    scene.background = new THREE.Color(COLORS.background);
    scene.fog = new THREE.Fog(COLORS.background, 16, 34); // range follows the camera, see #tick
    scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3a48, 2.2));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(4, 10, 6);
    scene.add(sun, this.#marker.object);

    // The canvas's own size, not the window's: catches folding / unfolding,
    // rotation and browser toolbars, and reports exact sizes without layout reads.
    new ResizeObserver(([entry]) => {
      const { inlineSize: w, blockSize: h } = entry.contentBoxSize[0];
      this.#resize(w, h);
    }).observe(canvas);
    this.#resize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight);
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

    this.#navigator = new Navigator(player);
    this.#input = new Input(this.#canvas, this.#rig.camera, () => this.#chunks.pickables, {
      onTap: haptic,
      findPath: (from, to) => this.#navigator.findPath(from, to, this.#chunks.colliders, this.#chunks.bounds),
    });
    this.#timer.connect(document); // pauses cleanly while the tab is hidden
    this.#renderer.setAnimationLoop((timestamp) => this.#tick(timestamp));

    if (import.meta.env.DEV) this.#exposeForDebugging();
  }

  #tick(timestamp) {
    this.#timer.update(timestamp);
    const dt = Math.min(this.#timer.getDelta(), MAX_FRAME_TIME);
    const player = this.#player;
    this.#quality.sample((timestamp - this.#lastTimestamp) / 1000);
    this.#lastTimestamp = timestamp;

    if (!this.#inDialogue) {
      const groundY = this.#heightAt(player.z);
      const move = this.#input.read(PLAYER.speed * dt, player, groundY);
      if (move.direction) {
        player.walk(move.direction);
        moveWithCollisions(player, move.dx, move.dz, this.#chunks.colliders);
        if (move.dz) this.#heading = move.dz < 0 ? "up" : "down";
        if (!this.#walked) {
          this.#walked = true;
          setIntroOpen(false); // first steps: tuck the welcome note away
        }
      } else {
        player.idle();
      }
    }

    this.#chunks.update(player.z);
    this.#checkInteractions();

    const y = this.#heightAt(player.z);
    // the shadow rests on the highest step it covers, so no step edge cuts it
    const r = player.shadowRadius;
    const ground = Math.max(this.#groundAt(player.z - r), this.#groundAt(player.z), this.#groundAt(player.z + r));
    player.update(dt, y, ground);
    if (y !== this.#labelY || this.#heading !== this.#labelHeading) {
      this.#labelY = y;
      this.#labelHeading = this.#heading;
      setFloorLabel(floorLabel(-y / STOREY_HEIGHT, (i) => this.#chunks.floorAt(i), this.#heading));
    }
    const motion = !this.#reducedMotion.matches;
    const elapsed = this.#timer.getElapsed();
    this.#chunks.animate(elapsed, motion);
    const destination = this.#input.destination;
    if (destination) destination.y = this.#heightAt(destination.z);
    this.#marker.update(destination, elapsed, dt, motion);
    this.#rig.follow(dt, player.x, y + 0.5, player.z, motion);
    const fog = this.#scene.fog;
    fog.near = this.#rig.distance + CAMERA.fog[0];
    fog.far = this.#rig.distance + CAMERA.fog[1];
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
      this.#input.enabled = false;
      this.#player.idle();
      openDialogue(text).then(() => {
        this.#inDialogue = false;
        this.#input.enabled = true;
      });
    }
    [this.#touching, this.#touchingNext] = [next, this.#touching];
  }

  #resize(w, h) {
    if (!w || !h) return;
    this.#renderer.setSize(w, h, false); // CSS sizes the canvas

    this.#rig.resize(w, h);
  }

  #exposeForDebugging() {
    const game = this;
    window.__game = {
      THREE,
      renderer: this.#renderer,
      quality: this.#quality,
      input: this.#input,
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
