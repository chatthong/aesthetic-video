import { deflateSync } from "node:zlib"
import { describe, expect, it } from "vitest"
import {
  levelPalette,
  linearSrgbToOklch,
  linearToSrgb8,
  oklchToLinearSrgb,
  parseOklch,
  scriptMaker,
  scriptWithLevels,
  sparkler,
  sparkleReach,
  srgb8ToLinear,
  scriptBody,
  scriptFile,
  scriptFileBody,
  scriptFrameIndex,
  scriptFromBody,
  scriptPacker,
  scriptPalette,
  scriptReader,
  scriptSeconds,
  srgb8ToOklchString,
} from "../src/core/index.js"
import { decodeScriptFile, encodeScriptFile } from "../src/node/script.js"
import { loadScript } from "../src/canvas/script.js"
import { framesToScript, readVideoFrames, scriptToFile, videoToScript } from "../src/canvas/convert.js"

/** A dot script: the color of every dot, frame by frame, packed as only the dots that changed. */

const W = 24, H = 16, P = W * H
const PALETTE = Uint8Array.from([0, 0, 0, 255, 255, 255, 220, 40, 30, 30, 120, 220, 250, 200, 60])

/** A small film: a band that crosses the picture, and a few sparkles that come and go. */
function film(count: number): Uint8Array[] {
  let seed = 7
  const rand = () => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 2 ** 32
  const frames: Uint8Array[] = []
  for (let f = 0; f < count; f++) {
    const dots = new Uint8Array(P)
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) dots[y * W + x] = x >= f % W && x < (f % W) + 3 ? 2 : y > 11 ? 3 : 0
    for (let k = 0; k < 5; k++) dots[Math.floor(rand() * P)] = k % 2 ? 1 : 4
    frames.push(dots)
  }
  return frames
}

function pack(frames: Uint8Array[], opts: { keyEvery?: number } = {}, meta: Partial<Parameters<typeof scriptPacker>[0]> = {}) {
  const p = scriptPacker({ width: W, height: H, fps: 30, palette: PALETTE, ...meta }, opts)
  for (const f of frames) p.add(f)
  return p.finish()
}

describe("packing and playing back", () => {
  it("plays back every frame it was given, in order", () => {
    const frames = film(60)
    const reader = scriptReader(pack(frames))
    expect(reader.frame).toBe(-1)
    for (let f = 0; f < frames.length; f++) {
      reader.seek(f)
      expect(reader.frame).toBe(f)
      expect([...reader.dots]).toEqual([...frames[f]])
    }
  })

  it("going back and jumping ahead give the same frames as playing through", () => {
    const frames = film(90)
    for (const keyEvery of [1, 7, 1000]) {
      const reader = scriptReader(pack(frames, { keyEvery }))
      for (const f of [40, 3, 89, 88, 0, 21, 22, 23, 6, 7, 8, 70, 13]) {
        reader.seek(f)
        expect([...reader.dots], `frame ${f}, a whole frame every ${keyEvery}`).toEqual([...frames[f]])
      }
    }
  })

  it("holds the same array for every frame, and stays inside the film", () => {
    const frames = film(10)
    const reader = scriptReader(pack(frames))
    const held = reader.dots
    reader.seek(4)
    reader.seek(-3)
    expect(reader.frame).toBe(0)
    reader.seek(999)
    expect(reader.frame).toBe(9)
    expect(reader.dots).toBe(held)
  })

  it("a frame where nothing changed stores no colors, only its empty row of bits, so a still film stays tiny", () => {
    const still = new Uint8Array(P).fill(3)
    const one = pack([still])
    const hundred = pack(Array.from({ length: 100 }, () => still), { keyEvery: 1000 })
    expect(hundred.count).toBe(100)
    // one bit for each of the 384 dots, none set; and not one byte of color
    expect(hundred.masks.length).toBe(99 * 48)
    expect(hundred.masks.every((b) => b === 0)).toBe(true)
    expect(hundred.steps.length).toBe(one.steps.length)
    // squeezed, those ninety-nine empty frames come to a few dozen bytes
    expect(encodeScriptFile(hundred).length - encodeScriptFile(one).length).toBeLessThan(80)
    // a frame with one changed dot: its bit, and one byte for how far its color moved
    const changed = still.slice()
    changed[200] = 1
    const two = pack([still, changed], { keyEvery: 1000 })
    expect(two.steps.length - one.steps.length).toBe(1)
    expect([...two.masks].filter((b) => b !== 0)).toEqual([1 << (200 & 7)])
    expect(two.masks[200 >> 3]).toBe(1 << (200 & 7))
  })

  it("holds up to 1024 colors: a small move along the list is one byte, a far one two", () => {
    const colors = 1024
    const palette = Uint8Array.from({ length: colors * 3 }, (_, i) => (i * 7) % 256)
    const frames: Uint16Array[] = []
    for (let f = 0; f < 12; f++) frames.push(Uint16Array.from({ length: P }, (_, p) => (p * 37 + f * (p % 5 === 0 ? 700 : 1)) % colors))
    const packer = scriptPacker({ width: W, height: H, fps: 30, palette }, { keyEvery: 5 })
    for (const f of frames) packer.add(f)
    const script = packer.finish()
    const reader = scriptReader(script)
    for (const f of [0, 1, 2, 7, 3, 11, 4, 5, 6]) {
      reader.seek(f)
      expect([...reader.dots], `frame ${f}`).toEqual([...frames[f]])
    }
    expect(Math.max(...reader.dots)).toBeGreaterThan(255)
    // one dot moved one place, another 700 places: one byte, then two
    const a = new Uint16Array(P).fill(500), b = a.slice()
    b[10] = 501
    b[20] = 1000
    const small = scriptPacker({ width: W, height: H, fps: 30, palette }, { keyEvery: 100 })
    small.add(a)
    const before = small.finish().steps.length
    small.add(b)
    expect(small.finish().steps.length - before).toBe(1 + 2)
  })

  it("tells the time: how long it runs, and which frame shows when", () => {
    const s = pack(film(45))
    expect(scriptSeconds(s)).toBeCloseTo(1.5, 10)
    for (let f = 0; f < 45; f++) expect(scriptFrameIndex(s, f / 30)).toBe(f)
    expect(scriptFrameIndex(s, -1)).toBe(0)
    expect(scriptFrameIndex(s, 99)).toBe(44)
  })

  it("refuses what it cannot hold", () => {
    expect(() => scriptPacker({ width: W, height: H, fps: 30, palette: new Uint8Array(1025 * 3) })).toThrow(/1 to 1024 col/)
    expect(() => scriptPacker({ width: W, height: H, fps: 30, palette: new Uint8Array(0) })).toThrow(/1 to 1024 col/)
    const p = scriptPacker({ width: W, height: H, fps: 30, palette: PALETTE })
    expect(() => p.add(new Uint8Array(P - 1))).toThrow(/dots/)
    expect(() => p.add(new Uint8Array(P).fill(5))).toThrow(/names color 5/)
  })
})

describe("the look a script is made for", () => {
  it("a dot script has square cells; a text script has cells two wide and three tall", () => {
    expect(pack(film(2)).cell).toEqual([1, 1])
    expect(pack(film(2)).look).toBe("square")
    expect(pack(film(2), {}, { look: "round" }).cell).toEqual([1, 1])
    const text = pack(film(2), {}, { look: "text" })
    expect(text.look).toBe("text")
    expect(text.cell).toEqual([2, 3])
  })
})

describe("the file", () => {
  it("a script survives packing to a file and back, with no video inside: only its dots", async () => {
    const frames = film(50)
    const script = pack(frames, {}, { look: "text" })
    const file = encodeScriptFile(script)
    expect(new TextDecoder().decode(file.subarray(0, 11))).toBe("DOT3DSCRIPT")
    const back = decodeScriptFile(file)
    const plain = (s: typeof script) => ({ ...s, palette: [...s.palette], masks: [...s.masks], steps: [...s.steps] })
    expect(plain(back)).toEqual(plain(script))
    // the browser's way of unpacking it gives the same script
    const loaded = await loadScript(file)
    expect(plain(loaded)).toEqual(plain(script))
    // and the browser's way of packing it is read back the same
    expect(plain(decodeScriptFile(await scriptToFile(script)))).toEqual(plain(script))
    expect(loaded.look).toBe("text")
    const reader = scriptReader(loaded)
    reader.seek(37)
    expect([...reader.dots]).toEqual([...frames[37]])
  })

  it("says so when a file is not a dot script, is a version it does not know, or is damaged", () => {
    const script = pack(film(20), { keyEvery: 1000 })
    const file = encodeScriptFile(script)
    expect(() => decodeScriptFile(new TextEncoder().encode("not this at all, something else"))).toThrow(/not a dot script/)
    const newer = file.slice()
    newer[11] = 9
    expect(() => decodeScriptFile(newer)).toThrow(/version 9/)
    expect(() => scriptFileBody(new Uint8Array(4))).toThrow(/not a dot script/)
    // a file from the first layout says what to do about it
    const older = file.slice()
    older[11] = 1
    expect(() => decodeScriptFile(older)).toThrow(/older converter/)
    // colors cut short, colors left over, or a frame's bits missing
    expect(() => scriptReader({ ...script, steps: script.steps.slice(0, script.steps.length - 5) })).toThrow(/damaged/)
    expect(() => scriptReader({ ...script, steps: Uint8Array.from([...script.steps, 0, 0]) })).toThrow(/damaged/)
    expect(() => scriptReader({ ...script, masks: script.masks.slice(0, script.masks.length - 48) })).toThrow(/damaged/)
    // a body whose header promises more than there are bytes
    expect(() => scriptFromBody(scriptBody(script).slice(0, 120))).toThrow()
    // A file from anywhere is not trusted: what it claims must add up with the bytes it has, so a
    // false claim is refused at once and never looped over or made room for.
    for (const lie of [
      { count: 1e12 }, { count: 2.5 }, { count: -1 }, { width: 1e9, height: 1e9 }, { width: 0 }, { width: 1.5 }, { height: Infinity },
      { keyEvery: 0 }, { keyEvery: 1 }, { keyEvery: 2.5 }, { fps: 0 }, { fps: NaN }, { cell: [1, 99] as [number, number] },
      { palette: new Uint8Array(4) }, { palette: new Uint8Array(0) }, { palette: new Uint8Array(1025 * 3) },
    ]) {
      expect(() => scriptReader({ ...script, ...lie }), JSON.stringify(Object.keys(lie))).toThrow(/damaged/)
      expect(() => scriptFromBody(scriptBody({ ...script, ...lie })), JSON.stringify(Object.keys(lie))).toThrow()
    }
    // a cell with no size is not a danger: a file with one is read as square cells, and a script
    // built with one is refused
    expect(scriptFromBody(scriptBody({ ...script, cell: [0, 1] })).cell).toEqual([1, 1])
    expect(() => scriptReader({ ...script, cell: [0, 1] })).toThrow(/damaged/)
    // a file made to unpack to far more than it holds is given up, not unpacked
    const bomb = scriptFile(deflateSync(new Uint8Array(1), { level: 9 }))
    expect(() => decodeScriptFile(bomb)).toThrow()
    expect(scriptFile(new Uint8Array(3)).length).toBe(11 + 1 + 3)
  })
})

describe("making a script from pictures", () => {
  const w = 12, h = 8, dots = w * h
  /** a frame as three bytes a dot, from a color for each dot */
  const picture = (color: (p: number) => [number, number, number]) => Uint8Array.from({ length: dots * 3 }, (_, i) => color(Math.floor(i / 3))[i % 3])
  const make = (frames: Uint8Array[], opts: Partial<Parameters<typeof scriptMaker>[0]> = {}) => {
    const maker = scriptMaker({ width: w, height: h, fps: 30, ...opts })
    for (const f of frames) maker.see(f)
    for (const f of frames) maker.add(f)
    return maker.finish()
  }
  /** the picture a script shows at a frame, as three bytes a dot */
  const shows = (script: ReturnType<typeof make>, frame: number) => {
    const reader = scriptReader(script)
    reader.seek(frame)
    return Uint8Array.from({ length: dots * 3 }, (_, i) => script.palette[reader.dots[Math.floor(i / 3)] * 3 + (i % 3)])
  }
  const lightOf = (r: number, g: number, b: number) => linearSrgbToOklch(srgb8ToLinear(r), srgb8ToLinear(g), srgb8ToLinear(b)).l

  it("a film with few colors keeps every one of them exactly, listed from dark to light", () => {
    const four: [number, number, number][] = [[250, 240, 200], [10, 20, 60], [200, 40, 30], [90, 160, 90]]
    const frames = [0, 1, 2].map((f) => picture((p) => four[(p + f) % 4]))
    const script = make(frames, { colors: 16, hold: 0 })
    expect(script.palette.length / 3).toBe(4)
    const lights = Array.from({ length: 4 }, (_, i) => lightOf(script.palette[3 * i], script.palette[3 * i + 1], script.palette[3 * i + 2]))
    expect([...lights].sort((a, b) => a - b)).toEqual(lights)
    for (let f = 0; f < 3; f++) expect([...shows(script, f)]).toEqual([...frames[f]])
  })

  it("a film with more colors than asked for is brought down to that many, each dot near its true color", () => {
    // every dot its own color: a ramp of gray with a tint that drifts
    const frames = [0, 1].map((f) => picture((p) => [Math.round((p / dots) * 255), Math.round((p / dots) * 200) + 20, (p * 3 + f * 40) % 256]))
    for (const colors of [16, 64]) {
      const script = make(frames, { colors, hold: 0 })
      expect(script.palette.length / 3).toBeLessThanOrEqual(colors)
      expect(script.palette.length / 3).toBeGreaterThan(colors / 2)
      const out = shows(script, 1)
      let worst = 0
      for (let i = 0; i < out.length; i++) worst = Math.max(worst, Math.abs(out[i] - frames[1][i]))
      // more colors, nearer the truth
      expect(worst).toBeLessThan(colors === 16 ? 100 : 60)
    }
    // asked for more than a byte can count: the dots then name colors past 255
    const many = [0, 1, 2, 3].map((f) => picture((p) => [(p * 29 + f * 61) % 256, (p * 53 + f * 17) % 256, (p * 11 + f * 97) % 256]))
    const big = make(many, { colors: 1024, hold: 0 })
    expect(big.palette.length / 3).toBeGreaterThan(256)
    expect(big.palette.length / 3).toBeLessThanOrEqual(1024)
    const reader = scriptReader(big)
    reader.seek(3)
    expect(Math.max(...reader.dots)).toBeGreaterThan(255)
  })

  it("hold: a dot keeps its color through a change too small to see, and takes a real change at once", () => {
    // every frame the whole picture wobbles by one step of gray, and one dot goes from dark to light
    const frames = [0, 1, 2, 3].map((f) => picture((p) => (p === 40 && f >= 2 ? [240, 240, 240] : [100 + (f % 2), 100 + (f % 2), 100 + (f % 2)])))
    const held = make(frames, { colors: 16 })
    const kept = make(frames, { colors: 16, hold: 0 })
    // with nothing held, every dot changes in every frame
    expect([...kept.masks.subarray(0, 12)].every((b) => b === 255)).toBe(true)
    // held, the wobble is gone: the only bit set in the whole film is the dot that truly changed
    const set = [...held.masks].map((b, i) => (b ? i : -1)).filter((i) => i >= 0)
    expect(set).toEqual([12 + 5])
    expect(held.masks[12 + 5]).toBe(1 << (40 & 7))
    expect([...shows(held, 3).subarray(40 * 3, 40 * 3 + 3)]).toEqual([240, 240, 240])
    expect(held.steps.length).toBeLessThan(kept.steps.length)
    // the picture it holds is the first frame's, which the eye cannot tell from the wobbled one
    expect([...shows(held, 1).subarray(0, 3)]).toEqual([100, 100, 100])
  })

  it("makes the same script from the same frames every time, and says what it needs", () => {
    const frames = [0, 1, 2].map((f) => picture((p) => [(p * 5 + f) % 256, (p * 9) % 256, (p * 2 + f * 30) % 256]))
    const a = make(frames, { colors: 32 }), b = make(frames, { colors: 32 })
    expect([...a.palette]).toEqual([...b.palette])
    expect([...a.steps]).toEqual([...b.steps])
    const maker = scriptMaker({ width: w, height: h, fps: 30 })
    expect(() => maker.add(frames[0])).toThrow(/see/)
    expect(() => maker.see(new Uint8Array(5))).toThrow(/three bytes each/)
    maker.see(frames[0])
    maker.add(frames[0])
    expect(() => maker.see(frames[0])).toThrow(/already chosen/)
  })
})

describe("sparkle: small lights stand out, and a wide light part stays as it is", () => {
  const w = 40, h = 24, dots = w * h
  type Color = [number, number, number]
  // a dim room; its right half is a snowy window, lighter than any lamp; three lamps of one dot each
  const room: Color = [60, 40, 30], snow: Color = [170, 175, 185], lamp: Color = [200, 140, 70]
  const lamps = [5 + 6 * w, 12 + 14 * w, 8 + 20 * w]
  const colorAt = (p: number): Color => (lamps.includes(p) ? lamp : p % w >= 20 ? snow : room)
  const picture = () => Uint8Array.from({ length: dots * 3 }, (_, i) => colorAt(Math.floor(i / 3))[i % 3])
  const lightOf = (c: ArrayLike<number>, at = 0) => linearSrgbToOklch(srgb8ToLinear(c[at]), srgb8ToLinear(c[at + 1]), srgb8ToLinear(c[at + 2])).l

  it("only the lamps change: the room and the window keep every byte, and the frame given is not touched", () => {
    expect(lightOf(lamp)).toBeLessThan(lightOf(snow))
    const frame = picture()
    const out = sparkler(w, h, 1)(frame)
    expect([...frame]).toEqual([...picture()])
    for (let p = 0; p < dots; p++) {
      const was = [...frame.subarray(3 * p, 3 * p + 3)], is = [out[3 * p], out[3 * p + 1], out[3 * p + 2]]
      if (!lamps.includes(p)) expect(is).toEqual(was)
      else {
        expect(lightOf(is)).toBeGreaterThan(lightOf(was) + 0.2)
        // the same kind of color: still most red, least blue
        expect(is[0]).toBeGreaterThan(is[1])
        expect(is[1]).toBeGreaterThan(is[2])
      }
    }
  })

  it("more sparkle lifts a lamp more, and none hands the frame back as it came", () => {
    const frame = picture()
    const p = lamps[0] * 3
    // (a lamp this far ahead of a dim room is at white well before the full setting)
    const some = lightOf(sparkler(w, h, 0.2)(frame), p), more = lightOf(sparkler(w, h, 0.4)(frame), p)
    expect(some).toBeGreaterThan(lightOf(frame, p) + 0.1)
    expect(more).toBeGreaterThan(some + 0.05)
    expect(sparkler(w, h, 0)(frame)).toBe(frame)
  })

  it("a lamp stops at white, and a picture three dots across still has its light lifted", () => {
    const night = Uint8Array.from({ length: 9 * 3 }, (_, i) => (Math.floor(i / 3) === 4 ? [250, 240, 200][i % 3] : 0))
    const out = sparkler(3, 3, 1)(night)
    expect([out[12], out[13], out[14]]).toEqual([255, 255, 255])
    expect([...Array.from(out).slice(0, 12), ...Array.from(out).slice(15)].every((v) => v === 0)).toBe(true)
    const dim = Uint8Array.from({ length: 9 * 3 }, (_, i) => (Math.floor(i / 3) === 4 ? [120, 90, 60][i % 3] : 20))
    expect(lightOf(sparkler(3, 3, 0.5)(dim), 12)).toBeGreaterThan(lightOf(dim, 12))
  })

  it("the surround is a share of the picture's width, and takes fewer rows where a cell is taller than wide", () => {
    expect(sparkleReach(3)).toEqual([1, 1])
    expect(sparkleReach(400)).toEqual([3, 3])
    expect(sparkleReach(400, [2, 3])).toEqual([3, 2])
    expect(sparkleReach(1000)).toEqual([8, 8])
  })

  it("is worked into the script when it is made: the lamps are lighter in it, the rest the same", () => {
    const make = (sparkle?: number) => {
      const maker = scriptMaker({ width: w, height: h, fps: 30, sparkle })
      maker.see(picture())
      maker.add(picture())
      return maker.finish()
    }
    const shown = (script: ReturnType<typeof make>, p: number) => {
      const reader = scriptReader(script)
      reader.seek(0)
      return [...script.palette.subarray(reader.dots[p] * 3, reader.dots[p] * 3 + 3)]
    }
    const plain = make(), none = make(0), lifted = make(1)
    expect([...none.palette]).toEqual([...plain.palette])
    expect([...none.steps]).toEqual([...plain.steps])
    expect(shown(plain, lamps[1])).toEqual(lamp)
    expect(lightOf(shown(lifted, lamps[1]))).toBeGreaterThan(lightOf(lamp) + 0.2)
    expect(shown(lifted, 30 + 10 * w)).toEqual(snow)
    expect(shown(lifted, 3 + 3 * w)).toEqual(room)
  })
})

describe("converting a video in a page", () => {
  /** A stand-in for a video: 40 by 20, half a second long, each tenth of a second one flat color. */
  function standIn() {
    let now = 0
    const colorAt = (t: number) => [Math.floor(t * 10) * 40, 255 - Math.floor(t * 10) * 40, 90]
    const context = {
      imageSmoothingEnabled: false,
      imageSmoothingQuality: "low",
      drawImage() {},
      getImageData(_x: number, _y: number, w: number, h: number) {
        const data = new Uint8ClampedArray(w * h * 4)
        const c = colorAt(now)
        for (let i = 0; i < data.length; i += 4) data.set([c[0], c[1], c[2], 255], i)
        return { data }
      },
    }
    const video = Object.assign(new EventTarget(), {
      readyState: 4,
      videoWidth: 40,
      videoHeight: 20,
      duration: 0.5,
      pause() {},
      ownerDocument: { createElement: () => ({ width: 0, height: 0, getContext: () => context }) },
    })
    Object.defineProperty(video, "currentTime", {
      get: () => now,
      set(v: number) {
        now = v
        queueMicrotask(() => video.dispatchEvent(new Event("seeked")))
      },
    })
    return { video: video as unknown as HTMLVideoElement, colorAt }
  }

  it("reads the video frame by frame at the grid asked for, and makes the script the core makes", async () => {
    const { video, colorAt } = standIn()
    const seen: number[] = []
    const script = await videoToScript(video, { across: 8, fps: 10, colors: 16, hold: 0, onProgress: (done, total) => seen.push(done / total) })
    expect([script.width, script.height, script.fps, script.count]).toEqual([8, 4, 10, 5])
    expect(script.look).toBe("square")
    expect(seen).toEqual([0.2, 0.4, 0.6, 0.8, 1])
    const reader = scriptReader(script)
    for (let f = 0; f < 5; f++) {
      reader.seek(f)
      const c = reader.dots[0]
      expect([...script.palette.subarray(3 * c, 3 * c + 3)], `frame ${f}`).toEqual(colorAt((f + 0.5) / 10))
      expect(new Set(reader.dots).size).toBe(1)
    }
    // for letters the grid has fewer rows: a letter's cell is two wide and three tall
    const text = await videoToScript(video, { across: 9, fps: 10, look: "text" })
    expect([text.width, text.height, text.look]).toEqual([9, 3, "text"])
    expect(text.cell).toEqual([2, 3])
    // a part of the video
    expect((await videoToScript(video, { across: 8, fps: 10, start: 0.2, seconds: 0.2 })).count).toBe(2)
  })

  it("keeps the frames it read, so another number of colors is made without reading the video again", async () => {
    const { video } = standIn()
    let reads = 0
    const frames = await readVideoFrames(video, { across: 8, fps: 10, onProgress: () => reads++ })
    expect([frames.width, frames.height, frames.fps, frames.count, frames.rgb.length]).toEqual([8, 4, 10, 5, 5 * 8 * 4 * 3])
    expect(reads).toBe(5)
    // give the dots 256 different colors, so the number of colors asked for is what limits it
    for (let p = 0; p < frames.rgb.length / 3; p++) frames.rgb.set([(p * 7) % 256, (p * 13 + 5) % 256, (p * 29 + 11) % 256], 3 * p)
    const few = await framesToScript(frames, { colors: 16, hold: 0 })
    const many = await framesToScript(frames, { colors: 128, hold: 0 })
    expect(few.palette.length / 3).toBeLessThanOrEqual(16)
    expect(many.palette.length / 3).toBeGreaterThan(64)
    expect(many.palette.length / 3).toBeLessThanOrEqual(128)
    // the video was read once, for both
    expect(reads).toBe(5)
    expect([few.width, few.height, few.count]).toEqual([many.width, many.height, many.count])
  })

  it("can be stopped, and says so when a video is too long for a page", async () => {
    const { video } = standIn()
    const stop = new AbortController()
    const running = videoToScript(video, { across: 8, fps: 10, signal: stop.signal, onProgress: (done) => done === 2 && stop.abort() })
    await expect(running).rejects.toThrow(/stopped/)
    Object.defineProperty(video, "duration", { value: 3600 })
    await expect(videoToScript(video, { across: 400, fps: 30 })).rejects.toThrow(/too many to convert in a page\. About \d+ seconds fit/)
  })
})

describe("levels", () => {
  const light = (rgb: number[]) => linearSrgbToOklch(srgb8ToLinear(rgb[0]), srgb8ToLinear(rgb[1]), srgb8ToLinear(rgb[2])).l
  // from dark to light: black, nearly black, a deep blue, a dim gray, a mid gray, a light gray, a
  // light pink, nearly white, white
  const BLACK = 0, NEAR_BLACK = 1, DEEP_BLUE = 2, DIM = 3, MID = 4, LIGHT = 5, PINK = 6, NEAR_WHITE = 7, WHITE = 8
  const list = [
    [0, 0, 0], [3, 4, 6], [8, 12, 30], [70, 70, 70], [128, 128, 128], [200, 200, 200], [250, 190, 210], [245, 245, 245], [255, 255, 255],
  ]
  const colors = Uint8Array.from(list.flat())
  const split = (p: Uint8Array) => Array.from({ length: p.length / 3 }, (_, i) => [...p.subarray(3 * i, 3 * i + 3)])

  it("at zero the colors are left exactly as they were", () => {
    expect([...levelPalette(colors, {})]).toEqual([...colors])
    expect([...levelPalette(colors, { shadows: 0, highlights: 0 })]).toEqual([...colors])
  })

  it("highlights lift only the lightest part: the peaks to full white, the middle and the dark not at all", () => {
    const out = split(levelPalette(colors, { highlights: 1 }))
    // nothing below the highlights' part (the lightest two fifths) moves by even one byte
    for (const i of [BLACK, NEAR_BLACK, DEEP_BLUE, DIM, MID]) expect(out[i], `color ${i}`).toEqual(list[i])
    // the peaks reach full white
    expect(out[NEAR_WHITE]).toEqual([255, 255, 255])
    expect(out[WHITE]).toEqual([255, 255, 255])
    // a light gray is plainly lighter: all of the part is drawn up, not only its very top
    expect(light(out[LIGHT]) - light(list[LIGHT])).toBeGreaterThan(0.1)
    expect(light(out[LIGHT])).toBeLessThan(1)
    expect(light(out[PINK])).toBeGreaterThan(light(list[PINK]))
    // half the setting moves the light gray less, and still by far more than the eye's smallest step
    const half = split(levelPalette(colors, { highlights: 0.5 }))
    expect(light(half[LIGHT]) - light(list[LIGHT])).toBeGreaterThan(0.04)
    expect(light(half[LIGHT])).toBeLessThan(light(out[LIGHT]))
    for (const i of [BLACK, NEAR_BLACK, DEEP_BLUE, DIM, MID]) expect(half[i]).toEqual(list[i])
  })

  it("highlights can be seen on a picture with a light part: that part gets plainly lighter, the dark half is not touched", () => {
    // a dim room with a snowy window: a few dark tones, and a run of light ones that is not yet white
    const room = [[0, 0, 0], [30, 22, 16], [74, 60, 48], [120, 104, 90], [150, 156, 168], [176, 182, 194], [200, 205, 215], [236, 238, 244]]
    const out = split(levelPalette(Uint8Array.from(room.flat()), { highlights: 1 }))
    // by far more than the eye's smallest step (0.02) through the light part
    for (const i of [5, 6]) expect(light(out[i]) - light(room[i]), `tone ${i}`).toBeGreaterThan(0.06)
    // the picture's lightest is full white, and the dark half is left exactly as it was
    expect(out[7]).toEqual([255, 255, 255])
    for (const i of [0, 1, 2, 3]) expect(out[i]).toEqual(room[i])
    // half the setting: still plain to see, and less
    const half = split(levelPalette(Uint8Array.from(room.flat()), { highlights: 0.5 }))
    expect(light(half[6]) - light(room[6])).toBeGreaterThan(0.04)
    expect(light(half[6])).toBeLessThan(light(out[6]))
  })

  it("leaves the list it was given as it was, whatever kind of bytes it is", () => {
    // (a Node Buffer's own `slice` is a window on the same bytes: a copy made with it would be no copy)
    const given = Buffer.from(colors)
    const out = levelPalette(given, { shadows: 1, highlights: 1 })
    expect([...given]).toEqual([...colors])
    expect([...out]).not.toEqual([...colors])
  })

  it("shadows deepen only the darkest part: the darkest to black, the middle and the light not at all", () => {
    const out = split(levelPalette(colors, { shadows: 1 }))
    for (const i of [MID, LIGHT, PINK, NEAR_WHITE, WHITE]) expect(out[i], `color ${i}`).toEqual(list[i])
    // the dim gray is just inside the shadows' part (the darkest two fifths): it hardly moves
    expect(Math.abs(light(out[DIM]) - light(list[DIM]))).toBeLessThan(0.01)
    expect(out[BLACK]).toEqual([0, 0, 0])
    expect(out[NEAR_BLACK]).toEqual([0, 0, 0])
    // at the full setting the deep blue is all but black
    expect(light(out[DEEP_BLUE])).toBeLessThan(0.05)
    // at a gentler one it is darker, but still there
    const gentle = split(levelPalette(colors, { shadows: 0.3 }))
    expect(light(gentle[DEEP_BLUE])).toBeLessThan(light(list[DEEP_BLUE]))
    expect(light(gentle[DEEP_BLUE])).toBeGreaterThan(0)
    for (const i of [MID, LIGHT, PINK, NEAR_WHITE, WHITE]) expect(gentle[i]).toEqual(list[i])
  })

  it("below zero an end is drawn back instead: the dark part is lifted, the light part dimmed, and the middle stays", () => {
    const out = split(levelPalette(colors, { shadows: -1, highlights: -1 }))
    // black stays black; what is dark but not black comes up
    expect(out[BLACK]).toEqual([0, 0, 0])
    expect(light(out[DEEP_BLUE])).toBeGreaterThan(light(list[DEEP_BLUE]) + 0.05)
    // white stays white; what is light but not white comes down
    expect(out[WHITE]).toEqual([255, 255, 255])
    expect(light(out[LIGHT])).toBeLessThan(light(list[LIGHT]) - 0.05)
    expect(out[MID]).toEqual(list[MID])
  })

  it("contrast pulls the tones apart about the middle and leaves the picture's two ends where they are", () => {
    const out = split(levelPalette(colors, { contrast: 0.5 }))
    expect(out[BLACK]).toEqual([0, 0, 0])
    expect(out[WHITE]).toEqual([255, 255, 255])
    // darker than the middle goes darker, lighter than the middle goes lighter
    expect(light(out[DIM])).toBeLessThan(light(list[DIM]))
    expect(light(out[DEEP_BLUE])).toBeLessThan(light(list[DEEP_BLUE]))
    expect(light(out[MID])).toBeGreaterThan(light(list[MID]))
    expect(light(out[LIGHT])).toBeGreaterThan(light(list[LIGHT]))
    // more contrast, more of it
    expect(light(split(levelPalette(colors, { contrast: 1 }))[MID])).toBeGreaterThan(light(out[MID]))
    // a color at the very middle of the range does not move
    const middle = split(levelPalette(Uint8Array.from([0, 0, 0, 99, 99, 99, 255, 255, 255]), { contrast: 1 }))[1]
    expect(Math.abs(middle[0] - 99)).toBeLessThanOrEqual(2)
    // below zero the tones are drawn together instead
    const flat = split(levelPalette(colors, { contrast: -0.5 }))
    expect(light(flat[DIM])).toBeGreaterThan(light(list[DIM]))
    expect(light(flat[LIGHT])).toBeLessThan(light(list[LIGHT]))
    expect(flat[BLACK]).toEqual([0, 0, 0])
    expect(flat[WHITE]).toEqual([255, 255, 255])
  })

  it("contrast is worked out first, and the two ends are moved on its result", () => {
    const both = split(levelPalette(colors, { contrast: 0.6, highlights: 1 }))
    const justHighlights = split(levelPalette(colors, { highlights: 1 }))
    const justContrast = split(levelPalette(colors, { contrast: 0.6 }))
    // the mid gray is below the lightest quarter as it was made, so highlights alone leave it; contrast
    // lifts it, and highlights then find it where contrast put it
    expect(justHighlights[MID]).toEqual(list[MID])
    expect(light(both[MID])).toBeGreaterThanOrEqual(light(justContrast[MID]))
    // the light gray gets both: lighter than either alone
    expect(light(both[LIGHT])).toBeGreaterThan(light(justHighlights[LIGHT]))
    expect(light(both[LIGHT])).toBeGreaterThanOrEqual(light(justContrast[LIGHT]))
    expect(both[WHITE]).toEqual([255, 255, 255])
    expect(both[BLACK]).toEqual([0, 0, 0])
  })

  it("shadows can be seen on a dim picture: its dark half gets plainly darker, its light half is not touched", () => {
    // a dim room: most of its tones are dark, as in a night scene
    const room = [[0, 0, 0], [14, 10, 8], [30, 22, 16], [52, 40, 30], [74, 60, 48], [100, 84, 70], [140, 122, 104], [210, 200, 180]]
    const out = split(levelPalette(Uint8Array.from(room.flat()), { shadows: 1 }))
    // by far more than the eye's smallest step (0.02) through the dark part, and still by that
    // step where the part is easing off into the middle
    for (const i of [1, 2]) expect(light(room[i]) - light(out[i]), `tone ${i}`).toBeGreaterThan(0.04)
    expect(light(room[3]) - light(out[3])).toBeGreaterThan(0.015)
    // black stays black, and the lighter tones are left exactly as they were
    expect(out[0]).toEqual([0, 0, 0])
    for (const i of [5, 6, 7]) expect(out[i]).toEqual(room[i])
    // half the setting, half as deep: still plain to see
    const half = split(levelPalette(Uint8Array.from(room.flat()), { shadows: 0.5 }))
    expect(light(room[2]) - light(half[2])).toBeGreaterThan(0.04)
    expect(light(half[2])).toBeGreaterThan(light(out[2]))
  })

  it("the ends are the picture's own: a dim film's lightest color is its peak", () => {
    const dim = [[10, 10, 20], [40, 50, 80], [80, 90, 120], [110, 120, 150], [150, 150, 170]]
    const out = split(levelPalette(Uint8Array.from(dim.flat()), { shadows: 1, highlights: 1 }))
    expect(out[4]).toEqual([255, 255, 255])
    expect(out[0]).toEqual([0, 0, 0])
    expect(out[2]).toEqual(dim[2])
    // one color only: there are no ends to move
    expect([...levelPalette(Uint8Array.from([90, 90, 90]), { shadows: 1, highlights: 1 })]).toEqual([90, 90, 90])
  })

  it("a gray stays a gray, and the order from dark to light is kept", () => {
    for (const levels of [
      { shadows: 0.6 }, { highlights: 0.7 }, { shadows: 1, highlights: 1 }, { shadows: 0.3, highlights: 0.5 }, { shadows: -0.5, highlights: -0.5 },
      { shadows: -1, highlights: -1 }, { contrast: 0.5 }, { contrast: 1 }, { contrast: -1 }, { contrast: 0.7, shadows: 0.5, highlights: 1 },
    ]) {
      const out = split(levelPalette(colors, levels))
      for (const i of [DIM, MID, LIGHT, NEAR_WHITE]) expect(Math.max(...out[i]) - Math.min(...out[i])).toBeLessThanOrEqual(1)
      const before = list.map(light), after = out.map(light)
      for (let a = 0; a < list.length; a++) {
        for (let b = 0; b < list.length; b++) if (before[a] < before[b]) expect(after[a], JSON.stringify(levels)).toBeLessThanOrEqual(after[b] + 0.004)
      }
    }
  })

  it("a script with levels has new colors and the very same frames", () => {
    const script = pack(film(10))
    const leveled = scriptWithLevels(script, { shadows: 0.5, highlights: 0.5 })
    expect(leveled.steps).toBe(script.steps)
    expect(leveled.masks).toBe(script.masks)
    expect(leveled.count).toBe(script.count)
    expect([...leveled.palette]).not.toEqual([...script.palette])
    expect([...script.palette]).toEqual([...PALETTE])
  })
})

describe("colors", () => {
  it("a color kept as sRGB bytes comes back to the same bytes through its OKLCH string", () => {
    const steps = [0, 1, 2, 17, 51, 64, 100, 127, 128, 180, 200, 254, 255]
    for (const r of steps) {
      for (const g of steps) {
        for (const b of steps) {
          const s = srgb8ToOklchString(r, g, b)
          expect(s).toMatch(/^oklch\([\d.]+ [\d.]+ [\d.]+\)$/)
          const back = oklchToLinearSrgb(parseOklch(s)).map(linearToSrgb8)
          expect(back, `${r},${g},${b} as ${s}`).toEqual([r, g, b])
        }
      }
    }
  })

  it("a script gives its colors as OKLCH", () => {
    const colors = scriptPalette(pack(film(1)))
    expect(colors.length).toBe(5)
    expect(colors[0]).toBe("oklch(0.00000 0.00000 0.000)")
    expect(oklchToLinearSrgb(parseOklch(colors[2])).map(linearToSrgb8)).toEqual([220, 40, 30])
  })
})
