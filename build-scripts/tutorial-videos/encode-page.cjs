const { ipcRenderer } = require("electron");
const fs = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const INK = "#16110F";
const PAPER = "#F3ECE0";
const LAMP = "#E5172F";
const KEY_EVERY_TICKS = 150;

const here = __dirname;
const load = (name) => import(pathToFileURL(path.join(here, name)).href);

async function useFont() {
  const css = fs.readFileSync(path.join(here, "..", "..", "site", "fonts", "afacad.css"), "utf8");
  const style = document.createElement("style");
  style.textContent = css;
  document.head.append(style);
  await document.fonts.load("600 40px Afacad");
}

const POINTER = new Path2D("M0 0V17.2L4.1 13.3L6.9 19.6L9.9 18.3L7.1 12.1H12.7Z");

function drawPointer(ctx, { x, y, down }, scale) {
  ctx.save();
  ctx.translate(x * scale, y * scale);
  if (down) {
    ctx.beginPath();
    ctx.arc(0, 0, 17 * scale, 0, Math.PI * 2);
    ctx.lineWidth = 3 * scale;
    ctx.strokeStyle = LAMP;
    ctx.stroke();
  }
  ctx.scale(scale * 1.25, scale * 1.25);
  ctx.lineWidth = 2.4;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#ffffff";
  ctx.stroke(POINTER);
  ctx.fillStyle = "#111111";
  ctx.fill(POINTER);
  ctx.restore();
}

function drawCaption(ctx, caption, { width, height, strip }) {
  ctx.fillStyle = INK;
  ctx.fillRect(0, height - strip, width, strip);
  if (!caption) return;
  let size = Math.round(strip * 0.42);
  const font = () => `600 ${size}px Afacad`;
  ctx.font = font();
  const room = width - strip;
  while (ctx.measureText(caption).width > room) {
    size--;
    ctx.font = font();
  }
  ctx.fillStyle = PAPER;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(caption, width / 2, height - strip / 2);
}

async function encode(job) {
  const { muxMp4 } = await load("mp4.mjs");
  const { buildTimeline } = await load("timeline.mjs");
  const film = JSON.parse(fs.readFileSync(path.join(job.dir, "film.json"), "utf8"));
  const shown = buildTimeline(film, job.fps);
  const scale = job.width / film.view.width;
  const canvas = new OffscreenCanvas(job.width, job.height);
  const ctx = canvas.getContext("2d", { alpha: false, willReadFrequently: false });
  ctx.imageSmoothingQuality = "high";
  await useFont();

  const samples = [];
  let avcC = null;
  let failure = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = Buffer.alloc(chunk.byteLength);
      chunk.copyTo(data);
      if (meta?.decoderConfig?.description) {
        const d = meta.decoderConfig.description;
        avcC = ArrayBuffer.isView(d) ? Buffer.from(d.buffer, d.byteOffset, d.byteLength) : Buffer.from(d);
      }
      samples.push({ data, ticks: shown[samples.length].ticks, key: chunk.type === "key" });
    },
    error: (e) => (failure = e),
  });
  const config = {
    codec: "avc1.640032",
    width: job.width,
    height: job.height,
    bitrate: job.bitrate,
    framerate: job.fps,
    latencyMode: "quality",
    avc: { format: "avc" },
  };
  if (!(await VideoEncoder.isConfigSupported(config)).supported) throw new Error("This Electron can't encode H.264 at this size.");
  encoder.configure(config);

  let tick = 0;
  let sinceKey = Infinity;
  let picture = null;
  let pictureFile = null;
  for (const step of shown) {
    if (step.file !== pictureFile) {
      picture?.close();
      picture = await createImageBitmap(new Blob([fs.readFileSync(path.join(job.dir, step.file))]));
      pictureFile = step.file;
    }
    ctx.drawImage(picture, 0, 0, job.width, job.height - job.strip);
    if (step.pointer) drawPointer(ctx, step.pointer, scale);
    drawCaption(ctx, step.caption, job);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((tick / job.fps) * 1e6), duration: Math.round((step.ticks / job.fps) * 1e6) });
    const keyFrame = sinceKey >= KEY_EVERY_TICKS;
    encoder.encode(frame, { keyFrame });
    frame.close();
    sinceKey = keyFrame ? step.ticks : sinceKey + step.ticks;
    tick += step.ticks;
    while (encoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 5));
    if (failure) throw failure;
  }
  await encoder.flush();
  encoder.close();
  if (failure) throw failure;
  if (samples.length !== shown.length) throw new Error(`${shown.length} pictures went in and ${samples.length} came out.`);

  const file = muxMp4({ width: job.width, height: job.height, fps: job.fps, avcC, samples });
  fs.writeFileSync(job.out, file);
  if (job.poster !== undefined) {
    const blob = await posterOf(job, shown);
    fs.writeFileSync(job.out.replace(/\.mp4$/, ".webp"), Buffer.from(await blob.arrayBuffer()));
  }
  return `${path.basename(job.out)}: ${(tick / job.fps).toFixed(1)} s, ${(file.length / 1e6).toFixed(1)} MB, ${shown.length} pictures`;
}

/** The still a page shows before the video plays: the app alone, `poster` of the way in. */
async function posterOf(job, shown) {
  const still = shown[Math.min(shown.length - 1, Math.floor(shown.length * job.poster))];
  const bitmap = await createImageBitmap(new Blob([fs.readFileSync(path.join(job.dir, still.file))]));
  const canvas = new OffscreenCanvas(job.width, job.height);
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.drawImage(bitmap, 0, 0, job.width, job.height - job.strip);
  await useFont();
  drawCaption(ctx, job.title, job);
  return canvas.convertToBlob({ type: "image/webp", quality: 0.85 });
}

const job = JSON.parse(fs.readFileSync(new URLSearchParams(location.search).get("job"), "utf8"));
encode(job).then(
  (summary) => ipcRenderer.send("done", summary),
  (e) => ipcRenderer.send("failed", e.stack ?? String(e)),
);
