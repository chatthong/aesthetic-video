import { defineConfig } from "vite"
import { fileURLToPath } from "node:url"
import react from "@vitejs/plugin-react"
import tailwindcss from "@tailwindcss/vite"
import { hdrServer } from "./hdr-server"

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  // the app is built with React, Tailwind and shadcn. hdrServer makes its HDR videos, with ffmpeg.
  plugins: [react(), tailwindcss(), hdrServer()],
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)).replace(/\/$/, "") } },
  // (3d-dots, the project this one was split from, keeps 2200: the two can run side by side)
  server: { port: 2210, strictPort: true },
  preview: { port: 2211, strictPort: true },
  build: { outDir: "../dist-playground", emptyOutDir: true },
})
