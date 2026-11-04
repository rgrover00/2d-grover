const label = document.getElementById("floor-indicator");

/** Floors count up as you climb: index 0 is floor 0, index 1 is one floor down. */
export function setFloorLabel(index, name) {
  if (label) label.textContent = `Floor ${-index || 0} · ${name}`;
}
