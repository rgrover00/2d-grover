/**
 * A light haptic tick. Call it only from inside a user gesture handler
 * (click, pointerup): browsers ignore haptics outside one.
 *
 * Android: the Vibration API. iPhone (Safari has no Vibration API): toggling
 * a native `<input type="checkbox" switch>` plays the system switch haptic
 * on iOS 18 and later; elsewhere it does nothing.
 */
export function haptic() {
  if (typeof navigator.vibrate === "function") {
    navigator.vibrate(8);
    return;
  }
  const label = document.createElement("label");
  label.ariaHidden = "true";
  label.style.display = "none";
  const input = document.createElement("input");
  input.type = "checkbox";
  input.setAttribute("switch", "");
  label.append(input);
  document.head.append(label);
  label.click();
  label.remove();
}
