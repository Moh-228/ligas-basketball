// Draws the app icons and splash image: a ball over three rising bars, the standings.
// Original artwork, no image library. Run: node tools/make-icons.mts
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

type Color = [number, number, number, number];
// The app's dark theme (src/theme).
const background: Color = [0x0e, 0x0f, 0x12, 255];
const orange: Color = [0xf9, 0x73, 0x16, 255];
const light: Color = [0xf4, 0xf4, 0xf5, 255];
const white: Color = [255, 255, 255, 255];
const clear: Color = [0, 0, 0, 0];

const size = 1024;
const samples = 4;

const bars = [
  { x: 247, top: 563 },
  { x: 457, top: 433 },
  { x: 667, top: 303 },
].map((bar) => ({ ...bar, width: 160, bottom: 763, radius: 28 }));
const ball = { x: 327, y: 391, r: 130, seam: 12 };

function inBar(x: number, y: number) {
  return bars.some((bar) => {
    const cx = Math.min(Math.max(x, bar.x + bar.radius), bar.x + bar.width - bar.radius);
    const cy = Math.min(Math.max(y, bar.top + bar.radius), bar.bottom - bar.radius);
    return Math.hypot(x - cx, y - cy) <= bar.radius;
  });
}

const inBall = (x: number, y: number) => Math.hypot(x - ball.x, y - ball.y) <= ball.r;

/** The lines of a basketball: a cross and one curve on each side. */
function onSeam(x: number, y: number) {
  const half = ball.seam / 2;
  if (Math.abs(x - ball.x) <= half || Math.abs(y - ball.y) <= half) return true;
  return [-1, 1].some(
    (side) =>
      Math.abs(Math.hypot(x - ball.x - side * 1.35 * ball.r, y - ball.y) - 0.9 * ball.r) <= half,
  );
}

interface Style {
  background: Color;
  bars: Color;
  ball: Color;
  seam: Color;
  /** Around the centre; Android crops adaptive icons. */
  scale: number;
}

function draw(file: string, style: Style) {
  const opaque = style.background[3] === 255;
  const channels = opaque ? 3 : 4;
  const raw = Buffer.alloc((size * channels + 1) * size);
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const sum = [0, 0, 0, 0];
      for (let i = 0; i < samples * samples; i++) {
        const px = column + ((i % samples) + 0.5) / samples;
        const py = row + (Math.floor(i / samples) + 0.5) / samples;
        const x = (px - size / 2) / style.scale + size / 2;
        const y = (py - size / 2) / style.scale + size / 2;
        const color = inBall(x, y)
          ? onSeam(x, y)
            ? style.seam
            : style.ball
          : inBar(x, y)
            ? style.bars
            : style.background;
        // Weighted by opacity, so edges over nothing keep their colour.
        for (let c = 0; c < 3; c++) sum[c]! += color[c]! * color[3];
        sum[3]! += color[3];
      }
      const at = row * (size * channels + 1) + 1 + column * channels;
      for (let c = 0; c < 3; c++) raw[at + c] = sum[3] ? Math.round(sum[c]! / sum[3]!) : 0;
      if (!opaque) raw[at + 3] = Math.round(sum[3]! / (samples * samples));
    }
  }
  writeFileSync(new URL(`../assets/images/${file}`, import.meta.url), png(raw, opaque));
}

function png(raw: Buffer, opaque: boolean) {
  const table = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    let crc = 0xffffffff;
    for (const byte of body) crc = table[(crc ^ byte) & 255]! ^ (crc >>> 8);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE((crc ^ 0xffffffff) >>> 0, body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  // 8 bits per channel; colour type 2 is RGB (iOS refuses transparency), 6 is RGBA.
  header.set([8, opaque ? 2 : 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const full = { background, bars: light, ball: orange, seam: background, scale: 1 };
draw('icon.png', full);
draw('adaptive-foreground.png', { ...full, background: clear, scale: 0.72 });
// Android tints this one, so only its shape counts.
draw('adaptive-monochrome.png', {
  background: clear, bars: white, ball: white, seam: clear, scale: 0.72,
});
draw('splash-icon.png', { ...full, background: clear });
