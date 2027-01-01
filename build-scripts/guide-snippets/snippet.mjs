// Cuts one step out of a film as a looping picture, and a still of its result
// for readers who asked for less motion.

import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { stepTimeline } from "./timeline.mjs";

const PACE = { tick: 0.08, idle: 0.48, last: 1.6, longest: 6.5 };
const LAMP = "#E5172F";
/** The widest a snippet is shown; a narrower crop is enlarged by up to a quarter. */
const WIDEST = 720;
const ENLARGED = 1.25;
/** Pixels in the file for each pixel on the page, for sharp text on a dense screen. */
const DENSITY = 1.25;
/**
 * Below 85, what moved away leaves faint patches on flat grey. When most of the
 * picture changes at once there is nothing left to patch and the file is heavy,
 * so then the lower quality does.
 */
const QUALITIES = [85, 72];
const HEAVY_KB = 600;

function pointerSvg({ x, y, down }, crop, scale, width, height) {
  const px = (x - crop.x) * scale;
  const py = (y - crop.y) * scale;
  const ring = down ? `<circle cx="${px}" cy="${py}" r="${15 * scale}" fill="none" stroke="${LAMP}" stroke-width="${3 * scale}"/>` : "";
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${ring}
      <path transform="translate(${px} ${py}) scale(${scale * 1.15})" d="M0 0V17.2L4.1 13.3L6.9 19.6L9.9 18.3L7.1 12.1H12.7Z"
        fill="#111" stroke="#fff" stroke-width="2.4" stroke-linejoin="round" paint-order="stroke"/></svg>`,
  );
}

/** Every picture of the step, cropped and with the pointer drawn in, as raw pixels one below the other. */
async function drawStep(dir, film, step, width) {
  const { crop } = step;
  const shown = stepTimeline(film, step.id, PACE);
  // The screen's own scaling caps how large the pictures come, so their size says what was filmed.
  const filmed = (await sharp(path.join(dir, film.frames[0].file)).metadata()).width / film.view.width;
  const box = { left: crop.x, top: crop.y, width: crop.width, height: crop.height };
  for (const k of Object.keys(box)) box[k] = Math.floor(box[k] * filmed);
  const scale = width / crop.width;
  const height = Math.round(crop.height * scale);
  const pictures = [];
  let file = null;
  let picture = null;
  for (const s of shown) {
    if (s.file !== file) {
      file = s.file;
      picture = await sharp(path.join(dir, file)).extract(box).resize(width, height).removeAlpha().raw().toBuffer();
    }
    const raw = { raw: { width, height, channels: 3 } };
    pictures.push(
      s.pointer ? await sharp(picture, raw).composite([{ input: pointerSvg(s.pointer, crop, scale, width, height) }]).removeAlpha().raw().toBuffer() : picture,
    );
  }
  return { pictures, width, height, delay: shown.map((s) => Math.round(s.ticks * PACE.tick * 1000)) };
}

/** Writes <id>.webp and <id>-still.webp, and returns what the page needs to know about them. */
export async function writeSnippet(dir, film, step, out) {
  const shownWidth = Math.min(WIDEST, Math.round(step.crop.width * ENLARGED));
  const width = Math.round(shownWidth * DENSITY);
  const { height, pictures, delay } = await drawStep(dir, film, step, width);
  const stacked = { raw: { width, height: height * pictures.length, channels: 3, pageHeight: height }, limitInputPixels: false };
  const file = path.join(out, `${step.id}.webp`);
  for (const quality of QUALITIES) {
    await sharp(Buffer.concat(pictures), stacked).webp({ quality, effort: 6, loop: 0, delay, smartSubsample: true }).toFile(file);
    if (fs.statSync(file).size <= HEAVY_KB * 1024) break;
  }
  await sharp(pictures.at(-1), { raw: { width, height, channels: 3 } })
    .webp({ quality: 82, smartSubsample: true })
    .toFile(path.join(out, `${step.id}-still.webp`));
  return {
    id: step.id,
    width: shownWidth,
    height: Math.round(height / DENSITY),
    seconds: delay.reduce((a, b) => a + b, 0) / 1000,
    kilobytes: Math.round(fs.statSync(file).size / 1024),
  };
}
