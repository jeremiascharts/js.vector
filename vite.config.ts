import { defineConfig } from "vite";
export default defineConfig({
  base: "/js.vector/",
  worker: { format: "es" },
  build: { target: "es2022" },
});
