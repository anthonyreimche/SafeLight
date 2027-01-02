// What is filmed, one scene per set of instructions in the user guide. Each
// `app.step(id, crop)` becomes a snippet called <id>, from there to the next
// step. Things on screen are found by the name a person reads there, so a
// renamed button stops the filming with a clear error.

const slider = (name) => ({ css: `:is(input[type="range"], [role="slider"])[aria-label="${name}"]` });
const thumbnail = (nth) => ({ css: '[role="option"][data-photo-id]', nth });

/** The photo that sorts first, a heath at sunrise. */
const HEATH = 0;
const PHOTOS = 14;
/** How far along the Temp slider that photo starts, from 0 to 1. */
const TEMP_AS_SHOT = 0.12;
const CTRL = 2;
const SHIFT = 8;
/** Where the crop's handle for this corner comes in the page. */
const BOTTOM_RIGHT = 2;

const FIRST_THUMBNAILS = { x: 240, y: 40, width: 560, height: 340 };

/** A slider and the half of the photo beside it. */
async function besideSlider(app, name) {
  const { y } = await app.reveal(slider(name));
  return { x: app.view.width - 720, y: y - 250, width: 720, height: 480 };
}

/** The Export panel, around one of its controls. */
async function exportPanel(app, control, above) {
  const { y } = await app.reveal(control);
  return { x: app.view.width - 320, y: y - above, width: 320, height: 300 };
}

async function openFolder(app) {
  await app.evaluate(`[...document.querySelectorAll("button")].find((b) => b.textContent === "Open Folder…").click()`);
  await app.thumbnails(PHOTOS);
  // Safelight remembers the size of the thumbnails: down to the smallest, then up to 180 px.
  for (let i = 0; i < 12; i++) await app.key("-");
  for (let i = 0; i < 4; i++) await app.key("=");
  await app.evaluate("document.activeElement?.blur()");
  await app.hold(3000);
}

/** An edited photo in Develop, for a tool that shows an edit beside the original. */
async function openEdited(app) {
  await openFolder(app);
  await app.doubleClick(thumbnail(HEATH));
  await app.hold(3000);
  for (const [name, by] of [["Exposure", 9], ["Contrast", 22], ["Highlights", -38], ["Vibrance", 42]]) {
    await app.point(slider(name));
    await app.drag([by, 0]);
  }
}

export const SCENES = [
  {
    id: "open-a-project",
    async prepare(app) {
      await app.glide(900, 160);
    },
    async play(app) {
      await app.step("open-folder", { x: 720, y: 0, width: 560, height: 180 });
      await app.clickInto({ text: "Open Folder…" }, "library-fills", { x: 0, y: 0, width: 960, height: 560 });
      await app.thumbnails(PHOTOS);
      await app.hold(1500);
    },
  },
  {
    id: "cull",
    prepare: openFolder,
    async play(app) {
      await app.glide(700, 300);
      await app.step("rate-photo", FIRST_THUMBNAILS);
      await app.click(thumbnail(HEATH));
      await app.key("4");
      await app.glide(620, 330);
      await app.step("pick-photo", FIRST_THUMBNAILS);
      await app.key("p");
      await app.hold(500);
      await app.click(thumbnail(1));
      await app.key("p");
      await app.glide(620, 330);
      await app.step("show-picks", { x: 0, y: 40, width: 760, height: 400 });
      await app.click({ text: "Picks" });
      await app.hold(800);
    },
  },
  {
    id: "edit",
    prepare: openFolder,
    async play(app) {
      await app.glide(700, 360);
      await app.step("open-in-develop", { x: 240, y: 0, width: 1040, height: 640 });
      await app.doubleClick(thumbnail(HEATH));
      await app.hold(2500);
      await app.step("crop-photo", { x: 500, y: 90, width: 780, height: 560 });
      await app.click({ css: "button", text: "Crop" });
      await app.point({ css: ".safelight-crop-handle", nth: BOTTOM_RIGHT });
      await app.drag([-150, -100]);
      await app.click({ css: "button", text: "Done" });
      await app.hold(800);
      await app.step("warm-colours", () => besideSlider(app, "Temp"));
      await app.point(slider("Temp"), { fx: TEMP_AS_SHOT });
      await app.drag([9, 0], [-5, 0]);
      await app.step("change-exposure", () => besideSlider(app, "Exposure"));
      await app.point(slider("Exposure"));
      await app.drag([10, 0], [-16, 0]);
      await app.step("recover-highlights", () => besideSlider(app, "Highlights"));
      await app.point(slider("Highlights"));
      await app.drag([-38, 0]);
      await app.step("add-vibrance", () => besideSlider(app, "Vibrance"));
      await app.point(slider("Vibrance"));
      await app.drag([42, 0]);
      await app.step("undo-redo", () => besideSlider(app, "Vibrance"));
      await app.key("z", { modifiers: CTRL });
      await app.hold(1000);
      await app.key("Z", { modifiers: CTRL + SHIFT });
      await app.hold(800);
    },
  },
  {
    id: "export",
    prepare: openFolder,
    async play(app, place) {
      place.pickNext(place.exports);
      await app.glide(700, 330);
      await app.step("select-photos", FIRST_THUMBNAILS);
      await app.click(thumbnail(HEATH));
      await app.click(thumbnail(1), { modifiers: CTRL });
      await app.glide(620, 330);
      await app.step("choose-format", () => exportPanel(app, { text: "JPEG" }, 90));
      await app.click({ text: "JPEG" });
      await app.click({ text: "2048 px" });
      await app.step("choose-delivery", () => exportPanel(app, { text: "Folder" }, 150));
      await app.click({ text: "Folder" });
      await app.step("export-photos", () => exportPanel(app, { text: "Export 2" }, 150));
      await app.click({ text: "Export 2" });
      await app.find({ text: "Exported", starts: true }, 90_000);
      await app.point({ text: "Open Folder" });
      await app.hold(800);
    },
  },
  {
    id: "install-extension",
    async prepare(app) {
      await openEdited(app);
      // Shown once per computer; a reader who is new to Safelight will meet it.
      await app.evaluate(`localStorage.removeItem("sl_ext_risk_ack_v1")`);
      // The first visit downloads the library's pictures, so that one is off camera.
      await app.click({ css: '[title*="xtensions"]' });
      await app.find({ text: "Featured" }, 60_000);
      await app.hold(12_000);
      await app.click({ css: 'button[aria-label="Close"]' });
      await app.glide(640, 200);
    },
    async play(app) {
      await app.step("open-extensions", { x: 140, y: 0, width: 1000, height: 600 });
      await app.click({ css: '[title*="xtensions"]' });
      await app.hold(2500);
      const search = { css: '[aria-label="Search official extensions"]' };
      const filters = await app.find({ css: 'nav[aria-label="Filters"]' });
      const results = { x: filters.x + filters.width, y: filters.y - 40, width: 720, height: 470 };
      await app.step("search-extensions", results);
      await app.click(search);
      // The first letters match nearly everything, other people's pictures included.
      await app.offCamera(async () => {
        await app.type("before and after");
        await app.hold(1500);
      });
      await app.hold(1500);
      await app.step("install-extension", results);
      await app.click({ text: "Install" });
      await app.hold(700);
      await app.click({ text: "I understand" });
      await app.offCamera(() => app.find({ css: '[title^="Disable"]' }, 90_000));
      await app.hold(1000);
      await app.step("use-extension", async () => {
        await app.click({ css: 'button[aria-label="Close"]' });
        await app.glide(700, 500);
        return { x: 240, y: 110, width: 800, height: 650 };
      });
      await app.click({ text: "Compare" });
      await app.hold(600);
      await app.point({ css: '[style*="pointer-events: none"] > svg' });
      await app.drag([-220, 0], [300, 0]);
    },
  },
];
