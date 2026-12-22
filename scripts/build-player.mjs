// The loader as one file a page can load with a script tag: dist/aesthetic-video.js. Part of `pnpm build`.
import { build } from "vite"
import { gzipSync } from "node:zlib"
import { readFileSync } from "node:fs"

await build({
  configFile: false,
  logLevel: "warn",
  build: {
    outDir: "dist",
    // the library that `tsc` has just written into dist/ stays
    emptyOutDir: false,
    minify: true,
    lib: { entry: "src/canvas/element.ts", formats: ["iife"], name: "aestheticVideo", fileName: () => "aesthetic-video.js" },
  },
})
const js = readFileSync("dist/aesthetic-video.js")
console.log(`dist/aesthetic-video.js: ${(js.length / 1024).toFixed(1)} kB minified, ${(gzipSync(js).length / 1024).toFixed(1)} kB gzipped`)
