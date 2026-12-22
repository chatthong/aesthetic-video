import "./tool.css"
// the <aesthetic-video> element, known to the page before the app puts one on it
import "../src/canvas/element.js"
import { createElement, memo, useEffect, useRef, useState, useSyncExternalStore, type DragEvent, type ReactNode } from "react"
import { ChevronDownIcon, ChevronUpIcon, PauseIcon, PlayIcon, RotateCcwIcon, ShareIcon, UploadIcon } from "lucide-react"
import { ControlPanel } from "@/components/control-panel"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Field, FieldLabel } from "@/components/ui/field"
import { Progress, ProgressLabel, ProgressValue } from "@/components/ui/progress"
import { ScrollArea } from "@/components/ui/scroll-area"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { linearSrgbToOklch, srgb8ToLinear, srgb8ToOklchString } from "../src/core/color.js"
import type { Panel } from "./panel.js"

/**
 * The app: a video goes in, and comes out as code that plays as pixels, dots or letters.
 *
 * The tool is its own script (scripts.ts) that finds its picture on the page and says what its
 * controls are. This file puts the picture on the page and draws the controls.
 *
 * The page is laid out as a workbench: the picture on a stage, what plays it docked under the stage,
 * and the controls in a panel at the side. How it looks is set in tool.css.
 */
type ScriptsTool = typeof import("./scripts.js")

export function App() {
  const [scripts, setScripts] = useState<ScriptsTool | null>(null)
  // The tool looks for its picture on the page, so it is started once the page has it.
  useEffect(() => {
    void import("./scripts.js").then(setScripts)
  }, [])
  return (
    // the app is exactly the window: its two halves scroll, the page never does
    <div className="flex h-svh flex-col overflow-hidden text-sm">
      <header className="flex h-12 shrink-0 items-center gap-5 border-b bg-card px-4">
        <div className="flex items-center gap-2">
          <Mark className="size-5 text-primary" />
          <h1 className="text-[0.95rem] font-semibold tracking-tight">aesthetic-video</h1>
        </div>
        <Export panel={scripts?.panel} slots={{ code: scripts && <PageCode tool={scripts} /> }} />
      </header>
      <main className="min-h-0 flex-1">
        <Workbench panel={scripts?.panel} dock={scripts && <FilmDock tool={scripts} />} onFile={scripts ? (f) => takeFile(scripts, f) : undefined}>
          {createElement("aesthetic-video", {
            id: "player",
            autoplay: "",
            // (the element has a `loop` of its own, so this is handed to it as a value, not as an attribute)
            loop: true,
            "aria-label": "A video played as pixels, dots or letters",
            // the player takes the picture's own shape and sits in the middle of the stage, as large as fits
            class: "max-h-full w-full",
          })}
          {scripts && <StageNotes tool={scripts} />}
          {scripts && <Reading tool={scripts} />}
        </Workbench>
      </main>
    </div>
  )
}

/** A file given to the tool: a finished script by its name, or else a video to convert. */
function takeFile(tool: ScriptsTool, f: File) {
  if (/\.dots$/i.test(f.name)) void tool.takeScript(f)
  else tool.takeVideo(f)
}

/**
 * The mark: a play button drawn in pixels, lighter toward its point. A video, as cells of color.
 */
function Mark({ className }: { className?: string }) {
  // each row of the five: how many cells wide the play button is there
  const rows = [2, 4, 5, 4, 2]
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
      {rows.flatMap((wide, j) =>
        Array.from({ length: wide }, (_, i) => <rect key={`${i}-${j}`} x={2.2 + i * 4} y={2.2 + j * 4} width={3.6} height={3.6} rx={0.6} opacity={1 - i * 0.16} />),
      )}
    </svg>
  )
}

/**
 * Export: what the tool hands over to take away, in a dialog opened from the top of the page: the
 * code and the script for a page, and an HDR video. The tool says what they are, as it does its panel.
 */
function Export({ panel, slots }: { panel?: Panel; slots: Record<string, ReactNode> }) {
  return (
    <Dialog>
      <DialogTrigger render={<Button size="sm" className="ml-auto" disabled={!panel} />}>
        <ShareIcon data-icon="inline-start" />
        Export
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Export</DialogTitle>
          <DialogDescription>Take the film away: the code and the script that play it on a page, or an HDR video of it.</DialogDescription>
        </DialogHeader>
        {panel && <ControlPanel panel={panel} place="export" slots={slots} />}
      </DialogContent>
    </Dialog>
  )
}

/**
 * A tool's place on the page. On the left the stage, where the picture stands on a faint field of
 * dots, and under it the dock: what plays the picture, and what it is made of. On the right the
 * panel, with the tool's controls.
 *
 * A file dropped anywhere on the stage is handed to `onFile`, when the tool takes files that way.
 */
function Workbench({ panel, dock, onFile, children }: { panel?: Panel; dock?: ReactNode; onFile?: (f: File) => void; children: ReactNode }) {
  const [over, setOver] = useState(false)
  const drop = onFile && {
    onDragOver: (e: DragEvent) => {
      e.preventDefault()
      setOver(true)
    },
    onDragLeave: (e: DragEvent) => {
      // (leaving for something inside the stage is not leaving the stage)
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false)
    },
    onDrop: (e: DragEvent) => {
      e.preventDefault()
      setOver(false)
      const f = e.dataTransfer.files[0]
      if (f) onFile(f)
    },
  }
  return (
    <div data-slot="workbench" className="grid h-full grid-cols-[minmax(0,1fr)_21rem]">
      <div className="flex min-h-0 min-w-0 flex-col">
        <section className="stage-dots relative flex min-h-0 flex-1 items-center justify-center overflow-hidden p-8" {...drop}>
          {children}
          {over && (
            <div className="pointer-events-none absolute inset-3 flex items-center justify-center rounded-2xl border-2 border-dashed border-primary bg-background/80 text-sm font-medium text-primary">
              Drop it to convert it
            </div>
          )}
        </section>
        {dock}
      </div>
      <aside className="min-h-0 border-l bg-card">
        <ScrollArea className="h-full">
          {/* `relative`: whatever in the panel is taken out of the flow (words kept for a screen reader,
              a slider's own hidden input) is placed within the panel, so it scrolls with it and never
              makes the page itself taller */}
          <div className="relative px-4 pb-10">{panel && <ControlPanel panel={panel} />}</div>
        </ScrollArea>
      </aside>
    </div>
  )
}

/** Read a tool again whenever it says something changed. */
const useTool = (panel: Panel) => useSyncExternalStore(panel.subscribe, () => panel.version)

/**
 * Reading the video's frames, shown in a dialog of its own: it opens whenever the frames must be read
 * (a new video; a new grid, frame rate or length; going to or from letters) and closes by itself
 * when they are. Stop gives the reading up.
 */
function Reading({ tool }: { tool: ScriptsTool }) {
  useTool(tool.panel)
  const now = tool.readingNow()
  // what was last read stays written while the dialog goes away
  const last = useRef({ done: 0, total: 0 })
  if (now) last.current = now
  const { done, total } = last.current
  return (
    <Dialog open={now !== null} onOpenChange={(open) => !open && tool.stopReading()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Reading the video</DialogTitle>
          <DialogDescription>Each frame is read here, in the browser. This closes by itself when the last one is read.</DialogDescription>
        </DialogHeader>
        <Progress value={total ? (100 * done) / total : null}>
          <ProgressLabel>{total ? `Frame ${done} of ${total}` : "Starting"}</ProgressLabel>
          <ProgressValue />
        </Progress>
        <DialogFooter>
          <Button variant="outline" onClick={tool.stopReading}>
            Stop
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * What stands on the stage when there is no film on it: how to begin (drop a video, or choose one, or
 * open a finished script), or what went wrong with the last file.
 */
function StageNotes({ tool }: { tool: ScriptsTool }) {
  useTool(tool.panel)
  const video = useRef<HTMLInputElement>(null), script = useRef<HTMLInputElement>(null)
  const problem = tool.problem()
  if (tool.player.script && !problem) return null
  // a file is taken once: the box is emptied, so the same file can be chosen again
  const take = (give: (f: File) => void) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.currentTarget.files?.[0]
    e.currentTarget.value = ""
    if (f) give(f)
  }
  return (
    <div className="absolute inset-8 flex flex-col items-center justify-center gap-4">
      {problem && (
        <Alert variant="destructive" className="max-w-md">
          <AlertTitle>That file could not be played</AlertTitle>
          <AlertDescription>{problem}</AlertDescription>
        </Alert>
      )}
      {!tool.player.script && (
        <Empty className="w-full flex-1 animate-in rounded-2xl border border-dashed fade-in duration-500">
          <EmptyHeader>
            <EmptyMedia>
              <Mark className="size-16 text-primary" />
            </EmptyMedia>
            <EmptyTitle>Drop a video here</EmptyTitle>
            <EmptyDescription>It is converted in your browser to a dot script, at the grid and the colors you set, and played. Nothing is sent anywhere.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent className="flex-row justify-center">
            <Button onClick={() => video.current?.click()}>
              <UploadIcon data-icon="inline-start" />
              Choose a video
            </Button>
            <Button variant="outline" onClick={() => script.current?.click()}>
              Open a .dots script
            </Button>
          </EmptyContent>
        </Empty>
      )}
      <input ref={video} type="file" accept="video/*" className="sr-only" tabIndex={-1} aria-label="Video to convert" onChange={take(tool.takeVideo)} />
      <input ref={script} type="file" accept=".dots" className="sr-only" tabIndex={-1} aria-label="Dot script to open" onChange={take((f) => void tool.takeScript(f))} />
    </div>
  )
}

/**
 * The dock under a film: its transport, every color it uses, and what the script holds. With no film
 * there is nothing to dock.
 */
function FilmDock({ tool }: { tool: ScriptsTool }) {
  useTool(tool.panel)
  const [showColors, setShowColors] = useState(true)
  if (!tool.player.script) return null
  const palette = tool.colors()
  const count = palette ? palette.length / 3 : 0
  return (
    <div data-slot="dock" className="shrink-0 border-t bg-card">
      <Transport tool={tool} />
      {showColors && palette && (
        <div className="border-t px-4 py-3">
          <Palette colors={palette} />
        </div>
      )}
      <div className="flex h-9 items-center gap-1.5 border-t px-4">
        {tool.facts().map((fact) => (
          <Badge key={fact} variant="secondary" className="font-mono tabular-nums">
            {fact}
          </Badge>
        ))}
        <Button variant="ghost" size="xs" className="ml-auto" aria-expanded={showColors} onClick={() => setShowColors(!showColors)}>
          Colors
          <Badge variant="outline" className="font-mono tabular-nums">
            {count}
          </Badge>
          {showColors ? <ChevronDownIcon data-icon="inline-end" /> : <ChevronUpIcon data-icon="inline-end" />}
        </Button>
      </div>
    </div>
  )
}

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3].map((speed) => ({ value: String(speed), label: `${speed}x` }))

/** Play, pause, start over, where the film is, how fast it goes and whether it starts over at the end. */
function Transport({ tool }: { tool: ScriptsTool }) {
  const { player, panel } = tool
  const act = (run: () => void) => () => {
    run()
    panel.sync()
  }
  return (
    <div className="flex h-12 items-center gap-3 px-4">
      <Button size="icon-sm" aria-label={player.paused ? "Play" : "Pause"} onClick={act(() => (player.paused ? player.play() : player.pause()))}>
        {player.paused ? <PlayIcon /> : <PauseIcon />}
      </Button>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label="Start over"
        onClick={act(() => {
          player.seek(0)
          player.play()
        })}
      >
        <RotateCcwIcon />
      </Button>
      <Slider
        aria-label="time"
        className="min-w-40 flex-1"
        value={[player.time]}
        min={0}
        max={player.duration || 1}
        step={0.01}
        onValueChange={(v) => {
          player.seek((v as number[])[0])
          panel.sync()
        }}
      />
      <output className="w-24 text-right font-mono text-xs text-muted-foreground tabular-nums">
        {player.time.toFixed(1)} / {player.duration.toFixed(1)} s
      </output>
      <Select
        items={SPEEDS}
        value={String(player.speed)}
        onValueChange={(v) => {
          player.speed = Number(v)
          panel.sync()
        }}
      >
        <SelectTrigger size="sm" aria-label="speed">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {SPEEDS.map((speed) => (
              <SelectItem key={speed.value} value={speed.value}>
                {speed.label}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      <Field orientation="horizontal" className="w-auto">
        <Switch
          id="loop"
          size="sm"
          checked={player.loop}
          onCheckedChange={(v) => {
            player.loop = v
            panel.sync()
          }}
        />
        <FieldLabel htmlFor="loop">Loop</FieldLabel>
      </Field>
    </div>
  )
}

/**
 * The script's colors, every one of them, as they play (with the levels on them), as one field of
 * color the width of the dock. The list runs from dark to light, and so do the rows, from the top
 * down. Within a row the colors are in order of hue, the grays first, so the field reads as bands of
 * color and not as noise: at one lightness a film has warm colors and cool ones side by side.
 *
 * However many colors there are, the rows are whole: 16 to a row up to 64 colors, 32 up to 256, 64
 * beyond.
 */
const Palette = memo(function Palette({ colors }: { colors: Uint8Array }) {
  const count = colors.length / 3
  const across = count <= 16 ? count : count <= 64 ? 16 : count <= 256 ? 32 : 64
  const swatches = Array.from({ length: count }, (_, i) => {
    const r = colors[3 * i], g = colors[3 * i + 1], b = colors[3 * i + 2]
    const { c, h } = linearSrgbToOklch(srgb8ToLinear(r), srgb8ToLinear(g), srgb8ToLinear(b))
    // a color with next to no strength has no hue to speak of: it goes with the grays
    return { color: srgb8ToOklchString(r, g, b), hue: c < 0.02 ? -1 : h, row: Math.floor(i / across), place: i }
  }).sort((p, q) => p.row - q.row || p.hue - q.hue || p.place - q.place)
  return (
    <section data-slot="palette" aria-label={`The script's ${count} colors, as they play: dark at the top, light at the bottom, each row in order of hue`}>
      <div className="grid w-full overflow-hidden rounded-md ring-1 ring-foreground/10" style={{ gridTemplateColumns: `repeat(${across}, minmax(0, 1fr))` }}>
        {swatches.map((swatch) => (
          // (sixteen rows of a long list are kept low, so the colors never crowd the picture off the stage)
          <span key={swatch.place} className={count > 256 ? "h-1.5" : "h-2.5"} title={swatch.color} style={{ backgroundColor: swatch.color }} />
        ))}
      </div>
    </section>
  )
})

/** The two lines that play this script on a page, with the settings chosen here. */
function PageCode({ tool }: { tool: ScriptsTool }) {
  useTool(tool.panel)
  const code = tool.pageCode()
  if (!code) return <p className="text-sm text-muted-foreground">The code to play the script on a page shows here once there is a script.</p>
  return <pre className="overflow-x-auto rounded-md bg-muted p-2.5 font-mono text-xs break-all whitespace-pre-wrap">{code}</pre>
}
