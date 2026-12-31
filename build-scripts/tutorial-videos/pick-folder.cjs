// Loaded into Safelight with NODE_OPTIONS=--require=<this file> while filming.
// The system's folder window can't be filmed or driven, so it answers at once
// with the folder named in the file at TUTORIAL_FOLDER_FILE.
const fs = require("node:fs");
const Module = require("node:module");

const load = Module._load;
let ready = false;
Module._load = function (request, ...rest) {
  const loaded = load.call(this, request, ...rest);
  if (request === "electron" && !ready && loaded?.dialog) {
    ready = true;
    const ask = loaded.dialog.showOpenDialog.bind(loaded.dialog);
    loaded.dialog.showOpenDialog = async (...args) => {
      const file = process.env.TUTORIAL_FOLDER_FILE;
      if (!file || !fs.existsSync(file)) return ask(...args);
      return { canceled: false, filePaths: [fs.readFileSync(file, "utf8").trim()] };
    };
  }
  return loaded;
};
