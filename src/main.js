import "./style.css";
import { Game } from "./game/Game.js";
import { revealIntro } from "./ui/intro.js";

revealIntro();

function showError(message) {
  const el = document.getElementById("error");
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
}

try {
  const game = new Game(document.getElementById("game"));
  game.start().catch((err) => {
    console.error(err);
    showError("Sorry, the adventure failed to load. Please refresh the page.");
  });
} catch (err) {
  // WebGL unavailable (old device, or hardware acceleration turned off)
  console.error(err);
  showError("This adventure needs WebGL. Try another browser, or turn on hardware acceleration.");
}
