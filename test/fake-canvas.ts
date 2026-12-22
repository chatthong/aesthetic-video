/**
 * A small canvas that really draws, for tests that must compare two pictures pixel by pixel. It knows
 * just enough of the 2D context for dots: filled rectangles and circles (each pixel covered by the
 * share the shape covers), clearing, copying a part of another such canvas, and reading and writing
 * its pixels as bytes.
 *
 * It also stands in for letters: a letter is a made-up mark, the same for the same letter, which is
 * all that telling one letter's ink from another's needs.
 */
import { linearToSrgb8, oklchToLinearSrgb, parseOklch } from "../src/core/color.js"

type Shape = { kind: "rect"; x: number; y: number; w: number; h: number } | { kind: "arc"; x: number; y: number; r: number }

const tints = new Map<string, [number, number, number]>()
/** A color string as red, green and blue from 0 to 1: the true color of an OKLCH string, as a screen shows it. */
function tint(color: string): [number, number, number] {
  let t = tints.get(color)
  if (!t) {
    try {
      const rgb = oklchToLinearSrgb(parseOklch(color))
      t = [linearToSrgb8(rgb[0]) / 255, linearToSrgb8(rgb[1]) / 255, linearToSrgb8(rgb[2]) / 255]
    } catch {
      // not a color this library writes: any tint will do, so long as it is its own
      const n = tints.size + 1
      t = [((n * 37) % 97) / 97, ((n * 59) % 89) / 89, ((n * 83) % 101) / 101]
    }
    tints.set(color, t)
  }
  return t
}

/** The share of the pixel whose top left corner is (px, py) that a shape covers. */
function cover(s: Shape, px: number, py: number): number {
  if (s.kind === "rect") {
    return Math.max(0, Math.min(px + 1, s.x + s.w) - Math.max(px, s.x)) * Math.max(0, Math.min(py + 1, s.y + s.h) - Math.max(py, s.y))
  }
  let inside = 0
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      const dx = px + (i + 0.5) / 4 - s.x, dy = py + (j + 0.5) / 4 - s.y
      if (dx * dx + dy * dy <= s.r * s.r) inside++
    }
  }
  return inside / 16
}

export interface FakeCanvas {
  g: CanvasRenderingContext2D
  /** red, green, blue and cover of every pixel, row by row */
  pixels(): Float64Array
}

export function fakeCanvas(width: number, height: number): FakeCanvas {
  let W = width, H = height
  let px = new Float64Array(W * H * 4)
  let path: Shape[] = []
  let scale = 1
  const canvas = {
    get width() {
      return W
    },
    set width(v: number) {
      W = v
      px = new Float64Array(W * H * 4)
    },
    get height() {
      return H
    },
    set height(v: number) {
      H = v
      px = new Float64Array(W * H * 4)
    },
    pixels: () => px,
  }
  const paint = (s: Shape, color: string, strength: number) => {
    const t = tint(color)
    const x0 = s.kind === "rect" ? s.x : s.x - s.r, x1 = s.kind === "rect" ? s.x + s.w : s.x + s.r
    const y0 = s.kind === "rect" ? s.y : s.y - s.r, y1 = s.kind === "rect" ? s.y + s.h : s.y + s.r
    for (let y = Math.max(0, Math.floor(y0)); y < Math.min(H, Math.ceil(y1)); y++) {
      for (let x = Math.max(0, Math.floor(x0)); x < Math.min(W, Math.ceil(x1)); x++) {
        const a = cover(s, x, y) * strength
        if (a <= 0) continue
        const i = 4 * (y * W + x)
        px[i] = t[0] * a + px[i] * (1 - a)
        px[i + 1] = t[1] * a + px[i + 1] * (1 - a)
        px[i + 2] = t[2] * a + px[i + 2] * (1 - a)
        px[i + 3] = a + px[i + 3] * (1 - a)
      }
    }
  }
  // the part of the canvas drawing is kept to, when a clip is set
  type Clip = { x: number; y: number; w: number; h: number } | null
  let clip = null as Clip
  const kept: Clip[] = []
  const g = {
    canvas,
    fillStyle: "",
    globalAlpha: 1,
    font: "",
    textAlign: "",
    textBaseline: "",
    /** every letter measures the same: six tenths of its size wide, as a fixed-width font's would */
    measureText() {
      const size = parseFloat(/([\d.]+)px/.exec(g.font)?.[1] ?? "10")
      return { width: size * 0.6, actualBoundingBoxAscent: size * 0.7, actualBoundingBoxDescent: size * 0.2 }
    },
    save() {
      kept.push(clip)
    },
    restore() {
      clip = kept.pop() ?? null
    },
    /** the clip is the rectangle last added to the path */
    clip() {
      const last = path[path.length - 1]
      if (last?.kind === "rect") clip = { x: last.x, y: last.y, w: last.w, h: last.h }
    },
    /**
     * A letter is not really drawn: it is a made-up mark, the same for the same letter, in the top
     * left of the clip, its width and height set by the letter. It never reaches the clip's last
     * column or last row, so a cell's far corner is always free of ink.
     */
    fillText(letter: string) {
      if (!clip || letter.trim() === "") return
      const code = letter.codePointAt(0) ?? 0
      const w = 1 + (code % Math.max(1, clip.w - 1)), h = 1 + (code % Math.max(1, clip.h - 1))
      paint({ kind: "rect", x: clip.x, y: clip.y, w, h }, g.fillStyle, g.globalAlpha)
    },
    setTransform(a: number) {
      scale = a
    },
    beginPath() {
      path = []
    },
    moveTo() {},
    rect(x: number, y: number, w: number, h: number) {
      path.push({ kind: "rect", x: x * scale, y: y * scale, w: w * scale, h: h * scale })
    },
    arc(x: number, y: number, r: number) {
      path.push({ kind: "arc", x: x * scale, y: y * scale, r: r * scale })
    },
    fill() {
      for (const s of path) paint(s, g.fillStyle, g.globalAlpha)
    },
    fillRect(x: number, y: number, w: number, h: number) {
      paint({ kind: "rect", x: x * scale, y: y * scale, w: w * scale, h: h * scale }, g.fillStyle, g.globalAlpha)
    },
    clearRect(x: number, y: number, w: number, h: number) {
      for (let j = Math.max(0, y); j < Math.min(H, y + h); j++) px.fill(0, 4 * (j * W + Math.max(0, x)), 4 * (j * W + Math.min(W, x + w)))
    },
    createImageData(w: number, h: number) {
      return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }
    },
    /** the pixels as a real canvas gives them: four bytes each, the color not yet scaled by its cover */
    getImageData(x: number, y: number, w: number, h: number) {
      const data = new Uint8ClampedArray(w * h * 4)
      for (let j = 0; j < h; j++) {
        for (let i = 0; i < w; i++) {
          const s = 4 * ((y + j) * W + x + i), d = 4 * (j * w + i)
          const a = px[s + 3]
          for (let c = 0; c < 3; c++) data[d + c] = a > 0 ? Math.round((px[s + c] / a) * 255) : 0
          data[d + 3] = Math.round(a * 255)
        }
      }
      return { data, width: w, height: h }
    },
    /** put a part of a picture's pixels in place of what is there */
    putImageData(img: { data: Uint8ClampedArray; width: number }, dx: number, dy: number, sx = 0, sy = 0, sw = img.width, sh = img.data.length / 4 / img.width) {
      for (let j = sy; j < sy + sh; j++) {
        for (let i = sx; i < sx + sw; i++) {
          const s = 4 * (j * img.width + i), d = 4 * ((dy + j) * W + dx + i)
          const a = img.data[s + 3] / 255
          for (let c = 0; c < 3; c++) px[d + c] = (img.data[s + c] / 255) * a
          px[d + 3] = a
        }
      }
    },
    /** whole pixels only, the same size in and out: the copied part is laid over what is there */
    drawImage(from: { pixels(): Float64Array; width: number }, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number) {
      const src = from.pixels()
      for (let j = 0; j < sh; j++) {
        for (let i = 0; i < sw; i++) {
          const s = 4 * ((sy + j) * from.width + sx + i), d = 4 * ((dy + j) * W + dx + i)
          const keep = 1 - src[s + 3]
          for (let c = 0; c < 4; c++) px[d + c] = src[s + c] + px[d + c] * keep
        }
      }
    },
  }
  return { g: g as unknown as CanvasRenderingContext2D, pixels: () => px }
}
