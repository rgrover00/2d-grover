import * as THREE from "three";
import { CAMERA } from "../config.js";

const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(CAMERA.fov / 2));

/**
 * How far to pull back for an aspect ratio. Narrow screens (a folded phone's
 * cover display) need more distance to show the same width of the floor as a
 * wide one; this is continuous, so unfolding never jumps between two framings.
 */
function zoomFor(aspect) {
  const fits = (tanHalfFov * CAMERA.fitAspect) / (tanHalfFov * aspect);
  return THREE.MathUtils.clamp(fits, 1, CAMERA.maxZoom);
}

/** A ¾ view from above that follows a point with smooth, frame-rate independent damping. */
export class CameraRig {
  camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, 0.1, 100);

  #target = new THREE.Vector3();
  #offset = new THREE.Vector3(...CAMERA.offset);
  #zoom = 1;
  #zoomTarget = 1;

  /** Distance from the camera to the point it follows. */
  get distance() {
    return this.#offset.length() * this.#zoom;
  }

  resize(width, height) {
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.#zoomTarget = zoomFor(this.camera.aspect);
  }

  /** Jump straight to a point (no easing), e.g. on start. */
  snap(x, y, z) {
    this.#target.set(x, y, z);
    this.#zoom = this.#zoomTarget;
    this.#apply();
  }

  follow(dt, x, y, z, smooth = true) {
    const t = this.#target;
    const { damp } = THREE.MathUtils;
    const k = CAMERA.damping;
    t.set(damp(t.x, x, k, dt), damp(t.y, y, k, dt), damp(t.z, z, k, dt));
    // fold / unfold / rotate: glide to the new framing instead of cutting
    this.#zoom = smooth ? damp(this.#zoom, this.#zoomTarget, CAMERA.zoomDamping, dt) : this.#zoomTarget;
    this.#apply();
  }

  #apply() {
    this.camera.position.copy(this.#target).addScaledVector(this.#offset, this.#zoom);
    this.camera.lookAt(this.#target);
  }
}
