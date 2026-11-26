import { QUALITY } from "../config.js";

/**
 * Adaptive resolution. Watches real frame times and nudges the renderer's
 * pixel ratio so the game stays locked to the display's refresh rate
 * (120 Hz on ProMotion screens) at the sharpest resolution that allows.
 *
 * The refresh interval is learned, not assumed: it is the shortest frame
 * seen. A step down is only kept if it made frames faster (otherwise the
 * display, not the GPU, was the limit), and a ratio that proved too slow
 * becomes a ceiling, so it never oscillates.
 */
export class Quality {
  #renderer;
  #ratio;
  #ceiling;
  #refresh = Infinity; // shortest frame seen, in seconds
  #frames = 0;
  #total = 0;
  #shortest = Infinity;
  #settle = 1; // windows to ignore after a change
  #goodWindows = 0;
  #probed = false;
  #check = null; // { ratio, average } before a step down, to see if it helped

  constructor(renderer, devicePixelRatio = window.devicePixelRatio || 1) {
    this.#renderer = renderer;
    this.#ceiling = Math.min(QUALITY.maxPixelRatio, devicePixelRatio);
    this.#ratio = Math.min(2, this.#ceiling);
    renderer.setPixelRatio(this.#ratio);
  }

  get pixelRatio() {
    return this.#ratio;
  }

  /** @param {number} delta seconds since the previous frame (uncapped) */
  sample(delta) {
    if (!(delta > 0) || delta > 0.25) return; // first frame, tab switch or hitch
    this.#frames++;
    this.#total += delta;
    this.#shortest = Math.min(this.#shortest, delta);
    if (this.#total < QUALITY.sampleSeconds) return;

    const average = this.#total / this.#frames;
    this.#refresh = Math.min(this.#refresh * 1.01, Math.max(this.#shortest, 1 / 240));
    this.#frames = 0;
    this.#total = 0;
    this.#shortest = Infinity;
    if (this.#settle > 0) {
      this.#settle--;
      return;
    }

    if (this.#check) {
      const before = this.#check;
      this.#check = null;
      if (average < before.average * 0.85) {
        this.#ceiling = this.#ratio; // the higher ratio really was too slow
      } else {
        this.#refresh = average; // no faster at lower resolution: the display is the limit
        this.#set(before.ratio);
      }
      return;
    }

    const slow = average > this.#refresh * QUALITY.slowFactor;
    // Never seen a frame faster than ~90 fps? Try a lower resolution once, to find
    // out whether the GPU or the display is holding it back.
    const probe = !this.#probed && average > 1 / 90;
    this.#probed = true;
    if ((slow || probe) && this.#ratio > QUALITY.minPixelRatio) {
      this.#goodWindows = 0;
      this.#check = { ratio: this.#ratio, average };
      // a probe drops further: half the pixels or so, enough to reach the next refresh tick
      this.#set(this.#ratio - QUALITY.step * (slow ? 1 : 2));
    } else if (!slow && average < this.#refresh * 1.08 && ++this.#goodWindows >= 3) {
      this.#goodWindows = 0;
      this.#set(this.#ratio + QUALITY.step);
    }
  }

  #set(ratio) {
    const next = Math.min(this.#ceiling, Math.max(QUALITY.minPixelRatio, ratio));
    if (next === this.#ratio) return;
    this.#ratio = next;
    this.#settle = 1;
    this.#renderer.setPixelRatio(next); // also resizes the drawing buffer
  }
}
