import { describe, expect, it } from "vitest"
import { linearSrgbToOklab, linearToSrgb8, sparkler, sparkleReach, SPARKLE_FLOOR, SPARKLE_GAIN, srgb8ToLinear, surroundTones } from "../src/core/index.js"

/** The shortcuts taken for speed must not change the picture. */

describe("sparkle finds the middle tone of every dot's surround by moving a count along the row, and gets what sorting gets", () => {
  it("is the same as sorting every surround, at the edges too, for any reach", () => {
    const W = 37, H = 23
    let seed = 11
    const rand = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32
    // a picture with flat parts, a hard edge and grain, so tones repeat and the middle has ties
    const tone = Uint8Array.from({ length: W * H }, (_, p) => (p % W > 20 ? 160 : 40) + Math.floor(rand() * 30) + (rand() < 0.03 ? 55 : 0))
    const clamp = (v: number, most: number) => (v < 0 ? 0 : v > most ? most : v)
    for (const [rx, ry] of [[1, 1], [3, 2], [5, 5], [2, 7]]) {
      const sorted = new Uint8Array(W * H)
      for (let j = 0; j < H; j++) {
        for (let i = 0; i < W; i++) {
          const around: number[] = []
          for (let dj = -ry; dj <= ry; dj++) for (let di = -rx; di <= rx; di++) around.push(tone[clamp(j + dj, H - 1) * W + clamp(i + di, W - 1)])
          around.sort((a, b) => a - b)
          sorted[j * W + i] = around[around.length >> 1]
        }
      }
      expect(Array.from(surroundTones(tone, W, H, rx, ry, new Uint8Array(W * H)))).toEqual(Array.from(sorted))
    }
  })

  it("a whole frame comes out the same bytes as the plain way: every dot's lightness worked out, every surround sorted", () => {
    const W = 280, H = 12, P = W * H
    let seed = 5
    const rand = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32
    // a dim warm room with grain, a light cool part on the right, and lamps of a dot or two
    const frame = () =>
      Uint8Array.from({ length: P * 3 }, (_, i) => {
        const p = Math.floor(i / 3), x = p % W
        const grain = Math.floor(rand() * 12)
        if (x > 200) return [170, 176, 186][i % 3] + grain
        return (p * 7919) % 53 === 0 || (p * 7919) % 53 === 1 ? [215, 150, 70][i % 3] + grain : [58, 40, 30][i % 3] + grain
      })
    const clamp = (v: number, most: number) => (v < 0 ? 0 : v > most ? most : v)
    const [rx, ry] = sparkleReach(W)
    expect([rx, ry]).toEqual([2, 2])
    const plain = (rgb: Uint8Array, amount: number) => {
      const light = Array.from({ length: P }, (_, p) => linearSrgbToOklab(srgb8ToLinear(rgb[3 * p]), srgb8ToLinear(rgb[3 * p + 1]), srgb8ToLinear(rgb[3 * p + 2]))[0])
      const tone = light.map((l) => clamp(Math.round(l * 255), 255))
      const out = rgb.slice()
      for (let p = 0; p < P; p++) {
        const i = p % W, j = (p - i) / W
        const around: number[] = []
        for (let dj = -ry; dj <= ry; dj++) for (let di = -rx; di <= rx; di++) around.push(tone[clamp(j + dj, H - 1) * W + clamp(i + di, W - 1)])
        around.sort((a, b) => a - b)
        const lead = light[p] - around[around.length >> 1] / 255 - SPARKLE_FLOOR
        if (!(lead > 0)) continue
        const ratio = Math.min(1, light[p] + amount * SPARKLE_GAIN * lead) / light[p]
        let c = [0, 1, 2].map((k) => srgb8ToLinear(rgb[3 * p + k]) * ratio * ratio * ratio)
        const most = Math.max(...c)
        if (most > 1) {
          const bright = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
          c = bright >= 1 ? [1, 1, 1] : c.map((v) => bright + ((v - bright) * (1 - bright)) / (most - bright))
        }
        for (let k = 0; k < 3; k++) out[3 * p + k] = linearToSrgb8(c[k])
      }
      return out
    }
    for (const amount of [0.3, 1]) {
      const lift = sparkler(W, H, amount)
      let lifted = 0
      // several frames through one lifter: what it keeps from one frame must not leak into the next
      for (let f = 0; f < 3; f++) {
        const rgb = frame()
        const want = plain(rgb, amount)
        expect(Array.from(lift(rgb))).toEqual(Array.from(want))
        for (let i = 0; i < want.length; i++) if (want[i] !== rgb[i]) lifted++
      }
      expect(lifted).toBeGreaterThan(100)
    }
  })
})

describe("a dot script draws only the dots that changed, and the canvas ends the same as drawing every dot", () => {
  const W = 18, H = 12, P = W * H
  const paper = "oklch(0 0 0)"
  // a film where a band crosses the picture and a few dots flicker: most dots hold from frame to frame
  const frames: Uint8Array[] = []
  let seed = 11
  const rand = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32
  for (let f = 0; f < 24; f++) {
    const dots = new Uint8Array(P)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) dots[y * W + x] = x >= f % W && x < (f % W) + 2 ? 1 : y > 8 ? 2 : 3
    for (let k = 0; k < 4; k++) dots[Math.floor(rand() * P)] = 4 + (k % 3)
    frames.push(dots)
  }
  const palette = Uint8Array.from([10, 10, 10, 250, 250, 250, 40, 90, 200, 30, 30, 60, 255, 220, 90, 230, 60, 50, 90, 200, 120])

  for (const look of ["square", "round"] as const) {
    for (const [unit, fill] of [[5, 0.7], [6, 0.7], [4, 1], [1, 0.7], [7, 0.45], [9, 0.9]] as const) {
      for (const transparent of [false, true]) {
        it(`${look} dots, ${unit} screen pixels each, fill ${fill}${transparent ? ", on a clear canvas" : ""}`, async () => {
          const { scriptPainter } = await import("../src/canvas/script.js")
          const { drawFrame, FULL_RADIUS_SQUARE } = await import("../src/canvas/draw.js")
          const { scriptPacker, scriptPalette, scriptReader } = await import("../src/core/index.js")
          const { fakeCanvas } = await import("./fake-canvas.js")
          const packer = scriptPacker({ width: W, height: H, fps: 30, palette }, { keyEvery: 9 })
          for (const f of frames) packer.add(f)
          const script = packer.finish()

          /** every dot of one frame drawn in place, the way any frame is drawn */
          const whole = (dots: Uint8Array) => {
            const c = fakeCanvas(W * unit, H * unit)
            const r = FULL_RADIUS_SQUARE * Math.sqrt(Math.min(look === "round" ? Math.PI / 4 : 1, fill)) * unit
            drawFrame(
              c.g,
              {
                count: P,
                x: Float32Array.from({ length: P }, (_, i) => ((i % W) + 0.5) * unit),
                y: Float32Array.from({ length: P }, (_, i) => (Math.floor(i / W) + 0.5) * unit),
                r: new Float32Array(P).fill(r),
                color: dots,
                palette: scriptPalette(script),
                width: W * unit,
                height: H * unit,
              },
              { ink: "oklch(1 0 0)", paper },
              1,
              transparent,
              look,
            )
            return bytes(c)
          }
          /** a canvas's pixels as a page would read them: four bytes each */
          const bytes = (c: ReturnType<typeof fakeCanvas>) => c.g.getImageData(0, 0, W * unit, H * unit).data
          /** how many pixel values differ between two pictures */
          const same = (a: Uint8ClampedArray, b: Uint8ClampedArray) => {
            expect(a.length).toBe(b.length)
            let differ = 0
            for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) differ++
            return differ
          }

          const canvas = fakeCanvas(W * unit, H * unit)
          const painter = scriptPainter(canvas.g, script, (w, h) => fakeCanvas(w, h).g)
          painter.layout(unit, look, fill, paper, transparent)
          const reader = scriptReader(script)
          for (let f = 0; f < frames.length; f++) {
            reader.seek(f)
            const drawn = painter.paint(reader.dots)
            // the first frame draws every dot; after that, exactly the dots whose color changed
            let changed = 0
            for (let i = 0; i < P; i++) if (f === 0 || frames[f][i] !== frames[f - 1][i]) changed++
            expect(drawn, `frame ${f}`).toBe(changed)
            expect(same(bytes(canvas), whole(frames[f])), `frame ${f}`).toBe(0)
          }
          expect(painter.paint(reader.dots)).toBe(0)
          // going back draws the difference too, and lands on the same picture
          reader.seek(4)
          painter.paint(reader.dots)
          expect(same(bytes(canvas), whole(frames[4]))).toBe(0)
        })
      }
    }
  }
})

describe("the text look fills each cell and draws its letter over it, and redraws only the cells that changed", () => {
  const W = 9, H = 6, P = W * H
  // black, a color too dark for a letter, a mid red, a light blue, white
  const palette = Uint8Array.from([0, 0, 0, 2, 2, 3, 200, 60, 50, 150, 190, 240, 255, 255, 255])
  const frames: Uint8Array[] = []
  for (let f = 0; f < 10; f++) frames.push(Uint8Array.from({ length: P }, (_, p) => (p + f * (p % 4 === 0 ? 1 : 0)) % 5))

  const setUp = async (unit: number, fill: number, paper: string, clear: boolean) => {
    const { scriptPainter } = await import("../src/canvas/script.js")
    const { scriptPacker, scriptReader } = await import("../src/core/index.js")
    const { fakeCanvas } = await import("./fake-canvas.js")
    const packer = scriptPacker({ width: W, height: H, fps: 30, palette, look: "text" }, { keyEvery: 4 })
    for (const f of frames) packer.add(f)
    const script = packer.finish()
    const fresh = () => {
      const canvas = fakeCanvas(W * 2 * unit, H * 3 * unit)
      const painter = scriptPainter(canvas.g, script, (w, h) => fakeCanvas(w, h).g)
      // a letter's cell two units wide, so three tall
      painter.layout(2 * unit, "text", fill, paper, clear)
      return { canvas, painter, bytes: () => canvas.g.getImageData(0, 0, W * 2 * unit, H * 3 * unit).data }
    }
    return { fresh, reader: scriptReader(script) }
  }
  /** the four bytes of a pixel of a cell */
  const pixel = (bytes: Uint8ClampedArray, unit: number, col: number, row: number, x: number, y: number) => {
    const o = 4 * ((row * 3 * unit + y) * W * 2 * unit + col * 2 * unit + x)
    return [...bytes.subarray(o, o + 4)]
  }

  for (const [unit, fill, clear] of [[3, 0.56, false], [2, 0, false], [3, 1, false], [3, 0.56, true], [4, 0.3, true]] as const) {
    it(`${unit * 2} by ${unit * 3} pixels a cell, fill ${fill}${clear ? ", on a clear canvas" : ""}`, async () => {
      const { fresh, reader } = await setUp(unit, fill, "oklch(0 0 0)", clear)
      const live = fresh()
      for (let f = 0; f < frames.length; f++) {
        reader.seek(f)
        const drawn = live.painter.paint(reader.dots)
        let changed = 0
        for (let i = 0; i < P; i++) if (f === 0 || frames[f][i] !== frames[f - 1][i]) changed++
        expect(drawn, `frame ${f}`).toBe(changed)
        // the same picture as putting that frame on a canvas from nothing
        const whole = fresh()
        whole.painter.paint(reader.dots)
        expect([...live.bytes()], `frame ${f}`).toEqual([...whole.bytes()])
      }
      // going back lands on the same picture too
      reader.seek(2)
      live.painter.paint(reader.dots)
      const whole = fresh()
      whole.painter.paint(reader.dots)
      expect([...live.bytes()]).toEqual([...whole.bytes()])
    })
  }

  it("a cell is its color at part strength, with its letter in the color at full strength", async () => {
    const { fresh, reader } = await setUp(3, 0.5, "oklch(0 0 0)", false)
    const { canvas, painter, bytes } = fresh()
    void canvas
    reader.seek(0)
    painter.paint(reader.dots)
    const b = bytes()
    // frame 0: cell p has color p % 5. The red cell (color 2) is at column 2 of the top row.
    const inCell = new Set<string>()
    for (let y = 0; y < 9; y++) for (let x = 0; x < 6; x++) inCell.add(pixel(b, 3, 2, 0, x, y).join(","))
    // two colors only: the ground at half strength, and the letter at full
    expect([...inCell].sort()).toEqual(["100,30,25,255", "200,60,50,255"])
    // the letter's mark is in the cell's top left corner in this test canvas; the far corner is ground
    expect(pixel(b, 3, 2, 0, 0, 0)).toEqual([200, 60, 50, 255])
    expect(pixel(b, 3, 2, 0, 5, 8)).toEqual([100, 30, 25, 255])
    // a black cell has no letter and no light
    for (let y = 0; y < 9; y++) for (let x = 0; x < 6; x++) expect(pixel(b, 3, 0, 0, x, y)).toEqual([0, 0, 0, 255])
    // a lighter cell holds a letter with more ink than a darker one
    const inked = (col: number) => {
      let n = 0
      for (let y = 0; y < 9; y++) for (let x = 0; x < 6; x++) if (pixel(b, 3, col, 0, x, y).join(",") !== pixel(b, 3, col, 0, 5, 8).join(",")) n++
      return n
    }
    expect(inked(4)).toBeGreaterThanOrEqual(inked(2))
  })

  it("fill 0 leaves bare paper behind the letter, and on a clear canvas the ground lets the page through", async () => {
    const bare = await setUp(3, 0, "oklch(0 0 0)", false)
    const a = bare.fresh()
    bare.reader.seek(0)
    a.painter.paint(bare.reader.dots)
    expect(pixel(a.bytes(), 3, 2, 0, 5, 8)).toEqual([0, 0, 0, 255])
    expect(pixel(a.bytes(), 3, 2, 0, 0, 0)).toEqual([200, 60, 50, 255])
    const clear = await setUp(3, 0.5, "oklch(0 0 0)", true)
    const c = clear.fresh()
    clear.reader.seek(0)
    c.painter.paint(clear.reader.dots)
    // the color itself, half solid; and the letter fully solid
    expect(pixel(c.bytes(), 3, 2, 0, 5, 8)).toEqual([200, 60, 50, 128])
    expect(pixel(c.bytes(), 3, 2, 0, 0, 0)).toEqual([200, 60, 50, 255])
  })

  it("a flat part of the picture is not one letter repeated, and a cell keeps its letter while it keeps its color", async () => {
    const { fresh, reader } = await setUp(3, 0.5, "oklch(0 0 0)", false)
    const { scriptPainter } = await import("../src/canvas/script.js")
    const { scriptPacker } = await import("../src/core/index.js")
    const { fakeCanvas } = await import("./fake-canvas.js")
    void fresh
    void reader
    // a film that is one flat color in every cell
    const packer = scriptPacker({ width: W, height: H, fps: 30, palette, look: "text" })
    const flat = new Uint8Array(P).fill(3)
    packer.add(flat)
    packer.add(flat)
    const script = packer.finish()
    const canvas = fakeCanvas(W * 6, H * 9)
    const painter = scriptPainter(canvas.g, script, (w, h) => fakeCanvas(w, h).g)
    painter.layout(6, "text", 0.5, "oklch(0 0 0)", false)
    painter.paint(flat)
    const b = canvas.g.getImageData(0, 0, W * 6, H * 9).data
    // how many pixels of each cell carry ink: the letters differ from cell to cell
    const inks = new Set<number>()
    for (let row = 0; row < H; row++) {
      for (let col = 0; col < W; col++) {
        const groundColor = pixel(b, 3, col, row, 5, 8).join(",")
        let n = 0
        for (let y = 0; y < 9; y++) for (let x = 0; x < 6; x++) if (pixel(b, 3, col, row, x, y).join(",") !== groundColor) n++
        expect(n).toBeGreaterThan(0)
        inks.add(n)
      }
    }
    expect(inks.size).toBeGreaterThan(1)
    // the same colors again: nothing to draw, so no cell's letter changes
    expect(painter.paint(flat)).toBe(0)
  })
})
