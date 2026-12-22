import type { DotScript, ScriptLook } from "../core/script.js"
import { DOT_FILL, loadScript, playScript, TEXT_FILL, type ScriptPlayer } from "./script.js"

/**
 * The loader: `<aesthetic-video src="film.dots">`, a page element that loads a dot script and plays it.
 *
 *   <script src="aesthetic-video.js"></script>
 *   <aesthetic-video src="film.dots" autoplay loop></aesthetic-video>
 *
 * Attributes: `src`, `autoplay`, `loop`, `look` ("square", "round" or "text"), `fill` (0 to 1),
 * `speed`, `paper` (an OKLCH color), `contrast`, `shadows` and `highlights` (levels, -1 to 1). From
 * code: `play()`, `pause()`, `seek(seconds)`, `time`, `duration`, `paused`, `speed`, `loop`, `look`,
 * `fill`, `contrast`, `shadows`, `highlights`. Events: "ready", "timeupdate", "ended", "error".
 *
 * It loads its file only when it comes near the screen, and plays only while it is on screen.
 */
export interface DotPlayerElement extends HTMLElement {
  /** Load a script from an address, from a file's bytes, or one already read. */
  load(source: string | URL | ArrayBuffer | Uint8Array | DotScript): Promise<void>
  play(): void
  pause(): void
  seek(seconds: number): void
  /** Where the script is now, in seconds. Setting it is `seek`. */
  time: number
  readonly duration: number
  readonly paused: boolean
  speed: number
  loop: boolean
  /** How each dot is drawn. Without the attribute, it is the look the script was made for. */
  look: ScriptLook
  /**
   * From 0 to 1. For dots, how much of its cell each dot covers (0.7 unless set). For text, how solid
   * the cell behind each letter is (0.56 unless set).
   */
  fill: number
  /**
   * Levels, each from -1 to 1. Above 0, `contrast` pulls the tones apart about the middle (worked
   * out first), `shadows` deepens only the dark part, down toward black, and `highlights` lifts only
   * the light part, up toward white.
   */
  contrast: number
  shadows: number
  highlights: number
  /** The script now loaded, or null. */
  readonly script: DotScript | null
}

const ATTRIBUTES = ["src", "loop", "look", "fill", "speed", "paper", "contrast", "shadows", "highlights"]

const lookOf = (value: string | null): ScriptLook | undefined => (value === "square" || value === "round" || value === "text" ? value : undefined)

/** Register the element. Loading this file in a page does it, under the name "aesthetic-video". */
export function defineDotPlayer(name = "aesthetic-video"): void {
  if (typeof customElements === "undefined" || customElements.get(name)) return

  class DotPlayer extends HTMLElement implements DotPlayerElement {
    static observedAttributes = ATTRIBUTES
    #canvas: HTMLCanvasElement
    #style: HTMLStyleElement
    #player: ScriptPlayer | null = null
    #script: DotScript | null = null
    // counts loads, so a slow one that finishes after a newer one is dropped
    #loads = 0
    #near = false
    #watch: IntersectionObserver | null = null
    // play() or pause() called before a script is loaded: kept until one is
    #wanted: boolean | null = null
    #told = -1

    constructor() {
      super()
      const root = this.attachShadow({ mode: "open" })
      this.#style = document.createElement("style")
      this.#canvas = document.createElement("canvas")
      root.append(this.#style, this.#canvas)
      this.#shape(null)
    }

    /** The element takes the picture's own shape unless the page gives it a height. */
    #shape(script: DotScript | null) {
      const ratio = script ? `aspect-ratio:${script.width * script.cell[0]}/${script.height * script.cell[1]};` : ""
      this.#style.textContent = `:host{display:grid;place-items:center;${ratio}}:host([hidden]){display:none}canvas{display:block}`
    }

    connectedCallback() {
      if (!this.hasAttribute("role")) this.setAttribute("role", "img")
      if (this.#script) return this.#start(this.#script)
      // set up when near the screen, not on page load
      const begin = () => {
        this.#near = true
        const src = this.getAttribute("src")
        if (src) this.load(src).catch(() => {})
      }
      if (typeof IntersectionObserver !== "function") return begin()
      this.#watch = new IntersectionObserver(
        (entries) => {
          if (!entries.some((e) => e.isIntersecting)) return
          this.#watch?.disconnect()
          this.#watch = null
          begin()
        },
        { rootMargin: "200px" },
      )
      this.#watch.observe(this)
    }

    disconnectedCallback() {
      this.#watch?.disconnect()
      this.#watch = null
      this.#loads++
      this.#player?.destroy()
      this.#player = null
    }

    attributeChangedCallback(name: string, old: string | null, value: string | null) {
      if (old === value) return
      const p = this.#player
      if (name === "src") {
        if (value && this.#near && this.isConnected) this.load(value).catch(() => {})
      } else if (!p) return
      else if (name === "loop") p.loop = value !== null
      else if (name === "speed") p.speed = Number(value) || 1
      else if (name === "look") p.setLook(lookOf(value) ?? p.script.look)
      else if (name === "fill") p.setFill(value === null ? undefined : Number(value))
      else if (name === "paper") p.setPaper(value ?? "oklch(0 0 0)")
      else if (name === "contrast" || name === "shadows" || name === "highlights") p.setLevels(this.#levels())
    }

    #levels() {
      return {
        contrast: Number(this.getAttribute("contrast")) || 0,
        shadows: Number(this.getAttribute("shadows")) || 0,
        highlights: Number(this.getAttribute("highlights")) || 0,
      }
    }

    async load(source: string | URL | ArrayBuffer | Uint8Array | DotScript) {
      const id = ++this.#loads
      this.#near = true
      try {
        const script = source instanceof ArrayBuffer || source instanceof Uint8Array || typeof source === "string" || source instanceof URL ? await loadScript(source) : source
        if (id !== this.#loads) return
        this.#script = script
        if (this.isConnected) this.#start(script)
        this.dispatchEvent(new Event("ready"))
      } catch (error) {
        if (id !== this.#loads) return
        this.dispatchEvent(new CustomEvent("error", { detail: error }))
        throw error
      }
    }

    #start(script: DotScript) {
      this.#player?.destroy()
      this.#shape(script)
      this.#told = -1
      const fill = this.getAttribute("fill")
      this.#player = playScript(script, this.#canvas, {
        box: this,
        fit: "box",
        look: lookOf(this.getAttribute("look")),
        fill: fill === null ? undefined : Number(fill),
        paper: this.getAttribute("paper") ?? undefined,
        levels: this.#levels(),
        loop: this.hasAttribute("loop"),
        speed: Number(this.getAttribute("speed")) || 1,
        autoplay: this.#wanted ?? this.hasAttribute("autoplay"),
        onEnded: () => this.dispatchEvent(new Event("ended")),
        // told at most ten times a second: enough for a time slider, and nothing is made on the frames between
        onTime: (t) => {
          const tenth = Math.floor(t * 10)
          if (tenth === this.#told) return
          this.#told = tenth
          this.dispatchEvent(new Event("timeupdate"))
        },
      })
      this.#wanted = null
    }

    play() {
      if (this.#player) this.#player.play()
      else this.#wanted = true
    }
    pause() {
      if (this.#player) this.#player.pause()
      else this.#wanted = false
    }
    seek(seconds: number) {
      this.#player?.seek(seconds)
    }
    get time() {
      return this.#player?.time ?? 0
    }
    set time(seconds: number) {
      this.seek(seconds)
    }
    get duration() {
      return this.#player?.duration ?? 0
    }
    get paused() {
      return this.#player ? this.#player.paused : !(this.#wanted ?? this.hasAttribute("autoplay"))
    }
    get speed() {
      return this.#player?.speed ?? (Number(this.getAttribute("speed")) || 1)
    }
    set speed(v: number) {
      this.setAttribute("speed", String(v))
    }
    get loop() {
      return this.hasAttribute("loop")
    }
    set loop(v: boolean) {
      this.toggleAttribute("loop", !!v)
    }
    get look() {
      return lookOf(this.getAttribute("look")) ?? this.#script?.look ?? "square"
    }
    set look(v: ScriptLook) {
      this.setAttribute("look", v)
    }
    get fill() {
      const f = this.getAttribute("fill")
      return f === null ? (this.look === "text" ? TEXT_FILL : DOT_FILL) : Number(f)
    }
    set fill(v: number) {
      this.setAttribute("fill", String(v))
    }
    get contrast() {
      return Number(this.getAttribute("contrast")) || 0
    }
    set contrast(v: number) {
      this.setAttribute("contrast", String(v))
    }
    get shadows() {
      return Number(this.getAttribute("shadows")) || 0
    }
    set shadows(v: number) {
      this.setAttribute("shadows", String(v))
    }
    get highlights() {
      return Number(this.getAttribute("highlights")) || 0
    }
    set highlights(v: number) {
      this.setAttribute("highlights", String(v))
    }
    get script() {
      return this.#script
    }
  }

  customElements.define(name, DotPlayer)
}

defineDotPlayer()
