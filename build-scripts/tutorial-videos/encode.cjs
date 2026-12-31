// Run by Electron: `electron encode.cjs <job.json>`. Draws every picture of a
// film with its pointer and caption, encodes it as H.264 and writes the MP4.
// Electron is already a dependency, so no video program has to be installed.
const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");

app.commandLine.appendSwitch("force-color-profile", "srgb");

app.whenReady().then(() => {
  const win = new BrowserWindow({ show: false, webPreferences: { nodeIntegration: true, contextIsolation: false, backgroundThrottling: false } });
  ipcMain.on("done", (_event, summary) => {
    console.log(summary);
    app.exit(0);
  });
  ipcMain.on("failed", (_event, message) => {
    console.error(message);
    app.exit(1);
  });
  void win.loadFile(path.join(__dirname, "encode.html"), { query: { job: path.resolve(process.argv.at(-1)) } });
});
