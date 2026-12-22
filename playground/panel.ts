/**
 * A tool's controls, said once as what they are, apart from how they are drawn. A tool (the 3D
 * shapes, the dot scripts) describes its panel with `h2`, `slider`, `select`, `check`, `buttons`,
 * `file`, `textInput` and `hint`; the app draws every panel with the same shadcn components
 * (components/control-panel.tsx).
 *
 * A control holds no value of its own: it reads the tool's with `get` and writes it with `set`. After
 * anything changes, `sync` asks the page to read every control again.
 */
export type ButtonItem = [text: string, run: () => void | Promise<void>, pressed?: () => boolean]

/** What every control may have: `help` is a few words about it, shown from a "?" beside its label. */
interface Common {
  id: string
  help?: string
}

export type Control = Common &
  (
    | { kind: "slider"; label: string; min: number; max: number; step: number; get: () => number; set: (v: number) => void; fmt: (v: number) => string; done?: () => void }
    | { kind: "select"; label: string; options: [string, string][]; get: () => string; set: (v: string) => void }
    | { kind: "check"; label: string; get: () => boolean; set: (v: boolean) => void }
    | { kind: "buttons"; label?: string; items: () => ButtonItem[] }
    /** `chosen`, when the tool gives it, is the name of the file it now holds, however the file came to it */
    | { kind: "file"; label: string; accept: string; onFile: (f: File) => void; chosen?: () => string }
    | { kind: "text"; label: string; get: () => string; set: (v: string) => void }
    /** words on the panel itself: what the tool is doing now, or something that must not be missed */
    | { kind: "hint"; text: () => string; live: boolean }
    /** a place in the panel for something the app draws itself, by name (the code to copy) */
    | { kind: "slot"; label?: string; name: string }
  )

/**
 * Where a section is shown: on the tool's panel, beside the picture, or in the app's Export dialog,
 * which holds what a tool hands over to take away (a file, a piece of code).
 */
export type Place = "panel" | "export"

export interface Section {
  title: string
  place: Place
  controls: Control[]
}

export class Panel {
  readonly sections: Section[] = []
  private listeners = new Set<() => void>()
  private count = 0
  /** goes up at every `sync`, so a page can tell that it must read the controls again */
  version = 0

  /** `name` begins the id of every control, so two panels on one page never share an id. */
  constructor(private readonly name: string) {}

  private add<C extends Control>(control: C): C {
    if (!this.sections.length) this.sections.push({ title: "", place: "panel", controls: [] })
    this.sections[this.sections.length - 1].controls.push(control)
    return control
  }
  private id() {
    return `${this.name}-${++this.count}`
  }

  /** Start a section: every control after it belongs to it. `place` is where the section is shown. */
  h2 = (title: string, place: Place = "panel") => {
    this.sections.push({ title, place, controls: [] })
  }
  slider = (
    label: string,
    min: number,
    max: number,
    step: number,
    get: () => number,
    set: (v: number) => void,
    /** how the value is written beside the slider; unless given, as a number with as many decimals as the step has */
    fmt?: (v: number) => string,
    /** called when the slider is let go, for work too slow to do at every step of a drag */
    done?: () => void,
  ) => {
    const decimals = (String(step).split(".")[1] ?? "").length
    return this.add({ kind: "slider", id: this.id(), label, min, max, step, get, set, fmt: fmt ?? ((v) => String(Number(v.toFixed(decimals)))), done })
  }
  select = <T extends string>(label: string, options: [T, string][], get: () => T, set: (v: T) => void) =>
    this.add({ kind: "select", id: this.id(), label, options, get, set: set as (v: string) => void })
  check = (label: string, get: () => boolean, set: (v: boolean) => void) => this.add({ kind: "check", id: this.id(), label, get, set })
  /** Buttons in a row. When every one says whether it is pressed, they are one choice among several. */
  buttons = (items: ButtonItem[] | (() => ButtonItem[]), label?: string) =>
    this.add({ kind: "buttons", id: this.id(), label, items: typeof items === "function" ? items : () => items })
  file = (label: string, accept: string, onFile: (f: File) => void, chosen?: () => string) => this.add({ kind: "file", id: this.id(), label, accept, onFile, chosen })
  textInput = (label: string, get: () => string, set: (v: string) => void) => this.add({ kind: "text", id: this.id(), label, get, set })
  /** A line of plain words. `live` is for words that change while the tool works (progress), so a screen reader says them. */
  hint = (text: string | (() => string), live = false) => this.add({ kind: "hint", id: this.id(), text: typeof text === "function" ? text : () => text, live })
  slot = (name: string, label?: string) => this.add({ kind: "slot", id: this.id(), label, name })
  /**
   * A few words about the control just added: what it does, and what changing it costs. They are not
   * on the panel; a "?" beside the control's label shows them.
   */
  help = (text: string) => {
    const controls = this.sections[this.sections.length - 1]?.controls
    if (controls?.length) controls[controls.length - 1].help = text
  }

  /** Something changed: have the page read every control again. */
  sync = () => {
    this.version++
    for (const f of this.listeners) f()
  }
  subscribe = (f: () => void) => {
    this.listeners.add(f)
    return () => {
      this.listeners.delete(f)
    }
  }
}
