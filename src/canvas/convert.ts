import { scriptBody, scriptFile, TEXT_CELL, type DotScript, type ScriptLook } from "../core/script.js"
import { scriptMaker } from "../core/script-make.js"

export interface VideoToScriptOptions {
  /** Dots (or letters) across. Default 160. */
  across?: number
  /** Frames a second. Default 24. */
  fps?: number
  /** How many colors the script may use, 2 to 1024. Default 256. */
  colors?: number
  /** The look the script is made for. "text" lays the picture out in cells two wide and three tall. Default "square". */
  look?: ScriptLook
  /** Hold: a dot keeps its color through a change this small or smaller. 0 keeps every change. Default 0.025. */
  hold?: number
  /** Sparkle, 0 to 1: a dot lighter than the dots round it is made lighter still, so small lights stand out. Default 0. */
  sparkle?: number
  /** Start this many seconds into the video. */
  start?: number
  /** Take this many seconds of it. Default: to the end. */
  seconds?: number
  /** Called as the frames are read, with how many are done and how many there are. */
  onProgress?: (done: number, total: number) => void
  /** Stops the conversion when it is aborted; the promise then rejects. */
  signal?: AbortSignal
}

/** The most memory the frames may take while a video is converted in a page, in bytes. */
const ROOM = 600e6

/**
 * The converter in the browser: read a video into a dot script by seeking through it frame by frame.
 * It works on any video the browser can play, and makes the same script as the command line does:
 * choosing the colors and packing the frames is the core's `scriptMaker`.
 *
 * It is two steps, and each can be used alone: `readVideoFrames` (the slow one: the grid, the frame
 * rate and how much of the video) and `framesToScript` (the colors, hold and sparkle). A page that
 * lets the colors be changed keeps the frames and runs only the second step again.
 */
export async function videoToScript(video: HTMLVideoElement, opts: VideoToScriptOptions = {}): Promise<DotScript> {
  return framesToScript(await readVideoFrames(video, opts), opts)
}

/** A video's frames at a grid: the color of every dot of every frame, three bytes a dot. */
export interface VideoFrames {
  /** dots across and down */
  width: number
  height: number
  fps: number
  /** the look the grid was laid out for: "text" has fewer rows, for cells two wide and three tall */
  look: ScriptLook
  /** how many frames */
  count: number
  /** every frame, one after the other: red, green, blue for each dot */
  rgb: Uint8Array
}

/**
 * Make a script from frames already read: lift the small lights (sparkle), choose the colors, hold
 * what need not change, pack. Run it again on the same frames for another number of colors, another
 * hold or another sparkle; the video is not read again, and the frames are not changed.
 */
export async function framesToScript(frames: VideoFrames, opts: Pick<VideoToScriptOptions, "colors" | "hold" | "sparkle" | "signal"> = {}): Promise<DotScript> {
  const { width, height, fps, look, count } = frames
  const frameSize = width * height * 3
  const maker = scriptMaker({ width, height, fps, look, colors: opts.colors, hold: opts.hold, sparkle: opts.sparkle })
  // the maker goes through the film twice: once to count its colors, once to pack its frames
  for (const step of [maker.see, maker.add]) {
    for (let i = 0; i < count; i++) {
      step(frames.rgb.subarray(i * frameSize, (i + 1) * frameSize))
      // let the page breathe now and then: a long film takes a moment
      if (i % 30 === 29) {
        if (opts.signal?.aborted) throw new DOMException("The conversion was stopped.", "AbortError")
        await new Promise((r) => setTimeout(r))
      }
    }
  }
  return maker.finish()
}

/**
 * Read a video's frames at a grid, by seeking through it frame by frame. The frames are kept in
 * memory, three bytes a dot, so a long video at a fine grain may not fit; the error then says how
 * many seconds would.
 */
export async function readVideoFrames(
  video: HTMLVideoElement,
  opts: Pick<VideoToScriptOptions, "across" | "fps" | "look" | "start" | "seconds" | "onProgress" | "signal"> = {},
): Promise<VideoFrames> {
  if (video.readyState < 1) await new Promise((r) => video.addEventListener("loadedmetadata", r, { once: true }))
  const look = opts.look ?? "square"
  const cell = look === "text" ? TEXT_CELL : [1, 1]
  const fps = opts.fps ?? 24
  const width = Math.max(1, Math.round(opts.across ?? 160))
  const height = Math.max(1, Math.round(((video.videoHeight / video.videoWidth) * width * cell[0]) / cell[1]))
  const start = opts.start ?? 0
  const end = Math.min(video.duration, start + (opts.seconds ?? video.duration))
  const total = Math.max(1, Math.floor((end - start) * fps))
  const frameSize = width * height * 3
  if (total * frameSize > ROOM) {
    const fits = Math.floor(ROOM / frameSize / fps)
    throw new Error(`aesthetic-video: ${total} frames of ${width} by ${height} dots are too many to convert in a page. About ${fits} seconds fit at this grain; or use fewer dots across, fewer frames a second, or the command line.`)
  }
  const stopped = () => {
    if (opts.signal?.aborted) throw new DOMException("The conversion was stopped.", "AbortError")
  }
  const canvas = video.ownerDocument.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const g = canvas.getContext("2d", { willReadFrequently: true })
  if (!g) throw new Error("aesthetic-video: could not make a canvas to read the video with")
  // each dot is the average of its part of the picture
  g.imageSmoothingEnabled = true
  g.imageSmoothingQuality = "high"

  const frames = new Uint8Array(total * frameSize)
  video.pause()
  for (let i = 0; i < total; i++) {
    stopped()
    // the middle of the frame's time, so a seek never lands on the edge between two frames
    const when = Math.min(end, start + (i + 0.5) / fps)
    // Ask again if the video did not end up there: another seek (a reading that was stopped a moment
    // ago, say) can answer first, and its picture is not this frame's.
    for (let tries = 0; tries < 4; tries++) {
      video.currentTime = when
      await new Promise((r) => video.addEventListener("seeked", r, { once: true }))
      stopped()
      if (!video.seeking && Math.abs(video.currentTime - when) < 0.5 / fps) break
    }
    g.drawImage(video, 0, 0, width, height)
    const d = g.getImageData(0, 0, width, height).data
    const frame = frames.subarray(i * frameSize, (i + 1) * frameSize)
    for (let p = 0, q = 0; p < frameSize; p += 3, q += 4) {
      frame[p] = d[q]
      frame[p + 1] = d[q + 1]
      frame[p + 2] = d[q + 2]
    }
    opts.onProgress?.(i + 1, total)
  }
  return { width, height, fps, look, count: total, rgb: frames }
}

/** A script as the bytes of a ".dots" file, squeezed with the browser's own tool. */
export async function scriptToFile(script: DotScript): Promise<Uint8Array> {
  if (typeof CompressionStream !== "function") throw new Error("aesthetic-video: this browser cannot pack a dot script (it has no CompressionStream)")
  const stream = new Blob([scriptBody(script) as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new CompressionStream("deflate"))
  return scriptFile(new Uint8Array(await new Response(stream).arrayBuffer()))
}
