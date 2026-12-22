# Dot scripts

A dot script is a video kept as the color of every dot, frame by frame, and nothing else. There is
no video inside it. A converter makes one from any video; the loader, one small file, plays it on a
page, where it can be played, paused, sought, sped up and looped.

The same file serves three looks: every dot a square, every dot round, or every dot a letter.

## Make one in the app

`pnpm dev`, then `http://localhost:2210`. The panel on the right reads from the top down, the way
the tool is used.

**Source.** Drop a video on the stage, or choose one. It is converted there, in the browser (nothing
is sent anywhere), and the script plays on the stage. A finished `.dots` file can be opened here
too, or by its address:
`http://localhost:2210/?src=/film.dots`.

**What is made of it.** A change here converts again by itself: a color button at once, a slider
when you let go of it.

| Control | What it sets |
| --- | --- |
| dots across | the grid: how many dots (or letters) across, 40 to 1024; the number down follows the video's shape |
| colors, 16 to 1024 | how many colors the script may use |
| frame rate | frames a second |
| seconds | how much of the video to take, up to a minute |
| hold | how small a change of color a dot may ignore (see Hold below); 0 keeps every change |
| sparkle | how much a dot lighter than the dots round it is lifted (see Sparkle below); a section of its own |

The page keeps the frames it read, so a new number of colors, a new hold or a new sparkle takes a
moment. A new grid, frame rate or number of seconds reads the video again, and so does going to or
from letters, whose cells are taller than wide. While the frames are read a dialog shows how far
the reading has come; it closes by itself when the last frame is read, and its Stop button gives the
reading up. The film stays at the moment it was at, playing or paused, and the picture changes once,
when the new script is ready.

**How it plays.** The look, the fill and the levels change the picture at once; the script stays as
it is.

**What comes out** is not on the panel: **Export**, at the top of the page, opens it. **Copy the
code** copies the two lines that play it on a page, with the settings chosen. **Download the
script** saves the `.dots` file. **Download HDR video** saves the
film as an HDR video (see An HDR video below).

Under the picture are the film's transport (play or pause, start over, where it is, how fast, and
whether it starts over at its end), what the script holds (its dots, its frames, its length, its
colors, the size of its file), and **every color the script uses**, as it plays, with the levels on
it: dark at the top, light at the bottom, each row in order of hue, so the chart reads as bands of
color. However many colors there are, the rows are whole: 16 to a row up to 64 colors, 32 up to 256,
64 beyond.

A few words about each control are behind the "?" beside its name.

## Make one from the command line

The command line needs ffmpeg, and makes the same script from the same frames as the page does.

```bash
pnpm build

# square dots (the default), 160 across
node dist/node/cli.js convert film.mp4 --out film.dots

# round dots, 132 across, at the video's own 30 frames a second
node dist/node/cli.js convert film.mp4 --out film.dots --look round --across 132 --fps 30

# letters, 120 across
node dist/node/cli.js convert film.mp4 --out film.dots --look text --across 120

# a dim room with small lamps: lift the lamps
node dist/node/cli.js convert film.mp4 --out film.dots --across 400 --sparkle 0.5
```

An `--out` name that ends in `.dots` is what asks for a script.

| Option | What it sets | Default |
| --- | --- | --- |
| `--look` | `square`, `round` or `text`: the look the script opens with | `square` |
| `--across` | dots (or letters) across; the number down follows the video's shape | 160 |
| `--fps` | frames a second | 24 |
| `--colors` | how many colors the script may use, 2 to 1024 | 256 |
| `--hold` | how small a change of color a dot may ignore; 0 keeps every change | 0.025 |
| `--sparkle` | 0 to 1: how much a dot lighter than the dots round it is lifted (see Sparkle below) | 0 |
| `--start`, `--seconds` | take a part of the video | all of it |

## How a video becomes a script

Each dot takes the average color of its part of the picture. The converter goes through the film
twice. The first time it counts the colors, and chooses a list of them that serves the whole film:
it starts with all the film's colors in one group, and again and again cuts the most spread-out
group in two, until there are as many groups as colors asked for; the middle of each group is a
color of the list. The second time, every dot takes the nearest color on the list (nearest as the
eye judges it, in OKLab) and the frame is packed. A film with few enough different colors, a pixel
drawing for example, keeps every one of them exactly.

A script has its own grain, set when it is made. To play a film finer or coarser, convert it again.

### Hold

A video is never quite still. Its grain, and the marks its own packing leaves, make dots change
color a little in every frame, in ways nobody sees, and each such change costs bytes. With hold, a
dot keeps the color it has while the color it should take is that near to it or nearer. The
distance is measured in OKLab, where about 0.02 is the smallest difference the eye can tell.

The default is 0.025. On a test film of a waterfall, where the water never rests, it took the file
from 8.4 MB to 5.3 MB. At 0.03 it is smaller still, and flat parts of a moving picture start to
show a faint grain. At 0 every change is kept.

## Play it on a page

`pnpm build` writes the loader to `dist/aesthetic-video.js`. Put it and the script where the page can
reach them:

```html
<script src="aesthetic-video.js"></script>
<aesthetic-video src="film.dots" autoplay loop></aesthetic-video>
```

| Attribute | What it does |
| --- | --- |
| `src` | the script to play |
| `autoplay` | start playing at once; without it the first frame is shown and held |
| `loop` | start over at the end |
| `look` | `square`, `round` or `text`; without it, the look the script was made for |
| `fill` | 0 to 1. For dots, the share of its cell each dot covers (default 0.7). For text, how solid the cell behind each letter is (default 0.56) |
| `speed` | 1 is the film's own speed |
| `paper` | what is behind the dots, as an OKLCH color (default black) |
| `contrast`, `shadows`, `highlights` | levels, each from -1 to 1 (see Levels below) |

From code:

```js
const player = document.querySelector("aesthetic-video")
player.play()
player.pause()
player.seek(5)          // seconds
player.time             // where it is now; setting it seeks
player.duration
player.paused
player.speed = 0.5
player.loop = true
player.look = "round"
player.fill = 0.9
player.contrast = 0.5
player.shadows = 0.3
player.highlights = 0.5
await player.load("/other.dots")   // or a file's bytes
```

Events: `ready` (the script is loaded), `timeupdate` (at most ten times a second while it plays),
`ended`, `error` (its `detail` is the reason).

The element takes the picture's own shape. Give it a width (it is a block, so it fills its column);
give it a height too and the picture fits inside both. Each dot is drawn on a whole number of screen
pixels, as many as fit, so the grid is even everywhere: the picture can therefore be a little
narrower than the element, and sits in its middle. A letter's cell is a whole number of pixels
across too, any number, and half as tall again, to the whole pixel below. So a film of letters is
as wide as a film of dots with as many across; at an odd width its rows are under a pixel less tall
than their true shape (13 pixels for 13.5 at nine across), and the picture is that much less tall.

The rules for a live picture are built in:

- paused, or at its end, it draws once and stops: no frames at all;
- it runs only while it is on screen and the tab is visible, and its clock counts running time only;
- under reduced motion it holds one still frame;
- it loads its file only when it comes near the screen, not on page load.

## The three looks

- **square**: each dot a square with a thin gap round it, like the pixels of a display.
- **round**: each dot round. At the default fill the dots nearly touch; a round dot is never wider
  than its cell.
- **text**: each cell is filled, and holds a letter. The whole cell is laid in its color at part
  strength, and a bold letter is drawn over it in the same color at full strength. So the picture is
  whole and reads at a glance, and the letters are a lighter weave within it. The lighter the cell,
  the more ink its letter has, and a cell near black has none. Which letters have more ink is
  measured in the font the page really has. A cell picks among four letters of nearly the same ink
  by its place, so a flat part of the picture is not one letter repeated; a cell keeps its letter
  for as long as it keeps its color.

In a script every dot is the same size, and the color carries the light, as on a color display.
For dots, `fill` is the one light every dot is given, by the dot screen's own rule: the share of its
cell a dot covers (0.7 unless set). For text, `fill` is how solid the cell behind each letter is
(0.56 unless set): at 0 the letters stand on bare paper, which is thinner and darker; at 1 the cell
is solid and the letter is lost in it.

A letter is taller than it is wide, so a script made for text has cells two wide and three tall, and
fewer rows. Any look can be chosen for any script when it plays; the picture keeps its proportions,
but a script looks best in the look it was made for.

### A fine grain reads as a painting

The look where the picture seems neither dots nor letters, a pixel painting behind a fine mesh, is
the square look at a fine grain with dots that nearly fill their cells. Each dot is then only two to
four screen pixels, too small to be seen as a dot: 270 dots across, with the fill at 0.9.

```html
<aesthetic-video src="film.dots" autoplay loop fill="0.9"></aesthetic-video>
```

A fine grain has many more dots, so the file is larger (see How big, and how fast).

## Levels

Three settings change a script's tones when it plays, without changing the file. Each runs from -1
to 1, and 0 leaves the picture as it was made.

**Contrast** comes first and works on the whole picture. Above 0 it pulls the tones apart about the
middle of the picture's own range: what is lighter than the middle gets lighter, what is darker
gets darker, smoothly, with nothing cut off. The picture's darkest and lightest colors stay where
they are. In a dim room strung with small lights, the lights lift and the room round them deepens,
so the lights stand out. Below 0 the tones are drawn together.

**Highlights and shadows** come after, on what contrast left, and each moves one end only. This is
not the levels of a picture editor, which stretch the whole range.

- `shadows` above 0 draws the darkest two fifths down toward black: all of that part, as a darker
  exposure of the shadows alone would, easing off to nothing where it meets the middle;
- `highlights` above 0 is the same the other way up: it draws the lightest two fifths up toward
  white, all of that part, as a brighter exposure of the highlights alone would, easing off where it
  meets the middle. At the full setting the picture's very lightest color is full white.

Below 0 an end is drawn back instead: the dark part is lifted, the light part dimmed. Black stays
black and white stays white either way. The parts are of the picture's own range, from its darkest
color to its lightest, so a dim film's peaks and shadows are found where they are.

Each part was a quarter of the range at first, and a setting could not be seen: a quarter is already
next to its end, where there is little room left to move. On a dim test picture, highlights at 0.55
then changed 0.4% of the dots enough to see; with two fifths and this curve it changes 6.5%, which is
all of that picture's light part.

Only how light a color is changes; its hue stays, and a color pushed toward white gives up its tint
as it gets there.

```html
<aesthetic-video src="film.dots" autoplay loop contrast="0.5" shadows="0.3" highlights="1"></aesthetic-video>
```

A night scene gains the most: its lights stand out, its deepest shadows become true black and its
moon full white. That is what makes a picture look crisp on a screen with deep blacks.

A canvas picture is in the page's standard range: its white is the page's white. Levels take the
peaks to that white and the shadows to true black. They do not make a highlight brighter than the
page's white on an HDR screen. For that, save the film as an HDR video (see An HDR video).

A level cannot lift small lights alone. For that, see Sparkle.

## Sparkle

Sparkle makes small lights stand out. It is set when a script is made, from 0 (the default, which
does nothing) to 1.

A dot that is lighter than the dots round it is made lighter still. A wide light part of the
picture, a window or a sky, is lighter than nothing round it, and stays exactly as it is. So a dim
room strung with small lamps keeps its window and its walls, and the lamps lift out of it.

This is a tool of its own and not a level, because a level cannot do it. A level changes the list
of colors, so every dot of one color moves together, and a lamp cannot be told from a patch of snow
as light as the lamp. In the picture this was built for, a cabin at night, the lamps were less
light than the snowy window behind them: lifting the top of the list lifted the window, not the
lamps. Sparkle looks at where a dot is. So it is worked into the frames before the colors are
chosen, it is in the file, and it cannot be changed when the script plays.

How it decides:

- **Round a dot** is the dots up to a 130th of the picture's width away, each way: three dots at
  400 across, and never fewer than one.
- **The surround's tone** is the tone in the middle of those dots: as many of them are darker as are
  lighter. It is the middle and not the average, so that the edge of a wide light part gets no
  bright rim: most of the surround of a dot just inside the edge is light too.
- **A dot's lead** is how much lighter it is than that (in OKLab lightness), past 0.03, which leaves
  a video's grain alone.
- **The lift** is the lead times twice the setting: at 1, a dot ends three times as far ahead of
  its surround as it was.

The dot gets lighter as a lamp does under more exposure: its light is multiplied, so its hue stays
and its color gets stronger with it. A color too strong for a screen to show that light pales
toward white, and stops at white.

What else rises: anything small and light. The lit edge of a beam and the snow on a branch are
small lights too. Each frame is worked on its own.

What it costs, measured on two of the test films (256 colors, 30 frames a second, on an Apple M1
Pro):

| Film | Sparkle 0 | 0.5 | 1 | Converting, from the command line |
| --- | --- | --- | --- | --- |
| square, 216 across, still scene | 2.76 MB | 3.00 MB | 3.10 MB | 5.2 s without, 10.4 s with |
| square, 270 across, waterfall | 5.31 MB | 5.48 MB | 5.79 MB | 7.7 s without, 15.0 s with |

A lifted light changes color more from frame to frame, so the file grows a little. Finding the
surround takes about 7.5 ms a frame at 400 by 203 dots, and the converter goes through the film
twice. In the app, two seconds of film at 400 across took 0.8 s longer with sparkle on.

```ts
const lit = await framesToScript(frames, { colors: 256, sparkle: 0.5 })
```

## An HDR video

The app can save the film as an HDR video: the kind a phone records, which a photo app or a
social app shows with its lights brighter than the white of the page round it.

The file is HEVC with ten bits a color, in HLG and the wide BT.2020 colors (Main 10, tagged `hvc1`,
in an MP4). Its picture is the film as it plays in the app: the look, the fill and the
levels. Each dot is a whole number of pixels, as on screen, as many as fit a longer side of 1920
pixels. A fine grid would be left with a pixel or two a dot there, too few to tell the dots apart,
so it is given three pixels a dot and a larger video, up to 3840 pixels: a film 1024 dots across is
3072 pixels wide.

An HDR picture is not a brighter picture. The page's white sits where an ordinary picture has it
(203 nits on the screen the format is made for, which is three quarters of the HLG signal), and so
does everything darker. What is added is light above that, for the light end only:

- a color no lighter than the middle (0.5 in OKLab lightness) gets nothing;
- from there the extra grows, slowly at first, so no edge shows where it begins;
- white gets all of it: the **peak**, 1000 nits unless set lower. At 203 nits there is no extra
  light, and the file is an ordinary picture in an HDR wrapper.

So what ends up bright is what is nearly white. A small lamp is seldom that light in a film at this
grain (see Sparkle), and sparkle is what takes it there. Measured on the cabin picture, at 400 dots
across with the peak at 1000 nits:

| | The brightest dot | Pixels above the ordinary white |
| --- | --- | --- |
| no sparkle | 88% of the signal | 0.34% |
| sparkle 0.5 | 100% of the signal: the peak | 1.49% |

How it is made: a browser cannot write such a file, so the page draws every frame and hands it to
the machine the app is served from, which gives each color its HDR value and packs the frames
with ffmpeg (it needs `libx265`). Nothing leaves that machine. Two seconds of film (48 frames) took 8
seconds at 1600 by 812 pixels and 11 seconds at 1920 by 972, on an Apple M1 Pro. The button works
under `pnpm dev` (and `vite preview`); on an app served as plain files the page says so. It
takes requests only from the app's own page, opened on that same machine as `localhost`: not
from another site, and not from another device on the network.

What was checked: the file's own tags, read back with ffprobe, and the values it holds, read back
with ffmpeg (white at exactly three quarters of the signal with no extra light, and at the top of it
at the full peak). How a given phone or app shows the file was not checked here.

In code, the color math is the core's `hdrMapper` (sRGB bytes in, HLG values out) and the writer is
`hdrVideoWriter` in `aesthetic-video/node`, which takes frames as a canvas has them:

```ts
import { hdrVideoWriter } from "aesthetic-video/node"

const video = hdrVideoWriter("film-hdr.mp4", { width: 1600, height: 812, fps: 24, peak: 1000 })
for (const rgba of frames) await video.frame(rgba)
await video.finish()
```

## In code, without the element

```ts
import { loadScript, playScript, videoToScript, readVideoFrames, framesToScript, scriptToFile } from "aesthetic-video/canvas"

const script = await loadScript("/film.dots")
const player = playScript(script, canvas, { loop: true, autoplay: true })
player.seek(5)

// or make one from a video element, in the page
const made = await videoToScript(video, { across: 200, colors: 128, fps: 24 })
const bytes = await scriptToFile(made)

// the same in two steps: read the frames once (slow), then make a script as often as wanted (quick)
const frames = await readVideoFrames(video, { across: 200, fps: 24 })
const few = await framesToScript(frames, { colors: 16 })
const many = await framesToScript(frames, { colors: 1024 })
```

`playScript` sizes the canvas itself, to fit the width of its parent (or of `box`), and takes
`levels: { contrast, shadows, highlights }` among its options. In Node, `readVideoAsScript`,
`encodeScriptFile` and `decodeScriptFile` are in `aesthetic-video/node`. The core depends on nothing and has
`scriptMaker` (frames as colors in, a script out: sparkle, the color list, hold and packing),
`sparkler` (a frame in, the same frame with its small lights lifted out), `scriptPacker`
(frames as places in a color list in, a script out), `scriptReader` (a script in, frames out) and
`scriptWithLevels` (a script with levels applied to its colors, for keeps).

## How big, and how fast

A film mostly holds still, and a frame stores only the dots that changed. Measured on three test
films at 30 frames a second, with the default 256 colors and hold: two of 21 seconds, each a still
scene with slow changes of light and one thing moving, and one of 23 seconds with a waterfall that
never rests.

| Script | Dots | File |
| --- | --- | --- |
| square, 216 across, still scene | 216 by 228 | 2.76 MB |
| the same with 64 colors | 216 by 228 | 2.01 MB |
| round, 132 across, still scene | 132 by 158 | 2.09 MB |
| text, 120 across, still scene | 120 by 84 | 0.57 MB |
| square, 270 across, waterfall | 270 by 324 | 5.31 MB |
| the same with 1024 colors | 270 by 324 | 6.33 MB |
| the same with 64 colors | 270 by 324 | 4.41 MB |
| the same with 64 colors, 15 frames a second | 270 by 324 | 3.06 MB |
| the same with nothing held (`--hold 0`) | 270 by 324 | 8.38 MB |
| square, 180 across, waterfall | 180 by 216 | 2.37 MB |

Fewer dots, fewer colors and fewer frames a second each make the file smaller. So does a film that
holds still: one where much of the picture moves in every frame packs far worse.

The loader is 20.7 kB minified, 8.8 kB gzipped (`pnpm build` prints it).

Playing draws only the dots that changed. Measured in Chrome 159 on an Apple M1 Pro, inside real
animation frames:

| Script | Dots that change in a frame | A frame | The slowest frame |
| --- | --- | --- | --- |
| square, 270 by 324 (87,480 dots), waterfall | about 6,500 | 0.62 ms | 2.9 ms |
| the same with nothing held | about 12,000 | 0.85 ms | 2.3 ms |
| square, 216 by 228 (49,248 dots) | about 2,800 | 0.34 ms | 1.1 ms |
| round, 132 by 158 (20,856 dots) | about 2,200 | 0.31 ms | 0.8 ms |
| text, 120 by 96 (11,520 letters) | about 1,200 | 0.86 ms | 2.7 ms |

A dot of each color is drawn once, on a spare sheet, by the same code that draws any frame. The
sheet is then read once, and a dot that changed is put right by copying its new color's pixels onto
the picture's own pixels in memory; the rows that changed are handed to the canvas in one piece.
(Asking the canvas to copy each dot, the first way this was built, cost 9.8 ms a frame on the
waterfall film, with frames as slow as 57 ms.) `test/speed.test.ts` holds this to the same picture,
byte for byte, as drawing every dot in place.

A letter is not copied: the ink of each letter is kept, one byte a pixel, and a cell's pixels are
worked out from the cell's color and the ink. That costs a little more for each cell, and it is
still only the cells that changed.

Converting in the page reads the video one frame at a time, which is the slow part: the 23 second
waterfall film at 270 across took about 25 seconds. The frames are held in memory meanwhile, so a
long video at a fine grain may not fit; the page then says how many seconds would. At 1024 across,
the finest the app's slider goes, about fifteen seconds of a wide video fit at 24 frames a second.

## The file

For anyone who wants to read or write one elsewhere:

- the bytes `DOT3DSCRIPT`, then one byte for the version (2);
- the rest is squeezed with deflate (the zlib kind). Unsqueezed it is, one after the other: four
  bytes for the length of the header (low byte first); the header as JSON (`width`, `height`,
  `fps`, `count`, `colors`, `cell`, `look`, `keyEvery`, `masks`); the colors (red, green, blue as
  sRGB bytes, three for each, from dark to light); the bits; the moves.

**The bits** say which dots changed. Every frame that is not stored whole has one bit for each dot,
row by row from the top left, the first dot in the lowest bit of the first byte, set where the dot's
color changed since the frame before. `masks` in the header is how many bytes of bits there are.

**The moves** say what the dots changed to. For each dot that changed, in the same order, there is
one number: how far its color moved along the list of colors, written as twice the distance for a
move up the list and twice the distance less one for a move down. A number is written seven bits to
a byte, low bits first, with the top bit set on every byte but the last. The list runs from dark to
light and most changes are small, so most moves are one byte, however many colors there are.

The first frame is stored whole, and so is one frame in every `keyEvery`, so going back never has to
start from the beginning. A whole frame has no bits; each of its dots is stored as its move from the
dot before it, the first from the first color.

A file can come from anywhere, so nothing it says of itself is trusted. What the header claims must
add up with the bytes that are really there (the frames against the bits and the moves), a frame may
have 16 million dots at most, and a file that would unpack to more than a gigabyte is given up, not
unpacked. A file that fails any of this is refused before anything is drawn.

The bits and the moves are kept apart because each squeezes better with its own kind. This layout
and hold replaced a first one (version 1, runs of changed dots with a byte for each color), which
made the waterfall film 10.0 MB. Files of version 1 are not read: convert the video again.

## What it does not do

- **No sound.** A script holds dots only.
- **Nothing brighter than the page's white, on a page.** Levels reach full white and true black, not
  the extra brightness an HDR screen has above white. Only the HDR video saved from the app
  goes above it, and that is a video file, not a script.
- **One grain to a file.** The dots across are chosen when converting.
- **At most 1024 colors.** With few colors, a wide, smooth sky can show steps.
- **It does not sharpen.** A dot is the average of its part of the picture. Pixel art and flat,
  strong colors convert crisply; a camera video comes out softer.
- **A video that is already drawn as dots converts darker**, because the dark gaps between its dots
  are averaged in.
- **Letters depend on the device's font.** The text look uses the system's fixed-width font, so the
  same script shows slightly different letters on different devices. It is drawn in the browser
  only.
- **The whole file is loaded before it plays**, and is kept in memory unpacked.
- **The page converts only what the browser can play**, a frame at a time, and holds the frames in
  memory: a minute at most, less at a fine grain. The command line has no such limit.
- **The loader needs a current browser**: it unpacks the file with the browser's own
  `DecompressionStream` (Chrome 80, Firefox 113, Safari 16.4, and later).
