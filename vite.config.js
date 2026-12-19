import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  build: {
    target: "es2022",
    rollupOptions: {
      output: {
        // three.js changes rarely; a separate chunk stays cached between deploys
        manualChunks: { three: ["three"] },
      },
    },
  },
});
