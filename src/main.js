import * as THREE from "three";
import { dialogueData, PLAYER_SPEED } from "./constants";
import { displayDialogue } from "./utils";
import { loadFloors, createChunkManager, createHeightFn } from "./world";
import { createPlayer } from "./player";

// ==========================================
// 1. RENDERER, SCENE, CAMERA
// ==========================================
const canvas = document.getElementById("game");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1d1d1d);
scene.fog = new THREE.Fog(0x1d1d1d, 16, 34);
scene.add(new THREE.HemisphereLight(0xffffff, 0x3a3a48, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.4);
sun.position.set(4, 10, 6);
scene.add(sun);

const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
const CAMERA_OFFSET = new THREE.Vector3(0, 8.5, 8);

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// ==========================================
// 2. GAME
// ==========================================
async function start() {
  const [loadedFloors, player] = await Promise.all([loadFloors(), createPlayer()]);
  const floorLabel = document.getElementById("floor-indicator");
  const heightAt = createHeightFn(loadedFloors[0].depth);

  const chunks = createChunkManager(scene, loadedFloors, {
    onChange: (index, floor) => {
      if (floorLabel) floorLabel.textContent = `Floor ${-index} · ${floor.name}`;
    },
  });

  const spawn = loadedFloors[0].spawn ?? { x: loadedFloors[0].width / 2, z: 8 };
  player.x = spawn.x;
  player.z = spawn.z;
  scene.add(player.object);
  chunks.update(player.z);

  const input = setupInputs(player, chunks, heightAt);
  const lookTarget = new THREE.Vector3(player.x, heightAt(player.z), player.z);
  let touching = new Set();

  const timer = new THREE.Timer();
  renderer.setAnimationLoop((timestamp) => {
    timer.update(timestamp);
    const dt = Math.min(timer.getDelta(), 1 / 30);
    const t = timer.getElapsed();

    if (!player.isInDialogue) {
      const { dx, dz } = input.movement(dt);
      if (dx || dz) movePlayer(player, dx, dz, chunks.nearby(player.z).boxes);
    }
    chunks.update(player.z);
    touching = checkInteractions(player, chunks, touching);

    const y = heightAt(player.z);
    player.object.position.set(player.x, y, player.z);
    player.update(dt);

    for (const gem of chunks.gems()) {
      gem.rotation.y = t * 1.5;
      gem.position.y = gem.userData.baseY + Math.sin(t * 2.5 + gem.position.x) * 0.08;
    }

    // Camera: smooth follow, a little further back on portrait screens.
    const k = 1 - Math.exp(-dt * 6);
    lookTarget.lerp(new THREE.Vector3(player.x, y + 0.5, player.z), k);
    const offset = CAMERA_OFFSET.clone().multiplyScalar(camera.aspect < 1 ? 1.5 : 1);
    camera.position.copy(lookTarget).add(offset);
    camera.lookAt(lookTarget);

    renderer.render(scene, camera);
  });

  if (import.meta.env.DEV) window.__game = { THREE, scene, camera, player, chunks, heightAt };
}

start();

// ==========================================
// 3. HELPERS
// ==========================================

const overlaps = (p, b, pad = 0) =>
  p.x + p.halfSize + pad > b.x0 &&
  p.x - p.halfSize - pad < b.x1 &&
  p.z + p.halfSize + pad > b.z0 &&
  p.z - p.halfSize - pad < b.z1;

// Axis-separated AABB movement against the map's boundary boxes.
function movePlayer(player, dx, dz, boxes) {
  const eps = 1e-4;
  player.x += dx;
  for (const b of boxes) {
    if (!overlaps(player, b)) continue;
    player.x = dx > 0 ? b.x0 - player.halfSize - eps : b.x1 + player.halfSize + eps;
  }
  player.z += dz;
  for (const b of boxes) {
    if (!overlaps(player, b)) continue;
    player.z = dz > 0 ? b.z0 - player.halfSize - eps : b.z1 + player.halfSize + eps;
  }
}

// Walking into a named object opens its dialogue (once per touch).
function checkInteractions(player, chunks, previous) {
  const now = new Set();
  for (const it of chunks.nearby(player.z).interactables) {
    if (!overlaps(player, it, 0.06)) continue;
    now.add(it.key);
    if (previous.has(it.key) || player.isInDialogue) continue;
    const text = dialogueData[it.name];
    if (!text) continue;
    player.isInDialogue = true;
    player.idle();
    displayDialogue(text, () => (player.isInDialogue = false));
  }
  return now;
}

function setupInputs(player, chunks, heightAt) {
  const keys = new Set();
  const KEYMAP = {
    ArrowLeft: "left", KeyA: "left",
    ArrowRight: "right", KeyD: "right",
    ArrowUp: "up", KeyW: "up",
    ArrowDown: "down", KeyS: "down",
  };
  window.addEventListener("keydown", (e) => {
    const dir = KEYMAP[e.code];
    if (!dir) return;
    keys.add(dir);
    if (e.code.startsWith("Arrow")) e.preventDefault();
  });
  window.addEventListener("keyup", (e) => {
    const dir = KEYMAP[e.code];
    if (!dir) return;
    keys.delete(dir);
    player.idle();
  });
  window.addEventListener("blur", () => keys.clear());

  // Wheel / trackpad: scrolling walks the player up or down.
  let scrollBudget = 0; // tiles still to walk; negative = up (north)
  canvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      if (player.isInDialogue) return;
      scrollBudget = THREE.MathUtils.clamp(scrollBudget + e.deltaY / 60, -6, 6);
    },
    { passive: false }
  );

  // Click / tap and hold: walk toward the pointer on the floor.
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let pointer = null; // { x, y } in client px while held
  canvas.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    pointer = { x: e.clientX, y: e.clientY };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (pointer) pointer = { x: e.clientX, y: e.clientY };
  });
  const release = () => {
    if (!pointer) return;
    pointer = null;
    player.idle();
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);

  function pointerTarget() {
    ndc.set((pointer.x / window.innerWidth) * 2 - 1, -(pointer.y / window.innerHeight) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(chunks.walkables(), false)[0];
    if (hit) return hit.point;
    // Off the floor (the void): aim at the player's own height instead.
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -heightAt(player.z));
    return raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  }

  function walk(dir, dt) {
    const step = PLAYER_SPEED * dt;
    player.direction = dir;
    if (dir === "left") player.play("walk-side", true);
    else if (dir === "right") player.play("walk-side", false);
    else player.play(dir === "up" ? "walk-up" : "walk-down");
    return {
      dx: dir === "left" ? -step : dir === "right" ? step : 0,
      dz: dir === "up" ? -step : dir === "down" ? step : 0,
    };
  }

  return {
    movement(dt) {
      if (player.isInDialogue) {
        scrollBudget = 0;
        return { dx: 0, dz: 0 };
      }

      if (pointer) {
        scrollBudget = 0;
        const target = pointerTarget();
        if (!target) return { dx: 0, dz: 0 };
        const vx = target.x - player.x;
        const vz = target.z - player.z;
        const dist = Math.hypot(vx, vz);
        if (dist < 0.1) {
          player.idle();
          return { dx: 0, dz: 0 };
        }
        const step = Math.min(dist, PLAYER_SPEED * dt);
        const dir =
          Math.abs(vz) > Math.abs(vx) ? (vz < 0 ? "up" : "down") : vx < 0 ? "left" : "right";
        walk(dir, dt);
        return { dx: (vx / dist) * step, dz: (vz / dist) * step };
      }

      // Strict 4-way keyboard movement, as in 2D: exactly one direction.
      if (keys.size === 1) {
        scrollBudget = 0;
        return walk([...keys][0], dt);
      }
      if (keys.size > 1) return { dx: 0, dz: 0 };

      if (scrollBudget !== 0) {
        const dir = scrollBudget < 0 ? "up" : "down";
        const step = PLAYER_SPEED * dt;
        const move = walk(dir, dt);
        scrollBudget = Math.abs(scrollBudget) <= step ? 0 : scrollBudget - Math.sign(scrollBudget) * step;
        if (scrollBudget === 0) player.idle();
        return move;
      }
      return { dx: 0, dz: 0 };
    },
  };
}
