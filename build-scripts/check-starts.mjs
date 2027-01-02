// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Starts a packaged Safelight with a profile of its own and checks that its window comes up
// and can draw: node build-scripts/check-starts.mjs <program> [processor, such as arm64]
//
// Needs Node 22. On Linux without a screen, run it under xvfb-run.

import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const START_LIMIT_MS = 120_000;
const ANSWER_LIMIT_MS = 10_000;

const [program, processor] = process.argv.slice(2);
if (!program) {
  console.error("check-starts: name the Safelight to start");
  process.exit(1);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const LOOK = `(() => {
  const gl = document.createElement("canvas").getContext("webgl2");
  const info = gl && gl.getExtension("WEBGL_debug_renderer_info");
  return {
    drawn: document.getElementById("root")?.childElementCount > 0,
    arch: window.safelightNative?.system.arch ?? null,
    graphics: gl ? gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) : null,
  };
})()`;

/** What the window shows, or why it can't be asked yet. */
async function look(port) {
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = pages.find((p) => p.type === "page" && p.url.startsWith("app://"));
  if (!page) throw new Error("no window yet");
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  try {
    return await new Promise((resolve, reject) => {
      setTimeout(() => reject(new Error("the window doesn't answer")), ANSWER_LIMIT_MS).unref();
      socket.onerror = () => reject(new Error("the window doesn't answer"));
      socket.onopen = () =>
        socket.send(JSON.stringify({ id: 1, method: "Runtime.evaluate", params: { expression: LOOK, returnByValue: true } }));
      socket.onmessage = (event) => {
        const { result, error } = JSON.parse(event.data);
        if (error || result.exceptionDetails) reject(new Error(error?.message ?? result.exceptionDetails.text));
        else resolve(result.result.value);
      };
    });
  } finally {
    socket.close();
  }
}

const profile = mkdtempSync(path.join(tmpdir(), "safelight-start-"));
const port = await freePort();
const env = { ...process.env, XDG_CONFIG_HOME: path.join(profile, "config") };
delete env.ELECTRON_RUN_AS_NODE;
// A test machine doesn't let Chromium's own sandbox start on Linux.
const sandbox = process.platform === "linux" ? ["--no-sandbox"] : [];
const app = spawn(program, [...sandbox, `--user-data-dir=${path.join(profile, "data")}`, `--remote-debugging-port=${port}`], {
  env,
  stdio: ["ignore", "inherit", "inherit"],
});
let ended = null;
app.once("error", (e) => (ended = e.message));
app.once("exit", (code, signal) => (ended ??= `it closed (${signal ?? code})`));

let seen = null;
let problem = "";
const deadline = Date.now() + START_LIMIT_MS;
while (!ended && Date.now() < deadline) {
  try {
    seen = await look(port);
    problem = !seen.drawn ? "its window stayed empty" : !seen.graphics ? "it has no WebGL2" : "";
    if (!problem) break;
  } catch (e) {
    problem = e.message;
  }
  await sleep(500);
}
if (ended) problem = ended;
else if (!problem && processor && seen.arch !== processor) problem = `it runs as ${seen.arch}, not ${processor}`;

if (!ended) {
  const closed = new Promise((resolve) => app.once("exit", resolve));
  app.kill();
  await Promise.race([closed, sleep(10_000)]);
}
try {
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
} catch {
  // A graphics process still closing holds its cache open; the folder is temporary.
}
console.log(problem ? `Safelight didn't start: ${problem}.` : `Safelight started on ${seen.arch}, drawing with ${seen.graphics}.`);
process.exit(problem ? 1 : 0);
