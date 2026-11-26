// World units: 1 unit = 1 map tile (16 px). Map x -> world X, map y -> world Z.
export const TILE_PX = 16;

export const STOREY_HEIGHT = 3; // drop from one floor to the next
export const WALL_HEIGHT = 1.6; // back and side walls
export const LEDGE_HEIGHT = 0.3; // front edges, kept low so they never hide the room
export const WALL_THICKNESS = 0.25;
export const STEPS_PER_TILE = 4; // stair treads per tile of run (finer steps = smoother walk)

export const PLAYER = {
  speed: 4, // tiles per second
  halfSize: 0.3125, // 10 px collider, as in the 2D game
};

export const CAMERA = {
  fov: 45,
  offset: [0, 8.5, 8], // from the player, in tiles
  fitAspect: 1.15, // screens narrower than this pull back to show the same width ...
  maxZoom: 1.6, // ... up to this much further away (tall phone screens)
  damping: 8, // higher = tighter follow
  zoomDamping: 5, // how quickly the framing settles after a fold, unfold or rotate
  fog: [6, 22], // fog starts / ends this far beyond the followed point
};

// Adaptive resolution: render as sharp as the device can hold at its refresh rate.
export const QUALITY = {
  maxPixelRatio: 3, // iPhone-class OLED panels are 3x
  minPixelRatio: 1,
  step: 0.25,
  sampleSeconds: 1, // judge performance over this window
  slowFactor: 1.3, // frames this much longer than the refresh interval are "slow"
};

// How many floors to keep built above and below the player.
export const CHUNK_RADIUS = 2;

// Floor-map contract (every floor must follow it):
// - Tile rows LEVEL.top .. LEVEL.bottom-1 are flat floor. Row LEVEL.top holds
//   the rooms' back walls, which are raised into 3D walls with the art on them.
// - The stairwell (tile columns STAIR.x0 .. STAIR.x1-1) is open at the top and
//   bottom edge; outside the flat rows it becomes stairs down to the next floor.
// - Every other edge of the floor art gets a wall (sides) or a ledge (front).
export const LEVEL = { top: 4, bottom: 11 };
export const STAIR = { x0: 11, x1: 14 };

export const COLORS = {
  background: 0x1d1d1d,
  slab: 0x2b2b31,
  wall: 0x767682,
  wallCap: 0x3b3b44,
  ledge: 0x55555e,
  step: 0x5a5a5c,
  rail: 0x8b8b96,
  gem: 0xffcc00,
};

// Floors stack forever in both directions, repeating this list.
// The PNG is the art; the Tiled JSON supplies the `boundaries` and `spawnpoints` layers.
// Add a floor by dropping its PNG + Tiled JSON in /public and listing it here.
export const FLOORS = [{ name: "Home", art: "./map.png", map: "./map.json" }];
