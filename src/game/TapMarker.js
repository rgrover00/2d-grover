import * as THREE from "three";
import { COLORS } from "../config.js";

const FADE = 10; // how quickly it fades in / out

/** A gold ring that pulses where a tap sent the player, and fades when they arrive. */
export class TapMarker {
  object;
  #material;
  #opacity = 0;

  constructor() {
    this.#material = new THREE.MeshBasicMaterial({
      color: COLORS.gem,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true, // lies on the floor art: always draw on top of it
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -8,
    });
    this.object = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 32).rotateX(-Math.PI / 2), this.#material);
    this.object.renderOrder = 1;
    this.object.visible = false;
  }

  /**
   * @param {THREE.Vector3 | null} destination
   * @param {number} time elapsed seconds, for the pulse
   */
  update(destination, time, dt, motion = true) {
    if (destination) this.object.position.set(destination.x, destination.y + 0.03, destination.z);
    this.#opacity = THREE.MathUtils.damp(this.#opacity, destination ? 0.9 : 0, FADE, dt);
    this.object.visible = this.#opacity > 0.01;
    if (!this.object.visible) return;
    this.#material.opacity = this.#opacity;
    this.object.scale.setScalar(motion ? 1 + Math.sin(time * 8) * 0.12 : 1);
  }
}
