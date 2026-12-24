import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // Project Pages site: https://nahiphog.github.io/DoomsdayMemes/
  // Keep `/` in local `vite` so `npm run dev` still serves from the origin root.
  base: mode === "production" ? "/DoomsdayMemes/" : "/",
}));
