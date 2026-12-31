// The four tutorial videos. `prepare` sets the scene before the camera rolls;
// `play` is what the viewer sees. Things on screen are found by the name a
// person reads there, so a renamed button stops the filming with a clear error.

const slider = (name) => ({ css: `:is(input[type="range"], [role="slider"])[aria-label="${name}"]` });
const thumbnail = (file) => ({ css: `[role="option"]:has(img[alt="${file}"])` });

const PHOTOS = 14;
const HEATH = "IMG_8994.CR2";
const CABIN = "DSC06078.ARW";
const MUSHROOMS = "AWP07666.ARW";

/** How far along the Temp slider this photo starts, from 0 to 1. */
const TEMP_AS_SHOT = 0.12;
const CTRL = 2;
const SHIFT = 8;
/** Where the crop's handle for this corner comes in the page. */
const BOTTOM_LEFT = 3;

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
  await app.point(slider("Temp"), { fx: TEMP_AS_SHOT });
  await app.drag([4, 0]);
  for (const [name, by] of [["Exposure", -6], ["Contrast", 22], ["Highlights", -38], ["Vibrance", 42]]) {
    await app.point(slider(name));
    await app.drag([by, 0]);
  }
  await app.evaluate(`document.querySelector('[aria-label="Vertical"]').scrollIntoView({ block: "center" })`);
}

export const VIDEOS = [
  {
    id: "first-import",
    title: "Open your first folder",
    poster: 0.6,
    async play(app) {
      await app.say("When you start Safelight, click Open Folder");
      await app.click({ text: "Open Folder…" });
      await app.say("Choose a folder of photos, and they appear in the Library");
      await app.hold(1500);
      await app.say("They stay where they are, and Safelight never changes the files");
      await app.hold(1500);
      await app.say("Click a photo and press 1 to 5 to rate it");
      await app.click(thumbnail(MUSHROOMS));
      await app.key("5");
      await app.hold(700);
      await app.click(thumbnail(HEATH));
      await app.key("4");
      await app.say("Press P to pick the ones you want to edit");
      await app.key("p");
      await app.hold(700);
      await app.click(thumbnail(CABIN));
      await app.key("p");
      await app.say("Click Picks to see only those");
      await app.click({ text: "Picks" });
      await app.hold(1500);
      await app.say("Double-click a photo to open it in Develop and start editing");
      await app.doubleClick(thumbnail(CABIN));
      await app.hold(3500);
    },
  },
  {
    id: "basic-edit",
    title: "Edit a photo",
    poster: 0.75,
    prepare: openFolder,
    async play(app) {
      await app.say("Double-click a photo to open it in Develop");
      await app.doubleClick(thumbnail(HEATH));
      await app.hold(1800);
      await app.say("Click Crop and drag a corner to leave out what you don't need");
      await app.click({ css: "button", text: "Crop" });
      await app.point({ css: ".safelight-crop-handle", nth: BOTTOM_LEFT });
      await app.drag([190, -127]);
      await app.click({ css: "button", text: "Done" });
      await app.hold(600);
      await app.say("Drag Temp to make the colours warmer or cooler");
      await app.point(slider("Temp"), { fx: TEMP_AS_SHOT });
      await app.drag([9, 0], [-5, 0]);
      await app.say("Exposure makes the whole photo brighter or darker");
      await app.point(slider("Exposure"));
      await app.drag([10, 0], [-16, 0]);
      await app.say("Highlights brings back detail in the bright sky");
      await app.point(slider("Highlights"));
      await app.drag([-38, 0]);
      await app.say("Contrast makes light and dark stand further apart");
      await app.point(slider("Contrast"));
      await app.drag([32, 0], [-16, 0]);
      await app.say("Vibrance makes the muted colours stronger");
      await app.point(slider("Vibrance"));
      await app.drag([42, 0]);
      await app.say("Ctrl+Z takes back a step, and Ctrl+Shift+Z brings it back");
      await app.hold(700);
      await app.key("z", { modifiers: CTRL });
      await app.hold(1500);
      await app.key("Z", { modifiers: CTRL + SHIFT });
      await app.hold(700);
      await app.say("Your edits are saved as you go, and the original file never changes");
      await app.hold(1500);
    },
  },
  {
    id: "install-extension",
    title: "Add a tool",
    poster: 0.85,
    async prepare(app) {
      await openEdited(app);
      // Shown once per computer; a viewer who is new to Safelight will meet it.
      await app.evaluate(`localStorage.removeItem("sl_ext_risk_ack_v1")`);
    },
    async play(app) {
      await app.say("To add a tool, open Extensions at the top of the window");
      await app.click({ css: '[title*="xtensions"]' });
      await app.hold(1200);
      await app.say("Search by name, or say what you want to do");
      await app.click({ css: '[aria-label="Search official extensions"]' });
      await app.type("before and after");
      await app.hold(1500);
      await app.say("Click Install on the one you like");
      await app.click({ text: "Install" });
      await app.say("The first time, Safelight reminds you that other people make extensions");
      await app.click({ text: "I understand" });
      await app.offCamera(() => app.find({ css: '[title^="Disable"]' }, 90_000));
      await app.say("It's ready at once, without a restart, so close the window");
      await app.hold(800);
      await app.click({ css: 'button[aria-label="Close"]' });
      await app.say("This one adds Compare, which puts the original beside your edit");
      await app.click({ text: "Compare" });
      await app.hold(600);
      await app.point({ css: '[style*="pointer-events: none"] > svg' });
      await app.drag([-260, 0], [480, 0], [-220, 0]);
      await app.hold(800);
      await app.say("You can turn it off or uninstall it in the same window");
      await app.hold(1500);
    },
  },
  {
    id: "export",
    title: "Export a photo",
    poster: 0.6,
    prepare: openFolder,
    async play(app, place) {
      place.pickNext(place.exports);
      await app.say("In the Library, click a photo, and Ctrl+click to add more");
      await app.click(thumbnail(HEATH));
      await app.click(thumbnail(CABIN), { modifiers: CTRL });
      await app.say("In the Export panel, choose a format");
      await app.click({ text: "JPEG" });
      await app.say("Choose a size, such as 2048 pixels for the web");
      await app.click({ text: "2048 px" });
      await app.say("Choose Folder to save them together in a folder");
      await app.click({ text: "Folder" });
      await app.say("Click Export, then pick the folder");
      await app.click({ text: "Export 2" });
      await app.find({ text: "Exported", starts: true }, 90_000);
      await app.point({ text: "Open Folder" });
      await app.say("Safelight makes new files with your edits and leaves the originals alone");
      await app.hold(1500);
    },
  },
];
