const TYPE_SPEED_MS = 15;
const ARM_DELAY_MS = 50; // ignore the click that walked the player into the object

let ui = null;

function getUI() {
  if (ui) return ui;
  const box = document.getElementById("textbox");
  const hint = document.createElement("div");
  hint.id = "continue-hint";
  hint.textContent = "Tap to continue…";
  box.appendChild(hint);
  ui = {
    container: document.getElementById("textbox-container"),
    box,
    text: document.getElementById("dialogue"),
    close: document.getElementById("close"),
    hint,
  };
  return ui;
}

/**
 * Show a line of dialogue with a typewriter effect.
 * Click / Enter / Space finishes the typing, then closes it.
 * @param {string} text
 * @returns {Promise<void>} resolves when the dialogue closes
 */
export function openDialogue(text) {
  const { container, box, text: textEl, close, hint } = getUI();
  const abort = new AbortController();
  const { signal } = abort;

  container.hidden = false;
  hint.classList.remove("is-visible");
  textEl.textContent = "";

  return new Promise((resolve) => {
    let index = 0;
    let typing = true;

    const finishTyping = () => {
      clearInterval(interval);
      typing = false;
      textEl.textContent = text;
      hint.classList.add("is-visible");
    };
    const interval = setInterval(() => {
      if (index < text.length) textEl.textContent += text[index++];
      else finishTyping();
    }, TYPE_SPEED_MS);

    const closeDialogue = () => {
      clearInterval(interval);
      abort.abort();
      container.hidden = true;
      textEl.textContent = "";
      resolve();
    };
    const interact = () => (typing ? finishTyping() : closeDialogue());

    close.addEventListener("click", (e) => {
      e.stopPropagation();
      closeDialogue();
    }, { signal });
    window.addEventListener("keydown", (e) => {
      if (e.code === "Enter" || e.code === "Space") {
        e.preventDefault();
        interact();
      }
    }, { signal });
    setTimeout(() => {
      if (!signal.aborted) box.addEventListener("click", interact, { signal });
    }, ARM_DELAY_MS);
  });
}
