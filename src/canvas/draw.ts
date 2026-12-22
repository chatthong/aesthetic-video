import type { Frame } from "../core/frame.js"
import { WHITE_ON_BLACK, type Theme } from "../core/color.js"

const SQRT_PI = Math.sqrt(Math.PI)

/** The radius whose circle has exactly a square cell's area, for cells one apart. */
export const FULL_RADIUS_SQUARE = Math.sqrt(1 / Math.PI)

/**
 * Draw a frame on a 2D canvas: one filled path per colour, so thousands of dots cost one fill each.
 * `paper` fills the canvas first unless `transparent` is set, so a page behind can show through.
 */
export function drawFrame(
  g: CanvasRenderingContext2D,
  frame: Frame,
  theme: Theme = WHITE_ON_BLACK,
  pixelRatio = 1,
  transparent = false,
  /**
   * The outline of each dot. "square" draws a square of the same area as the round dot would have,
   * so the light it shows is the same; it suits a square grid, where it reads as the pixels of a
   * display.
   */
  shape: "round" | "square" = "round",
): void {
  const W = g.canvas.width, H = g.canvas.height
  g.setTransform(1, 0, 0, 1, 0, 0)
  if (transparent) g.clearRect(0, 0, W, H)
  else {
    g.fillStyle = theme.paper
    g.fillRect(0, 0, W, H)
  }
  drawDots(g, frame, theme, pixelRatio, shape)
}

/**
 * Draw a frame's dots over whatever the canvas holds, without filling the paper first. `drawFrame`
 * is the paper and then this. A player that redraws only the dots that changed (a dot script) calls
 * this for those dots alone, so they are drawn by the very same code as a whole frame.
 */
export function drawDots(
  g: CanvasRenderingContext2D,
  frame: Frame,
  theme: Theme = WHITE_ON_BLACK,
  pixelRatio = 1,
  shape: "round" | "square" = "round",
): void {
  if (shape === "square") {
    g.setTransform(1, 0, 0, 1, 0, 0)
    drawSquares(g, frame, theme, pixelRatio)
    g.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    return
  }
  g.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
  const H = g.canvas.height
  const groups = frame.palette.length
  const minR = 0.15 / pixelRatio
  // A dot under about a pixel across cannot show its roundness. A square of the same area gives the
  // same light and is far cheaper for the browser to fill than an arc.
  const squareBelow = 0.8 / pixelRatio
  const right = frame.width, bottom = H / pixelRatio
  const xs = frame.x, ys = frame.y, rs = frame.r, cs = frame.color
  for (let c = 0; c < groups; c++) {
    g.beginPath()
    let any = false
    for (let i = 0; i < frame.count; i++) {
      if (groups > 1 && cs[i] !== c) continue
      const r = rs[i]
      if (r < minR) continue
      const x = xs[i], y = ys[i]
      // nothing to draw for a dot wholly off the picture
      if (x + r < 0 || y + r < 0 || x - r > right || y - r > bottom) continue
      if (r < squareBelow) {
        const side = r * SQRT_PI
        g.rect(x - side / 2, y - side / 2, side, side)
      } else {
        g.moveTo(x + r, y)
        g.arc(x, y, r, 0, Math.PI * 2)
      }
      any = true
    }
    if (!any) continue
    g.fillStyle = frame.palette[c] ?? theme.ink
    g.fill()
  }
}

/** The rim of a square dot is drawn at one of this many strengths. */
const STRENGTHS = 32
/** kept between frames: the strength of each dot's rim (0: none), and how many dots have each */
let rimOf = new Uint8Array(0)
const rimCount = new Int32Array(STRENGTHS + 1)

/** Where a square of n whole screen pixels starts, for a dot whose middle is at screen pixel c. */
const startOf = (c: number, n: number) => Math.floor(c + 1e-3) - (n >> 1)

/**
 * Square dots, each drawn on whole screen pixels.
 *
 * A square 6.75 screen pixels across is drawn as a full square of 6 by 6, and round it a rim one pixel
 * wide (the 7 by 7 square it sits in) at the strength that makes up the rest of its area. A square
 * under one pixel across is the rim alone: one screen pixel at the strength of the share it covers.
 * So the light is the same as the true square's, every dot of one size looks the same wherever it is,
 * and the picture does not depend on how a browser smooths edges. (Left to the browser, a square
 * under a pixel across is either dropped or drawn full according to where in the pixel it falls: a
 * faint grid then shows bands, or ends at a hard line.)
 *
 * A square grows without a jump: the 2 by 2 holds the 1 by 1, the 3 by 3 holds the 2 by 2, and so on.
 */
function drawSquares(g: CanvasRenderingContext2D, frame: Frame, theme: Theme, pixelRatio: number): void {
  const groups = frame.palette.length
  const xs = frame.x, ys = frame.y, rs = frame.r, cs = frame.color
  const scale = SQRT_PI * pixelRatio
  if (rimOf.length < frame.count) rimOf = new Uint8Array(frame.count)
  for (let c = 0; c < groups; c++) {
    g.beginPath()
    let cores = 0, rims = 0
    rimCount.fill(0)
    for (let i = 0; i < frame.count; i++) {
      if (groups > 1 && cs[i] !== c) continue
      const across = rs[i] * scale
      let n = Math.floor(across)
      // the share of the rim's area that the square reaches into
      let rim = Math.round(((across * across - n * n) / (2 * n + 1)) * STRENGTHS)
      if (rim === STRENGTHS) {
        n++
        rim = 0
      }
      rimOf[i] = rim
      if (rim > 0) {
        rimCount[rim]++
        rims++
      }
      if (n === 0) continue
      g.rect(startOf(xs[i] * pixelRatio, n), startOf(ys[i] * pixelRatio, n), n, n)
      cores++
    }
    if (cores === 0 && rims === 0) continue
    g.fillStyle = frame.palette[c] ?? theme.ink
    if (cores > 0) g.fill()
    if (rims === 0) continue
    // the rims: the next square up, over the full one, one fill for each strength in use
    for (let s = 1; s < STRENGTHS; s++) {
      if (rimCount[s] === 0) continue
      g.beginPath()
      for (let i = 0; i < frame.count; i++) {
        if (rimOf[i] !== s || (groups > 1 && cs[i] !== c)) continue
        const n = Math.floor(rs[i] * scale) + 1
        g.rect(startOf(xs[i] * pixelRatio, n), startOf(ys[i] * pixelRatio, n), n, n)
      }
      g.globalAlpha = s / STRENGTHS
      g.fill()
    }
    g.globalAlpha = 1
  }
}
