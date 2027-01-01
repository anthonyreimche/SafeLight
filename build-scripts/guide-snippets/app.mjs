// Drives a running Safelight over the Chrome DevTools protocol and films it:
// real pointer and key input, the window's pictures as they are drawn, and a
// record of where the pointer was, which is drawn on afterwards because the
// pictures don't include it.

import fs from "node:fs";
import path from "node:path";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now() / 1000;
const POINTER_STEP_MS = 16;

/** Runs in the page: the smallest visible element that answers to `want`. */
function locate(want) {
  const norm = (s) => (s ?? "").replace(/\s+/g, " ").trim().toLowerCase();
  const wanted = norm(want.text);
  const found = [];
  for (const el of document.querySelectorAll(want.css ?? "button,[role],a,label,input,select,summary,span,div,h1,h2,h3,p")) {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) continue;
    if (want.text !== undefined) {
      const names = [el.getAttribute("aria-label"), el.getAttribute("title"), el.textContent].map(norm);
      if (!names.some((n) => (want.starts ? n.startsWith(wanted) : n === wanted))) continue;
    }
    if (getComputedStyle(el).visibility === "hidden") continue;
    found.push({ el, r });
  }
  if (!want.css) found.sort((a, b) => a.r.width * a.r.height - b.r.width * b.r.height);
  const hit = found[want.nth ?? 0];
  if (!hit) return null;
  const { left, top, width, height } = hit.el.getBoundingClientRect();
  const onTop = document.elementFromPoint(left + width / 2, top + height / 2);
  const reachable = onTop !== null && (hit.el.contains(onTop) || onTop.contains(hit.el));
  if (want.centre) hit.el.scrollIntoView({ block: "center" });
  if (!reachable && want.scroll) hit.el.scrollIntoView({ block: "center", behavior: "smooth" });
  return { x: left, y: top, width, height, reachable };
}

export class App {
  static async connect(port) {
    const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    const page = list.find((t) => t.type === "page" && t.url.startsWith("app://") && !/engine|\?/.test(t.url));
    if (!page) throw new Error(`No Safelight window answers on port ${port}.`);
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = () => reject(new Error("The Safelight window refused the connection."));
    });
    return new App(ws);
  }

  constructor(ws) {
    this.ws = ws;
    this.next = 1;
    this.waiting = new Map();
    this.film = null;
    this.at = { x: 0, y: 0 };
    ws.onmessage = (e) => this.receive(JSON.parse(e.data));
  }

  receive(message) {
    if (message.method === "Page.screencastFrame") return this.keepFrame(message.params);
    const w = this.waiting.get(message.id);
    if (!w) return;
    this.waiting.delete(message.id);
    if (message.error) w.reject(new Error(message.error.message));
    else w.resolve(message.result);
  }

  send(method, params = {}) {
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.ws.close();
  }

  async evaluate(expression) {
    const r = await this.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }

  /** Restart on the Welcome screen as somebody new sees it: no open project, no recent ones. */
  async toWelcome() {
    await this.evaluate("setTimeout(() => location.reload(), 50), true");
    await sleep(1500);
    await this.find({ text: "Open Folder…" }, 60_000);
    await sleep(1500);
    while (await this.evaluate(`(${locate})({ css: '[title="Remove from recents"]' }) !== null`)) {
      await this.evaluate(`document.querySelector('[title="Remove from recents"]').click()`);
      await sleep(300);
    }
  }

  // ── filming ───────────────────────────────────────────────────────────────

  async resize({ width, height, scale }) {
    await this.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
    await this.send("Emulation.setFocusEmulationEnabled", { enabled: true });
    this.view = { width, height, scale };
    await sleep(800);
  }

  async roll(dir) {
    fs.mkdirSync(dir, { recursive: true });
    this.film = { dir, start: now(), end: 0, frames: [], cuts: [], steps: [], pointer: [{ t: now(), ...this.at, down: false }] };
    await this.send("Page.enable");
    const { width, height, scale } = this.view;
    await this.send("Page.startScreencast", {
      format: "jpeg",
      quality: 96,
      maxWidth: Math.round(width * scale),
      maxHeight: Math.round(height * scale),
      everyNthFrame: 1,
    });
  }

  keepFrame({ data, metadata, sessionId }) {
    void this.send("Page.screencastFrameAck", { sessionId });
    if (!this.film) return;
    const file = `${String(this.film.frames.length).padStart(5, "0")}.jpg`;
    fs.writeFileSync(path.join(this.film.dir, file), Buffer.from(data, "base64"));
    this.film.frames.push({ t: metadata.timestamp ?? now(), file });
  }

  async stop() {
    const film = this.film;
    film.end = now();
    await this.send("Page.stopScreencast");
    this.film = null;
    fs.writeFileSync(path.join(film.dir, "film.json"), JSON.stringify({ ...film, view: this.view }));
    return film;
  }

  /** Do something that isn't part of a snippet: a download, a long wait. */
  async offCamera(work) {
    const from = now();
    await work();
    this.film?.cuts.push({ from, to: now() });
  }

  /**
   * The next step begins here, and the one before it ends. `crop` is the part of
   * the window its snippet shows, or a function that gets the window ready off
   * camera and returns that.
   */
  async step(id, crop) {
    await sleep(500);
    let area = crop;
    if (typeof crop === "function") await this.offCamera(async () => (area = await crop()));
    const { width, height } = this.view;
    const x = Math.max(0, Math.min(area.x, width - area.width));
    const y = Math.max(0, Math.min(area.y, height - area.height));
    this.film.steps.push({ id, t: now(), crop: { ...area, x, y } });
    await sleep(400);
  }

  /** A click that the next step begins with the result of, without the usual wait. */
  async clickInto(want, id, crop) {
    await this.point(want);
    await sleep(220);
    await this.press();
    this.film.steps.push({ id, t: now(), crop });
  }

  hold(ms) {
    return sleep(ms);
  }

  // ── pointer and keys ──────────────────────────────────────────────────────

  async find(want, timeout = 15_000) {
    const until = Date.now() + timeout;
    for (;;) {
      const r = await this.evaluate(`(${locate})(${JSON.stringify(want)})`);
      if (r) return r;
      if (Date.now() > until) throw new Error(`Nothing on screen answers to ${JSON.stringify(want)}.`);
      await sleep(150);
    }
  }

  async gone(want, timeout = 60_000) {
    const until = Date.now() + timeout;
    while (await this.evaluate(`(${locate})(${JSON.stringify(want)}) !== null`)) {
      if (Date.now() > until) throw new Error(`${JSON.stringify(want)} is still on screen.`);
      await sleep(150);
    }
  }

  /** Wait until the Library shows `count` photos, each with its picture. */
  async thumbnails(count, timeout = 120_000) {
    const until = Date.now() + timeout;
    const shown = `[...document.querySelectorAll("[data-photo-id] img")].filter((i) => i.naturalWidth > 0).length`;
    while ((await this.evaluate(shown)) < count) {
      if (Date.now() > until) throw new Error("The Library didn't fill.");
      await sleep(200);
    }
  }

  async mouse(type, down, extra = {}) {
    const { x, y } = this.at;
    this.film?.pointer.push({ t: now(), x, y, down });
    await this.send("Input.dispatchMouseEvent", { type, x, y, button: down || type === "mouseReleased" ? "left" : "none", buttons: down ? 1 : 0, ...extra });
  }

  async glide(x, y, down = false, ms) {
    const from = this.at;
    const far = Math.hypot(x - from.x, y - from.y);
    const length = ms ?? Math.min(1000, 350 + far * 0.7);
    const started = Date.now();
    for (;;) {
      const k = Math.min(1, (Date.now() - started) / length);
      const eased = k * k * (3 - 2 * k);
      this.at = { x: from.x + (x - from.x) * eased, y: from.y + (y - from.y) * eased };
      await this.mouse("mouseMoved", down);
      if (k === 1) return;
      await sleep(POINTER_STEP_MS);
    }
  }

  /** Scroll something to the middle at once; returns where it is then. */
  async reveal(want) {
    await this.find(want);
    await this.evaluate(`(${locate})(${JSON.stringify({ ...want, centre: true })})`);
    await sleep(500);
    return this.find(want);
  }

  /** Move onto something found on screen; `fx`, `fy` say where on it, from 0 to 1. */
  async point(want, { fx = 0.5, fy = 0.5 } = {}) {
    let r = await this.find({ ...want, scroll: true });
    while (!r.reachable) {
      await sleep(700);
      const settled = await this.find(want);
      if (settled.y === r.y && !settled.reachable) throw new Error(`Something covers ${JSON.stringify(want)}.`);
      r = settled;
    }
    await this.glide(r.x + r.width * fx, r.y + r.height * fy);
    return r;
  }

  async press(clickCount = 1, modifiers = 0) {
    await this.mouse("mousePressed", true, { clickCount, modifiers });
    await sleep(90);
    await this.mouse("mouseReleased", false, { clickCount, modifiers });
  }

  async click(want, { modifiers, ...where } = {}) {
    await this.point(want, where);
    await sleep(220);
    await this.press(1, modifiers);
    await sleep(350);
  }

  async doubleClick(want, where) {
    await this.point(want, where);
    await sleep(220);
    await this.press(1);
    await sleep(60);
    await this.press(2);
    await sleep(350);
  }

  /** Hold the button and carry the pointer through each [dx, dy] in turn. */
  async drag(...steps) {
    await this.mouse("mousePressed", true, { clickCount: 1 });
    await sleep(120);
    for (const [dx, dy] of steps) {
      await this.glide(this.at.x + dx, this.at.y + dy, true, 1100);
      await sleep(250);
    }
    await this.mouse("mouseReleased", false, { clickCount: 1 });
    await sleep(800);
  }

  async key(key, { code, keyCode, modifiers = 0 } = {}) {
    const upper = key.length === 1 ? key.toUpperCase() : key;
    const digit = /^\d$/.test(key);
    const event = {
      key,
      code: code ?? (digit ? `Digit${key}` : key.length === 1 ? `Key${upper}` : key),
      windowsVirtualKeyCode: keyCode ?? upper.charCodeAt(0),
      modifiers,
    };
    await this.send("Input.dispatchKeyEvent", { type: "keyDown", ...event, ...(key.length === 1 && !modifiers ? { text: key } : {}) });
    await sleep(60);
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", ...event });
    await sleep(300);
  }

  async type(text) {
    for (const ch of text) {
      await this.send("Input.insertText", { text: ch });
      await sleep(70 + Math.random() * 50);
    }
  }
}
