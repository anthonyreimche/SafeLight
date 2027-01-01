// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Where the cameras are listed: docs/user/supported-cameras.md, the list inside
// site/cameras.html, and site/cameras.js for the search on the website's first
// page. All come from cameras.json (what the bundled LibRaw says it reads) and
// tried.json (what was opened in Safelight).

/** LibRaw's entry for the format, which isn't a camera. */
const DNG = "Adobe Digital Negative (DNG)";

const MAKERS_OF_SEVERAL_WORDS = ["OM Digital Solutions", "Digital Bolex"];
/** Makers LibRaw writes otherwise than they write themselves. */
const MAKER_NAMES = {
  AutelRobotics: "Autel Robotics",
  BlackMagic: "Blackmagic Design",
  FujiFilm: "Fujifilm",
  PARROT: "Parrot",
  PhaseOne: "Phase One",
  RaspberryPi: "Raspberry Pi",
};

function makerIn(camera) {
  return MAKERS_OF_SEVERAL_WORDS.find((maker) => camera.startsWith(`${maker} `)) ?? camera.split(" ", 1)[0];
}

/** The cameras under their makers, makers from A to Z, models in LibRaw's order. */
export function byMaker(cameras) {
  const makers = new Map();
  for (const camera of cameras) {
    if (camera === DNG) continue;
    const maker = makerIn(camera);
    const name = MAKER_NAMES[maker] ?? maker;
    if (!makers.has(name)) makers.set(name, []);
    makers.get(name).push({ camera, model: camera.slice(maker.length + 1) });
  }
  return [...makers]
    .map(([maker, models]) => ({ maker, models }))
    .sort((a, b) => a.maker.localeCompare(b.maker, "en", { sensitivity: "base" }));
}

export const cameraCount = (cameras) => cameras.filter((camera) => camera !== DNG).length;

const RESULTS = {
  raw: "Opens",
  preview: "Shows the camera's preview only",
};

const count = (n) => n.toLocaleString("en-CA");

/** A camera as a reader knows it, its maker spelled the maker's way. */
export function cameraName(camera) {
  const maker = makerIn(camera);
  return `${MAKER_NAMES[maker] ?? maker}${camera.slice(maker.length)}`;
}

const byName = (a, b) => cameraName(a.camera).localeCompare(cameraName(b.camera), "en", { numeric: true });

export function docsPage({ libraw, cameras }, tried) {
  const makers = byMaker(cameras);
  const text = (s) => s.replace(/([*_|<])/g, "\\$1");
  const row = (t) => `| ${text(cameraName(t.camera))} | ${t.files} | ${RESULTS[t.result]}${t.note ? `. ${t.note}` : ""} | ${t.safelight} |`;
  return `<!-- Written by build-scripts/supported-cameras/update.mjs. Change that, not this file. -->
# Supported Cameras

Safelight reads RAW files with LibRaw ${libraw}. This page keeps two things apart:

- **[Tried in Safelight](#tried-in-safelight)**: ${count(tried.length)} cameras whose files were opened in Safelight, and what came of it.
- **[What the decoder lists](#what-the-decoder-lists)**: ${count(cameraCount(cameras))} cameras that LibRaw ${libraw} says it reads. That is LibRaw's own statement. Most of them haven't been tried in Safelight.

You can also [search the list](https://anthonyreimche.github.io/SafeLight/site/cameras.html) on the website.

## If your camera isn't here

- **It writes DNG.** Most DNG files open whether or not their camera is on the list. DNGs compressed with JPEG XL, which some recent phones write, don't yet.
- **It's new.** LibRaw has to learn a new camera first, and Safelight then has to take in that LibRaw. [How that's done](../dev/libraw-updates.md) is written down.
- **Try it.** A camera missing from the list sometimes opens anyway. When Safelight can't read a RAW file, it shows the preview the camera stored in it, and Develop's corner says "Preview (Safelight can't open this RAW yet)".

If a camera on this page doesn't open, or its colours are clearly wrong, [open an issue](https://github.com/anthonyreimche/SafeLight/issues) and say which camera and which RAW setting.

## RAW files Safelight can't open yet

These show the camera's preview:

- Sigma's \`.X3F\` files. A Sigma camera that can write DNG is listed with "DNG only".
- GoPro's \`.GPR\` files.
- Nikon's High Efficiency files (HE and HE\\*). The same cameras' other RAW settings are on the list.

## Tried in Safelight

One file of each camera was exported at full size. "Opens" means that the picture was made from the RAW data and, set beside the preview the camera stored, looked right unless the table says otherwise. A camera's other RAW settings, such as another compression, weren't tried unless the table names them. Not every camera stores a preview to compare with.

| Camera | File | Result | Safelight |
|---|---|---|---|
${[...tried].sort(byName).map(row).join("\n")}

## What the decoder lists

The names are LibRaw's. A slash joins the names one camera is sold under.

${makers.map(({ maker, models }) => `### ${text(maker)}\n\n${models.map(({ model }) => text(model)).join(" · ")}`).join("\n\n")}
`;
}

export const SITE_LIST = { start: "<!-- cameras -->", end: "<!-- /cameras -->" };

const html = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");

/** What LibRaw names, and the cameras that were tried but that it doesn't: those still belong under their maker. */
const everyCamera = (cameras, tried) => [...cameras, ...tried.map((t) => t.camera).filter((camera) => !cameras.includes(camera))];

function siteList({ libraw, cameras }, tried) {
  const results = new Map(tried.map((t) => [t.camera, t.result]));
  const model = ({ camera, model }) => {
    const result = results.get(camera);
    if (!result) return `<li>${html(model)}</li>`;
    const [mark, words] = result === "raw" ? ["tried", "tried"] : ["preview", "tried, preview only"];
    return `<li class="${mark}">${html(model)}<span class="sr"> (${words})</span></li>`;
  };
  return `<p class="counts"><b>${count(cameraCount(cameras))}</b> cameras listed by LibRaw ${html(libraw)}, <b>${count(tried.length)}</b> tried in Safelight</p>
<ul class="key"><li class="tried">Tried, and opens</li><li class="preview">Tried, and shows the camera's preview only</li><li>No mark: LibRaw's word for it</li></ul>
${byMaker(everyCamera(cameras, tried)).map(({ maker, models }) => `<section class="maker"><h2>${html(maker)}</h2><ul>${models.map(model).join("")}</ul></section>`).join("\n")}`;
}

/** `page` with its list replaced by the one for `data`. */
export function sitePage(page, data, tried) {
  const start = page.indexOf(SITE_LIST.start);
  const end = page.indexOf(SITE_LIST.end);
  if (start < 0 || end < start) throw new Error("site/cameras.html has lost the marks around its list");
  return `${page.slice(0, start + SITE_LIST.start.length)}\n${siteList(data, tried)}\n${page.slice(end)}`;
}

/** site/cameras.js: a maker to a line, each model with its result when it was tried. */
export function siteData({ cameras }, tried) {
  const results = new Map(tried.map((t) => [t.camera, t.result]));
  const makers = byMaker(everyCamera(cameras, tried)).map(({ maker, models }) =>
    JSON.stringify({ maker, models: models.map(({ camera, model }) => (results.has(camera) ? [model, results.get(camera)] : [model])) }),
  );
  return `// Written by build-scripts/supported-cameras/update.mjs. Don't edit it by hand.
(typeof window === "undefined" ? globalThis : window).SafelightCameras = {
  listed: ${cameraCount(cameras)},
  tried: ${tried.length},
  makers: [
${makers.map((line) => `    ${line},`).join("\n")}
  ],
};
`;
}
