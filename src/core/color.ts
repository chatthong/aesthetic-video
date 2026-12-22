/**
 * Colours are OKLCH. The canvas takes OKLCH strings as they are; the picture and video outputs, which
 * write pixels themselves, turn them into sRGB here.
 */

export interface Oklch {
  l: number
  c: number
  h: number
  alpha: number
}

/** Read "oklch(L C H)" or "oklch(L C H / A)". L may be 0..1 or a percentage. */
export function parseOklch(s: string): Oklch {
  const m = /^\s*oklch\(\s*([\d.]+%?)\s+([\d.]+%?)\s+([\d.-]+)(?:deg)?\s*(?:\/\s*([\d.]+%?))?\s*\)\s*$/i.exec(s)
  if (!m) throw new Error(`aesthetic-video: colours are OKLCH only, as "oklch(L C H)" or "oklch(L C H / A)". Got: ${s}`)
  const num = (v: string, pctScale: number) => (v.endsWith("%") ? (parseFloat(v) / 100) * pctScale : parseFloat(v))
  return {
    l: num(m[1], 1),
    c: num(m[2], 0.4),
    h: parseFloat(m[3]),
    alpha: m[4] ? num(m[4], 1) : 1,
  }
}

/** OKLCH to linear sRGB (Björn Ottosson's OKLab matrices). Values may fall outside 0..1. */
export function oklchToLinearSrgb(c: Oklch): [number, number, number] {
  const hr = (c.h * Math.PI) / 180
  const a = c.c * Math.cos(hr), b = c.c * Math.sin(hr)
  const l_ = c.l + 0.3963377774 * a + 0.2158037573 * b
  const m_ = c.l - 0.1055613458 * a - 0.0638541728 * b
  const s_ = c.l - 0.0894841775 * a - 1.291485548 * b
  const l = l_ * l_ * l_, m = m_ * m_ * m_, s = s_ * s_ * s_
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ]
}

export function linearToSrgb8(v: number): number {
  const x = v <= 0 ? 0 : v >= 1 ? 1 : v
  const e = x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055
  return Math.round(e * 255)
}

export function srgb8ToLinear(v: number): number {
  const x = v / 255
  return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4)
}

/**
 * Linear sRGB to OKLab (Björn Ottosson's matrices, the other way): how light, then two numbers for
 * the color. Two colors the same distance apart here look about equally different to the eye.
 */
export function linearSrgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const l_ = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b)
  const m_ = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b)
  const s_ = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  return [
    0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_,
    1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_,
    0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_,
  ]
}

/** How light a color is, alone: the first number of `linearSrgbToOklab`, with nothing made to hold it. */
export function linearSrgbToLightness(r: number, g: number, b: number): number {
  return (
    0.2104542553 * Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b) +
    0.793617785 * Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b) -
    0.0040720468 * Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b)
  )
}

/** Linear sRGB to OKLCH: OKLab with its color given as a strength and a hue. */
export function linearSrgbToOklch(r: number, g: number, b: number): Oklch {
  const [L, A, B] = linearSrgbToOklab(r, g, b)
  const h = (Math.atan2(B, A) * 180) / Math.PI
  return { l: L, c: Math.hypot(A, B), h: h < 0 ? h + 360 : h, alpha: 1 }
}

/**
 * A color kept as sRGB bytes (a picture's or a video's own values), written as an OKLCH string. It
 * carries enough digits to come back to the same three bytes.
 */
export function srgb8ToOklchString(r: number, g: number, b: number): string {
  const c = linearSrgbToOklch(srgb8ToLinear(r), srgb8ToLinear(g), srgb8ToLinear(b))
  return `oklch(${c.l.toFixed(5)} ${c.c.toFixed(5)} ${c.h.toFixed(3)})`
}

/** The two colours of a screen: the dots (ink) and what is behind them (paper). */
export interface Theme {
  ink: string
  paper: string
}

export const WHITE_ON_BLACK: Theme = { ink: "oklch(1 0 0)", paper: "oklch(0 0 0)" }
export const BLACK_ON_WHITE: Theme = { ink: "oklch(0 0 0)", paper: "oklch(1 0 0)" }
