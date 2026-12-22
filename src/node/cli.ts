#!/usr/bin/env node
import { writeFileSync } from "node:fs"
import { scriptSeconds } from "../core/script.js"
import { encodeScriptFile, readVideoAsScript } from "./script.js"

const HELP = `aesthetic-video: any video as code that plays as pixels, dots or letters

  aesthetic-video convert <video> --out film.dots [--look square|round|text] [--across 160] [--fps 24]
                                  [--colors 256] [--hold 0.025] [--sparkle 0] [--start s] [--seconds s]

  Writes a script: the color of every cell, frame by frame, with no video inside, for the loader
  (aesthetic-video.js) to play on a page. It needs ffmpeg, to read the video's frames. See the README.
`

function args(argv: string[]) {
  const pos: string[] = []
  const opt: Record<string, string> = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith("--")) {
      const k = a.slice(2)
      const next = argv[i + 1]
      if (next === undefined || next.startsWith("--")) opt[k] = "true"
      else {
        opt[k] = next
        i++
      }
    } else pos.push(a)
  }
  return { pos, opt }
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2)
  const { pos, opt } = args(rest)
  if (cmd !== "convert") {
    console.log(HELP)
    return
  }
  const input = pos[0]
  if (!input) throw new Error("aesthetic-video convert: give a video file")
  // only the person running the command chooses where the script is written
  const out = opt.out ?? "film.dots"
  const look = opt.look ?? "square"
  if (look !== "square" && look !== "round" && look !== "text") throw new Error(`aesthetic-video convert: --look is square, round or text. Got: ${look}`)
  const script = await readVideoAsScript(input, {
    look,
    across: opt.across ? Number(opt.across) : undefined,
    fps: opt.fps ? Number(opt.fps) : undefined,
    colors: opt.colors ? Number(opt.colors) : undefined,
    hold: opt.hold !== undefined ? Number(opt.hold) : undefined,
    sparkle: opt.sparkle !== undefined ? Number(opt.sparkle) : undefined,
    start: opt.start ? Number(opt.start) : undefined,
    seconds: opt.seconds ? Number(opt.seconds) : undefined,
  })
  const file = encodeScriptFile(script)
  writeFileSync(out, file)
  console.log(
    `wrote ${out}: ${script.count} frames, ${script.width} by ${script.height} ${look === "text" ? "letters" : "dots"}, ` +
      `${script.palette.length / 3} colors, ${scriptSeconds(script).toFixed(1)} s, ${(file.length / 1e6).toFixed(2)} MB`,
  )
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
