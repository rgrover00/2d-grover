/** Reveal the welcome note's lines one by one (all at once with reduced motion). */
export function revealIntro(list = document.getElementById("note-list")) {
  if (!list) return;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  list.querySelectorAll("li").forEach((li, i) => {
    if (reduced) li.classList.add("is-visible");
    else li.style.animation = `revealLine 320ms ease-out ${200 + i * 900}ms forwards`;
  });
}
