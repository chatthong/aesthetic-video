import { useRef, useState, useSyncExternalStore, type ReactNode } from "react"
import { CircleHelpIcon, UploadIcon } from "lucide-react"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldGroup, FieldLabel, FieldTitle } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Slider } from "@/components/ui/slider"
import { Switch } from "@/components/ui/switch"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import type { Control, Panel, Place } from "@/panel"

/**
 * A tool's panel, drawn: each section an accordion item, each control the shadcn component for its
 * kind. The panel says what the controls are (panel.ts); this is the only place that says how they look.
 *
 * `place` chooses which of the tool's sections are drawn here: those of its panel, beside the
 * picture, or those of the Export dialog.
 */
export function ControlPanel({ panel, place = "panel", slots = {} }: { panel: Panel; place?: Place; slots?: Record<string, ReactNode> }) {
  // read every control again whenever the tool says something changed
  useSyncExternalStore(panel.subscribe, () => panel.version)
  const sections = panel.sections.filter((s) => s.place === place && s.controls.length > 0)
  return (
    <Accordion multiple defaultValue={sections.map((s) => s.title)}>
      {sections.map((section) => (
        <AccordionItem key={section.title} value={section.title}>
          {/* a section's title is set apart from the names of the controls under it: small capitals, quiet */}
          <AccordionTrigger className="text-xs font-semibold tracking-wider text-muted-foreground uppercase hover:text-foreground hover:no-underline">
            {section.title}
          </AccordionTrigger>
          <AccordionContent>
            <FieldGroup className="gap-4 px-px pt-1 pb-1">
              {section.controls.map((control) => (
                <ControlView key={control.id} control={control} panel={panel} slots={slots} />
              ))}
            </FieldGroup>
          </AccordionContent>
        </AccordionItem>
      ))}
    </Accordion>
  )
}

/** Words shown with a capital first letter. The words themselves are left as the tool wrote them. */
function Capital({ children }: { children: string }) {
  return <span className="inline-block first-letter:uppercase">{children}</span>
}

/**
 * A control's name, and beside it a "?" when there are a few words about the control: they show when
 * the "?" is pointed at or reached with the keyboard, and take no room on the panel. `value` is what
 * the control is set to, written at the far end of the line.
 *
 * A name is shown with a capital first letter, whatever the tool calls it.
 */
function Name({ id, label, help, value }: { id?: string; label: string; help?: string; value?: ReactNode }) {
  return (
    <div className="flex min-h-6 min-w-0 items-center gap-1">
      {/* a name that belongs to one box is that box's label; the name of a group of buttons is a title */}
      {id ? (
        <FieldLabel htmlFor={id}>
          <Capital>{label}</Capital>
        </FieldLabel>
      ) : (
        <FieldTitle>
          <Capital>{label}</Capital>
        </FieldTitle>
      )}
      {help && (
        <Tooltip>
          <TooltipTrigger render={<Button variant="ghost" size="icon-xs" aria-label={`About ${label}`} />}>
            <CircleHelpIcon />
          </TooltipTrigger>
          <TooltipContent>{help}</TooltipContent>
        </Tooltip>
      )}
      {value}
    </div>
  )
}

/**
 * A file to choose: a button, and the name of the file chosen. The browser's own file box is there
 * for the keyboard and for a screen reader, and is not shown.
 */
function FileControl({ control: c }: { control: Extract<Control, { kind: "file" }> }) {
  const input = useRef<HTMLInputElement>(null)
  // the tool knows what it holds, however it got it (a file dropped on the stage never came through
  // here); a tool that does not say is shown the last file chosen with this button
  const [picked, setPicked] = useState("")
  const chosen = c.chosen ? c.chosen() : picked
  return (
    <Field className="gap-1">
      {/* one line: the name, and the button at its far end; the file's name comes under it once there is one */}
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">
          <Name id={c.id} label={c.label} help={c.help} />
        </div>
        <Button variant="outline" size="sm" onClick={() => input.current?.click()}>
          <UploadIcon data-icon="inline-start" />
          Choose
        </Button>
      </div>
      {chosen && <p className="truncate font-mono text-xs text-muted-foreground">{chosen}</p>}
      <Input
        ref={input}
        id={c.id}
        type="file"
        accept={c.accept}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => {
          const f = e.currentTarget.files?.[0]
          // (the box is emptied, so the same file can be chosen again)
          e.currentTarget.value = ""
          if (!f) return
          setPicked(f.name)
          c.onFile(f)
        }}
      />
    </Field>
  )
}

function ControlView({ control: c, panel, slots }: { control: Control; panel: Panel; slots: Record<string, ReactNode> }) {
  switch (c.kind) {
    case "slider": {
      const value = c.get()
      return (
        <Field className="gap-1.5">
          <Name
            id={c.id}
            label={c.label}
            help={c.help}
            value={
              <output htmlFor={c.id} className="ml-auto font-mono text-xs text-muted-foreground tabular-nums">
                {c.fmt(value)}
              </output>
            }
          />
          <Slider
            id={c.id}
            aria-label={c.label}
            value={[value]}
            min={c.min}
            max={c.max}
            step={c.step}
            onValueChange={(v) => {
              c.set((v as number[])[0])
              panel.sync()
            }}
            onValueCommitted={() => c.done?.()}
          />
        </Field>
      )
    }
    case "select": {
      const items = c.options.map(([value, label]) => ({ value, label }))
      return (
        <Field className="gap-1.5">
          <Name id={c.id} label={c.label} help={c.help} />
          <Select
            items={items}
            value={c.get()}
            onValueChange={(v) => {
              c.set(v as string)
              panel.sync()
            }}
          >
            <SelectTrigger id={c.id} size="sm" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {items.map((item) => (
                  <SelectItem key={item.value} value={item.value}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
      )
    }
    case "check":
      return (
        <Field orientation="horizontal">
          <Name id={c.id} label={c.label} help={c.help} />
          <Switch
            id={c.id}
            size="sm"
            className="ml-auto"
            checked={c.get()}
            onCheckedChange={(v) => {
              c.set(v)
              panel.sync()
            }}
          />
        </Field>
      )
    case "buttons": {
      const items = c.items()
      const run = (item: (typeof items)[number]) => {
        // a button's work can take a while (a change of shape, a download): read the controls when it
        // starts and again when it is done
        void Promise.resolve(item[1]()).finally(panel.sync)
        panel.sync()
      }
      const pressed = items.filter((item) => item[2]?.()).map((item) => item[0])
      // every button says whether it is pressed: they are one choice among several
      const row =
        items.length > 1 && items.every((item) => item[2]) ? (
          <ToggleGroup
            variant="outline"
            size="sm"
            spacing={1}
            className="w-full flex-wrap"
            value={pressed}
            onValueChange={(next) => {
              const chosen = items.find((item) => next.includes(item[0]) && !pressed.includes(item[0]))
              if (chosen) run(chosen)
            }}
          >
            {items.map((item) => (
              // a few choices share the row evenly; many take their own width and wrap
              <ToggleGroupItem key={item[0]} value={item[0]} className={items.length <= 7 ? "flex-1" : undefined}>
                <Capital>{item[0]}</Capital>
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {items.map((item) => (
              <Button key={item[0]} variant="outline" size="sm" aria-pressed={item[2]?.()} onClick={() => run(item)}>
                {item[0]}
              </Button>
            ))}
          </div>
        )
      if (!c.label) return row
      return (
        <Field className="gap-1.5">
          <Name label={c.label} help={c.help} />
          {row}
        </Field>
      )
    }
    case "file":
      return <FileControl control={c} />
    case "text":
      return (
        <Field className="gap-1.5">
          <Name id={c.id} label={c.label} help={c.help} />
          {/* the value is taken when the box is left or Enter is pressed, not at every key */}
          <Input
            id={c.id}
            key={c.get()}
            defaultValue={c.get()}
            onBlur={(e) => e.currentTarget.value !== c.get() && (c.set(e.currentTarget.value), panel.sync())}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
        </Field>
      )
    case "hint": {
      const text = c.text()
      if (!text && !c.live) return null
      // words that come and go stay on the page while there are none (so they are said when they
      // come), and take no room meanwhile
      return (
        <FieldDescription aria-live={c.live ? "polite" : undefined} className={text ? undefined : "sr-only"}>
          {text}
        </FieldDescription>
      )
    }
    case "slot": {
      const content = slots[c.name] ?? null
      if (!c.label) return <>{content}</>
      return (
        <Field className="gap-1.5">
          <Name label={c.label} help={c.help} />
          {content}
        </Field>
      )
    }
  }
}
