import { spawnSync } from "node:child_process"
import { mkdirSync, readFileSync, rmSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { fromOurPage } from "../playground/hdr-server.js"
import { HDR_PEAK, HDR_WHITE, hdrGain, hdrMapper, hlgSignal } from "../src/core/index.js"
import { hdrVideoWriter } from "../src/node/hdr.js"

/** A picture's colors for an HDR video: sRGB in, HLG in BT.2020 out. */

const mapped = (color: [number, number, number], peak?: number) => {
  const out = new Uint16Array(3)
  hdrMapper({ peak })(color[0], color[1], color[2], out, 0)
  return [...out].map((v) => v / 65535)
}

describe("the playground's HDR maker takes requests from its own page only", () => {
  const request = (headers: Record<string, string>) => ({ headers: { host: "localhost:2200", ...headers } })

  it("takes a request from the page it serves, and one typed on the machine itself", () => {
    expect(fromOurPage(request({ "sec-fetch-site": "same-origin", origin: "http://localhost:2200" }))).toBe(true)
    // a command line sends neither note: it is not a page
    expect(fromOurPage(request({}))).toBe(true)
  })

  it("refuses a page on another site, however it is reached", () => {
    expect(fromOurPage(request({ "sec-fetch-site": "cross-site", origin: "https://elsewhere.example" }))).toBe(false)
    expect(fromOurPage(request({ "sec-fetch-site": "same-site", origin: "http://localhost:3000" }))).toBe(false)
    // an older browser sends only where the page is from
    expect(fromOurPage(request({ origin: "https://elsewhere.example" }))).toBe(false)
    expect(fromOurPage(request({ origin: "http://localhost:3000" }))).toBe(false)
    expect(fromOurPage(request({ origin: "null" }))).toBe(false)
  })

  it("refuses a page on a name made to point at this machine, though every note it sends agrees with itself", () => {
    const elsewhere = { host: "elsewhere.example:2200", "sec-fetch-site": "same-origin", origin: "http://elsewhere.example:2200" }
    expect(fromOurPage({ headers: elsewhere })).toBe(false)
    expect(fromOurPage({ headers: { host: "elsewhere.example:2200" } })).toBe(false)
    expect(fromOurPage({ headers: {} })).toBe(false)
    // this machine's own names are taken, with or without a port
    for (const host of ["localhost:2200", "LOCALHOST:2200", "127.0.0.1:2200", "[::1]:2200", "localhost"]) {
      expect(fromOurPage({ headers: { host, "sec-fetch-site": "same-origin", origin: `http://${host.toLowerCase()}` } }), host).toBe(true)
    }
  })
})

describe("the HDR video writer", () => {
  const hasEncoder = spawnSync("ffmpeg", ["-hide_banner", "-encoders"]).stdout?.toString().includes("libx265") ?? false
  const gray = () => new Uint8Array(32 * 32 * 4).fill(128)
  mkdirSync(".work", { recursive: true })

  it.skipIf(!hasEncoder)("writes a video file from frames as a canvas has them", async () => {
    const path = `.work/test-hdr-${process.pid}.mp4`
    const writer = hdrVideoWriter(path, { width: 32, height: 32, fps: 24 })
    for (let f = 0; f < 3; f++) await writer.frame(gray())
    await expect(writer.frame(new Uint8Array(5))).rejects.toThrow(/32 by 32 pixels/)
    await writer.finish()
    // an MP4 says what it is in its first bytes
    expect(readFileSync(path).subarray(4, 8).toString("latin1")).toBe("ftyp")
    rmSync(path, { force: true })
  }, 20_000)

  it.skipIf(!hasEncoder)("given up, lets go of ffmpeg at once, even while ffmpeg waits for its next frame", async () => {
    const path = `.work/test-hdr-given-up-${process.pid}.mp4`
    const writer = hdrVideoWriter(path, { width: 32, height: 32, fps: 24 })
    await writer.frame(gray())
    writer.cancel()
    // (ffmpeg left waiting would never end, and this would never settle)
    await expect(writer.finish()).rejects.toThrow(/given up/)
    await expect(writer.frame(gray())).rejects.toThrow(/given up/)
    rmSync(path, { force: true })
  }, 5_000)
})

describe("the HLG signal", () => {
  it("is the standard's own curve: black is 0, a twelfth of the light is half, all of it is 1", () => {
    expect(hlgSignal(0)).toBe(0)
    expect(hlgSignal(1 / 12)).toBeCloseTo(0.5, 6)
    expect(hlgSignal(1)).toBeCloseTo(1, 4)
    // and it never goes past 1, whatever it is given
    expect(hlgSignal(3)).toBe(1)
    expect(hlgSignal(-1)).toBe(0)
  })
})

describe("the extra light an HDR picture gives its light end", () => {
  it("leaves the dim and middle tones alone, and gives white the whole peak", () => {
    expect(hdrGain(0)).toBe(1)
    expect(hdrGain(0.3)).toBe(1)
    expect(hdrGain(0.5)).toBe(1)
    expect(hdrGain(1)).toBeCloseTo(HDR_PEAK / HDR_WHITE, 9)
    // it starts from nothing and grows all the way: lighter is never given less
    let before = 1
    for (let l = 0.5; l <= 1.0001; l += 0.01) {
      const g = hdrGain(l)
      expect(g).toBeGreaterThanOrEqual(before)
      before = g
    }
    expect(hdrGain(0.52)).toBeLessThan(1.01)
  })

  it("at a peak of 203 nits gives nothing: an ordinary picture", () => {
    for (const l of [0.2, 0.6, 0.9, 1]) expect(hdrGain(l, HDR_WHITE)).toBe(1)
    // a peak outside what the format holds is brought inside it
    expect(hdrGain(1, 50)).toBe(1)
    expect(hdrGain(1, 5000)).toBeCloseTo(HDR_PEAK / HDR_WHITE, 9)
  })
})

describe("a color for an HDR video", () => {
  it("puts an ordinary picture's white at three quarters of the signal, where the standard has it, and black at none", () => {
    for (const v of mapped([255, 255, 255], HDR_WHITE)) expect(v).toBeCloseTo(0.75, 3)
    expect(mapped([0, 0, 0])).toEqual([0, 0, 0])
  })

  it("takes white to the top of the signal at the full peak, and part of the way at a lower one", () => {
    for (const v of mapped([255, 255, 255])) expect(v).toBeCloseTo(1, 3)
    const some = mapped([255, 255, 255], 600)[0]
    expect(some).toBeGreaterThan(0.76)
    expect(some).toBeLessThan(0.99)
  })

  it("keeps a dim color the same whatever the peak, and a gray gray", () => {
    const dim: [number, number, number] = [70, 50, 40]
    expect(mapped(dim, HDR_PEAK)).toEqual(mapped(dim, HDR_WHITE))
    for (const peak of [HDR_WHITE, HDR_PEAK]) {
      const gray = mapped([180, 180, 180], peak)
      expect(gray[1]).toBeCloseTo(gray[0], 3)
      expect(gray[2]).toBeCloseTo(gray[0], 3)
    }
  })

  it("makes a light, warm lamp brighter and leaves it warm: most red, least blue", () => {
    const lamp: [number, number, number] = [255, 205, 120]
    const plain = mapped(lamp, HDR_WHITE), lit = mapped(lamp)
    for (let k = 0; k < 3; k++) expect(lit[k]).toBeGreaterThan(plain[k])
    expect(lit[0]).toBeGreaterThan(lit[1])
    expect(lit[1]).toBeGreaterThan(lit[2])
    // and nothing goes past the top of the signal
    for (const v of lit) expect(v).toBeLessThanOrEqual(1)
  })
})
