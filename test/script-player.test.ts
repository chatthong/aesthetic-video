// @vitest-environment happy-dom
import { beforeAll, describe, expect, it, vi } from "vitest"
import type { DotPlayerElement } from "../src/canvas/element.js"
import type { DotScript } from "../src/core/script.js"

/**
 * The dot script player and the loader element, run in a simulated page. The simulated page has no
 * real 2D drawing, so the canvas context counts the calls made to it: one `putImageData` is one
 * frame's changed rows handed to the canvas.
 */

/** how many times rows were handed to the canvas, and how many pixel rows the last time */
let puts = 0
let lastRows = 0

beforeAll(() => {
  const ctx = new Proxy(
    {},
    {
      get(_t, prop: string) {
        if (prop === "canvas") return { width: 300, height: 300 }
        if (prop === "measureText") return (s: string) => ({ width: s.length * 8 })
        if (prop === "getImageData") return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) })
        if (prop === "createImageData") return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h })
        if (prop === "putImageData") {
          return (_img: unknown, _x: number, _y: number, _sx: number, _sy: number, _w: number, rows: number) => {
            puts++
            lastRows = rows
          }
        }
        return () => {}
      },
      set() {
        return true
      },
    },
  )
  // @ts-expect-error simulated canvas
  HTMLCanvasElement.prototype.getContext = function () {
    return ctx
  }
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 300 })
  Object.defineProperty(HTMLElement.prototype, "clientHeight", { configurable: true, get: () => 300 })
  // @ts-expect-error simulated
  globalThis.IntersectionObserver = class {
    constructor(private cb: (e: { isIntersecting: boolean }[]) => void) {}
    observe() {
      this.cb([{ isIntersecting: true }])
    }
    disconnect() {}
  }
  // @ts-expect-error simulated
  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() {}
  }
  globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => setTimeout(() => cb(performance.now()), 16) as unknown as number)
  globalThis.cancelAnimationFrame = ((id: number) => clearTimeout(id)) as typeof cancelAnimationFrame
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
})

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

const W = 10, H = 6, P = W * H

/** A film of `count` frames at 30 a second: in each frame exactly three dots change color. */
async function film(count: number, look: "square" | "round" | "text" = "square"): Promise<DotScript> {
  const { scriptPacker } = await import("../src/core/index.js")
  const packer = scriptPacker({ width: W, height: H, fps: 30, palette: Uint8Array.from([0, 0, 0, 255, 255, 255, 200, 60, 40]), look })
  const dots = new Uint8Array(P)
  for (let f = 0; f < count; f++) {
    if (f > 0) for (let k = 0; k < 3; k++) dots[(f * 3 + k) % P] = dots[(f * 3 + k) % P] === 1 ? 2 : 1
    packer.add(dots)
  }
  return packer.finish()
}

function stage() {
  const box = document.createElement("div")
  const canvas = document.createElement("canvas")
  box.append(canvas)
  document.body.append(box)
  return canvas
}

describe("a dot script on a canvas", () => {
  it("shows its first frame and holds it until told to play", async () => {
    const { playScript } = await import("../src/canvas/index.js")
    const canvas = stage()
    puts = 0
    const p = playScript(await film(30), canvas, { reducedMotion: false })
    await wait(60)
    // the whole picture drawn once, and then nothing: no frames at rest
    expect(puts).toBe(1)
    expect(lastRows).toBe(180)
    expect(p.paused).toBe(true)
    expect(p.running).toBe(false)
    expect(p.time).toBe(0)
    await wait(80)
    expect(puts).toBe(1)
    // each dot is a whole number of screen pixels, as many as fit the box
    expect(canvas.width).toBe(300)
    expect(canvas.height).toBe(180)
    expect(canvas.style.width).toBe("300px")
    p.destroy()
  })

  it("a film of letters is as wide as a film of dots: a letter's cell is any whole number of pixels across", async () => {
    const { playScript, cellPixels } = await import("../src/canvas/index.js")
    // at a pixel ratio of 1.1 the box is 330 screen pixels: 33 to a cell, an odd number
    for (const pixelRatio of [1, 1.1]) {
      const dots = stage(), letters = stage()
      const a = playScript(await film(2), dots, { reducedMotion: false, pixelRatio })
      const b = playScript(await film(2, "text"), letters, { reducedMotion: false, pixelRatio })
      await wait(40)
      const w = Math.floor((300 * pixelRatio) / W)
      expect(dots.width).toBe(W * w)
      expect(letters.width).toBe(W * w)
      // a letter's cell is half as tall again, to the whole pixel below
      expect(letters.height).toBe(H * Math.floor(w * 1.5))
      expect(cellPixels(b.script, w)).toEqual([w, Math.floor(w * 1.5)])
      a.destroy()
      b.destroy()
    }
  })

  it("plays in time, draws only the dots that changed, and stops at its end", async () => {
    const { playScript } = await import("../src/canvas/index.js")
    const canvas = stage()
    let ended = 0
    const times: number[] = []
    const p = playScript(await film(9), canvas, { reducedMotion: false, autoplay: true, onEnded: () => ended++, onTime: (t) => times.push(t) })
    expect(p.duration).toBeCloseTo(0.3, 10)
    await wait(40)
    puts = 0
    expect(p.running).toBe(true)
    await wait(500)
    expect(ended).toBe(1)
    expect(p.paused).toBe(true)
    expect(p.running).toBe(false)
    expect(p.time).toBe(p.duration)
    // at most once for each new frame, and only the rows where the three dots changed, never the
    // whole picture again (a dot is 30 screen pixels here, and three dots in a row span two rows at most)
    expect(puts).toBeGreaterThan(0)
    expect(puts).toBeLessThanOrEqual(8)
    expect(lastRows).toBeLessThanOrEqual(60)
    expect(times.every((t, i) => i === 0 || t >= times[i - 1])).toBe(true)
    // at rest again: nothing more is drawn
    const drawn = puts
    await wait(80)
    expect(puts).toBe(drawn)
    // play at the end starts over
    p.play()
    expect(p.time).toBe(0)
    expect(p.paused).toBe(false)
    p.destroy()
  })

  it("loops, pauses where it is, seeks, and plays faster", async () => {
    const { playScript } = await import("../src/canvas/index.js")
    let ended = 0
    const p = playScript(await film(6), stage(), { reducedMotion: false, autoplay: true, loop: true, onEnded: () => ended++ })
    await wait(500)
    expect(ended).toBe(0)
    expect(p.running).toBe(true)
    expect(p.time).toBeLessThan(p.duration)
    p.pause()
    const held = p.time
    await wait(80)
    expect(p.time).toBe(held)
    expect(p.running).toBe(false)
    // a seek while paused draws that frame at once
    puts = 0
    p.seek(0)
    expect(p.time).toBe(0)
    p.seek(0.1)
    expect(p.time).toBeCloseTo(0.1, 10)
    expect(puts).toBeGreaterThan(0)
    p.seek(99)
    expect(p.time).toBe(p.duration)
    p.seek(-5)
    expect(p.time).toBe(0)
    p.destroy()

    const slow = playScript(await film(300), stage(), { reducedMotion: false, autoplay: true })
    const fast = playScript(await film(300), stage(), { reducedMotion: false, autoplay: true, speed: 3 })
    await wait(300)
    expect(fast.time).toBeGreaterThan(slow.time * 2)
    fast.speed = 0
    expect(fast.speed).toBe(3)
    slow.destroy()
    fast.destroy()
  })

  it("holds one still frame under reduced motion", async () => {
    const { playScript } = await import("../src/canvas/index.js")
    puts = 0
    const p = playScript(await film(30), stage(), { reducedMotion: true, autoplay: true })
    await wait(120)
    expect(p.time).toBe(0)
    expect(p.running).toBe(false)
    expect(puts).toBe(1)
    p.destroy()
  })

  it("changes its look without changing its place in the film", async () => {
    const { playScript } = await import("../src/canvas/index.js")
    const canvas = stage()
    const p = playScript(await film(30), canvas, { reducedMotion: false })
    await wait(40)
    p.seek(0.5)
    for (const look of ["round", "text", "square"] as const) {
      puts = 0
      p.setLook(look)
      // a new look draws the whole picture again, once
      expect(puts).toBe(1)
      expect(lastRows).toBe(180)
      expect(p.time).toBe(0.5)
    }
    puts = 0
    p.setFill(0.4)
    p.setPaper("oklch(0.2 0 0)")
    expect(puts).toBe(2)
    // levels change every color, so the whole picture is drawn again, once, at the same place in the film
    puts = 0
    p.setLevels({ shadows: 0.5, highlights: 0.5 })
    expect(puts).toBe(1)
    expect(lastRows).toBe(180)
    expect(p.time).toBe(0.5)
    p.destroy()

    // a script made for text has cells two wide and three tall, and opens as text
    const text = playScript(await film(3, "text"), canvas, { reducedMotion: false })
    await wait(40)
    expect(canvas.width).toBe(10 * 2 * 15)
    expect(canvas.height).toBe(6 * 3 * 15)
    text.destroy()
  })
})

describe("the loader element", () => {
  it("plays a script, takes its settings as attributes, and tells the page what happens", async () => {
    await import("../src/canvas/element.js")
    expect(customElements.get("aesthetic-video")).toBeTruthy()
    const el = document.createElement("aesthetic-video") as DotPlayerElement
    el.setAttribute("look", "round")
    document.body.append(el)
    expect(el.getAttribute("role")).toBe("img")
    expect(el.paused).toBe(true)
    expect(el.duration).toBe(0)
    const heard: string[] = []
    for (const name of ["ready", "timeupdate", "ended"]) el.addEventListener(name, () => heard.push(name))
    // play asked for before a script is there is kept
    el.play()
    expect(el.paused).toBe(false)
    const script = await film(9)
    await el.load(script)
    expect(heard).toEqual(["ready"])
    expect(el.script).toBe(script)
    expect(el.look).toBe("round")
    expect(el.duration).toBeCloseTo(0.3, 10)
    expect(el.shadowRoot?.querySelector("style")?.textContent).toContain("aspect-ratio:10/6")
    await wait(500)
    expect(heard).toContain("timeupdate")
    expect(heard[heard.length - 1]).toBe("ended")
    expect(el.paused).toBe(true)
    // settings as attributes and as properties
    el.loop = true
    expect(el.hasAttribute("loop")).toBe(true)
    el.speed = 2
    expect(el.speed).toBe(2)
    el.look = "text"
    expect(el.getAttribute("look")).toBe("text")
    el.removeAttribute("look")
    expect(el.look).toBe("square")
    el.fill = 0.5
    expect(el.fill).toBe(0.5)
    expect(el.shadows).toBe(0)
    expect(el.contrast).toBe(0)
    el.contrast = 0.3
    expect(el.getAttribute("contrast")).toBe("0.3")
    el.shadows = 0.4
    el.highlights = -0.2
    expect(el.getAttribute("shadows")).toBe("0.4")
    expect(el.highlights).toBe(-0.2)
    el.time = 0.1
    expect(el.time).toBeCloseTo(0.1, 10)
    el.play()
    await wait(60)
    expect(el.paused).toBe(false)
    el.pause()
    expect(el.paused).toBe(true)
    // taken out of the page it stops; put back it shows the script again
    el.remove()
    expect(el.duration).toBe(0)
    document.body.append(el)
    expect(el.duration).toBeCloseTo(0.3, 10)
    el.remove()
  })

  it("loads its file when it comes near the screen, and says when a file is not a script", async () => {
    await import("../src/canvas/element.js")
    const { encodeScriptFile } = await import("../src/node/script.js")
    const file = encodeScriptFile(await film(5))
    const asked: string[] = []
    vi.stubGlobal("fetch", async (url: string) => {
      asked.push(String(url))
      const bytes = String(url).endsWith("good.dots") ? file : new TextEncoder().encode("this is not a dot script at all")
      return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) }
    })
    const good = document.createElement("aesthetic-video") as DotPlayerElement
    good.setAttribute("src", "/good.dots")
    // nothing is asked for until the element is in the page (and near the screen)
    expect(asked).toEqual([])
    const ready = new Promise((r) => good.addEventListener("ready", r))
    document.body.append(good)
    await ready
    expect(asked).toEqual(["/good.dots"])
    expect(good.script?.count).toBe(5)

    const bad = document.createElement("aesthetic-video") as DotPlayerElement
    bad.setAttribute("src", "/bad.dots")
    const failed = new Promise<Event>((r) => bad.addEventListener("error", r))
    document.body.append(bad)
    const reason = ((await failed) as CustomEvent).detail
    expect(String(reason)).toMatch(/not a dot script/)
    expect(bad.script).toBe(null)
    good.remove()
    bad.remove()
    vi.unstubAllGlobals()
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  })
})

describe("the app", () => {
  it("builds its controls and plays a script given to it, with its numbers, its colors and its code, without an error", async () => {
    document.body.innerHTML = `<div id="root"></div>`
    const errors: unknown[] = []
    window.addEventListener("error", (e) => errors.push(e))
    // no server here: the page asks whether the HDR maker is there, and is told it is not
    vi.stubGlobal("fetch", () => Promise.reject(new Error("no server in this test")))
    await import("../playground/main.js")
    const tool = await import("../playground/scripts.js")
    for (let i = 0; i < 100 && !document.querySelector("[data-slot=workbench] [data-slot=slider]"); i++) await wait(20)
    await wait(60)
    // one page, one tool: its name and its Export at the top
    expect(document.querySelector("header h1")?.textContent).toBe("aesthetic-video")
    const player = document.getElementById("player") as DotPlayerElement
    expect(player.localName).toBe("aesthetic-video")
    const view = player.closest("[data-slot=workbench]")!
    const panel = view.querySelector("aside")!
    const texts = (within: Element, what: string) => [...within.querySelectorAll(what)].map((e) => e.textContent)
    // The panel's sections, in the order the tool is used: what goes in; what is made of it (a change
    // there converts again; sparkle is a tool of its own among them); how it plays. What comes out is
    // not on the panel: it is behind Export, at the top of the page.
    expect(texts(panel, "[data-slot=accordion-trigger]")).toEqual(["Source", "Grid and colors", "Sparkle", "Look", "Levels"])
    // the video comes first: it is the tool's input, and a finished script is the other way in
    expect(texts(panel, "[data-slot=field-label]")).toEqual([
      "Video to convert", "Or open a dot script (.dots)", "dots across", "colors", "frame rate", "seconds", "hold", "sparkle",
      "look", "fill", "contrast", "shadows", "highlights",
    ])
    expect([...panel.querySelectorAll("input[type=file]")].map((i) => (i as HTMLInputElement).accept)).toEqual(["video/*", ".dots"])
    // Each file has a button of its own to choose it by. There is no button to convert: a change of
    // setting converts by itself.
    expect(texts(panel, "button").filter((t) => t && !texts(panel, "[data-slot=accordion-trigger]").includes(t))).toEqual([
      "Choose", "Choose", "16", "32", "64", "128", "256", "512", "1024", "square", "round", "text", "Reset levels",
    ])
    // a few words about a control are behind a "?" beside its name, not written out on the panel
    for (const name of ["Video to convert", "dots across", "colors", "hold", "sparkle", "look", "fill", "contrast", "shadows", "highlights"]) {
      expect(panel.querySelector(`button[aria-label="About ${name}"]`), name).toBeTruthy()
    }
    expect(texts(panel, "[data-slot=field-description]").filter(Boolean)).toEqual([])
    // nothing is being read and nothing is being exported, so there is no dialog
    expect(document.querySelector("[data-slot=dialog-content]")).toBeNull()
    expect(tool.readingNow()).toBeNull()
    // a button of this tool, of the top of the page, or of a dialog (the other tool has buttons of the same name)
    const press = (name: string) =>
      [...view.querySelectorAll("button"), ...document.querySelectorAll<HTMLButtonElement>("header button, [data-slot=dialog-content] button")].find(
        (b) => b.textContent === name || b.getAttribute("aria-label") === name,
      )!
    const click = async (name: string) => {
      press(name).click()
      await wait(20)
    }
    expect(press("256").getAttribute("aria-pressed")).toBe("true")
    await click("64")
    expect(press("64").getAttribute("aria-pressed")).toBe("true")
    expect(press("256").getAttribute("aria-pressed")).toBe("false")
    // With nothing to play the player takes no room, and the stage says how to start: drop a video
    // on it, or choose one, or open a finished script. There is no dock under an empty stage.
    expect(player.hidden).toBe(true)
    const start = view.querySelector("[data-slot=empty]")!
    expect(start.textContent).toContain("Drop a video here")
    expect(texts(start, "button")).toEqual(["Choose a video", "Open a .dots script"])
    expect([...view.querySelectorAll("section input[type=file]")].map((i) => (i as HTMLInputElement).accept)).toEqual(["video/*", ".dots"])
    expect(view.querySelector("[data-slot=dock]")).toBeNull()
    expect(view.querySelector("[data-slot=palette]")).toBeNull()

    // Export, at the top of the page, opens a dialog with what this tool hands over to take away
    await click("Export")
    const exported = document.querySelector("[data-slot=dialog-content]")!
    expect(exported.querySelector("[data-slot=dialog-title]")?.textContent).toBe("Export")
    expect(texts(exported, "[data-slot=accordion-trigger]")).toEqual(["Use it on a page", "HDR video"])
    expect(texts(exported, "[data-slot=field-label]")).toEqual(["code for a page", "peak"])
    expect(texts(exported, "button").filter((t) => t && !texts(exported, "[data-slot=accordion-trigger]").includes(t) && t !== "Close")).toEqual([
      "Copy the code", "Download the script", "Download HDR video",
    ])
    for (const name of ["code for a page", "peak"]) expect(exported.querySelector(`button[aria-label="About ${name}"]`), name).toBeTruthy()
    // there is no code yet; and the HDR video is made by the machine that serves the page: with none,
    // the dialog says so, in words that are not behind a "?"
    expect(exported.querySelector("pre")).toBeNull()
    await wait(20)
    expect(texts(exported, "[data-slot=field-description]").filter(Boolean)).toEqual([
      "The HDR video is made by ffmpeg on the machine that serves this page. This page is served as plain files: run the playground with pnpm dev to use it.",
    ])

    player.hidden = false
    await player.load(await film(30, "text"))
    await wait(40)
    // under the film, the dock: what the script holds, each as a few words; the stage's start is gone
    expect(texts(view, "[data-slot=dock] [data-slot=badge]")).toEqual(["10 by 6 letters", "30 frames a second", "1.0 s", "3 colors", "3"])
    expect(view.querySelector("[data-slot=empty]")).toBeNull()
    // every color of the script, in one row here: the grays first (black, white), then by hue (the red)
    const swatches = [...view.querySelectorAll("[data-slot=palette] span[title]")] as HTMLElement[]
    expect(swatches.map((s) => s.title)).toEqual(["oklch(0.00000 0.00000 0.000)", "oklch(1.00000 0.00000 89.876)", "oklch(0.55987 0.18004 31.209)"])
    expect(press("text").getAttribute("aria-pressed")).toBe("true")
    await click("round")
    expect(player.look).toBe("round")
    expect(press("round").getAttribute("aria-pressed")).toBe("true")
    // the transport, under the picture: one button that plays or pauses, and one that starts over
    await click("Pause")
    expect(player.paused).toBe(true)
    expect(press("Play")).toBeTruthy()
    await click("Start over")
    expect(player.paused).toBe(false)
    expect(press("Pause")).toBeTruthy()
    // the code to put it on a page follows the settings chosen: only what differs from the script's own
    // (it is in the Export dialog, which is still open)
    const code = () => exported.querySelector("pre")!.textContent
    expect(code()).toBe('<script src="aesthetic-video.js"></script>\n<aesthetic-video src="film.dots" autoplay loop look="round"></aesthetic-video>')
    // move a slider as the panel does: write the control's value and have the page read it again
    const slide = async (label: string, value: number) => {
      const control = tool.panel.sections.flatMap((s) => s.controls).find((c) => c.kind === "slider" && c.label === label)
      if (control?.kind !== "slider") throw new Error(`no slider named ${label}`)
      control.set(value)
      tool.panel.sync()
      await wait(20)
    }
    const shows = (label: string) => [...document.querySelectorAll("[data-slot=field]")].find((f) => f.querySelector("[data-slot=field-label]")?.textContent === label)!.querySelector("output")!.textContent
    await slide("contrast", 0.4)
    await slide("shadows", 0.5)
    await slide("highlights", 0.25)
    await slide("fill", 0.9)
    expect(player.contrast).toBe(0.4)
    expect(player.shadows).toBe(0.5)
    expect(player.highlights).toBe(0.25)
    expect(shows("contrast")).toBe("0.40")
    expect(shows("fill")).toBe("0.90")
    expect(code()).toContain('look="round" fill="0.9" contrast="0.4" shadows="0.5" highlights="0.25"')
    // the colors shown are the colors as they play: with the levels on them, black is still black
    const leveled = ([...view.querySelectorAll("[data-slot=palette] span[title]")] as HTMLElement[]).map((s) => s.title)
    expect(leveled[0]).toBe("oklch(0.00000 0.00000 0.000)")
    expect(leveled[2]).not.toBe("oklch(0.55987 0.18004 31.209)")
    await click("Reset levels")
    expect(player.contrast).toBe(0)
    expect(player.shadows).toBe(0)
    expect(player.highlights).toBe(0)
    expect(code()).not.toContain("shadows")
    expect(code()).not.toContain("contrast")
    // The code is pasted into someone's page, and a file's name can hold any character: a quote in a
    // name cannot end its attribute and begin another.
    expect(tool.quoted("film.dots")).toBe('"film.dots"')
    expect(tool.quoted('a" onload="steal()')).toBe('"a&quot; onload=&quot;steal()"')
    expect(tool.quoted("<b>&")).toBe('"&lt;b&gt;&amp;"')
    // fill means one thing for dots and another for text, so each keeps its own: the 0.9 set for
    // round dots is put away on going to text, and comes back on going to dots
    expect(player.fill).toBe(0.9)
    await click("text")
    expect(player.look).toBe("text")
    expect(player.hasAttribute("fill")).toBe(false)
    expect(player.fill).toBe(0.56)
    await slide("fill", 0.3)
    await click("square")
    expect(player.fill).toBe(0.9)
    await click("text")
    expect(player.fill).toBe(0.3)
    // the HDR video's peak: all the way down is an ordinary picture's white, with no extra light
    await slide("peak", 200)
    expect(shows("peak")).toBe("203 nits: no extra light")
    await slide("peak", 600)
    expect(shows("peak")).toBe("600 nits")
    await wait(60)
    expect(errors).toEqual([])
    player.remove()
  }, 30_000)

  it("sizes the HDR video in whole pixels a cell: 1920 at most, or more when a fine grid needs three pixels a cell", async () => {
    const { hdrSize } = await import("../playground/scripts.js")
    const grid = (width: number, height: number, cell: [number, number] = [1, 1]) => ({ width, height, cell }) as unknown as DotScript
    // the usual grids fit in 1920 with room to spare
    expect(hdrSize(grid(400, 203))).toEqual({ cell: 4, width: 1600, height: 812 })
    expect(hdrSize(grid(512, 260))).toEqual({ cell: 3, width: 1536, height: 780 })
    // a fine grid would have one pixel a cell there: it gets three, and a larger video
    expect(hdrSize(grid(1024, 520))).toEqual({ cell: 3, width: 3072, height: 1560 })
    expect(hdrSize(grid(700, 356))).toEqual({ cell: 3, width: 2100, height: 1068 })
    // never past 3840 either way, and a tall picture is held by its height
    expect(hdrSize(grid(1700, 900))).toEqual({ cell: 2, width: 3400, height: 1800 })
    expect(hdrSize(grid(200, 400))).toEqual({ cell: 4, width: 800, height: 1600 })
    // letters: a cell half as tall again as it is wide
    expect(hdrSize(grid(160, 58, [2, 3]))).toEqual({ cell: 12, width: 1920, height: 1044 })
  })
})
