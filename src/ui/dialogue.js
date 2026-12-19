import { haptic } from "./haptics.js";

const CHARS_PER_SECOND = 66;
const ARM_DELAY_MS = 150; // ignore the tap that walked the player into the object
const DISMISS_DRAG_PX = 80; // drag the sheet down this far (or flick it) to close
const DISMISS_VELOCITY = 0.6; // px per ms
const CLOSE_FALLBACK_MS = 400;

const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let ui = null;

function getUI() {
  if (ui) return ui;
  const sheet = document.getElementById("textbox");
  const hint = document.createElement("div");
  hint.id = "continue-hint";
  hint.textContent = "Tap to continue…";
  sheet.querySelector(".btn-container").prepend(hint);
  ui = {
    scrim: document.getElementById("textbox-container"),
    sheet,
    text: document.getElementById("dialogue"),
    close: document.getElementById("close"),
    hint,
  };
  return ui;
}

/** Wait for the sheet's slide-out transition (or a fallback timeout). */
function afterTransition(el) {
  if (reducedMotion.matches) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      el.removeEventListener("transitionend", done);
      resolve();
    };
    const timer = setTimeout(done, CLOSE_FALLBACK_MS);
    el.addEventListener("transitionend", done);
  });
}

/**
 * Show a line of dialogue in a bottom sheet with a typewriter effect.
 * Tap anywhere / Enter / Space: finish the typing, then close.
 * Escape, the Close button, or dragging the sheet down: close right away.
 * @param {string} text
 * @returns {Promise<void>} resolves when the dialogue has closed
 */
export function openDialogue(text) {
  const { scrim, sheet, text: textEl, close, hint } = getUI();
  const abort = new AbortController();
  const { signal } = abort;

  scrim.hidden = false;
  hint.classList.remove("is-visible");
  textEl.textContent = "";
  sheet.style.transform = "";
  // next frame, so the slide-up transition runs from the hidden state
  requestAnimationFrame(() => requestAnimationFrame(() => (scrim.dataset.state = "open")));

  return new Promise((resolve) => {
    let typing = !reducedMotion.matches;
    let armed = false;
    let closing = false;
    let frame = 0;
    let start = 0;

    const finishTyping = () => {
      cancelAnimationFrame(frame);
      typing = false;
      textEl.textContent = text;
      hint.classList.add("is-visible");
    };

    // Typewriter on the display's own frame clock: smooth at 60 or 120 Hz,
    // and it pauses with the page instead of piling up timer callbacks.
    const type = (now) => {
      start ||= now;
      const shown = Math.min(text.length, Math.floor(((now - start) / 1000) * CHARS_PER_SECOND));
      if (shown !== textEl.textContent.length) textEl.textContent = text.slice(0, shown);
      if (shown < text.length) frame = requestAnimationFrame(type);
      else finishTyping();
    };
    if (typing) frame = requestAnimationFrame(type);
    else finishTyping();

    const closeDialogue = async () => {
      if (closing) return;
      closing = true;
      cancelAnimationFrame(frame);
      abort.abort();
      scrim.dataset.state = "closed";
      await afterTransition(sheet);
      scrim.hidden = true;
      sheet.style.transform = "";
      textEl.textContent = "";
      resolve();
    };
    const interact = () => {
      if (!armed) return;
      if (typing) finishTyping();
      else closeDialogue();
    };

    close.addEventListener("click", (e) => {
      e.stopPropagation();
      haptic();
      closeDialogue();
    }, { signal });

    window.addEventListener("keydown", (e) => {
      if (e.code === "Escape") closeDialogue();
      else if (e.code === "Enter" || e.code === "Space") {
        e.preventDefault();
        interact();
      }
    }, { signal });

    // Tap anywhere advances; dragging the sheet down dismisses it.
    let drag = null;
    scrim.addEventListener("pointerdown", (e) => {
      if (e.target === close || !e.isPrimary) return;
      drag = { y: e.clientY, t: e.timeStamp, dy: 0, onSheet: sheet.contains(e.target) };
      if (drag.onSheet) sheet.setPointerCapture(e.pointerId);
    }, { signal });
    scrim.addEventListener("pointermove", (e) => {
      if (!drag?.onSheet) return;
      drag.dy = Math.max(0, e.clientY - drag.y);
      sheet.style.transition = "none";
      sheet.style.transform = `translateY(${drag.dy}px)`;
    }, { signal });
    const release = (e) => {
      if (!drag) return;
      const { dy, t } = drag;
      drag = null;
      sheet.style.transition = "";
      const velocity = dy / Math.max(1, e.timeStamp - t);
      if (dy > DISMISS_DRAG_PX || (dy > 20 && velocity > DISMISS_VELOCITY)) {
        haptic();
        closeDialogue();
      } else {
        sheet.style.transform = "";
        if (dy < 8) interact();
      }
    };
    scrim.addEventListener("pointerup", release, { signal });
    scrim.addEventListener("pointercancel", () => {
      drag = null;
      sheet.style.transition = "";
      sheet.style.transform = "";
    }, { signal });

    setTimeout(() => (armed = true), ARM_DELAY_MS);
  });
}
