/**
 * The dot scripts tool: a converter and a player in one. Choose a video; it is converted here, in the
 * browser, to a dot script at the grid and the number of colors chosen, and played by the loader
 * element (`<aesthetic-video>`). Then take it away: the code to put it on a page, the script itself, or
 * an HDR video of it.
 *
 * It finds its player on the page (`#player`) and says what its controls are; the app (app.tsx) puts
 * both on screen, with the film's transport, its numbers and its colors.
 *
 * A finished ".dots" file can be opened too, from the panel or by its address: /?src=/film.dots
 */
import "../src/canvas/element.js"
import type { DotPlayerElement } from "../src/canvas/element.js"
import { framesToScript, readVideoFrames, scriptToFile, type VideoFrames } from "../src/canvas/convert.js"
import { cellPixels, scriptPainter } from "../src/canvas/script.js"
import { HDR_PEAK, HDR_WHITE } from "../src/core/hdr.js"
import { levelPalette, scriptReader, scriptSeconds, scriptWithLevels, type DotScript, type ScriptLook } from "../src/core/script.js"
import { Panel, type ButtonItem } from "./panel.js"

export const player = document.getElementById("player") as DotPlayerElement

/** This tool's panel: said here as what the controls are, drawn by the app (components/control-panel.tsx). */
export const panel = new Panel("scripts")
const { h2, slider, buttons, file: filePicker, hint, help, slot } = panel
const syncControls = panel.sync

/** The script now playing, as the bytes of its file, and the file's name. */
let file: Uint8Array | null = null
let fileName = "film.dots"

/** The video now chosen, and how it is to be converted. */
let video: HTMLVideoElement | null = null
let videoName = ""
const convertWith = { across: 160, colors: 256, fps: 24, seconds: 30, hold: 0.025, sparkle: 0 }
/** Stops a conversion that is under way when another is started. */
let stop: AbortController | null = null
/**
 * The video's frames as last read, and the settings they were read at. Reading is the slow part, so
 * the frames are kept: a new number of colors, a new hold or a new sparkle is made from them without
 * reading again.
 */
let frames: VideoFrames | null = null
let framesAt = ""
/**
 * A look asked for that the video must be laid out again for (letters have cells taller than wide):
 * it is shown only when that conversion is ready, so the picture never jumps through a half-way state.
 */
let lookWanted: ScriptLook | null = null
/** The look that is, or is about to be, on screen. */
const lookNow = (): ScriptLook => lookWanted ?? player.look
/**
 * Fill means one thing for dots (how much of its cell a dot covers) and another for text (how solid
 * the cell behind a letter is), so the value set for one is kept apart from the other's.
 */
const fills: { dots?: string; text?: string } = {}
const kind = (l: ScriptLook) => (l === "text" ? "text" : "dots")
/** Going from dots to text or back: put away this kind's fill and bring out the other's. */
function swapFill(from: ScriptLook, to: ScriptLook) {
  if (kind(from) === kind(to)) return
  fills[kind(from)] = player.getAttribute("fill") ?? undefined
  const next = fills[kind(to)]
  if (next === undefined) player.removeAttribute("fill")
  else player.setAttribute("fill", next)
}

/** What the converter is doing, and what went wrong with a file, each said on the page. */
let progress = ""
let trouble = ""
/**
 * While the video's frames are being read: how many are done, and how many there are. Reading is the
 * slow step, and the tool can do nothing else meanwhile, so the app shows it in a dialog of its own
 * that goes away when the reading ends.
 */
let reading: { done: number; total: number } | null = null
const say = (text: string) => {
  progress = text
  syncControls()
}

// ---------------------------------------------------------------- the film

/** Play a script from the bytes of its file, and keep the bytes for the download. */
async function open(bytes: Uint8Array, name: string) {
  // a finished script takes the place of the video: nothing is converted any more
  stop?.abort()
  dropVideo()
  progress = ""
  trouble = ""
  const before = player.look
  player.hidden = false
  try {
    // the script opens in the look it was made for
    player.removeAttribute("look")
    await player.load(bytes)
    swapFill(before, player.look)
    file = bytes
    fileName = name
  } catch {
    // the "error" event below says what went wrong
  }
  syncControls()
}

/** Let go of the video chosen before, and of its frames. */
function dropVideo() {
  if (video) URL.revokeObjectURL(video.src)
  video = null
  frames = null
  lookWanted = null
}

/** Convert the chosen video with the settings chosen, and play what comes out. */
async function convert() {
  if (!video) return
  stop?.abort()
  const mine = (stop = new AbortController())
  trouble = ""
  // letters want cells taller than wide, so the look decides the grid's rows
  const look = lookNow()
  const at = `${convertWith.across}|${convertWith.fps}|${convertWith.seconds}|${look === "text"}`
  try {
    // the grid, the frame rate or the seconds changed (or this is a new video): read the video again
    if (!frames || framesAt !== at) {
      frames = null
      reading = { done: 0, total: 0 }
      say("Reading the video.")
      try {
        const read = await readVideoFrames(video, {
          across: convertWith.across,
          fps: convertWith.fps,
          seconds: convertWith.seconds,
          look,
          signal: mine.signal,
          onProgress: (done, total) => {
            reading = { done, total }
            say(`Reading frame ${done} of ${total}.`)
          },
        })
        if (mine.signal.aborted) return
        frames = read
        framesAt = at
      } finally {
        // (a newer conversion has its own reading under way, and that one is not this one's to end)
        if (stop === mine) {
          reading = null
          syncControls()
        }
      }
    }
    say(`Choosing ${convertWith.colors} colors and packing the frames.`)
    const script = await framesToScript(
      { ...frames, look },
      { colors: convertWith.colors, hold: convertWith.hold, sparkle: convertWith.sparkle, signal: mine.signal },
    )
    const bytes = await scriptToFile(script)
    if (mine.signal.aborted) return
    file = bytes
    fileName = `${videoName.replace(/\.[^.]+$/, "") || "film"}.dots`
    // The new script takes the place of the old one where the old one was: at the same moment of
    // the film, playing or paused as it was, and in the look asked for.
    const had = !!player.script, moment = player.time, paused = player.paused
    swapFill(player.look, look)
    lookWanted = null
    // the script is made for the look, so the look needs no attribute of its own
    player.removeAttribute("look")
    player.hidden = false
    await player.load(script)
    if (had) {
      player.seek(Math.min(moment, player.duration))
      if (paused) player.pause()
    }
    say(`Converted: ${(bytes.length / 1e6).toFixed(2)} MB.`)
  } catch (e) {
    if (mine.signal.aborted) return
    say(e instanceof Error ? e.message.replace(/^aesthetic-video: /, "") : "That video could not be converted.")
  }
}

/** A setting of the conversion changed: convert again, when there is a video to convert. */
const again = () => {
  if (video) void convert()
}

/** Hand a file to the person's downloads. */
function save(data: Blob, name: string) {
  const url = URL.createObjectURL(data)
  const a = document.createElement("a")
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// ---------------------------------------------------------------- the panel

// The panel reads from the top down, the way the tool is used: what goes in (Source), what is made
// of it (Grid and colors, Sparkle: a change here converts again), and how it plays (Look, Levels: a
// change here shows at once). What comes out (Use it on a page, HDR video) is in the app's Export
// dialog, opened from the top of the page.

/**
 * Take a video to convert. The panel's own picker hands one over, and so does the stage, where a
 * file can be dropped. `seconds` is the panel's control for how much of it to take.
 */
export function takeVideo(f: File) {
  const v = document.createElement("video")
  v.muted = true
  v.playsInline = true
  v.preload = "auto"
  v.src = URL.createObjectURL(f)
  v.addEventListener(
    "loadedmetadata",
    () => {
      stop?.abort()
      dropVideo()
      video = v
      videoName = f.name
      // a new video starts from its first half minute, or all of it when it is shorter
      seconds.max = Math.max(1, Math.min(60, Math.floor(v.duration)))
      convertWith.seconds = Math.min(30, seconds.max)
      syncControls()
      void convert()
    },
    { once: true },
  )
  v.addEventListener("error", () => say("This browser cannot play that video."), { once: true })
}

/** Take a finished dot script to play, in place of a video. */
export async function takeScript(f: File) {
  await open(new Uint8Array(await f.arrayBuffer()), f.name)
}

h2("Source")
// (each says the name of what the tool holds now, however it came: chosen here, or dropped on the stage)
filePicker("Video to convert", "video/*", takeVideo, () => (video ? videoName : ""))
help("It is converted here, in the browser; nothing is sent anywhere. A change of setting converts it again by itself.")
hint(() => progress, true)
filePicker("Or open a dot script (.dots)", ".dots", (f) => void takeScript(f), () => (!video && player.script && file ? fileName : ""))
help("A finished script takes the place of the video: it plays as it is, and nothing is converted.")

h2("Grid and colors")
slider("dots across", 40, 1024, 2, () => convertWith.across, (v) => (convertWith.across = v), undefined, again)
help("The grid: how many dots, or letters, across. The number down follows the video's shape. Fewer dots make a smaller script. A new grid reads the video again. A fine grid holds less of the video in the page: at 1024 across, about a quarter of a minute.")
const colorCount = (n: number): ButtonItem => [
  String(n),
  () => {
    convertWith.colors = n
    again()
  },
  () => convertWith.colors === n,
]
buttons([16, 32, 64, 128, 256, 512, 1024].map(colorCount), "colors")
help("How many colors the script may use. Fewer make a smaller script; with few, a wide smooth sky can show steps. A new number converts at once, from the frames already read.")
slider("frame rate", 6, 30, 1, () => convertWith.fps, (v) => (convertWith.fps = v), (v) => `${v} fps`, again)
help("Frames a second. Fewer make a smaller script. A new frame rate reads the video again.")
const seconds = slider("seconds", 1, 60, 1, () => convertWith.seconds, (v) => (convertWith.seconds = v), (v) => `${v} s`, again)
help("How much of the video to take, from its start: a minute at most. A new length reads the video again.")
slider("hold", 0, 0.05, 0.005, () => convertWith.hold, (v) => (convertWith.hold = v), (v) => v.toFixed(3), again)
help("A dot keeps its color through a change too small to see. A video's grain is made of such changes, and holding them makes the script much smaller. 0 keeps every change.")

h2("Sparkle")
slider("sparkle", 0, 1, 0.05, () => convertWith.sparkle, (v) => (convertWith.sparkle = v), (v) => v.toFixed(2), again)
help(
  "Small lights stand out. A dot lighter than the dots round it gets lighter still; a wide light part, a window or a sky, stays as it is. No level can do that, because a level moves every dot of one color together. Sparkle is worked into the script, so it needs the video: it converts again when you let go, from the frames already read.",
)

// how it plays: these change the picture at once, and the script stays as it is

h2("Look")
const look = (l: ScriptLook): ButtonItem => [
  l,
  () => {
    const was = lookNow()
    if (video && kind(was) !== kind(l)) {
      // Letters have cells taller than wide, so going to or from text lays the video out again.
      // The look on screen stays as it is until that is ready, then changes once.
      lookWanted = l
      void convert()
    } else if (lookWanted) lookWanted = l
    else {
      swapFill(was, l)
      player.look = l
    }
  },
  () => lookNow() === l,
]
buttons([look("square"), look("round"), look("text")], "look")
help("Each dot a square with a thin gap round it, each dot round, or a letter in each cell. A letter's cell is taller than wide, so going to or from text lays the video out again.")
slider("fill", 0, 1, 0.01, () => player.fill, (v) => (player.fill = v), (v) => v.toFixed(2))
help("For dots: how much of its cell a dot covers. For text: how solid the cell behind each letter is (0 is letters on bare paper).")

h2("Levels")
slider("contrast", -1, 1, 0.05, () => player.contrast, (v) => (player.contrast = v), (v) => v.toFixed(2))
help("Contrast comes first. To the right, the tones are pulled apart about the middle: lights get lighter and the dark around them darker. The darkest and lightest colors stay where they are.")
slider("shadows", -1, 1, 0.05, () => player.shadows, (v) => (player.shadows = v), (v) => v.toFixed(2))
help("After contrast. To the right, only the darkest part gets darker, down to black. To the left it is lifted.")
slider("highlights", -1, 1, 0.05, () => player.highlights, (v) => (player.highlights = v), (v) => v.toFixed(2))
help("After contrast. To the right, only the light part gets lighter, up toward white; all the way, the picture's lightest color is full white. To the left it is dimmed.")
buttons([
  [
    "Reset levels",
    () => {
      player.contrast = 0
      player.shadows = 0
      player.highlights = 0
    },
  ],
])

// what comes out: these are not on the panel but in the app's Export dialog

h2("Use it on a page", "export")
slot("code", "code for a page")
help("The two lines that play this script on a page, with the settings chosen here. Put the script and aesthetic-video.js (in dist/ after pnpm build) beside the page.")
let copied = ""
buttons([
  [
    "Copy the code",
    async () => {
      await navigator.clipboard?.writeText(pageCode())
      copied = "Copied."
      setTimeout(() => {
        copied = ""
        syncControls()
      }, 1500)
    },
  ],
  [
    "Download the script",
    () => {
      if (file) save(new Blob([file as Uint8Array<ArrayBuffer>]), fileName)
    },
  ],
])
hint(() => copied, true)

// ---------------------------------------------------------------- an HDR video

/**
 * The film as an HDR video file. A browser cannot write one, so every frame is drawn here, as it is
 * on screen (the look, the fill, the levels), and handed to the maker on the machine the playground
 * is served from (hdr-server.ts), which packs them with ffmpeg.
 */
const hdr = {
  /** how bright the picture's white ends up, in nits */
  peak: HDR_PEAK,
  busy: false,
  note: "",
  stop: null as AbortController | null,
  /** is the maker there: it is under `pnpm dev`, and not on a page served as plain files */
  here: null as boolean | null,
}
/**
 * The longer side of the video, in pixels. Each cell is a whole number of pixels, as on screen: as
 * many as fit HDR_SIDE. A fine grid would be left with a pixel or two a cell there, too few to tell
 * the dots apart, so it is given HDR_CELL pixels a cell and a larger video, up to HDR_MOST.
 */
const HDR_SIDE = 1920
const HDR_MOST = 3840
const HDR_CELL = 3

/** The video's size for a script: how many pixels across a cell is, and the picture's width and height. */
export function hdrSize(s: DotScript): { cell: number; width: number; height: number } {
  const sizeAt = (w: number) => {
    const [cw, ch] = cellPixels(s, w)
    return { cell: cw, width: s.width * cw, height: s.height * ch }
  }
  /** the widest cell whose picture is no longer than `side` either way, and never under a cell's own smallest size */
  const fits = (side: number) => {
    let w = Math.min(Math.floor(side / s.width), Math.ceil((side * s.cell[0]) / (s.height * s.cell[1])))
    while (w > s.cell[0] && sizeAt(w).height > side) w--
    return Math.max(s.cell[0], w)
  }
  const usual = fits(HDR_SIDE)
  return sizeAt(usual >= HDR_CELL ? usual : Math.max(usual, Math.min(HDR_CELL, fits(HDR_MOST))))
}

void fetch("/api/hdr")
  .then(async (r) => (hdr.here = r.ok && (await r.json()).ok === true))
  .catch(() => (hdr.here = false))
  .finally(syncControls)

async function downloadHdr() {
  const s = player.script
  if (!s || hdr.busy) return
  const mine = (hdr.stop = new AbortController())
  const ask = async (step: string, body?: BodyInit) => {
    // the maker takes a start as JSON and a frame as plain bytes, and nothing else
    const headers = typeof body === "string" ? { "content-type": "application/json" } : body ? { "content-type": "application/octet-stream" } : undefined
    const r = await fetch(`/api/hdr/${step}`, { method: "POST", body, headers, signal: mine.signal })
    if (!r.ok) throw new Error(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? "The video could not be made.")
    return r
  }
  const note = (text: string) => {
    hdr.note = text
    syncControls()
  }
  hdr.busy = true
  let id = ""
  try {
    // the film as it plays here: its colors with the levels on them
    const levels = { contrast: player.contrast, shadows: player.shadows, highlights: player.highlights }
    const script = levels.contrast || levels.shadows || levels.highlights ? scriptWithLevels(s, levels) : s
    const { cell, width, height } = hdrSize(s)
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const g = canvas.getContext("2d", { willReadFrequently: true })
    if (!g) throw new Error("This browser could not make a canvas to draw the video on.")
    const painter = scriptPainter(g, script)
    painter.layout(cell, player.look, player.fill, player.getAttribute("paper") ?? "oklch(0 0 0)", false)
    const reader = scriptReader(script)
    note("Starting.")
    id = ((await (await ask("start", JSON.stringify({ width, height, fps: s.fps, peak: hdr.peak }))).json()) as { id: string }).id
    for (let i = 0; i < s.count; i++) {
      reader.seek(i)
      painter.paint(reader.dots)
      await ask(`frame?id=${id}`, g.getImageData(0, 0, width, height).data)
      note(`Frame ${i + 1} of ${s.count}.`)
    }
    note("Packing the video.")
    const made = await (await ask(`finish?id=${id}`)).blob()
    save(made, `${fileName.replace(/\.dots$/, "")}-hdr.mp4`)
    note(`Saved: ${(made.size / 1e6).toFixed(2)} MB, ${width - (width % 2)} by ${height - (height % 2)} pixels, HLG.`)
  } catch (e) {
    // the maker is told to let go of what it had
    if (id) void fetch(`/api/hdr/cancel?id=${id}`, { method: "POST" }).catch(() => {})
    note(mine.signal.aborted ? "Stopped." : e instanceof Error ? e.message : "The video could not be made.")
  } finally {
    hdr.busy = false
    syncControls()
  }
}

h2("HDR video", "export")
slider(
  "peak",
  200,
  HDR_PEAK,
  50,
  () => (hdr.peak <= HDR_WHITE ? 200 : hdr.peak),
  (v) => (hdr.peak = v <= 200 ? HDR_WHITE : v),
  (v) => (v <= 200 ? `${HDR_WHITE} nits: no extra light` : `${v} nits`),
)
help(
  "How bright the picture's white ends up. The file is an HDR video as a phone records it (HEVC, ten bits, HLG): a photo app or a social app shows it with its lights brighter than the page's white. The dim and middle tones stay where they are; only the light end is given more light, the lightest most, up to the peak. The picture is the film as it plays here: the look, the fill and the levels. Made by ffmpeg on this machine; nothing is sent anywhere else.",
)
buttons((): ButtonItem[] => (hdr.busy ? [["Stop", () => hdr.stop?.abort()]] : [["Download HDR video", downloadHdr]]))
hint(() => hdr.note, true)
// this one must not be missed, so it is on the panel and not behind a "?"
hint(() => (hdr.here === false ? "The HDR video is made by ffmpeg on the machine that serves this page. This page is served as plain files: run the playground with pnpm dev to use it." : ""))

// ---------------------------------------------------------------- what the app shows beside the panel

/**
 * A value as it is written between an attribute's quotes. A file's name can hold any character, and
 * the code made here is pasted into someone's page: a quote in a name must not end the attribute and
 * begin another.
 */
export const quoted = (value: string | number) => `"${String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;")}"`

/** The code that plays this script on a page, with the settings chosen here. */
export function pageCode(): string {
  const s = player.script
  if (!s) return ""
  const attributes = [`src=${quoted(fileName)}`, "autoplay"]
  if (player.loop) attributes.push("loop")
  if (player.look !== s.look) attributes.push(`look=${quoted(player.look)}`)
  if (player.hasAttribute("fill")) attributes.push(`fill=${quoted(player.fill)}`)
  if (player.speed !== 1) attributes.push(`speed=${quoted(player.speed)}`)
  if (player.contrast) attributes.push(`contrast=${quoted(player.contrast)}`)
  if (player.shadows) attributes.push(`shadows=${quoted(player.shadows)}`)
  if (player.highlights) attributes.push(`highlights=${quoted(player.highlights)}`)
  return `<script src="aesthetic-video.js"></script>\n<aesthetic-video ${attributes.join(" ")}></aesthetic-video>`
}

/** What the script holds, each as a few words: its grid, its frames, its length, its colors, its file. */
export function facts(): string[] {
  const s = player.script
  if (!s) return []
  return [
    `${s.width} by ${s.height} ${s.look === "text" ? "letters" : "dots"}`,
    `${s.fps} frames a second`,
    `${scriptSeconds(s).toFixed(1)} s`,
    `${s.palette.length / 3} colors`,
    ...(file ? [`${(file.length / 1e6).toFixed(2)} MB`] : []),
  ]
}

/** What went wrong with the last file, in words, or nothing. */
export const problem = () => trouble

/** How far the reading of the video's frames has come, or null when nothing is being read. */
export const readingNow = () => reading

/** Give up the reading under way. The film on screen stays; the frames kept before are gone. */
export function stopReading() {
  if (!reading) return
  stop?.abort()
  reading = null
  // a look that was waiting for this reading is not coming
  lookWanted = null
  say(player.script ? "Stopped. The film shown is the one made before." : "Stopped.")
}

/**
 * The script's colors as they play: its list, from dark to light, with the levels on it. Three bytes
 * a color. Worked out again only when the script or a level changes.
 */
let shownFor = ""
let shown: Uint8Array | null = null
export function colors(): Uint8Array | null {
  const s = player.script
  if (!s) return null
  const key = `${player.contrast}|${player.shadows}|${player.highlights}`
  if (shown && shownFor === key && shownOf === s.palette) return shown
  shownFor = key
  shownOf = s.palette
  return (shown = levelPalette(s.palette, { contrast: player.contrast, shadows: player.shadows, highlights: player.highlights }))
}
let shownOf: Uint8Array | null = null

player.addEventListener("ready", syncControls)
player.addEventListener("timeupdate", syncControls)
player.addEventListener("ended", syncControls)
player.addEventListener("error", (e) => {
  const reason: unknown = e instanceof CustomEvent ? e.detail : null
  trouble = reason instanceof Error ? reason.message.replace(/^aesthetic-video: /, "") : "That file could not be played."
  syncControls()
})

const src = new URLSearchParams(location.search).get("src")
if (src) {
  // fetched here, not by the player, so the file's bytes are kept for the download
  fetch(src)
    .then(async (res) => {
      if (!res.ok) throw new Error(`Could not load ${src} (${res.status}).`)
      await open(new Uint8Array(await res.arrayBuffer()), src.split("/").pop() || "film.dots")
    })
    .catch((e: unknown) => {
      trouble = e instanceof Error ? e.message : "That file could not be loaded."
      syncControls()
    })
}
// with nothing to play yet, the player takes no room
else player.hidden = true
