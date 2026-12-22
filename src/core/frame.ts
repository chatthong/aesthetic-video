/**
 * Dots to draw: every dot's place, size and color. The painter of a script uses it to draw one dot
 * of each color once, on a spare sheet, and copies those pixels after that.
 */
export interface Frame {
  count: number
  x: Float32Array
  y: Float32Array
  r: Float32Array
  /** index into `palette`; 0 is the ink */
  color: Uint8Array
  palette: (string | null)[]
  width: number
  height: number
}
