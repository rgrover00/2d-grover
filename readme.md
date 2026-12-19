# 🎮 2D Grover Journey

Welcome to **2D Grover Journey** – my interactive portfolio built like a video game!

Instead of just reading a boring list of projects, you get to **walk around, click things, and explore my world**. Think of it like Pokémon meets a digital résumé.

---

This is a website where you:

* 👆 Tap the floor to walk there, press and hold to steer, or use the arrow keys / WASD.
* 🖱️ Scroll to walk up and down the endless hallway stairs.
* 💎 Walk into anything with a gold gem to hear its story.
* 💬 Talk to objects (like my computer, books, or TV) to learn about me.
* ❌ After reading a menu, tap anywhere, swipe it down, or click **Close** to keep exploring.
* 📱 Add it to your Home Screen to play full screen. It adapts as you fold or unfold a foldable phone, and runs at the screen's full refresh rate (up to 120 Hz).
* 🎉 Have fun while learning what I do as a Network Engineer and Developer!

---

## 🛠 Built With

* [three.js](https://threejs.org/) – renders the 3D world (v3); v1/v2 used [Kaboom.js](https://kaboomjs.com/) for the 2D version
* HTML / CSS – makes the text and style look nice
* JavaScript – makes the world come alive

---


## 🧑‍💻 Run it locally

```bash
npm install
npm run dev      # local dev server
npm run build    # production build in dist/
npm run lint     # ESLint
```

Copy `.env.example` to `.env` and set `VITE_GA_MEASUREMENT_ID` to enable Google Analytics (optional).

## ♾️ Floors and 3D (v3)

The world is a stack of floors that repeats forever. Each floor is the pixel-art PNG plus a Tiled JSON in `public/`, listed in `FLOORS` in `src/config.js`, and is turned into 3D once at load time:

* the PNG becomes the floor, and its top floor row (`LEVEL.top`) becomes raised back walls with the art painted on them;
* every other edge of the floor art gets a wall at the sides or a low ledge at the front, and the Tiled `boundaries` layer adds the walls between the rooms and the hallway;
* the stairwell columns (`STAIR`) become stairs down to the next floor, `STOREY_HEIGHT` lower;
* named objects in `boundaries` get a gold gem and show the matching text from `src/content/dialogue.js`.

Every floor must be the same size and keep the stairwell open at the top and bottom.

### Code layout

```
src/
  main.js               entry: styles, intro, starts the game
  config.js             world constants and the floor list
  content/dialogue.js   what each object says
  game/Game.js          renderer, scene and the frame loop
  game/Player.js        sprite and animations
  game/Input.js         keyboard, wheel and tap/click input
  game/CameraRig.js     follow camera
  game/physics.js       collision movement
  game/world/           floor building, endless floor recycling, ground height
  ui/                   dialogue box, intro note, floor label
  style.css
```

Each floor is drawn with two draw calls (one textured mesh, one solid-colour mesh), and all the gems are a single instanced mesh.

---

## 🌐 Live Demo

👉 Play it here: [2d-grover.pages.dev](https://2d-grover.pages.dev/)

---

## 📬 Contact

* Website: [ronniegrover.com](https://ronniegrover.com)
* Certifications: [Credly](https://www.credly.com/users/ronniegrover)
* GitHub: [@rgrover00](https://github.com/rgrover00)
