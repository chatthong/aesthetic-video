/**
 * The app's icons, for the tests only. The real icon package is thousands of files, and reading them
 * all takes a test several seconds; a page loads only the few it uses. Here each icon the app uses
 * is an empty drawing of the same name. An icon the app starts to use must be added here, or the test
 * that draws it fails and says so.
 */
import type { ComponentProps } from "react"

const icon = (name: string) => (props: ComponentProps<"svg">) => <svg data-icon-name={name} {...props} />

export const CheckIcon = icon("Check")
export const ChevronDownIcon = icon("ChevronDown")
export const ChevronUpIcon = icon("ChevronUp")
export const CircleHelpIcon = icon("CircleHelp")
export const PauseIcon = icon("Pause")
export const PlayIcon = icon("Play")
export const RotateCcwIcon = icon("RotateCcw")
export const ShareIcon = icon("Share")
export const UploadIcon = icon("Upload")
export const XIcon = icon("X")
