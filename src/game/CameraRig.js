import * as THREE from "three";
import { CAMERA } from "../config.js";

/** A ¾ view from above that follows a point with smooth, frame-rate independent damping. */
export class CameraRig {
  camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.1, 100);

  #target = new THREE.Vector3();
  #offset = new THREE.Vector3(...CAMERA.offset);
  #scale = 1;

  resize(width, height) {
    this.camera.aspect = width / height;
    this.#scale = this.camera.aspect < 1 ? CAMERA.portraitScale : 1;
    this.camera.updateProjectionMatrix();
  }

  /** Jump straight to a point (no easing), e.g. on start. */
  snap(x, y, z) {
    this.#target.set(x, y, z);
    this.#apply();
  }

  follow(dt, x, y, z) {
    const t = this.#target;
    const { damp } = THREE.MathUtils;
    t.set(
      damp(t.x, x, CAMERA.damping, dt),
      damp(t.y, y, CAMERA.damping, dt),
      damp(t.z, z, CAMERA.damping, dt)
    );
    this.#apply();
  }

  #apply() {
    this.camera.position.copy(this.#target).addScaledVector(this.#offset, this.#scale);
    this.camera.lookAt(this.#target);
  }
}
