import { linearSrgbToLightness, srgb8ToLinear } from "./color.js"

/**
 * A picture's colors for an HDR video: sRGB in, HLG out (the transfer a phone's HDR video uses), in
 * the wide BT.2020 colors that go with it.
 *
 * An HDR picture is not a brighter picture. The page's white sits where it does in any picture (203
 * nits on the screen the format is made for), and so does everything darker. What HDR adds is room
 * above that: here the light end of the picture is given more light, the lightest most, up to `peak`.
 * A small lamp near white ends up several times brighter than the white of the page round the video,
 * which is what reads as HDR.
 */

/** Where an ordinary picture's white sits in an HDR one, in nits (ITU-R BT.2408). */
export const HDR_WHITE = 203
/** The brightest an HLG picture goes on the screen it is made for, in nits. */
export const HDR_PEAK = 1000
/** How light a color must be (OKLab lightness) before it is given any extra light. */
const KNEE = 0.5
/** HLG's own constants (ITU-R BT.2100). */
const A = 0.17883277, B = 0.28466892, C = 0.55991073
/** The screen's gamma for a 1000 nit HLG picture. */
const GAMMA = 1.2

export interface HdrOptions {
  /** How bright the picture's white ends up, in nits: 203 (no extra light, an ordinary picture) to 1000. Default 1000. */
  peak?: number
}

/** How many times its ordinary light a color of this lightness is given, for a peak. */
export function hdrGain(lightness: number, peak: number = HDR_PEAK): number {
  const most = Math.max(HDR_WHITE, Math.min(HDR_PEAK, peak)) / HDR_WHITE
  const t = Math.max(0, Math.min(1, (lightness - KNEE) / (1 - KNEE)))
  // from nothing at the knee, so no edge shows where the extra light begins
  return 1 + (most - 1) * t * t
}

/** The HLG signal (0 to 1) for an amount of scene light (0 to 1). */
export function hlgSignal(light: number): number {
  if (light <= 0) return 0
  const e = light <= 1 / 12 ? Math.sqrt(3 * light) : A * Math.log(12 * light - B) + C
  return e > 1 ? 1 : e
}

/**
 * A mapper for one video: give it a color as sRGB bytes and it writes the three HLG values (red,
 * green, blue in BT.2020, each 0 to 65535, full range) into `out` at `at`. Nothing is made for a color.
 */
export function hdrMapper(opts: HdrOptions = {}): (r: number, g: number, b: number, out: Uint16Array, at: number) => void {
  const peak = opts.peak ?? HDR_PEAK
  const linear = Float64Array.from({ length: 256 }, (_, v) => srgb8ToLinear(v))
  return (r8, g8, b8, out, at) => {
    const r = linear[r8], g = linear[g8], b = linear[b8]
    // the light each color gives on the screen, in thousandths of the screen's most: its ordinary
    // light (white at 203 nits), times the extra the light end is given
    const nits = (HDR_WHITE / HDR_PEAK) * hdrGain(linearSrgbToLightness(r, g, b), peak)
    // the same color in BT.2020's red, green and blue
    const R = (0.6274039 * r + 0.329283 * g + 0.0433131 * b) * nits
    const G = (0.0690973 * r + 0.9195404 * g + 0.0113623 * b) * nits
    const Bl = (0.0163914 * r + 0.0880133 * g + 0.8955953 * b) * nits
    const bright = 0.2627 * R + 0.678 * G + 0.0593 * Bl
    if (!(bright > 0)) {
      out[at] = out[at + 1] = out[at + 2] = 0
      return
    }
    // HLG stores the light of the scene, and the screen turns it into its own light with a gamma on
    // the brightness. Undo that, so the screen shows the light worked out above.
    const scene = Math.pow(bright, (1 - GAMMA) / GAMMA)
    out[at] = Math.round(hlgSignal(R * scene) * 65535)
    out[at + 1] = Math.round(hlgSignal(G * scene) * 65535)
    out[at + 2] = Math.round(hlgSignal(Bl * scene) * 65535)
  }
}
