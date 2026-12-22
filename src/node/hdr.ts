import { spawn } from "node:child_process"
import { hdrMapper, type HdrOptions } from "../core/hdr.js"
import { ffmpegFile } from "./ffmpeg.js"

export interface HdrVideoOptions extends HdrOptions {
  /** the size of every frame handed over, in pixels */
  width: number
  height: number
  fps: number
  /** how closely the picture is kept, as x265 counts it: lower is closer and larger. Default 14. */
  quality?: number
  ffmpeg?: string
}

export interface HdrVideoWriter {
  /** Add a frame: red, green, blue and one more byte for each pixel (a canvas's own pixels), in sRGB. */
  frame(rgba: Uint8Array): Promise<void>
  /** Finish the file. */
  finish(): Promise<void>
  /** Give up: stop ffmpeg. The file is left unfinished. */
  cancel(): void
}

/**
 * Write an HDR video (needs ffmpeg with libx265): HEVC, ten bits, HLG in BT.2020, the kind a phone
 * records and a photo app or a social app shows as HDR. The frames come as ordinary sRGB pixels; each
 * color is given its HDR value by the core's `hdrMapper`, and ffmpeg only packs them.
 *
 * The file's width and height are even (the format needs that), so a frame of an odd size loses its
 * last column or row.
 */
export function hdrVideoWriter(path: string, opts: HdrVideoOptions): HdrVideoWriter {
  const { width, height, fps } = opts
  const pixels = width * height
  const map = hdrMapper(opts)
  // A dot film has few colors (its list, and the soft edges of round dots and letters), and millions
  // of pixels: the HDR value of a color is kept and looked up. Each slot holds a color (-1: empty).
  const SLOTS = 1 << 20
  const keys = new Int32Array(SLOTS).fill(-1)
  const values = new Uint16Array(SLOTS * 3)
  let kept = 0
  // one frame as ffmpeg takes it: three sixteen-bit numbers a pixel, low byte first (as this machine has them)
  const out = new Uint16Array(pixels * 3)
  const bytes = Buffer.from(out.buffer, out.byteOffset, out.byteLength)

  const proc = spawn(
    opts.ffmpeg ?? "ffmpeg",
    [
      "-v", "error", "-y",
      "-f", "rawvideo", "-pix_fmt", "rgb48le", "-s", `${width}x${height}`, "-r", String(fps), "-i", "-",
      // the colors are HLG already: only turn red, green and blue into the video's own three numbers
      "-vf", "crop=trunc(iw/2)*2:trunc(ih/2)*2,scale=in_range=full:out_range=limited:out_color_matrix=bt2020:flags=accurate_rnd+full_chroma_int,format=yuv420p10le",
      "-c:v", "libx265", "-preset", "medium", "-crf", String(opts.quality ?? 14), "-tag:v", "hvc1",
      "-x265-params", "colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc:range=limited:log-level=error",
      // say what the numbers mean, so a player shows the file as HDR
      "-color_primaries", "bt2020", "-color_trc", "arib-std-b67", "-colorspace", "bt2020nc", "-color_range", "tv",
      "-movflags", "+faststart", "-f", "mp4", ffmpegFile(path),
    ],
    { stdio: ["pipe", "ignore", "pipe"] },
  )
  let err = ""
  let failure: Error | null = null
  proc.stderr.on("data", (d) => (err += d))
  const done = new Promise<void>((resolve, reject) => {
    proc.on("error", (e) => reject((failure = new Error(`aesthetic-video: could not start ffmpeg (${e.message}). Is it installed?`))))
    proc.on("close", (code) => (code === 0 ? resolve() : reject((failure ??= new Error(`aesthetic-video: ffmpeg failed (${code}): ${err.trim()}`)))))
  })
  // a failure is told by `frame` or `finish`, whichever is asked next
  done.catch(() => {})
  proc.stdin.on("error", () => {})

  return {
    async frame(rgba) {
      if (failure) throw failure
      if (rgba.length !== pixels * 4) throw new Error(`aesthetic-video: a frame of this video is ${width} by ${height} pixels, four bytes each. Got ${rgba.length} bytes.`)
      for (let p = 0, o = 0; p < pixels; p++, o += 3) {
        const r = rgba[4 * p], g = rgba[4 * p + 1], b = rgba[4 * p + 2]
        const key = (r << 16) | (g << 8) | b
        // (the multiplier spreads colors that differ a little over slots far apart)
        let slot = Math.imul(key, 0x9e3779b1) >>> 12
        while (keys[slot] !== key && keys[slot] !== -1) slot = (slot + 1) & (SLOTS - 1)
        if (keys[slot] === key) {
          out[o] = values[3 * slot]
          out[o + 1] = values[3 * slot + 1]
          out[o + 2] = values[3 * slot + 2]
          continue
        }
        map(r, g, b, out, o)
        // a film with more colors than this is no dot film: past three quarters full, work each one out
        if (kept < SLOTS * 0.75) {
          keys[slot] = key
          values[3 * slot] = out[o]
          values[3 * slot + 1] = out[o + 1]
          values[3 * slot + 2] = out[o + 2]
          kept++
        }
      }
      // wait until ffmpeg has taken the frame: the same bytes are used for the next one
      await new Promise<void>((resolve, reject) => proc.stdin.write(bytes, (e) => (e ? reject(failure ?? e) : resolve())))
    },
    async finish() {
      proc.stdin.end()
      await done
    },
    cancel() {
      failure ??= new Error("aesthetic-video: the video was given up")
      // ffmpeg waits for its next frame and, while it waits, does not notice being asked to stop:
      // close what it reads from, and end it outright. The file is not wanted, so nothing is lost.
      proc.stdin.destroy()
      proc.kill("SIGKILL")
    },
  }
}
