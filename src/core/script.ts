import { linearSrgbToOklch, linearToSrgb8, oklchToLinearSrgb, srgb8ToLinear, srgb8ToOklchString } from "./color.js"

/**
 * A dot script: a film kept as the color of every dot, frame by frame, and nothing else. There is no
 * video inside it. The converter makes one from any video; the loader plays it on a canvas.
 *
 * A script has its own grain: `width` dots across and `height` down, one color for each. Every dot
 * is the same size, so here the color carries the light, as on a color display.
 *
 * The same file serves three looks: each dot a square, each dot round, or each dot a letter (text).
 * A letter is taller than it is wide, so a script made for text has cells of two by three; the
 * `cell` says so, and any look then draws the picture in its true proportions.
 *
 * It stays small because a film mostly holds still. A frame stores which dots changed, one bit for
 * each dot, and for each dot that changed, how far its color moved along the list of colors.
 */
export interface DotScript {
  /** dots across */
  width: number
  /** dots down */
  height: number
  fps: number
  /** how many frames */
  count: number
  /** The shape of one dot's cell: its width and its height as two whole numbers. [1, 1] is square. */
  cell: [number, number]
  /** The look the script was made for. A player may show it in another. */
  look: ScriptLook
  /** the colors a dot can take: red, green, blue for each, as sRGB bytes. At most 1024 colors. */
  palette: Uint8Array
  /** A frame is stored whole every this many frames, the first one included. */
  keyEvery: number
  /** For every frame that is not stored whole: one bit for each dot, set where the dot changed. */
  masks: Uint8Array
  /** The colors, as steps along the list of colors (see `scriptPacker`). */
  steps: Uint8Array
}

/** How each dot of a script is drawn: a square, a round dot, or a letter. */
export type ScriptLook = "square" | "round" | "text"

/** The cell of a letter: two wide, three tall. */
export const TEXT_CELL: [number, number] = [2, 3]

/** The most colors a script holds. */
export const SCRIPT_MAX_COLORS = 1024

/** The most dots a frame may have (4,000 by 4,000 would be 16 million): a file that claims more is refused. */
export const SCRIPT_MAX_DOTS = 16_000_000

/** The most bytes a script file may unpack to. A file that would unpack to more is refused, not unpacked. */
export const SCRIPT_MAX_BYTES = 1024 * 1024 * 1024

/**
 * What a script says of itself, checked against the bytes it really holds. A file can come from
 * anywhere, so nothing it claims is trusted: every loop over it is bounded by its real size.
 * Throws when it does not add up.
 */
function checked(script: DotScript): void {
  const { width, height, count, keyEvery, masks, steps, cell } = script
  const whole = (v: number) => Number.isSafeInteger(v)
  const dots = width * height
  const bad =
    !whole(width) || !whole(height) || width < 1 || height < 1 || dots > SCRIPT_MAX_DOTS ||
    !whole(count) || count < 0 || !whole(keyEvery) || keyEvery < 1 ||
    !(script.fps > 0) || !Number.isFinite(script.fps) ||
    !whole(cell[0]) || !whole(cell[1]) || cell[0] < 1 || cell[1] < 1 || cell[0] > 16 || cell[1] > 16 ||
    script.palette.length % 3 !== 0 || script.palette.length < 3 || script.palette.length > SCRIPT_MAX_COLORS * 3
  if (bad) throw new Error("aesthetic-video: this dot script is damaged")
  // every frame that is not whole has its row of bits, and every whole frame at least a byte a dot:
  // so the number of frames a file may claim is held by the bytes it has
  const wholeFrames = Math.ceil(count / keyEvery)
  if ((count - wholeFrames) * ((dots + 7) >> 3) !== masks.length || wholeFrames * dots > steps.length) {
    throw new Error("aesthetic-video: this dot script is damaged")
  }
}

export interface ScriptPacker {
  /** Add the next frame: the color (its place in the list of colors) of every dot, row by row from the top left. */
  add(dots: ArrayLike<number>): void
  finish(): DotScript
}

/**
 * Pack frames into a script, one at a time, so a long video never has to be held whole.
 *
 * Two things are stored for a frame, each in its own run of bytes, because each squeezes better
 * with its own kind.
 *
 * - Which dots changed since the frame before: one bit for each dot, row by row, the first dot in
 *   the lowest bit of the first byte.
 * - For each dot that changed, in the same order: how far its color moved along the list of colors,
 *   up or down. When the list runs from dark to light, as the converter orders it, most moves are a
 *   step or two. A move is written as one number: twice the distance for a move up, twice the
 *   distance less one for a move down, seven bits to a byte, low bits first, the top bit set on
 *   every byte but the last. So a small move is one byte, however many colors there are.
 *
 * Every `keyEvery` frames one frame is stored whole, so going back in time never has to start from
 * the very first frame. A whole frame has no bits; each of its dots is stored as its move from the
 * dot before it (the first from the first color).
 */
export function scriptPacker(
  meta: { width: number; height: number; fps: number; palette: Uint8Array; look?: ScriptLook; cell?: [number, number] },
  opts: { /** A whole frame every this many frames. Default: one every five seconds. */ keyEvery?: number } = {},
): ScriptPacker {
  const P = meta.width * meta.height
  const colors = meta.palette.length / 3
  const look = meta.look ?? "square"
  const cell: [number, number] = meta.cell ? [meta.cell[0], meta.cell[1]] : look === "text" ? [TEXT_CELL[0], TEXT_CELL[1]] : [1, 1]
  if (!Number.isInteger(meta.width) || !Number.isInteger(meta.height) || P < 1) throw new Error("aesthetic-video: a script needs a whole number of dots across and down")
  if (!Number.isInteger(colors) || colors < 1 || colors > SCRIPT_MAX_COLORS) {
    throw new Error(`aesthetic-video: a script holds 1 to ${SCRIPT_MAX_COLORS} colors, three bytes each. Got ${meta.palette.length} bytes.`)
  }
  const keyEvery = Math.max(1, Math.round(opts.keyEvery ?? meta.fps * 5))
  const maskBytes = (P + 7) >> 3
  let masks = new Uint8Array(maskBytes * 8)
  let m = 0
  let steps = new Uint8Array(Math.max(1024, P * 2))
  let n = 0
  let count = 0
  const prev = new Uint16Array(P)
  /** a move along the list of colors, as one number */
  const move = (d: number) => {
    if (n + 3 > steps.length) {
      const bigger = new Uint8Array(steps.length * 2)
      bigger.set(steps.subarray(0, n))
      steps = bigger
    }
    let v = d >= 0 ? d * 2 : -d * 2 - 1
    while (v >= 0x80) {
      steps[n++] = (v & 0x7f) | 0x80
      v >>>= 7
    }
    steps[n++] = v
  }
  return {
    add(dots) {
      if (dots.length !== P) throw new Error(`aesthetic-video: a frame of this script has ${P} dots. Got ${dots.length}.`)
      for (let i = 0; i < P; i++) if (!(dots[i] < colors)) throw new Error(`aesthetic-video: a dot names color ${dots[i]}, but the script has ${colors}`)
      if (count % keyEvery === 0) {
        let before = 0
        for (let p = 0; p < P; p++) {
          move(dots[p] - before)
          before = dots[p]
        }
      } else {
        if (m + maskBytes > masks.length) {
          const bigger = new Uint8Array(masks.length * 2)
          bigger.set(masks.subarray(0, m))
          masks = bigger
        }
        // the bytes may hold an earlier, longer run that was copied over: start them from nothing
        masks.fill(0, m, m + maskBytes)
        for (let p = 0; p < P; p++) {
          if (dots[p] === prev[p]) continue
          masks[m + (p >> 3)] |= 1 << (p & 7)
          move(dots[p] - prev[p])
        }
        m += maskBytes
      }
      for (let p = 0; p < P; p++) prev[p] = dots[p]
      count++
    },
    finish() {
      return {
        width: meta.width,
        height: meta.height,
        fps: meta.fps,
        count,
        cell,
        look,
        palette: meta.palette.slice(),
        keyEvery,
        masks: masks.slice(0, m),
        steps: steps.slice(0, n),
      }
    },
  }
}

/** How many bits are set in each value a byte can have. */
const BITS = Uint8Array.from({ length: 256 }, (_, v) => {
  let c = 0
  for (let b = v; b; b >>= 1) c += b & 1
  return c
})

export interface ScriptReader {
  readonly script: DotScript
  /** The color (its place in the list of colors) of every dot in the frame now held. Always the same array. */
  readonly dots: Uint16Array
  /** The frame now held, or -1 before the first `seek`. */
  readonly frame: number
  /**
   * Hold frame `index`. Going forward applies the frames in between; going back starts from the last
   * whole frame before it.
   */
  seek(index: number): void
}

/** Play a script's frames back. Stepping from one frame to the next touches only the dots that changed. */
export function scriptReader(script: DotScript): ScriptReader {
  checked(script)
  const P = script.width * script.height
  const { masks, steps, count, keyEvery } = script
  const maskBytes = (P + 7) >> 3
  // where each frame's bits and moves start: found once, by walking the data
  const maskAt = new Int32Array(count)
  const stepAt = new Uint32Array(count + 1)
  let m = 0, at = 0
  for (let f = 0; f < count; f++) {
    stepAt[f] = at
    let moves = P
    if (f % keyEvery === 0) maskAt[f] = -1
    else {
      maskAt[f] = m
      moves = 0
      for (let b = 0; b < maskBytes; b++) moves += BITS[masks[m + b]]
      m += maskBytes
    }
    // pass over that many numbers: each ends at a byte with its top bit clear, and none may run
    // past the end of the bytes there are
    for (let k = 0; k < moves; k++) {
      do {
        if (at >= steps.length) throw new Error("aesthetic-video: this dot script is damaged")
      } while (steps[at++] >= 0x80)
    }
  }
  stepAt[count] = at
  if (at !== steps.length || m !== masks.length) throw new Error("aesthetic-video: this dot script is damaged")
  const dots = new Uint16Array(P)
  let cur = -1
  return {
    script,
    dots,
    get frame() {
      return cur
    },
    seek(index) {
      if (count === 0) return
      const i = Math.max(0, Math.min(count - 1, Math.floor(index)))
      if (i === cur) return
      // the last whole frame at or before i: the place to start from when going back, and a short
      // cut when it lies ahead
      const k = i - (i % keyEvery)
      for (let f = i > cur && k <= cur ? cur + 1 : k; f <= i; f++) {
        let s = stepAt[f]
        const start = maskAt[f]
        if (start < 0) {
          // a whole frame: each dot is its move from the dot before
          let color = 0
          for (let p = 0; p < P; p++) {
            let v = 0, shift = 0, b = 0
            do {
              b = steps[s++]
              v |= (b & 0x7f) << shift
              shift += 7
            } while (b >= 0x80)
            color += (v >>> 1) ^ -(v & 1)
            dots[p] = color
          }
          continue
        }
        for (let j = 0; j < maskBytes; j++) {
          let bits = masks[start + j]
          // most bytes are empty: nothing changed in those eight dots
          while (bits) {
            const low = bits & -bits
            bits ^= low
            let v = 0, shift = 0, b = 0
            do {
              b = steps[s++]
              v |= (b & 0x7f) << shift
              shift += 7
            } while (b >= 0x80)
            dots[j * 8 + 31 - Math.clz32(low)] += (v >>> 1) ^ -(v & 1)
          }
        }
      }
      cur = i
    },
  }
}

/** How long a script runs, in seconds. */
export const scriptSeconds = (script: DotScript) => script.count / script.fps

/**
 * Which frame shows `seconds` into a script. The small nudge keeps frame i on frame i when
 * i / fps * fps comes out a hair under i in floating point.
 */
export function scriptFrameIndex(script: DotScript, seconds: number): number {
  return Math.max(0, Math.min(script.count - 1, Math.floor(seconds * script.fps + 1e-6)))
}

/** A script's colors as OKLCH strings, for a canvas or any other output. */
export function scriptPalette(script: DotScript): string[] {
  const out: string[] = []
  for (let i = 0; i + 2 < script.palette.length; i += 3) out.push(srgb8ToOklchString(script.palette[i], script.palette[i + 1], script.palette[i + 2]))
  return out
}

/**
 * Levels: the two ends of a script's tones, each moved on its own. Each setting runs from -1 to 1,
 * and 0 leaves the picture as it was made. The tones in between are never touched.
 */
export interface ScriptLevels {
  /**
   * Contrast, worked out before the two ends are moved. Above 0 the tones are pulled apart about
   * the middle of the picture's own range: what is lighter than the middle gets lighter, what is
   * darker gets darker, so small lights stand out from a dim room. Below 0 they are drawn together.
   * The picture's darkest and lightest colors stay where they are.
   */
  contrast?: number
  /** Above 0 the dark part of the picture is drawn down toward black. Below 0 it is lifted. Black stays black. */
  shadows?: number
  /**
   * Above 0 the light part of the picture is drawn up toward white, and the picture's very lightest
   * reaches full white at the full setting. Below 0 it is dimmed. White stays white.
   */
  highlights?: number
}

/**
 * The part of the picture each setting works on, as a share of the picture's own range of lightness:
 * `highlights` works on the lightest two fifths, `shadows` on the darkest two fifths. Everything
 * between is never touched.
 *
 * Each was a quarter at first, and could not be seen: a quarter is already next to its end, where
 * there is little room left to move. With two fifths a setting changes a part of the picture that
 * is plain to see, and still leaves the middle alone.
 */
const HIGHLIGHT_PART = 0.4
const SHADOW_PART = 0.4

/**
 * Highlights: where a light tone ends up, for a tone `v` of the way from where the highlights' part
 * meets the untouched tones (0) to the picture's lightest (1). It is the shadows' curve the other way
 * up. At `amount` 0 it stays. Above 0 the whole part is drawn up, the way a brighter exposure of the
 * highlights alone would look: a tone half way up ends seven eighths of the way at the full setting.
 * Below 0 it is drawn down instead. The picture's lightest stays the lightest either way.
 */
function lifted(v: number, amount: number): number {
  if (amount === 0 || v <= 0 || v >= 1) return v
  return 1 - Math.pow(1 - v, amount > 0 ? 1 + 2 * amount : 1 / (1 - 2 * amount))
}

/**
 * Shadows: where a dark tone ends up, for a tone `u` of the way from black (0) to where the shadows'
 * part meets the untouched tones (1). At `amount` 0 it stays. Above 0 the whole part is drawn down
 * toward black, the way a darker exposure of the shadows alone would look: a tone half way up comes
 * down to an eighth at the full setting. Below 0 it is drawn up instead. Black stays black either
 * way. Over the last third of the part the pull eases off to nothing, so no edge shows where the
 * part ends.
 */
function deepened(u: number, amount: number): number {
  if (amount === 0 || u <= 0 || u >= 1) return u
  const pulled = Math.pow(u, amount > 0 ? 1 + 2 * amount : 1 / (1 - 2 * amount))
  const ease = Math.max(0, Math.min(1, (u - 0.7) / 0.3))
  const stay = ease * ease * (3 - 2 * ease)
  return pulled + (u - pulled) * stay
}

/**
 * Contrast: where a tone ends up, for a tone `u` of the way from the picture's darkest (0) to its
 * lightest (1). The two ends and the middle stay put. Above 0 the curve is steeper through the
 * middle, so tones move away from it, most of all those a quarter of the way in from either end;
 * below 0 it is flatter and they move toward it. It bends smoothly and nothing is cut off.
 */
function spread(u: number, amount: number): number {
  if (amount === 0 || u <= 0 || u >= 1) return u
  const power = amount > 0 ? 1 + 3 * amount : 1 / (1 - 3 * amount)
  const up = Math.pow(u, power)
  return up / (up + Math.pow(1 - u, power))
}

/** Can a screen show this color: is each of its three lights between none and full (to within rounding)? */
const displayable = (rgb: [number, number, number]) => rgb.every((v) => v >= -0.0005 && v <= 1.0005)

/**
 * A list of colors with levels applied. This is not a stretch of the whole range, as a picture
 * editor's levels are: each setting moves one end only.
 *
 * `shadows` above 0 draws the darkest two fifths down toward black, all of that part and not only
 * its darkest end, easing off to nothing where it meets the middle. `highlights` is the same the
 * other way up: above 0 it draws the lightest two fifths up toward white, all of that part, easing
 * off where it meets the middle, and at the full setting the picture's very lightest is full white.
 * Below 0 an end is drawn back instead; black stays black and white stays white. The parts are of
 * the picture's own range, from its darkest color to its lightest, so a dim film's peaks and shadows
 * are found where they are.
 *
 * `contrast` is worked out first, on the whole picture, and the two ends are then moved on the
 * result. It pulls the tones apart about the middle of the picture's range (or draws them together,
 * below 0) and leaves the picture's darkest and lightest colors where they are.
 *
 * Only how light a color is changes (its OKLCH lightness); its hue stays. A color that gets darker
 * loses its strength in step, and a color made so light that a screen could not show it that strong
 * keeps its lightness and gives up strength instead. With no contrast, a color outside both parts
 * keeps its bytes.
 *
 * The list given is never changed: what comes back is a list of its own.
 */
export function levelPalette(palette: Uint8Array, levels: ScriptLevels): Uint8Array {
  const s = Math.max(-1, Math.min(1, levels.shadows ?? 0)), h = Math.max(-1, Math.min(1, levels.highlights ?? 0))
  const contrast = Math.max(-1, Math.min(1, levels.contrast ?? 0))
  // (a copy made this way is a copy of a Node Buffer too, whose own `slice` is a window on the same bytes)
  const out = new Uint8Array(palette)
  if (s === 0 && h === 0 && contrast === 0) return out
  const n = palette.length / 3
  const colors = Array.from({ length: n }, (_, i) =>
    linearSrgbToOklch(srgb8ToLinear(palette[3 * i]), srgb8ToLinear(palette[3 * i + 1]), srgb8ToLinear(palette[3 * i + 2])),
  )
  let darkest = 1, lightest = 0
  for (const c of colors) {
    darkest = Math.min(darkest, c.l)
    lightest = Math.max(lightest, c.l)
  }
  const range = lightest - darkest
  if (!(range > 0)) return out
  // where each part meets the untouched tones
  const light = lightest - HIGHLIGHT_PART * range, dark = darkest + SHADOW_PART * range
  for (let k = 0; k < n; k++) {
    const c = colors[k]
    const i = 3 * k
    // contrast first, within the picture's own range; then the two ends
    let l = contrast === 0 ? c.l : darkest + range * spread((c.l - darkest) / range, contrast)
    if (h !== 0 && l > light) {
      const v = Math.min(1, (l - light) / (lightest - light))
      // above 0 the picture's lightest is carried on toward white, all the way at the full setting
      const top = h > 0 ? lightest + h * (1 - lightest) : lightest
      const drawn = light + (top - light) * lifted(v, h)
      // over the first third of the part the pull comes in from nothing, so no edge shows where the part begins
      const ease = Math.min(1, v / 0.3)
      l += (drawn - l) * ease * ease * (3 - 2 * ease)
    } else if (s !== 0 && l < dark) l = dark * deepened(l / dark, s)
    if (l === c.l) continue
    l = Math.max(0, Math.min(1, l))
    const strength = l < c.l && c.l > 0 ? c.c * (l / c.l) : c.c
    let rgb = oklchToLinearSrgb({ l, c: strength, h: c.h, alpha: 1 })
    if (!displayable(rgb)) {
      // too strong a color for how light it now is (white has no tint at all): keep its lightness and
      // its hue, and take the most strength a screen can show
      let low = 0, high = strength
      for (let j = 0; j < 14; j++) {
        const mid = (low + high) / 2
        if (displayable(oklchToLinearSrgb({ l, c: mid, h: c.h, alpha: 1 }))) low = mid
        else high = mid
      }
      rgb = oklchToLinearSrgb({ l, c: low, h: c.h, alpha: 1 })
    }
    out[i] = linearToSrgb8(rgb[0])
    out[i + 1] = linearToSrgb8(rgb[1])
    out[i + 2] = linearToSrgb8(rgb[2])
  }
  return out
}

/** A script with levels applied to its colors. The frames are the same ones, not copied. */
export function scriptWithLevels(script: DotScript, levels: ScriptLevels): DotScript {
  return { ...script, palette: levelPalette(script.palette, levels) }
}

const MAGIC = "DOT3DSCRIPT"
const VERSION = 2

/**
 * A script as one run of bytes, before it is squeezed: a small header, the colors, the bits that say
 * which dots changed, then the moves. Squeezing it (deflate) is the job of the browser or of Node,
 * each with its own built-in tool, so the core stays free of both.
 */
export function scriptBody(script: DotScript): Uint8Array {
  const header = new TextEncoder().encode(
    JSON.stringify({
      width: script.width,
      height: script.height,
      fps: script.fps,
      count: script.count,
      colors: script.palette.length / 3,
      cell: script.cell,
      look: script.look,
      keyEvery: script.keyEvery,
      masks: script.masks.length,
    }),
  )
  const out = new Uint8Array(4 + header.length + script.palette.length + script.masks.length + script.steps.length)
  new DataView(out.buffer).setUint32(0, header.length, true)
  let o = 4
  for (const part of [header, script.palette, script.masks, script.steps]) {
    out.set(part, o)
    o += part.length
  }
  return out
}

export function scriptFromBody(body: Uint8Array): DotScript {
  const len = new DataView(body.buffer, body.byteOffset, body.byteLength).getUint32(0, true)
  const h = JSON.parse(new TextDecoder().decode(body.subarray(4, 4 + len)))
  const colors = 4 + len
  const masks = colors + h.colors * 3
  const steps = masks + h.masks
  if (
    !(h.width > 0 && h.height > 0 && h.fps > 0 && h.count >= 0 && h.keyEvery >= 1 && h.masks >= 0 && h.colors >= 1 && h.colors <= SCRIPT_MAX_COLORS) ||
    steps > body.length
  ) {
    throw new Error("aesthetic-video: this dot script is damaged")
  }
  const look: ScriptLook = h.look === "round" || h.look === "text" ? h.look : "square"
  const cell: [number, number] = Array.isArray(h.cell) && h.cell[0] >= 1 && h.cell[1] >= 1 ? [Math.round(h.cell[0]), Math.round(h.cell[1])] : [1, 1]
  const script: DotScript = {
    width: h.width,
    height: h.height,
    fps: h.fps,
    count: h.count,
    cell,
    look,
    palette: body.slice(colors, masks),
    keyEvery: h.keyEvery,
    masks: body.slice(masks, steps),
    steps: body.slice(steps),
  }
  // what the header says must add up with the bytes that are really there
  checked(script)
  return script
}

/** The file (".dots"): a mark that says what it is, a version, then the squeezed body. */
export function scriptFile(squeezedBody: Uint8Array): Uint8Array {
  const out = new Uint8Array(MAGIC.length + 1 + squeezedBody.length)
  out.set(new TextEncoder().encode(MAGIC), 0)
  out[MAGIC.length] = VERSION
  out.set(squeezedBody, MAGIC.length + 1)
  return out
}

/** The squeezed body of a script file, once the mark and the version have been checked. */
export function scriptFileBody(file: ArrayBuffer | Uint8Array): Uint8Array {
  const bytes = file instanceof Uint8Array ? file : new Uint8Array(file)
  if (new TextDecoder().decode(bytes.subarray(0, MAGIC.length)) !== MAGIC) throw new Error("aesthetic-video: not a dot script")
  const version = bytes[MAGIC.length]
  if (version === 1) throw new Error("aesthetic-video: this dot script was made by an older converter. Convert the video again to play it.")
  if (version !== VERSION) throw new Error(`aesthetic-video: dot script version ${version} is not known`)
  return bytes.subarray(MAGIC.length + 1)
}
