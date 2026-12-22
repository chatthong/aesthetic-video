// How many bytes a site ships for typical uses, minified and gzipped: `pnpm size`.
import { build } from "vite"
import { gzipSync } from "node:zlib"
import { mkdirSync, writeFileSync } from "node:fs"

mkdirSync(".work/size", { recursive: true })
const cases = {
  // inside a site's own bundle; the ready-made file a page loads with a script tag is
  // dist/aesthetic-video.js, and `pnpm build` prints its size
  "the loader, in a site's bundle": `import "../../src/canvas/element.ts"`,
  "playing a script on your own canvas": `import { loadScript, playScript } from "../../src/canvas/index.ts"; loadScript("/film.dots").then((s) => playScript(s, document.querySelector("canvas")))`,
  "the converter, in a page": `import { videoToScript, scriptToFile } from "../../src/canvas/index.ts"; videoToScript(document.querySelector("video")).then(scriptToFile).then(console.log)`,
  "everything in core and canvas": `import * as a from "../../src/core/index.ts"; import * as b from "../../src/canvas/index.ts"; console.log(a, b)`,
}
for (const [name, code] of Object.entries(cases)) {
  const entry = `.work/size/${name.replace(/[^a-z]+/g, "-")}.ts`
  writeFileSync(entry, code)
  const out = await build({ configFile: false, logLevel: "silent", build: { write: false, minify: true, lib: { entry, formats: ["es"] } } })
  const js = (Array.isArray(out) ? out[0] : out).output[0].code
  console.log(`${name}: ${(js.length / 1024).toFixed(1)} kB minified, ${(gzipSync(js).length / 1024).toFixed(1)} kB gzipped`)
}
