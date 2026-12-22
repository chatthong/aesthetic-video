import { linearSrgbToLightness, linearToSrgb8, srgb8ToLinear } from "./color.js"

/**
 * Sparkle: small lights stand out. A dot that is lighter than the dots round it is made lighter
 * still; a wide light part of the picture, a window or a sky, is lighter than nothing round it and
 * stays exactly as it is.
 *
 * This is not a level. A level gives every dot of one color the same new color, so it cannot tell a
 * lamp from a patch of snow as light as the lamp. Sparkle looks at where a dot is, so it is worked
 * into the frames when a script is made, before the colors are chosen.
 */

/** How far "round a dot" reaches each way, as a share of the picture's width. */
const REACH = 1 / 130
/** How much lighter than its surround a dot must be before it counts: a video's grain is less than this. */
export const SPARKLE_FLOOR = 0.03
const FLOOR = SPARKLE_FLOOR
/** At the full setting a dot's lead over its surround is three times what it was: its own, and twice more. */
export const SPARKLE_GAIN = 2
const GAIN = SPARKLE_GAIN

/** How many dots each way the surround of a dot reaches, across and down, for a grid and the shape of its cells. */
export function sparkleReach(width: number, cell: readonly [number, number] = [1, 1]): [number, number] {
  const across = Math.max(1, Math.round(width * REACH))
  // a cell taller than wide covers more of the picture a row, so the surround takes fewer rows
  return [across, Math.max(1, Math.round((across * cell[0]) / cell[1]))]
}

/**
 * The tone in the middle of each dot's surround: of the dots up to `rx` away across and `ry` away
 * down (the dot's own among them), the one that as many are darker than as are lighter. Past an edge
 * of the picture the edge's dots stand in. Tones are bytes, and so is the answer, written to `out`.
 *
 * The middle, not the average: at the edge of a wide light part, most of the surround of a dot just
 * inside is light too, so its middle is light and the edge is left alone.
 *
 * The surround of a dot is that of the dot before it with one column gone and one come, so a count of
 * each tone is kept and moved along the row, and the middle follows it up or down. That is the
 * shortcut; `test/speed.test.ts` holds it to the same answer as sorting every surround.
 */
export function surroundTones(tone: Uint8Array, width: number, height: number, rx: number, ry: number, out: Uint8Array, counts: Int32Array = new Int32Array(256)): Uint8Array {
  const half = ((2 * rx + 1) * (2 * ry + 1)) >> 1
  const last = width - 1, bottom = height - 1
  for (let j = 0; j < height; j++) {
    counts.fill(0)
    for (let dj = -ry; dj <= ry; dj++) {
      const row = (j + dj < 0 ? 0 : j + dj > bottom ? bottom : j + dj) * width
      for (let di = -rx; di <= rx; di++) counts[tone[row + (di < 0 ? 0 : di > last ? last : di)]]++
    }
    // `middle` is the tone in the middle; `below` is how many of the surround are darker than it
    let middle = 0, below = 0
    while (below + counts[middle] <= half) below += counts[middle++]
    out[j * width] = middle
    for (let i = 1; i < width; i++) {
      const gone = i - 1 - rx < 0 ? 0 : i - 1 - rx, come = i + rx > last ? last : i + rx
      for (let dj = -ry; dj <= ry; dj++) {
        const row = (j + dj < 0 ? 0 : j + dj > bottom ? bottom : j + dj) * width
        const a = tone[row + gone], b = tone[row + come]
        counts[a]--
        if (a < middle) below--
        counts[b]++
        if (b < middle) below++
      }
      while (below > half) below -= counts[--middle]
      while (below + counts[middle] <= half) below += counts[middle++]
      out[j * width + i] = middle
    }
  }
  return out
}

/**
 * Sparkle for the frames of one film: give it a frame (three bytes a dot: red, green, blue) and it
 * gives back that frame with its small lights lifted. `amount` runs from 0 (nothing) to 1.
 *
 * A dot's lead is how much lighter it is than the middle tone of its surround (OKLab lightness), past
 * a small floor that leaves a video's grain alone. The dot is made lighter by its lead times twice
 * the amount. It gets there as a lamp would under more exposure: its light is multiplied, so its hue
 * stays and its color gets stronger with it; a color too strong for a screen to show that light gives
 * up strength toward white, and stops at white.
 *
 * The frame handed back is the same array every time, and is the lifter's own: the frame given is not
 * changed. Nothing is made for a frame.
 *
 * Two shortcuts, both held to the same bytes as the plain way by `test/speed.test.ts`: the middle of
 * a surround is moved along the row and not sorted, and how light a color is, is worked out once a
 * color and not once a dot.
 */
export function sparkler(width: number, height: number, amount: number, cell: readonly [number, number] = [1, 1]): (rgb: ArrayLike<number>) => ArrayLike<number> {
  const strength = Math.max(0, Math.min(1, amount)) * GAIN
  if (!(strength > 0)) return (rgb) => rgb
  const P = width * height
  const [rx, ry] = sparkleReach(width, cell)
  const linear = Float64Array.from({ length: 256 }, (_, v) => srgb8ToLinear(v))
  // The tone of every color there is, worked out the first time the color is met (65535: not yet).
  // A film has far fewer colors than it has dots, so this is nearly always a look-up.
  const tones = new Uint16Array(1 << 24).fill(65535)
  const tone = new Uint8Array(P), middle = new Uint8Array(P)
  const counts = new Int32Array(256)
  const out = new Uint8Array(P * 3)
  // A tone is a lightness to the nearest 255th, so a dot whose tone is not at least this far past the
  // middle of its surround cannot be past the floor, and its true lightness is never needed.
  const near = Math.floor(FLOOR * 255) - 1
  return (rgb) => {
    for (let p = 0; p < P; p++) {
      const key = (rgb[3 * p] << 16) | (rgb[3 * p + 1] << 8) | rgb[3 * p + 2]
      let t = tones[key]
      if (t === 65535) {
        const l = linearSrgbToLightness(linear[rgb[3 * p]], linear[rgb[3 * p + 1]], linear[rgb[3 * p + 2]])
        t = tones[key] = l <= 0 ? 0 : l >= 1 ? 255 : Math.round(l * 255)
      }
      tone[p] = t
    }
    surroundTones(tone, width, height, rx, ry, middle, counts)
    for (let p = 0; p < P; p++) {
      const i = 3 * p
      const l = tone[p] - middle[p] < near ? 0 : linearSrgbToLightness(linear[rgb[i]], linear[rgb[i + 1]], linear[rgb[i + 2]])
      const lead = l - middle[p] / 255 - FLOOR
      if (!(lead > 0)) {
        out[i] = rgb[i]
        out[i + 1] = rgb[i + 1]
        out[i + 2] = rgb[i + 2]
        continue
      }
      // lightness goes as the cube root of light, so this much more light makes it that much lighter
      const ratio = Math.min(1, l + strength * lead) / l
      const more = ratio * ratio * ratio
      let r = linear[rgb[i]] * more, g = linear[rgb[i + 1]] * more, b = linear[rgb[i + 2]] * more
      const most = r > g ? (r > b ? r : b) : g > b ? g : b
      if (most > 1) {
        // too strong to show: keep how bright it is and let it pale toward white until it fits
        const bright = 0.2126 * r + 0.7152 * g + 0.0722 * b
        if (bright >= 1) r = g = b = 1
        else {
          const keep = (1 - bright) / (most - bright)
          r = bright + (r - bright) * keep
          g = bright + (g - bright) * keep
          b = bright + (b - bright) * keep
        }
      }
      out[i] = linearToSrgb8(r)
      out[i + 1] = linearToSrgb8(g)
      out[i + 2] = linearToSrgb8(b)
    }
    return out
  }
}
