import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";
const proxy = {
  "/api": "http://127.0.0.1:4000",
  "/ws": { target: "ws://127.0.0.1:4000", ws: true },
};
export default defineConfig({
  server: { proxy },
  preview: { proxy },
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      registerType: "autoUpdate",
      manifest: {
        name: "Krikbuzz Live",
        short_name: "Krikbuzz",
        display: "standalone",
        background_color: "#080D12",
        theme_color: "#0D151E",
        icons: [{ src: "/ball.svg", sizes: "any", type: "image/svg+xml" }],
      },
      workbox: {
        globPatterns: ["**/*.{html,js,css,svg,woff2}"],
        navigateFallbackDenylist: [/^\/api/, /^\/ws/],
        importScripts: ["/push.js"],
      },
    }),
  ],
});
