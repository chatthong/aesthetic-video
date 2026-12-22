import { linearSrgbToOklab, srgb8ToLinear } from "./color.js"
import { scriptPacker, SCRIPT_MAX_COLORS, TEXT_CELL, type DotScript, type ScriptLook, type ScriptPacker } from "./script.js"
import { sparkler } from "./script-sparkle.js"

/**
 * Making a dot script from pictures: the part of the converter that needs no video tool, so the
 * command line and a page in a browser both make the very same script from the same frames.
 *
 * It takes each frame as the color of every dot (three bytes: red, green, blue) and goes through the
 * film twice. The first time it only counts the colors, to choose a list of them that serves the
 * whole film. The second time it gives every dot the nearest color on the list and packs the frame.
 */
export interface ScriptMakeOptions {
  /** dots across and down */
  width: number
  height: number
  fps: number
  /** How many colors the script may use, 2 to 1024. Default 256. Fewer makes a smaller file. */
  colors?: number
  /** The look the script is made for. Default "square". */
  look?: ScriptLook
  /**
   * Hold: a dot keeps the color it has while the color it should take is this near to it or nearer
   * (a distance in OKLab, where about 0.02 is the smallest difference the eye can tell). A video's
   * grain is made of such small changes, and holding them makes the file much smaller. 0 turns it
   * off: every change is kept. Default 0.025.
   */
  hold?: number
  /**
   * Sparkle, 0 to 1: small lights stand out. A dot lighter than the dots round it is made lighter
   * still, before the colors are chosen; a wide light part of the picture stays as it is (see
   * `sparkler`). Default 0: the frames are taken as they come.
   */
  sparkle?: number
  /** A whole frame every this many frames. Default: one every five seconds. */
  keyEvery?: number
}

export interface ScriptMaker {
  /** First time through: count the colors of a frame. */
  see(rgb: ArrayLike<number>): void
  /** Second time through, the same frames in order: pack a frame. The first call chooses the colors. */
  add(rgb: ArrayLike<number>): void
  finish(): DotScript
}

/**
 * The default hold: just past the smallest difference between two colors that the eye can tell
 * (about 0.02). At 0.03 a flat part of a moving picture starts to show a faint grain.
 */
export const SCRIPT_HOLD = 0.025

/** Colors are counted in boxes this many values wide on each of red, green and blue. */
const BOX = 4
const SIDE = 256 / BOX

export function scriptMaker(opts: ScriptMakeOptions): ScriptMaker {
  const P = opts.width * opts.height
  const most = Math.max(2, Math.min(SCRIPT_MAX_COLORS, Math.round(opts.colors ?? 256)))
  const hold = Math.max(0, opts.hold ?? SCRIPT_HOLD)
  // small lights lifted, in every frame, both times through; with no sparkle a frame is taken as it comes
  const lit = sparkler(opts.width, opts.height, opts.sparkle ?? 0, opts.look === "text" ? TEXT_CELL : [1, 1])
  // sRGB bytes as linear light, worked out once
  const linear = Float64Array.from({ length: 256 }, (_, v) => srgb8ToLinear(v))
  const lab = (r: number, g: number, b: number) => linearSrgbToOklab(linear[r], linear[g], linear[b])

  // the count of every box of colors, and the sum of the colors in it (so its true middle is known)
  const boxes = SIDE * SIDE * SIDE
  const count = new Float64Array(boxes)
  const sumR = new Float64Array(boxes), sumG = new Float64Array(boxes), sumB = new Float64Array(boxes)
  let seen = 0
  // Every different color met, while there are few enough to be the list as they are (pixel art, a
  // drawing). A video goes past that in its first frame, and this is then let go.
  let few: Set<number> | null = new Set()

  // set when the colors are chosen
  let packer: ScriptPacker | null = null
  let n = 0
  // the list, from dark to light, as OKLab
  let listL = new Float64Array(0), listA = new Float64Array(0), listB = new Float64Array(0)
  // how far apart any two colors of the list are
  let apart = new Float32Array(0)
  // the nearest color on the list for every color there is; 65535: not worked out yet
  let known = new Uint16Array(0)
  const shown = new Uint16Array(P)
  let frames = 0

  /**
   * The color of the list nearest a color. The list is in order of lightness, so the search starts at
   * the color as light as the one asked for and works outward both ways; it stops in a direction once
   * the difference in lightness alone is more than the best found.
   */
  const nearest = (L: number, a: number, b: number): number => {
    let lo = 0, hi = n
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (listL[mid] < L) lo = mid + 1
      else hi = mid
    }
    let best = 0, bestD = Infinity
    let up = lo, down = lo - 1
    while (up < n || down >= 0) {
      if (up < n) {
        const dl = listL[up] - L
        if (dl * dl < bestD) {
          const d = dl * dl + (listA[up] - a) ** 2 + (listB[up] - b) ** 2
          if (d < bestD) {
            bestD = d
            best = up
          }
          up++
        } else up = n
      }
      if (down >= 0) {
        const dl = L - listL[down]
        if (dl * dl < bestD) {
          const d = dl * dl + (listA[down] - a) ** 2 + (listB[down] - b) ** 2
          if (d < bestD) {
            bestD = d
            best = down
          }
          down--
        } else down = -1
      }
    }
    return best
  }

  /** Put a list of colors in order of lightness, as the search and the packer want it. */
  const setList = (colors: [number, number, number][]) => {
    n = colors.length
    listL = Float64Array.from(colors, (c) => c[0])
    listA = Float64Array.from(colors, (c) => c[1])
    listB = Float64Array.from(colors, (c) => c[2])
  }

  const choose = () => {
    if (seen === 0) throw new Error("aesthetic-video: show the maker every frame with `see` before the first `add`")
    const start = (list: { bytes: [number, number, number]; lab: [number, number, number] }[]) => {
      setList(list.map((c) => c.lab))
      apart = new Float32Array(n * n)
      for (let p = 0; p < n; p++) {
        for (let q = 0; q < n; q++) apart[p * n + q] = Math.hypot(listL[p] - listL[q], listA[p] - listA[q], listB[p] - listB[q])
      }
      known = new Uint16Array(1 << 24).fill(65535)
      packer = scriptPacker(
        { width: opts.width, height: opts.height, fps: opts.fps, palette: Uint8Array.from(list.flatMap((c) => c.bytes)), look: opts.look },
        { keyEvery: opts.keyEvery },
      )
    }
    if (few) {
      // few enough colors to keep every one exactly
      const all = [...few].map((key) => {
        const bytes: [number, number, number] = [key >> 16, (key >> 8) & 255, key & 255]
        return { bytes, lab: lab(bytes[0], bytes[1], bytes[2]) }
      })
      return start(all.sort((p, q) => p.lab[0] - q.lab[0] || p.bytes[0] - q.bytes[0] || p.bytes[1] - q.bytes[1] || p.bytes[2] - q.bytes[2]))
    }
    // every box that holds a color: its middle, as bytes and as OKLab, and how many dots had it
    const ids: number[] = []
    for (let i = 0; i < boxes; i++) if (count[i] > 0) ids.push(i)
    const M = ids.length
    const weight = new Float64Array(M)
    const rgb = new Float64Array(M * 3)
    const at = [new Float64Array(M), new Float64Array(M), new Float64Array(M)]
    for (let k = 0; k < M; k++) {
      const i = ids[k]
      weight[k] = count[i]
      const r = sumR[i] / count[i], g = sumG[i] / count[i], b = sumB[i] / count[i]
      rgb[3 * k] = r
      rgb[3 * k + 1] = g
      rgb[3 * k + 2] = b
      const c = lab(Math.round(r), Math.round(g), Math.round(b))
      at[0][k] = c[0]
      at[1][k] = c[1]
      at[2][k] = c[2]
    }

    // Start from one group holding every color. Again and again, take the group whose colors are
    // the most spread out and cut it in two, across the direction it is most spread in, at the point
    // that puts half its dots on each side. Stop at the number of colors asked for.
    interface Group {
      members: Int32Array
      spread: number
      axis: number
    }
    const measure = (members: Int32Array): Group => {
      let w = 0
      const mean = [0, 0, 0]
      for (const k of members) {
        w += weight[k]
        for (let a = 0; a < 3; a++) mean[a] += at[a][k] * weight[k]
      }
      for (let a = 0; a < 3; a++) mean[a] /= w
      const spread = [0, 0, 0]
      for (const k of members) for (let a = 0; a < 3; a++) spread[a] += weight[k] * (at[a][k] - mean[a]) ** 2
      const axis = spread[0] >= spread[1] && spread[0] >= spread[2] ? 0 : spread[1] >= spread[2] ? 1 : 2
      return { members, spread: spread[0] + spread[1] + spread[2], axis }
    }
    const groups: Group[] = [measure(Int32Array.from({ length: M }, (_, k) => k))]
    while (groups.length < most) {
      let pick = -1
      for (let g = 0; g < groups.length; g++) {
        if (groups[g].members.length > 1 && (pick < 0 || groups[g].spread > groups[pick].spread)) pick = g
      }
      if (pick < 0 || !(groups[pick].spread > 0)) break
      const { members, axis } = groups[pick]
      const along = at[axis]
      members.sort((p, q) => along[p] - along[q])
      let total = 0
      for (const k of members) total += weight[k]
      let cut = 0, run = 0
      while (cut < members.length - 1 && run + weight[members[cut]] <= total / 2) run += weight[members[cut++]]
      cut = Math.max(1, cut)
      groups[pick] = measure(members.slice(0, cut))
      groups.push(measure(members.slice(cut)))
    }

    // Each group's middle is a color of the list. Then, three times over: give every counted color
    // to the nearest color of the list, and move each color of the list to the middle of what it was
    // given. This settles the list where the film's colors really are.
    const middles = (owner: Int32Array, size: number) => {
      const sums = new Float64Array(size * 4)
      for (let k = 0; k < M; k++) {
        const o = owner[k] * 4
        sums[o] += weight[k]
        sums[o + 1] += rgb[3 * k] * weight[k]
        sums[o + 2] += rgb[3 * k + 1] * weight[k]
        sums[o + 3] += rgb[3 * k + 2] * weight[k]
      }
      // as bytes, one of each, and in order of lightness
      const seenColor = new Set<number>()
      const out: { bytes: [number, number, number]; lab: [number, number, number] }[] = []
      for (let g = 0; g < size; g++) {
        if (!(sums[4 * g] > 0)) continue
        const bytes: [number, number, number] = [Math.round(sums[4 * g + 1] / sums[4 * g]), Math.round(sums[4 * g + 2] / sums[4 * g]), Math.round(sums[4 * g + 3] / sums[4 * g])]
        const key = (bytes[0] << 16) | (bytes[1] << 8) | bytes[2]
        if (seenColor.has(key)) continue
        seenColor.add(key)
        out.push({ bytes, lab: lab(bytes[0], bytes[1], bytes[2]) })
      }
      return out.sort((p, q) => p.lab[0] - q.lab[0])
    }
    const owner = new Int32Array(M)
    groups.forEach((g, i) => {
      for (const k of g.members) owner[k] = i
    })
    let list = middles(owner, groups.length)
    setList(list.map((c) => c.lab))
    for (let round = 0; round < 3 && M > list.length; round++) {
      for (let k = 0; k < M; k++) owner[k] = nearest(at[0][k], at[1][k], at[2][k])
      list = middles(owner, list.length)
      setList(list.map((c) => c.lab))
    }
    start(list)
  }

  return {
    see(frame) {
      if (frame.length !== P * 3) throw new Error(`aesthetic-video: a frame of this script has ${P} dots, three bytes each. Got ${frame.length} bytes.`)
      if (packer) throw new Error("aesthetic-video: the colors are already chosen: `see` comes before the first `add`")
      const rgb = lit(frame)
      for (let p = 0; p < P; p++) {
        const r = rgb[3 * p], g = rgb[3 * p + 1], b = rgb[3 * p + 2]
        const i = (Math.floor(r / BOX) * SIDE + Math.floor(g / BOX)) * SIDE + Math.floor(b / BOX)
        count[i]++
        sumR[i] += r
        sumG[i] += g
        sumB[i] += b
        if (few) {
          few.add((r << 16) | (g << 8) | b)
          if (few.size > most) few = null
        }
      }
      seen++
    },
    add(frame) {
      if (frame.length !== P * 3) throw new Error(`aesthetic-video: a frame of this script has ${P} dots, three bytes each. Got ${frame.length} bytes.`)
      if (!packer) choose()
      const rgb = lit(frame)
      for (let p = 0; p < P; p++) {
        const r = rgb[3 * p], g = rgb[3 * p + 1], b = rgb[3 * p + 2]
        const key = (r << 16) | (g << 8) | b
        let c = known[key]
        if (c === 65535) {
          const o = lab(r, g, b)
          c = nearest(o[0], o[1], o[2])
          known[key] = c
        }
        // hold: a change too small to see is not a change
        if (frames > 0 && hold > 0 && c !== shown[p] && apart[c * n + shown[p]] <= hold) c = shown[p]
        shown[p] = c
      }
      packer!.add(shown)
      frames++
    },
    finish() {
      if (!packer) choose()
      return packer!.finish()
    },
  }
}
