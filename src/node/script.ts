import { spawn } from "node:child_process"
import { deflateSync, inflateSync } from "node:zlib"
import { scriptBody, scriptFile, scriptFileBody, scriptFromBody, SCRIPT_MAX_BYTES, TEXT_CELL, type DotScript, type ScriptLook } from "../core/script.js"
import { scriptMaker } from "../core/script-make.js"
import { ffmpegFile, probeSize } from "./ffmpeg.js"

/** A script as the bytes of a ".dots" file: its body squeezed with deflate, behind the file's mark. */
export function encodeScriptFile(script: DotScript): Uint8Array {
  return scriptFile(deflateSync(scriptBody(script), { level: 9 }))
}

/** Read the bytes of a ".dots" file back into a script. */
export function decodeScriptFile(file: ArrayBuffer | Uint8Array): DotScript {
  const squeezed = scriptFileBody(file)
  let body: Uint8Array
  try {
    // a small file can be made to unpack to an enormous one: stop at the most a script may be
    body = new Uint8Array(inflateSync(squeezed, { maxOutputLength: SCRIPT_MAX_BYTES }))
  } catch {
    throw new Error("aesthetic-video: this dot script is damaged, or unpacks to more than a script may hold")
  }
  return scriptFromBody(body)
}

export interface VideoToScriptOptions {
  /** Dots (or letters) across. Default 160. */
  across?: number
  /** Frames a second. Default 24. */
  fps?: number
  /** How many colors the script may use, 2 to 1024. Default 256. Fewer makes a smaller file. */
  colors?: number
  /** The look the script is made for. "text" lays the picture out in cells two wide and three tall. Default "square". */
  look?: ScriptLook
  /**
   * Hold: a dot keeps its color through a change this small or smaller (see `scriptMaker`). 0 keeps
   * every change. Default 0.025, just past the smallest difference the eye can tell.
   */
  hold?: number
  /** Sparkle, 0 to 1: a dot lighter than the dots round it is made lighter still, so small lights stand out. Default 0. */
  sparkle?: number
  /** Start this many seconds into the video. */
  start?: number
  /** Take this many seconds of it. */
  seconds?: number
  ffmpeg?: string
}

/**
 * The converter: read a video into a dot script (needs ffmpeg, which only reads the frames). Each dot
 * takes the average color of its part of the picture; choosing the colors and packing the frames is
 * the core's `scriptMaker`, the same as in a browser.
 */
export async function readVideoAsScript(path: string, opts: VideoToScriptOptions = {}): Promise<DotScript> {
  const ff = opts.ffmpeg ?? "ffmpeg"
  const look = opts.look ?? "square"
  const cell = look === "text" ? TEXT_CELL : [1, 1]
  const width = Math.max(1, Math.round(opts.across ?? 160))
  const fps = opts.fps ?? 24
  const size = await probeSize(path, ff.replace(/ffmpeg$/, "ffprobe"))
  // a cell taller than wide takes fewer rows to cover the same picture
  const height = Math.max(1, Math.round(((size.height / size.width) * width * cell[0]) / cell[1]))
  const args = ["-v", "error"]
  if (opts.start) args.push("-ss", String(opts.start))
  args.push("-i", ffmpegFile(path))
  if (opts.seconds) args.push("-t", String(opts.seconds))
  args.push("-vf", `fps=${fps},scale=${width}:${height}:flags=area`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-")

  const maker = scriptMaker({ width, height, fps, look, colors: opts.colors, hold: opts.hold, sparkle: opts.sparkle })
  // the film is read twice: once to count its colors, once to pack its frames
  let frames = 0
  await eachFrame(ff, args, width * height * 3, (rgb) => {
    maker.see(rgb)
    frames++
  })
  if (frames === 0) throw new Error(`aesthetic-video: no frames could be read from ${path}`)
  await eachFrame(ff, args, width * height * 3, (rgb) => maker.add(rgb))
  return maker.finish()
}

/** Run ffmpeg and hand over each whole frame of what it writes. The same array is handed over every time. */
function eachFrame(ffmpeg: string, args: string[], frameSize: number, onFrame: (rgb: Uint8Array) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(ffmpeg, args, { stdio: ["ignore", "pipe", "pipe"] })
    const frame = new Uint8Array(frameSize)
    let have = 0
    let err = ""
    let failed = false
    p.stdout.on("data", (chunk: Buffer) => {
      if (failed) return
      try {
        let at = 0
        while (at < chunk.length) {
          const take = Math.min(frameSize - have, chunk.length - at)
          frame.set(chunk.subarray(at, at + take), have)
          have += take
          at += take
          if (have < frameSize) break
          onFrame(frame)
          have = 0
        }
      } catch (e) {
        failed = true
        p.kill()
        reject(e)
      }
    })
    p.stderr.on("data", (d) => (err += d))
    p.on("error", (e) => reject(new Error(`aesthetic-video: could not start ffmpeg (${e.message}). Is it installed?`)))
    p.on("close", (code) => {
      if (failed) return
      if (code === 0) resolve()
      else reject(new Error(`aesthetic-video: ffmpeg failed (${code}): ${err.trim()}`))
    })
  })
}
