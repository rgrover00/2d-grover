const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/** Reveal the welcome note's lines one by one (all at once with reduced motion). */
export function revealIntro(list = document.getElementById("note-list")) {
  if (!list) return;
  list.querySelectorAll("li").forEach((li, i) => {
    if (reducedMotion.matches) li.classList.add("is-visible");
    else li.style.animation = `revealLine 320ms ease-out ${200 + i * 900}ms forwards`;
  });

  const note = document.querySelector(".note");
  const help = document.getElementById("help");
  help?.addEventListener("click", () => setIntroOpen(note.dataset.state === "collapsed"));
}

/**
 * Show or tuck away the welcome note. Once the player starts walking it gets
 * out of the way (on a small cover screen it would hide a third of the room);
 * the help button brings it back.
 */
export function setIntroOpen(open) {
  const note = document.querySelector(".note");
  const help = document.getElementById("help");
  if (!note || !help) return;
  note.dataset.state = open ? "open" : "collapsed";
  help.setAttribute("aria-expanded", String(open));
  if (open) note.querySelectorAll("li").forEach((li) => li.classList.add("is-visible"));
}
