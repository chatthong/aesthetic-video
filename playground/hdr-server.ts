import { randomUUID } from "node:crypto"
import { createReadStream } from "node:fs"
import { rm, stat } from "node:fs/promises"
import type { IncomingMessage, ServerResponse } from "node:http"
import { tmpdir } from "node:os"
import { join } from "node:path"
import type { Plugin } from "vite"
import { hdrVideoWriter, type HdrVideoWriter } from "../src/node/hdr.js"

/**
 * The playground's HDR video maker. A browser cannot write an HDR video file by itself, so the page
 * draws each frame and hands it to this, which runs on the machine the playground is served from
 * (`pnpm dev`, or `vite preview`) and packs the frames with ffmpeg. Nothing leaves the machine.
 *
 * Only the playground's own page may use it (`fromOurPage`), and only a couple of videos at a time.
 *
 *   GET  /api/hdr              is the maker here? (the page asks before it offers the button)
 *   POST /api/hdr/start        { width, height, fps, peak }: begin a video, answers { id }
 *   POST /api/hdr/frame?id=    one frame, four bytes a pixel as a canvas has them
 *   POST /api/hdr/finish?id=   end it: answers the finished file
 *   POST /api/hdr/cancel?id=   give it up
 */
interface Job {
  writer: HdrVideoWriter
  path: string
  frameBytes: number
  /** given up if the page goes quiet: a closed tab must not leave ffmpeg running */
  idle: ReturnType<typeof setTimeout>
}

/** The largest frame taken, each way, and the longest a video may wait for its next frame. */
const MOST = 4096
const QUIET = 60_000
/** How many videos may be under way at once. Each one is an ffmpeg at work. */
const AT_ONCE = 2
/** The names this machine answers to from itself. The maker is for the person at this machine only. */
const THIS_MACHINE = new Set(["localhost", "127.0.0.1", "[::1]"])

/**
 * Is this request from the playground's own page? Any page open in the same browser can send a
 * request to this machine, and one that starts ffmpeg must not be had for the asking. A browser says
 * where a request comes from, and a page cannot change what it says: the server must be reached as
 * this machine itself (localhost), and the request must come from the same site, at that same
 * address. (A request with neither of those last two notes is not from a page at all: a command
 * typed on this machine.) So the maker is not for a playground opened from another device.
 */
export function fromOurPage(req: Pick<IncomingMessage, "headers">): boolean {
  // The server must be reached as this machine itself. A page on a name made to point here would
  // otherwise pass: its requests are to "its own site", and every note below would agree with it.
  const host = (req.headers.host ?? "").toLowerCase().replace(/:\d+$/, "")
  if (!THIS_MACHINE.has(host)) return false
  const site = req.headers["sec-fetch-site"]
  if (site !== undefined && site !== "same-origin") return false
  const origin = req.headers.origin
  if (origin === undefined) return true
  try {
    return new URL(origin).host === (req.headers.host ?? "").toLowerCase()
  } catch {
    return false
  }
}

export function hdrServer(): Plugin {
  const jobs = new Map<string, Job>()

  const drop = async (id: string) => {
    const job = jobs.get(id)
    if (!job) return
    jobs.delete(id)
    clearTimeout(job.idle)
    job.writer.cancel()
    await rm(job.path, { force: true })
  }
  const touch = (id: string, job: Job) => {
    clearTimeout(job.idle)
    job.idle = setTimeout(() => void drop(id), QUIET)
  }
  const body = (req: IncomingMessage, most: number) =>
    new Promise<Uint8Array>((resolve, reject) => {
      const all = new Uint8Array(most)
      let have = 0
      req.on("data", (chunk: Buffer) => {
        if (have + chunk.length > most) {
          reject(new Error("too many bytes"))
          req.destroy()
          return
        }
        all.set(chunk, have)
        have += chunk.length
      })
      req.on("end", () => resolve(all.subarray(0, have)))
      req.on("error", reject)
    })
  const say = (res: ServerResponse, status: number, value: unknown) => {
    res.statusCode = status
    res.setHeader("content-type", "application/json")
    res.end(JSON.stringify(value))
  }

  const handle = async (req: IncomingMessage, res: ServerResponse) => {
    const url = new URL(req.url ?? "/", "http://localhost")
    const step = url.pathname.replace(/^\/+|\/+$/g, "")
    const id = url.searchParams.get("id") ?? ""
    try {
      if (req.method === "GET" && step === "") return say(res, 200, { ok: true })
      if (req.method !== "POST") return say(res, 405, { error: "This takes a POST." })
      if (!fromOurPage(req)) return say(res, 403, { error: "Only the playground's own page may make a video." })
      // A kind of body a page on another site cannot send here without asking first, which this
      // server never allows: a second lock on the same door.
      const kind = String(req.headers["content-type"] ?? "").split(";")[0].trim()
      if (step === "start") {
        if (kind !== "application/json") return say(res, 415, { error: "The start of a video is sent as JSON." })
        if (jobs.size >= AT_ONCE) return say(res, 429, { error: "Too many videos are being made at once. Let one finish, or stop it." })
        const asked = JSON.parse(new TextDecoder().decode(await body(req, 4096))) as Record<string, unknown>
        const width = Number(asked.width), height = Number(asked.height), fps = Number(asked.fps), peak = Number(asked.peak)
        const whole = (n: number, most: number) => Number.isInteger(n) && n >= 2 && n <= most
        if (!whole(width, MOST) || !whole(height, MOST) || !(fps > 0 && fps <= 120) || !(peak >= 0)) return say(res, 400, { error: "The size, the frame rate or the peak is not one a video can have." })
        const made = randomUUID()
        // the file's place is chosen here and never by the page
        const path = join(tmpdir(), `aesthetic-video-hdr-${made}.mp4`)
        const job: Job = { writer: hdrVideoWriter(path, { width, height, fps, peak }), path, frameBytes: width * height * 4, idle: setTimeout(() => {}, 0) }
        jobs.set(made, job)
        touch(made, job)
        return say(res, 200, { id: made })
      }
      const job = jobs.get(id)
      if (!job) return say(res, 404, { error: "There is no such video being made." })
      if (step === "frame") {
        if (kind !== "application/octet-stream") return say(res, 415, { error: "A frame is sent as plain bytes." })
        touch(id, job)
        const frame = await body(req, job.frameBytes)
        await job.writer.frame(frame)
        return say(res, 200, { ok: true })
      }
      if (step === "finish") {
        clearTimeout(job.idle)
        await job.writer.finish()
        jobs.delete(id)
        res.statusCode = 200
        res.setHeader("content-type", "video/mp4")
        res.setHeader("content-length", String((await stat(job.path)).size))
        const file = createReadStream(job.path)
        file.pipe(res)
        file.on("close", () => void rm(job.path, { force: true }))
        return
      }
      if (step === "cancel") {
        await drop(id)
        return say(res, 200, { ok: true })
      }
      return say(res, 404, { error: "There is no such step." })
    } catch (e) {
      if (id) await drop(id)
      say(res, 500, { error: e instanceof Error ? e.message.replace(/^aesthetic-video: /, "") : "The video could not be made." })
    }
  }

  // (it must hand nothing back: Vite takes a function handed back from here as a later step to run)
  const use = (server: { middlewares: { use(path: string, fn: (req: IncomingMessage, res: ServerResponse) => void): unknown } }): void => {
    server.middlewares.use("/api/hdr", (req, res) => void handle(req, res))
  }
  return { name: "aesthetic-video-hdr", configureServer: use, configurePreviewServer: use }
}
