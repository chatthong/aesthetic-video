// Where the time goes: `pnpm build && pnpm bench`.
//
// A script: what the reader costs to step to the next frame, and to go back to the start. The film
// is made here: scattered cells that flicker, so about one cell in sixteen changes from frame to
// frame. (Putting the cells on the canvas is the browser's work and is not measured here.)
import * as d from "../dist/core/index.js"

const ms = (f, n = 1) => {
  const t = performance.now()
  for (let i = 0; i < n; i++) f(i)
  return (performance.now() - t) / n
}
const scripts = []
for (const [width, height] of [[80, 60], [216, 228], [480, 360], [1024, 576]]) {
  const P = width * height
  const palette = Uint8Array.from({ length: 64 * 3 }, (_, i) => (i * 37) % 256)
  const packer = d.scriptPacker({ width, height, fps: 30, palette })
  const dots = new Uint8Array(P)
  let seed = 3
  const rand = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32
  const frames = 150
  for (let f = 0; f < frames; f++) {
    for (let k = 0; k < P / 16; k++) dots[Math.floor(rand() * P)] = Math.floor(rand() * 64)
    packer.add(dots)
  }
  const script = packer.finish()
  const reader = d.scriptReader(script)
  reader.seek(0)
  const step = ms((i) => reader.seek(i + 1), frames - 1)
  const back = ms(() => reader.seek(0))
  scripts.push({
    "cells across": width,
    cells: P,
    "packed, before deflate (MB)": ((script.masks.length + script.steps.length) / 1e6).toFixed(2),
    "step to the next frame (ms)": step.toFixed(3),
    "back to the start (ms)": back.toFixed(3),
  })
}
console.table(scripts)

// Sparkle: what lifting the small lights of one frame costs, on a frame of noise with a few lamps.
const lifts = []
for (const [width, height] of [[160, 90], [400, 225], [1024, 576]]) {
  const P = width * height
  const frame = new Uint8Array(P * 3)
  let seed = 9
  const rand = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32
  for (let p = 0; p < P; p++) {
    const lamp = rand() < 0.01
    for (let k = 0; k < 3; k++) frame[3 * p + k] = (lamp ? 200 : 50) + Math.floor(rand() * 20)
  }
  const lift = d.sparkler(width, height, 0.5)
  lift(frame)
  lifts.push({ "cells across": width, cells: P, "sparkle, one frame (ms)": ms(() => lift(frame), 20).toFixed(2) })
}
console.table(lifts)
