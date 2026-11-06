const label = document.getElementById("floor-indicator");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
let current = "";

/** "-0" never shows; index 0 is floor 0, index 1 is one floor down. */
const floorNumber = (index) => -index || 0;

/**
 * Floor label text for a position.
 * @param {number} level continuous floor index: whole numbers on a floor, in between on the stairs
 * @param {(index: number) => {name: string}} floorAt
 * @param {"up" | "down"} heading last vertical direction walked
 */
export function floorLabel(level, floorAt, heading) {
  const rounded = Math.round(level);
  if (Math.abs(level - rounded) < 1e-6) return `Floor ${floorNumber(rounded)} · ${floorAt(rounded).name}`;
  const upper = Math.floor(level);
  const lower = upper + 1;
  return heading === "up"
    ? `Floor ${floorNumber(lower)} ↑ ${floorNumber(upper)}`
    : `Floor ${floorNumber(upper)} ↓ ${floorNumber(lower)}`;
}

/** Update the floor indicator; only touches the DOM when the text changes. */
export function setFloorLabel(text) {
  if (!label || text === current) return;
  current = text;
  label.textContent = text;
  if (!reducedMotion.matches) {
    label.animate(
      [
        { opacity: 0.4, transform: "translateY(3px)" },
        { opacity: 1, transform: "none" },
      ],
      { duration: 220, easing: "ease-out" }
    );
  }
}
