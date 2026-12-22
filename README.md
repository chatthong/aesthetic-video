<h1 align="center">aesthetic-video</h1>

<p align="center">
  <b>Web aesthetic video converter: any video to code that plays as pixels, dots or ASCII.</b><br />
  The film plays on a page from an 8.8 kB loader, with no video file behind it.
</p>

<p align="center">
  <a href="docs/videos/cabin-hdr.mp4"><img src="docs/images/film-cabin.gif" alt="A cabin at night, drawn in small colored squares: a fire burns, strings of lamps glow on the beams and the tree, and snow falls behind a tall window" width="800" /></a>
</p>

<p align="center">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-strict-blue" />
  <img alt="No dependencies" src="https://img.shields.io/badge/dependencies-none-brightgreen" />
  <img alt="The loader is 8.8 kB gzipped" src="https://img.shields.io/badge/loader-8.8%20kB%20gzipped-brightgreen" />
  <img alt="No graphics card needed" src="https://img.shields.io/badge/graphics%20card-not%20needed-lightgrey" />
</p>

<p align="center">
  <a href="#what-it-makes">What it makes</a> ·
  <a href="#the-tool">The tool</a> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="#use-it">Use it</a> ·
  <a href="#docs">Docs</a> ·
  <a href="#honest-limits">Honest limits</a>
</p>

## Why you might want it

- **A film on a page for the price of a picture.** A video becomes a small script: the color of
  every cell, frame by frame. Two lines of HTML play it. There is no video file, no player
  library, no graphics card.
- **Three looks from one file.** Square pixels, round dots, or a letter in every cell. Switch with
  one attribute.
- **A proper tool to make one.** Drop a video in, set the grid and the colors, see every color it
  uses, and take away the code, the script, or an HDR video for your phone.
- **Light on the page.** It stops when nothing moves, runs only while on screen, and holds still
  for people who ask for less motion.

## What it makes

Any video becomes a **dot script** (a `.dots` file): the color of every cell, frame by frame, and
nothing else. One small loader plays it, and it can be played, paused, sought, sped up and looped.

<p align="center">
  <a href="docs/videos/lilac-hdr.mp4"><img src="docs/images/film-lilac.gif" alt="A lilac opening, drawn in small colored squares on black: purple flowers over green leaves" width="800" /></a><br />
  Square dots · 400 by 202
</p>

<p align="center">
  <a href="docs/videos/train-hdr.mp4"><img src="docs/images/film-train.gif" alt="A train carriage drawn entirely in letters: a window with the sea going by, and a lamp overhead whose letters are the brightest" width="800" /></a><br />
  Letters · 160 by 58
</p>

These three films were made in the app and saved with its **Download HDR video** button. The
pictures here are ordinary previews of them. Click one for the real file (HEVC, ten bits, HLG): on
an HDR screen its lamps are brighter than the white of the page round it.

| Film | Look | Grid | HDR file |
| --- | --- | --- | --- |
| The cabin, at the top | square dots | 400 by 203 | [cabin-hdr.mp4](docs/videos/cabin-hdr.mp4), 2.1 MB |
| The lilac | square dots | 400 by 202 | [lilac-hdr.mp4](docs/videos/lilac-hdr.mp4), 4.5 MB |
| The train | letters | 160 by 58 | [train-hdr.mp4](docs/videos/train-hdr.mp4), 8.6 MB |

### One video, three looks

Three short recordings, each converted once and played three ways. The look is one attribute on the
page (`look="square"`, `look="round"`), so the same file plays as pixels or as dots; letters use a
grid of their own, taller than it is wide. `fill` sets how much of its cell a pixel covers: at
`fill="1"` the squares touch and the film is solid pixel art; lower, a dark mesh shows between them.

#### The cabin

<p align="center">
  <img src="docs/images/original-cabin.jpg" alt="The recording: a cabin room at night with a fire, a tree and strings of lamps" width="720" /><br />
  The video
</p>

<p align="center">
  <img src="docs/images/look-cabin-solid.gif" alt="The cabin as solid square pixels with no gap between them, like pixel art" width="720" /><br />
  Solid pixels · <code>look="square" fill="1"</code>
</p>

<p align="center">
  <img src="docs/images/look-cabin-square.gif" alt="The cabin as square pixels: the fire flickers and the lamps glow" width="720" /><br />
  Pixels · <code>look="square"</code>
</p>

<p align="center">
  <img src="docs/images/look-cabin-round.gif" alt="The cabin as round dots on black" width="720" /><br />
  Dots · <code>look="round"</code>
</p>

<p align="center">
  <img src="docs/images/look-cabin-text.gif" alt="The cabin as letters, each in the color of its cell" width="720" /><br />
  ASCII · <code>look="text"</code>
</p>

#### The lilac

<p align="center">
  <img src="docs/images/original-lilac.jpg" alt="The recording: a purple lilac over green leaves on black" width="720" /><br />
  The video
</p>

<p align="center">
  <img src="docs/images/look-lilac-solid.gif" alt="The lilac opening, as solid square pixels with no gap between them" width="720" /><br />
  Solid pixels · <code>look="square" fill="1"</code>
</p>

<p align="center">
  <img src="docs/images/look-lilac-square.gif" alt="The lilac opening, as square pixels" width="720" /><br />
  Pixels · <code>look="square"</code>
</p>

<p align="center">
  <img src="docs/images/look-lilac-round.gif" alt="The lilac opening, as round dots" width="720" /><br />
  Dots · <code>look="round"</code>
</p>

<p align="center">
  <img src="docs/images/look-lilac-text.gif" alt="The lilac opening, as purple and green letters" width="720" /><br />
  ASCII · <code>look="text"</code>
</p>

#### The train

<p align="center">
  <img src="docs/images/original-train.jpg" alt="The recording: a green train carriage at night with the view passing its window" width="720" /><br />
  The video
</p>

<p align="center">
  <img src="docs/images/look-train-solid.gif" alt="The train carriage as solid square pixels with no gap between them, the view moving past the window" width="720" /><br />
  Solid pixels · <code>look="square" fill="1"</code>
</p>

<p align="center">
  <img src="docs/images/look-train-square.gif" alt="The train carriage as square pixels, the view moving past the window" width="720" /><br />
  Pixels · <code>look="square"</code>
</p>

<p align="center">
  <img src="docs/images/look-train-round.gif" alt="The train carriage as round dots" width="720" /><br />
  Dots · <code>look="round"</code>
</p>

<p align="center">
  <img src="docs/images/look-train-text.gif" alt="The train carriage as letters" width="720" /><br />
  ASCII · <code>look="text"</code>
</p>

Each is four seconds at twelve frames a second in 256 colors, and each is small enough to be a
picture. The files are in [`examples/`](examples), ready to play:

| Film | Pixels and dots, 120 across | ASCII, 80 across |
| --- | --- | --- |
| The cabin | [cabin.dots](examples/cabin.dots), 20 kB | [cabin-text.dots](examples/cabin-text.dots), 5 kB |
| The lilac | [lilac.dots](examples/lilac.dots), 46 kB | [lilac-text.dots](examples/lilac-text.dots), 13 kB |
| The train | [train.dots](examples/train.dots), 111 kB | [train-text.dots](examples/train-text.dots), 37 kB |

```bash
node dist/node/cli.js convert cabin.mov --out cabin.dots --across 120 --colors 256 --fps 12 --seconds 4
node dist/node/cli.js convert cabin.mov --out cabin-text.dots --look text --across 80 --fps 12 --seconds 4
```

### Up close

Every cell is one color from the script's list. In the text look the cell is filled with its color
and holds a bold letter in the same color: the lighter the cell, the more ink its letter has.

<p align="center">
  <img src="docs/images/dots-close.png" alt="A close view of the cabin film: each dot is a small square of one color with a thin dark gap round it" width="800" /><br />
  Square dots
</p>

<p align="center">
  <img src="docs/images/text-close.png" alt="A close view of the train film: each cell is a block of color with a letter in it, and the lamp's letters are heavy capitals" width="800" /><br />
  Letters
</p>

### From a video to a page

**Convert.** In the app, drop a video on the stage. It is converted there in the browser; nothing
is sent anywhere. Or use the command line, which makes the same script:

```bash
node dist/node/cli.js convert film.mp4 --out film.dots --across 160
```

**Put it on a page.** Two lines, and two files beside the page: the script and the loader.

```html
<script src="aesthetic-video.js"></script>
<aesthetic-video src="film.dots" autoplay loop></aesthetic-video>
```

**Control it.**

```js
const film = document.querySelector("aesthetic-video")
film.play()
film.pause()
film.seek(5)
film.speed = 0.5
film.look = "text"
```

### What you can set

| When converting | What it does | Range |
| --- | --- | --- |
| dots across | the grid; the number down follows the video's shape | any number (40 to 1024 in the app) |
| colors | how many colors the script may use | 2 to 1024 |
| frame rate | frames a second | any |
| hold | a cell keeps its color through a change too small to see | 0 keeps every change |
| sparkle | small lights stand out: a cell lighter than the cells round it gets lighter still, and a wide light part stays as it is | 0 (off) to 1 |
| look | the look the script is made for | square, round, text |

| When playing | What it does |
| --- | --- |
| `look` | **square** dots with a thin gap, **round** dots that nearly touch, or **text**: each cell filled with its color and a bold letter over it, with more ink where the picture is lighter |
| `fill` | for dots, how much of its cell each dot covers; for text, how solid the cell behind each letter is |
| `contrast` | pulls the tones apart about the middle, so small lights stand out from a dim picture |
| `shadows`, `highlights` | levels that move one end only: the dark part down toward true black, the light part up toward full white, and nothing in between |
| `speed`, `loop`, `autoplay`, `paper` | as they sound |

A fine grain (270 across with `fill="0.9"`) reads as a pixel painting behind a fine mesh, not as
dots.

### What it costs

A film mostly holds still, and a frame stores only the cells that changed. Measured on test films at
30 frames a second with 256 colors:

| Script | File | A frame, in Chrome on an Apple M1 Pro |
| --- | --- | --- |
| a still scene with one thing moving, 21 s, 216 by 228 dots | 2.76 MB | 0.34 ms |
| another still scene as letters, 21 s, 120 by 96 | 1.15 MB | 0.86 ms |
| a waterfall that never rests, 23 s, 270 by 324 dots | 5.31 MB | 0.62 ms |

The loader is one file, `dist/aesthetic-video.js`: 8.8 kB gzipped. At rest it stops, it runs only
on screen, it holds still under reduced motion, and it loads its file only when it comes near the
screen.

Everything else (the file's layout, how the colors are chosen, every setting) is in
[Dot scripts](docs/scripts.md).

## The tool

The app is the converter and the player together:

<p align="center">
  <img src="docs/images/tool.png" alt="The app: the cabin film on a stage with its transport bar, a field of all its colors and its numbers docked under it; on the right a panel with Source, Grid and colors, Sparkle and Look" width="860" />
</p>

- **Drop a video in, and it plays.** Change a setting and it converts again by itself. The frames it
  read are kept, so a new number of colors takes a moment, not a re-read.
- **Every color on show.** The field under the film is the script's whole list as it plays: dark at
  the top, light at the bottom, each row in order of hue.
- **Sparkle.** One slider lifts small lights (a string of lamps, snow on a branch) and leaves a wide
  light part, a window or a sky, exactly as it is. No level can do that.
- **Levels.** Contrast, then shadows and highlights, each moving one end only.
- **Help where you need it.** A "?" beside each control says what it does and what changing it costs.

**Export**, at the top of the page, hands over what you made:

- **The code** that plays it on a page, with the settings you chose.
- **The script**, as a `.dots` file.
- **An HDR video**: HEVC, ten bits, HLG, the kind a phone records. The dim and middle tones stay
  where an ordinary picture has them; only the light end is given more light, up to the peak you
  set (1000 nits at most). Sparkle is what takes small lamps there.

<p align="center">
  <img src="docs/images/tool-export.png" alt="The Export dialog: the two lines of code that play the script on a page, buttons to copy the code and download the script, and a peak slider with a Download HDR video button" width="720" />
</p>

The HDR video is packed by ffmpeg on your own machine, so that button works under `pnpm dev`, in
the app opened on that machine. Nothing leaves it. How the picture is mapped, and what was
measured, is in [Dot scripts](docs/scripts.md).

## Quick start

```bash
git clone https://github.com/chatthong/aesthetic-video.git
cd aesthetic-video
pnpm install
pnpm dev
```

Then open `http://localhost:2210`.

Converting a video in the app needs nothing but a browser. The command line converter and the HDR
video need ffmpeg.

## Use it

aesthetic-video is not on npm yet. To use it in another project today, build it (`pnpm build`) and
add this folder as a dependency, or copy `dist/aesthetic-video.js` beside your page.

### A film on a page

```html
<script src="aesthetic-video.js"></script>
<aesthetic-video src="film.dots" autoplay loop look="round" fill="0.9"></aesthetic-video>
```

### In code

The element is the short way. The pieces under it are there too:

```ts
import { loadScript, playScript, videoToScript, scriptToFile } from "aesthetic-video/canvas"

// play a script on your own canvas
const player = playScript(await loadScript("/film.dots"), canvas, { loop: true, autoplay: true })

// or make one from a video element, in the page
const script = await videoToScript(video, { across: 200, colors: 128, fps: 24, sparkle: 0.5 })
const bytes = await scriptToFile(script)
```

### From the command line

```bash
pnpm build
node dist/node/cli.js convert film.mp4 --out film.dots --across 160 --colors 256
node dist/node/cli.js convert film.mp4 --out film-text.dots --look text --across 120
node dist/node/cli.js convert film.mp4 --out film-lit.dots --across 400 --sparkle 0.5
```

## What is in it

| Part | Where | Job |
| --- | --- | --- |
| The script | `src/core/script.ts`, `script-make.ts` | A video as the color of every cell, frame by frame: the file, the reader, and the maker that chooses the colors and packs the frames. |
| Sparkle | `src/core/script-sparkle.ts` | Lifts small lights, worked into the frames before the colors are chosen. |
| HDR | `src/core/hdr.ts`, `src/node/hdr.ts` | A picture's colors as HLG in BT.2020, and the writer that packs frames into an HDR video with ffmpeg. |
| In a page | `src/canvas/script.ts`, `convert.ts`, `element.ts` | The painter and the player, the converter that reads a video in the browser, and the `<aesthetic-video>` element. |
| In Node | `src/node/script.ts`, `cli.ts` | The converter with ffmpeg, and the command line. |
| The app | `playground/` | The tool, built with React, Tailwind and shadcn. |

The core depends on nothing: no DOM, no Node, no packages. Browser code and Node code each live in
their own folder and are imported only when used.

## Docs

| Page | What it covers |
| --- | --- |
| [Dot scripts](docs/scripts.md) | The tool, converting, the loader, the looks, levels, sparkle, the HDR video, the file's layout, and what it does not do. |

## Honest limits

- **No sound, one grain, and at most 1024 colors.** A script holds cells of color only.
- **On a page it is never brighter than the page's white**, even on an HDR screen. Only the HDR
  video saved from the app is.
- **A script of a restless film is not small.** It stores what changes, so a waterfall costs far
  more than a still room.
- **Letters depend on the device's font.** The text look uses the system's fixed-width font.
- **The HDR video was checked by its numbers, not on every screen.** The file's tags and the values
  it holds are right; how a given phone or app shows it was not tested here.
- **The command line converter and the HDR video need ffmpeg.** Everything else needs nothing.

The whole list is at the end of [Dot scripts](docs/scripts.md).

## Where it came from

This project was split from [3d-dots](https://github.com/chatthong/3d-dots), a library that shows
real 3D shapes as dots. The two share no code now.

## Working on it

```bash
pnpm test         # the script, the player, the converter, the app
pnpm typecheck
pnpm build        # the library into dist/, and the loader as one file
pnpm bench        # time per frame, after a build
pnpm size         # bytes shipped
```

## License

[MIT](LICENSE)
