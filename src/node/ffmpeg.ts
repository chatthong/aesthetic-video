import { spawn } from "node:child_process"

/**
 * A path as ffmpeg must read it: always a plain file. Without the prefix a name starting with "-" would
 * be taken as an option, and one like "http:..." as a network address.
 */
export const ffmpegFile = (path: string) => `file:${path}`

/** A video's width and height in pixels, asked of ffprobe. */
export async function probeSize(path: string, ffprobe: string): Promise<{ width: number; height: number }> {
  const out = await new Promise<string>((resolve, reject) => {
    const p = spawn(ffprobe, ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "csv=p=0", ffmpegFile(path)])
    let s = ""
    p.stdout.on("data", (d) => (s += d))
    p.on("error", (e) => reject(new Error(`aesthetic-video: could not start ffprobe (${e.message})`)))
    p.on("close", (code) => (code === 0 ? resolve(s) : reject(new Error(`aesthetic-video: ffprobe could not read ${path}`))))
  })
  const [w, h] = out.trim().split(",").map(Number)
  if (!w || !h) throw new Error(`aesthetic-video: no video stream in ${path}`)
  return { width: w, height: h }
}
