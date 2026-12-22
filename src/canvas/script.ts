import { linearSrgbToOklch, linearToSrgb8, oklchToLinearSrgb, parseOklch, srgb8ToLinear } from "../core/color.js"
import type { Frame } from "../core/frame.js"
import {
  scriptFileBody,
  scriptFrameIndex,
  scriptFromBody,
  scriptPalette,
  scriptReader,
  scriptSeconds,
  scriptWithLevels,
  SCRIPT_MAX_BYTES,
  type DotScript,
  type ScriptLevels,
  type ScriptLook,
} from "../core/script.js"
import { drawDots, FULL_RADIUS_SQUARE } from "./draw.js"

/**
 * Load a dot script (a ".dots" file) from an address, or from its bytes. The file is unpacked with
 * the browser's own tool, so nothing is shipped for it.
 */
export async function loadScript(source: string | URL | ArrayBuffer | Uint8Array): Promise<DotScript> {
  let bytes: ArrayBuffer | Uint8Array
  if (typeof source === "string" || source instanceof URL) {
    const res = await fetch(source)
    if (!res.ok) throw new Error(`aesthetic-video: could not load ${String(source)} (${res.status})`)
    bytes = await res.arrayBuffer()
  } else bytes = source
  const squeezed = scriptFileBody(bytes)
  if (typeof DecompressionStream !== "function") throw new Error("aesthetic-video: this browser cannot unpack a dot script (it has no DecompressionStream)")
  const reader = new Blob([squeezed as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("deflate")).getReader()
  // A small file can be made to unpack to an enormous one. It is read a piece at a time, and given
  // up the moment it passes the most a script may be.
  const pieces: Uint8Array[] = []
  let size = 0
  for (;;) {
    let piece: ReadableStreamReadResult<Uint8Array>
    try {
      piece = await reader.read()
    } catch {
      throw new Error("aesthetic-video: this dot script is damaged")
    }
    if (piece.done) break
    size += piece.value.length
    if (size > SCRIPT_MAX_BYTES) {
      void reader.cancel()
      throw new Error("aesthetic-video: this dot script unpacks to more than a script may hold")
    }
    pieces.push(piece.value)
  }
  const body = new Uint8Array(size)
  let at = 0
  for (const piece of pieces) {
    body.set(piece, at)
    at += piece.length
  }
  return scriptFromBody(body)
}

/** In what the canvas shows, the value of a dot that has not been drawn yet. No color has it. */
const NONE = 65535
/** The sheet of ready-drawn dots has this many across: 32, so a color's column is its five low bits. */
const SHEET_ACROSS = 32
const SHEET_SHIFT = 5
/** A frame's dots name their color in one byte, so the sheet's dots are drawn this many colors at a time. */
const BATCH = 256

const BLACK = "oklch(0 0 0)"
const WHITE = "oklch(1 0 0)"

/** The letters of the text look, as a typewriter would set them: every one the same width. */
const TEXT_FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace'
/**
 * The letters a text script may use, from the least ink to the most (the usual order, before they
 * are measured). Which letter a cell gets is decided by measuring the ink of each in the font the
 * page really has.
 */
const LETTERS = " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$"

/** Makes a spare canvas of a given size, and gives its 2D context. */
export type MakeSheet = (width: number, height: number) => CanvasRenderingContext2D

/** Set a context up to draw one letter in the middle of a cell; returns the height of its baseline in the cell. */
function setLetters(a: CanvasRenderingContext2D, cw: number, ch: number): number {
  // bold: a letter a few screen pixels across needs the weight to be read
  a.font = `bold 100px ${TEXT_FONT}`
  const m = a.measureText("M")
  const wide = m.width > 0 ? m.width / 100 : 0.6
  // how far a capital rises above the line the letters stand on, and how far a tail (g, p, y) hangs below it
  const up = m.actualBoundingBoxAscent > 0 ? m.actualBoundingBoxAscent / 100 : 0.7
  const hang = a.measureText("gjpqy").actualBoundingBoxDescent
  const down = hang > 0 ? hang / 100 : 0.22
  // as large as fits: a letter no wider than its cell, and no taller from the top of a capital to the end of a tail
  const size = Math.min(cw / wide, ch / (up + down))
  a.font = `bold ${size}px ${TEXT_FONT}`
  a.textAlign = "center"
  a.textBaseline = "alphabetic"
  return (ch - (up + down) * size) / 2 + up * size
}

interface Ramp {
  letters: string[]
  /** the share of its cell each letter inks, as a share of the most any letter inks: 0 to 1, rising */
  ink: Float32Array
}
const ramps = new Map<string, Ramp>()

/** A cell of one color is shown as one of this many letters of nearly the same ink, so a flat part of the picture is not one letter repeated. */
const VARIANTS = 4

/**
 * How solid the cell behind a letter is when no fill is given: a little over half. The cell then
 * carries the picture, and the letter, at full strength, stands out of it.
 */
export const TEXT_FILL = 0.56
/** How much of its cell a dot covers when no fill is given. */
export const DOT_FILL = 0.7

/**
 * The letters in order of their ink, found by drawing each one in the page's own font and counting.
 * A lighter cell then gets a letter with more ink.
 */
function letterRamp(sheet: MakeSheet, cell: [number, number]): Ramp {
  const key = `${cell[0]}:${cell[1]}`
  const hit = ramps.get(key)
  if (hit) return hit
  const w = 24, h = Math.max(1, Math.round((24 * cell[1]) / cell[0]))
  const a = sheet(w, h)
  const base = setLetters(a, w, h)
  const all = [...LETTERS]
  const ink = all.map((letter) => {
    a.fillStyle = BLACK
    a.fillRect(0, 0, w, h)
    a.fillStyle = WHITE
    a.fillText(letter, w / 2, base)
    const data = a.getImageData(0, 0, w, h).data
    let sum = 0
    for (let i = 0; i < data.length; i += 4) sum += data[i]
    return sum
  })
  const most = Math.max(...ink)
  // a canvas that draws nothing (a simulated page) leaves the letters in their usual order
  const share = ink.map((v, i) => (most > 0 ? v / most : i / (all.length - 1)))
  const order = all.map((_, i) => i).sort((p, q) => share[p] - share[q])
  const ramp = { letters: order.map((i) => all[i]), ink: Float32Array.from(order.map((i) => share[i])) }
  ramps.set(key, ramp)
  return ramp
}

/**
 * A cell's size on screen, in whole pixels, when it is `width` whole pixels across. A square cell is
 * as tall as it is wide. A letter's cell is half as tall again, to the whole pixel below: so a cell
 * can be any whole number of pixels wide, a film of letters fills the same width as a film of dots,
 * and it is never taller than its true shape (at an odd width it is under a pixel a row less tall).
 */
export function cellPixels(script: DotScript, width: number): [number, number] {
  const w = Math.max(1, Math.floor(width))
  return [w, Math.max(1, Math.floor((w * script.cell[1]) / script.cell[0]))]
}

export interface ScriptPainter {
  /**
   * Lay the dots out with each cell `width` whole screen pixels across (and as tall as `cellPixels`
   * says), and start from clear paper. The canvas must be exactly that many pixels for all the dots
   * across and down.
   */
  layout(width: number, look: ScriptLook, fill: number, paper: string, transparent: boolean): void
  /** Draw the dots whose color differs from what the canvas shows. Returns how many were drawn. */
  paint(dots: ArrayLike<number>): number
}

/**
 * Puts a script's dots on a canvas, and after the first time draws only the dots that changed.
 *
 * Each dot has its own cell of whole screen pixels and stays inside it. So a dot of each color is
 * drawn once, on a spare sheet, and a dot that changed is put right by copying its new color's cell
 * from the sheet. The sheet's dots are drawn by `drawDots`, the same code as any other frame, at the
 * same place within the cell, so the canvas ends the same as if every dot had been drawn in place.
 *
 * The copying is done on the picture's own pixels, held in memory: the sheet is read once, a changed
 * dot's pixels are copied across, and the rows that changed are handed to the canvas in one piece.
 * A film of ninety thousand dots where one in eight changes every frame then costs a fraction of a
 * millisecond a frame to copy, where asking the canvas to copy each dot cost about ten.
 *
 * Every dot is given the same light, `fill`: the share of its cell it covers, by the dot screen's
 * own rule. A round dot stops at touching its neighbors (a fill of about 0.78).
 *
 * In the text look a cell is filled and holds a letter. The whole cell is laid in the cell's color
 * at part strength (`fill`: 0 leaves bare paper behind the letter, 1 a solid cell), and the letter
 * is drawn over it, bold, in the color at full strength. So the picture is whole, as with dots, and
 * the letters are a lighter weave within it.
 *
 * Which letter follows how light the cell's color is (its OKLCH lightness). The lighter the cell,
 * the more ink the letter has, and a cell near black has none. A cell picks among a few letters of
 * nearly the same ink by its place, so a flat part of the picture is not one letter repeated, and it
 * keeps its letter for as long as it keeps its color.
 *
 * A letter is not copied from a sheet: the ink of each letter is kept, one byte a pixel, and a
 * cell's pixels are worked out from its two colors and the ink. It is still only the cells that
 * changed.
 */
export function scriptPainter(g: CanvasRenderingContext2D, script: DotScript, sheet?: MakeSheet): ScriptPainter {
  const cols = script.width, rows = script.height, P = cols * rows
  const colors = script.palette.length / 3
  const make: MakeSheet =
    sheet ??
    ((w, h) => {
      const c = g.canvas.ownerDocument.createElement("canvas")
      c.width = w
      c.height = h
      // a spare canvas is drawn on once and then read: keep it in memory, not on the graphics card
      const x = c.getContext("2d", { willReadFrequently: true })
      if (!x) throw new Error("aesthetic-video: could not make a spare canvas")
      return x
    })
  const shown = new Uint16Array(P).fill(NONE)
  // which of the letters of one color each cell takes: fixed by its place, evenly spread
  const variant = new Uint8Array(P)
  for (let i = 0; i < P; i++) variant[i] = (Math.imul(i + 1, 0x9e3779b1) >>> 16) % VARIANTS
  // The text look. The ink of every letter in use, one byte a pixel, a cell's worth for each letter.
  let text = false
  let ink = new Uint8Array(0)
  // the letter (by its place in order of ink) for each color, or -1 for none; and the first and the
  // last letter that have any ink
  const pick = new Int16Array(colors)
  let firstInked = 0, lastLetter = 0
  // the cell behind a letter, for each color: red, green, blue and how solid
  const ground = new Uint8Array(colors * 4)
  const palette = scriptPalette(script)
  // one dot of each color, a batch of colors at a time, for `drawDots` to draw on the sheet
  const one: Frame = {
    count: 0,
    x: new Float32Array(BATCH),
    y: new Float32Array(BATCH),
    r: new Float32Array(BATCH),
    color: Uint8Array.from({ length: BATCH }, (_, i) => i),
    palette: [],
    width: 0,
    height: 0,
  }
  const theme = { ink: WHITE, paper: BLACK }
  let spare: CanvasRenderingContext2D | null = null
  let cw = 1, ch = 1
  // the picture's pixels and the sheet's, one whole number to a pixel, and how wide the sheet is
  let image: ImageData | null = null
  let picture = new Uint32Array(0)
  let ready = new Uint32Array(0)
  let sheetWidth = 0

  return {
    layout(width, look, fill, paper, clear) {
      ;[cw, ch] = cellPixels(script, width)
      theme.paper = paper
      const a = (spare ??= make(1, 1))
      text = look === "text"
      image = g.createImageData(cols * cw, rows * ch)
      picture = new Uint32Array(image.data.buffer, image.data.byteOffset, image.data.length >> 2)
      // nothing is on the picture yet: the next paint puts every dot, and the dots cover it all
      shown.fill(NONE)
      if (look === "text") {
        const ramp = letterRamp(make, script.cell)
        // every letter there is, in order of ink
        const letters = ramp.letters
        // draw each letter once, white on black, side by side, and keep its ink
        const stripWidth = letters.length * cw
        a.canvas.width = stripWidth
        a.canvas.height = ch
        a.setTransform(1, 0, 0, 1, 0, 0)
        a.fillStyle = BLACK
        a.fillRect(0, 0, stripWidth, ch)
        a.fillStyle = WHITE
        const base = setLetters(a, cw, ch)
        letters.forEach((letter, l) => {
          a.save()
          a.beginPath()
          a.rect(l * cw, 0, cw, ch)
          a.clip()
          a.fillText(letter, l * cw + cw / 2, base)
          a.restore()
        })
        const strip = a.getImageData(0, 0, stripWidth, ch).data
        ink = new Uint8Array(letters.length * cw * ch)
        for (let l = 0; l < letters.length; l++) {
          for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) ink[(l * ch + y) * cw + x] = strip[4 * (y * stripWidth + l * cw + x)]
        }
        // for each color: the letter its lightness asks for, and the cell behind the letter
        lastLetter = ramp.letters.length - 1
        firstInked = Math.max(0, ramp.ink.findIndex((v) => v > 0))
        const solid = Math.max(0, Math.min(1, fill))
        const back = clear ? [0, 0, 0] : oklchToLinearSrgb(parseOklch(paper)).map(linearToSrgb8)
        for (let c = 0; c < colors; c++) {
          const r = script.palette[3 * c], gr = script.palette[3 * c + 1], b = script.palette[3 * c + 2]
          const light = linearSrgbToOklch(srgb8ToLinear(r), srgb8ToLinear(gr), srgb8ToLinear(b)).l
          let best = 0
          for (let i = 1; i <= lastLetter; i++) if (Math.abs(ramp.ink[i] - light) < Math.abs(ramp.ink[best] - light)) best = i
          pick[c] = ramp.ink[best] > 0 ? best : -1
          // on clear paper the ground is the color itself, part solid; on paper it is paper and color mixed
          ground[4 * c] = clear ? r : Math.round(back[0] + (r - back[0]) * solid)
          ground[4 * c + 1] = clear ? gr : Math.round(back[1] + (gr - back[1]) * solid)
          ground[4 * c + 2] = clear ? b : Math.round(back[2] + (b - back[2]) * solid)
          ground[4 * c + 3] = clear ? Math.round(255 * solid) : 255
        }
        return
      }
      // the sheet: every color's cell, thirty-two across
      const sheetHeight = Math.ceil(colors / SHEET_ACROSS) * ch
      sheetWidth = SHEET_ACROSS * cw
      a.canvas.width = sheetWidth
      a.canvas.height = sheetHeight
      a.setTransform(1, 0, 0, 1, 0, 0)
      if (!clear) {
        a.fillStyle = paper
        a.fillRect(0, 0, sheetWidth, sheetHeight)
      }
      {
        // the dot screen's rule on a square grid: a dot covers the share of its cell that is its light
        const light = Math.max(0, Math.min(look === "round" ? Math.PI / 4 : 1, fill))
        one.r.fill(FULL_RADIUS_SQUARE * Math.sqrt(light) * Math.min(cw, ch))
        one.width = sheetWidth
        one.height = sheetHeight
        for (let from = 0; from < colors; from += BATCH) {
          one.count = Math.min(BATCH, colors - from)
          one.palette = palette.slice(from, from + one.count)
          for (let k = 0; k < one.count; k++) {
            const c = from + k
            one.x[k] = ((c % SHEET_ACROSS) + 0.5) * cw
            one.y[k] = (Math.floor(c / SHEET_ACROSS) + 0.5) * ch
          }
          drawDots(a, one, theme, 1, look)
        }
        a.setTransform(1, 0, 0, 1, 0, 0)
      }
      // read the sheet once; from here on a dot is put on the picture by copying its pixels
      const sheetPixels = a.getImageData(0, 0, sheetWidth, sheetHeight).data
      ready = new Uint32Array(sheetPixels.buffer, sheetPixels.byteOffset, sheetPixels.length >> 2)
    },
    paint(dots) {
      if (!image) return 0
      const width = cols * cw
      const bytes = image.data
      const colorsOf = script.palette
      const cellSize = cw * ch
      let m = 0, k = 0
      // the first and the last row of dots that changed
      let top = -1, bottom = -1
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < cols; i++, k++) {
          const c = dots[k]
          if (c === shown[k]) continue
          shown[k] = c
          if (top < 0) top = j
          bottom = j
          m++
          if (!text) {
            // where this color's cell starts on the sheet, and where the dot's cell starts on the picture
            let s = (c >> SHEET_SHIFT) * ch * sheetWidth + (c & (SHEET_ACROSS - 1)) * cw
            let d = j * ch * width + i * cw
            for (let y = 0; y < ch; y++) {
              for (let x = 0; x < cw; x++) picture[d + x] = ready[s + x]
              s += sheetWidth
              d += width
            }
            continue
          }
          // which letter this cell holds, if any
          const letter = pick[c] >= 0 ? Math.max(firstInked, Math.min(lastLetter, pick[c] - 1 + variant[k])) : -1
          // the cell's ground, and the color the letter's ink takes it to
          const r0 = ground[4 * c], g0 = ground[4 * c + 1], b0 = ground[4 * c + 2], a0 = ground[4 * c + 3]
          const r1 = colorsOf[3 * c] - r0, g1 = colorsOf[3 * c + 1] - g0, b1 = colorsOf[3 * c + 2] - b0, a1 = 255 - a0
          let at = letter * cellSize
          for (let y = 0; y < ch; y++) {
            let o = 4 * ((j * ch + y) * width + i * cw)
            for (let x = 0; x < cw; x++, o += 4) {
              const t = letter < 0 ? 0 : ink[at++] / 255
              bytes[o] = r0 + r1 * t
              bytes[o + 1] = g0 + g1 * t
              bytes[o + 2] = b0 + b1 * t
              bytes[o + 3] = a0 + a1 * t
            }
          }
        }
      }
      // hand the canvas the rows that changed, in one piece
      if (m > 0) g.putImageData(image, 0, 0, 0, top * ch, width, (bottom - top + 1) * ch)
      return m
    },
  }
}

export interface ScriptPlayOptions {
  /** How each dot is drawn: "square", "round" or "text". Default: the look the script was made for. */
  look?: ScriptLook
  /**
   * From 0 to 1. For dots, the share of its cell each dot covers: default 0.7, a thin gap between
   * squares and round dots that nearly touch. For text, how solid the cell behind each letter is:
   * default 0.56; 0 leaves bare paper behind the letters, 1 a solid cell.
   */
  fill?: number
  /** What is behind the dots, as an OKLCH color. Default black. */
  paper?: string
  /**
   * Levels. `contrast` above 0 pulls the tones apart about the middle, so lights stand out from a
   * dim picture; it is worked out first. Then `highlights` above 0 lifts only the light part, up
   * toward full white, and `shadows` above 0 deepens only the dark part, down toward black.
   * Each runs from -1 to 1. Default: the picture as it was made.
   */
  levels?: ScriptLevels
  /** Leave the canvas clear behind the dots instead of filling it with the paper color. */
  transparent?: boolean
  /** Start over at the end. Default false. */
  loop?: boolean
  /** Start playing at once. Default false: the first frame is shown and held. */
  autoplay?: boolean
  /** Play faster or slower. Default 1. */
  speed?: number
  /** Pixel density. Default: the device's own, so every dot is a whole number of screen pixels. */
  pixelRatio?: number
  /**
   * Reduced motion: "auto" (the default) follows the visitor's system setting. When on, the player
   * holds one still frame.
   */
  reducedMotion?: "auto" | boolean
  /** The element whose width the picture fits. Default: the canvas's parent. */
  box?: HTMLElement
  /** "width" (the default) fits the box's width; "box" fits its width and its height. */
  fit?: "width" | "box"
  /** Called when the script reaches its end (not when it loops). */
  onEnded?: () => void
  /** Called when the frame shown changes, with the time in seconds. */
  onTime?: (seconds: number) => void
}

/**
 * A dot script playing on a canvas. It follows the same rules as the stage:
 * - paused or at its end, it draws once and stops: no frames at all;
 * - it runs only while it is on screen and the tab is visible;
 * - under reduced motion it holds one still frame;
 * - its clock counts running time only.
 */
export interface ScriptPlayer {
  readonly script: DotScript
  readonly canvas: HTMLCanvasElement
  /** How long the script runs, in seconds. */
  readonly duration: number
  /** Where the script is now, in seconds. */
  readonly time: number
  /** True when it is not set to play: before `play`, after `pause`, and at the end. */
  readonly paused: boolean
  /** True while it is drawing frames (playing, on screen, tab visible). */
  readonly running: boolean
  speed: number
  loop: boolean
  play(): void
  pause(): void
  /** Go to a time in seconds, playing or paused. */
  seek(seconds: number): void
  setLook(look: ScriptLook): void
  /** `undefined` goes back to the look's own default. */
  setFill(fill: number | undefined): void
  setPaper(paper: string): void
  /** Move the two ends of the tones: the peaks toward white, the deepest shadows toward black. The script itself is not changed. */
  setLevels(levels: ScriptLevels): void
  destroy(): void
}

/**
 * Play a dot script on a canvas. The player sizes the canvas itself: each dot gets a whole number of
 * screen pixels, as many as fit the box, so the grid is even. (When even one pixel a dot is too wide
 * for the box, the browser scales the picture down.)
 */
export function playScript(script: DotScript, canvas: HTMLCanvasElement, opts: ScriptPlayOptions = {}): ScriptPlayer {
  const g = canvas.getContext("2d", { alpha: !!opts.transparent })
  if (!g) throw new Error("aesthetic-video: this canvas has no 2D context")
  const cols = script.width, rows = script.height
  const reader = scriptReader(script)
  const sheet: MakeSheet = (w, h) => {
    const spare = canvas.ownerDocument.createElement("canvas")
    spare.width = w
    spare.height = h
    // a spare canvas is drawn on once and then read: keep it in memory, not on the graphics card
    const x = spare.getContext("2d", { willReadFrequently: true })
    if (!x) throw new Error("aesthetic-video: could not make a spare canvas")
    return x
  }
  /** A painter for the script's colors with the levels applied. The frames are the same either way. */
  const painterFor = (levels: ScriptLevels | undefined) =>
    scriptPainter(g, levels && (levels.contrast || levels.shadows || levels.highlights) ? scriptWithLevels(script, levels) : script, sheet)
  let painter = painterFor(opts.levels)
  const duration = scriptSeconds(script)
  const box = opts.box ?? canvas.parentElement
  const fitBox = opts.fit === "box"

  let look = opts.look ?? script.look
  let fill = opts.fill
  let paper = opts.paper ?? BLACK
  let loop = !!opts.loop
  let speed = opts.speed && opts.speed > 0 ? opts.speed : 1

  const ratio = () => opts.pixelRatio ?? (typeof devicePixelRatio === "number" ? devicePixelRatio : 1)
  const motionQuery = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null
  const reduced = () => (opts.reducedMotion === "auto" || opts.reducedMotion === undefined ? !!motionQuery?.matches : opts.reducedMotion)

  // the box's size is read when it changes, not on every frame: reading it asks the browser for layout
  let boxW = 0, boxH = 0
  const measure = () => {
    boxW = box ? box.clientWidth : 0
    boxH = box ? box.clientHeight : 0
  }
  // set whenever the layout may have changed: the box, the look, the fill, the paper
  let stale = true
  let fitRatio = 0
  let fitCell = 0

  const fit = () => {
    const r = ratio()
    // A cell is as many whole screen pixels wide as fit the box: the same for letters as for dots,
    // so a film of letters is as wide as a film of dots. With no box, a cell is its own smallest size.
    let w = boxW > 0 ? Math.floor((boxW * r) / cols) : script.cell[0]
    if (fitBox && boxH > 0) {
      // no taller than the box either: start from the width its height allows, and step down to fit
      w = Math.min(w, Math.ceil((boxH * r * script.cell[0]) / (rows * script.cell[1])))
      while (w > script.cell[0] && rows * cellPixels(script, w)[1] > boxH * r) w--
    }
    // never under the cell's own smallest size, where a letter's cell would lose its shape
    const [cw, ch] = cellPixels(script, Math.max(script.cell[0], w))
    const wide = cols * cw, tall = rows * ch
    // on the page the canvas is exactly its own pixels, unless even its smallest cell is too wide
    let width = wide / r
    if (boxW > 0) width = Math.min(width, boxW)
    if (fitBox && boxH > 0) width = Math.min(width, (boxH * wide) / tall)
    canvas.style.width = `${width}px`
    canvas.style.height = "auto"
    if (cw !== fitCell) {
      canvas.width = wide
      canvas.height = tall
    }
    fitCell = cw
    fitRatio = r
    stale = false
    painter.layout(cw, look, fill ?? (look === "text" ? TEXT_FILL : DOT_FILL), paper, !!opts.transparent)
  }

  let time = 0
  let paused = !opts.autoplay
  let onScreen = true
  let tabVisible = typeof document === "undefined" ? true : document.visibilityState !== "hidden"
  let raf = 0
  let last = -1
  let destroyed = false
  // false until `playScript` has returned; observers that call back early must not draw before then
  let ready = false

  /** Draw the frame for the time it is now: only the dots that differ from what the canvas shows. */
  const show = () => {
    if (stale || ratio() !== fitRatio) fit()
    reader.seek(scriptFrameIndex(script, time))
    painter.paint(reader.dots)
  }

  const running = () => !paused && onScreen && tabVisible && !destroyed && !reduced() && script.count > 1

  const tick = (now: number) => {
    raf = 0
    if (!running()) {
      last = -1
      return
    }
    raf = requestAnimationFrame(tick)
    // A long gap (the page was held up) is not played through: the clock moves at most a quarter of
    // a second per frame.
    if (last >= 0) time += Math.min(0.25, (now - last) / 1000) * speed
    last = now
    let ended = false
    if (time >= duration) {
      if (loop) time %= duration
      else {
        time = duration
        paused = true
        ended = true
        cancelAnimationFrame(raf)
        raf = 0
        last = -1
      }
    }
    const before = reader.frame
    show()
    if (reader.frame !== before) opts.onTime?.(time)
    if (ended) opts.onEnded?.()
  }

  /** Something changed: start the loop if it should play, else draw the one still frame. */
  const wake = () => {
    if (destroyed || !ready) return
    if (running()) {
      if (!raf) raf = requestAnimationFrame(tick)
    } else show()
  }

  const io =
    typeof IntersectionObserver === "function"
      ? new IntersectionObserver((entries) => {
          for (const e of entries) onScreen = e.isIntersecting
          if (onScreen) wake()
        })
      : null
  io?.observe(canvas)
  const ro =
    typeof ResizeObserver === "function" && box
      ? new ResizeObserver(() => {
          measure()
          stale = true
          if (!raf) wake()
        })
      : null
  if (box) ro?.observe(box)
  const onVis = () => {
    tabVisible = document.visibilityState !== "hidden"
    // the time spent hidden is not running time: the clock picks up where it stopped
    if (!tabVisible) last = -1
    else wake()
  }
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVis)
  const onMotion = () => wake()
  motionQuery?.addEventListener?.("change", onMotion)

  /** A setting that changes the layout: lay out again on the next frame, or now when at rest. */
  const relay = () => {
    stale = true
    if (!raf) wake()
  }

  const player: ScriptPlayer = {
    script,
    canvas,
    duration,
    get time() {
      return time
    },
    get paused() {
      return paused
    },
    get running() {
      return raf !== 0
    },
    get speed() {
      return speed
    },
    set speed(v) {
      if (v > 0) speed = v
    },
    get loop() {
      return loop
    },
    set loop(v) {
      loop = !!v
    },
    play() {
      // at the end, play starts over
      if (time >= duration) time = 0
      paused = false
      wake()
    },
    pause() {
      paused = true
      // stop at once, so a seek that follows draws its frame itself and does not wait for a frame that will not come
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      last = -1
    },
    seek(seconds) {
      time = Math.max(0, Math.min(duration, Number.isFinite(seconds) ? seconds : 0))
      if (raf || destroyed || !ready) return
      const before = reader.frame
      show()
      if (reader.frame !== before) opts.onTime?.(time)
    },
    setLook(l) {
      look = l
      relay()
    },
    setFill(f) {
      fill = f
      relay()
    },
    setPaper(p) {
      paper = p
      relay()
    },
    setLevels(levels) {
      painter = painterFor(levels)
      relay()
    },
    destroy() {
      destroyed = true
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      io?.disconnect()
      ro?.disconnect()
      if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVis)
      motionQuery?.removeEventListener?.("change", onMotion)
    },
  }
  // The first draw waits until `playScript` has returned, so `onTime` never runs before the caller
  // holds the player it may refer to.
  void Promise.resolve().then(() => {
    ready = true
    measure()
    wake()
  })
  return player
}
