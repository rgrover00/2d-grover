# 🎮 2D Grover Journey

Welcome to **2D Grover Journey** – my interactive portfolio built like a video game!

Instead of just reading a boring list of projects, you get to **walk around, click things, and explore my world**. Think of it like Pokémon meets a digital résumé.

---

This is a website where you:

* 👆 Tap or click the floor to walk, or use the arrow keys / WASD.
* 🖱️ Scroll to walk up and down the endless hallway stairs.
* 💎 Walk into anything with a gold gem to hear its story.
* 💬 Talk to objects (like my computer, books, or TV) to learn about me.
* ❌ After reading a menu, click **Close** to keep exploring.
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
```

Copy `.env.example` to `.env` and set `VITE_GA_MEASUREMENT_ID` to enable Google Analytics (optional).

## ♾️ Floors and 3D (v3)

The world is a stack of floors that repeats forever. Each floor is the pixel-art PNG plus a Tiled JSON in `public/`, listed in `floors` in `src/constants.js`, and is turned into 3D at load time (`src/world.js`):

* the PNG becomes the floor, and its top floor row (`LEVEL.top`) becomes raised back walls with the art painted on them;
* the stairwell columns (`STAIR`) become stairs down to the next floor, `STOREY_HEIGHT` lower;
* the Tiled `boundaries` layer is the collision map, and named objects show the matching text from `dialogueData`.

Every floor must be the same size and keep the stairwell open at the top and bottom.

---

## 🌐 Live Demo

👉 Play it here: [2d-grover.pages.dev](https://2d-grover.pages.dev/)

---

## 📬 Contact

* Website: [ronniegrover.com](https://ronniegrover.com)
* Certifications: [Credly](https://www.credly.com/users/ronniegrover)
* GitHub: [@rgrover00](https://github.com/rgrover00)
