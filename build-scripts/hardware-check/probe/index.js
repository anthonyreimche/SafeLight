// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The hardware check's hands inside Safelight: an extension like any other, so
// it reads and does only what every extension can.

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? null;

async function until(test, limitMs, everyMs = 100) {
  const started = performance.now();
  while (!(await test())) {
    if (performance.now() - started > limitMs) throw new Error(`not reached within ${Math.round(limitMs / 1000)} s`);
    await sleep(everyMs);
  }
  return Math.round(performance.now() - started);
}

// A look that keeps the built-in stages at work, for the costliest ordinary frame.
const EDIT = {
  exposure: 0.4,
  contrast: 20,
  highlights: -50,
  shadows: 45,
  clarity: 25,
  texture: 20,
  dehaze: 15,
  vibrance: 20,
  sharpening: 60,
  luminanceNR: 30,
  colorNR: 30,
};

function graphics() {
  const gl = document.createElement("canvas").getContext("webgl2");
  if (!gl) return null;
  const names = gl.getExtension("WEBGL_debug_renderer_info");
  const found = {
    renderer: gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER),
    maxTexture: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    textureUnits: gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS),
    fragmentUniformVectors: gl.getParameter(gl.MAX_FRAGMENT_UNIFORM_VECTORS),
    colorBufferFloat: !!gl.getExtension("EXT_color_buffer_float"),
  };
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return found;
}

function createCheck(api) {
  const { useCatalogStore, useDevelopStore, useSettings } = api.stores;
  const native = window.safelightNative;
  const errors = [];
  const warnings = [];
  // A tool the graphics card refuses and a render that fails are logged, one as
  // an error or the other as a warning, so both lists go in the record.
  const listen = (level, list) => {
    const log = console[level];
    console[level] = (...args) => {
      list.push(args.map((a) => String(a?.message ?? a)).join(" ").slice(0, 300));
      log(...args);
    };
  };
  listen("error", errors);
  listen("warn", warnings);
  window.addEventListener("error", (e) => errors.push(String(e.message)));
  window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason?.message ?? e.reason)));

  // Reading the frame back waits for the graphics card to finish it.
  const drawAndRead = async () => {
    const started = performance.now();
    const frame = await api.develop.captureFloatFrame(useDevelopStore.getState().params, { maxEdge: 64 });
    return frame ? performance.now() - started : null;
  };

  // The mask point's frame says whether it came from the RAW or a stand-in.
  const onFinalSource = async (id) => {
    if (useDevelopStore.getState().photoId !== id) return false;
    const frame = await api.develop.captureFloatFrame(useDevelopStore.getState().params, { point: "mask", maxEdge: 64 });
    return frame?.finalSource === true && useDevelopStore.getState().sourceSize.width > 0;
  };

  return {
    photos: () => useCatalogStore.getState().photos.map((p) => ({ id: p.id, name: p.filename })),

    async about() {
      const settings = useSettings.getState();
      return {
        safelight: (await native?.appVersion()) ?? null,
        electron: native?.versions.electron ?? null,
        graphics: graphics(),
        webgl: (await native?.diagnostics?.gpuInfo())?.webgl ?? null,
        threads: navigator.hardwareConcurrency,
        screen: { width: screen.width, height: screen.height, dpr: devicePixelRatio },
        window: { width: innerWidth, height: innerHeight },
        extensions: ((await native?.plugins?.list()) ?? [])
          .filter((e) => e.id !== api.extensionId)
          .map((e) => `${e.id} ${e.version}`)
          .sort(),
        settings: {
          developMaxEdge: settings.developMaxEdge,
          developDynamicDetail: settings.developDynamicDetail,
          gpuSourceCacheBytes: settings.gpuSourceCacheBytes,
          developPrefetchNeighbors: settings.developPrefetchNeighbors,
          liveHistogram: settings.liveHistogram,
        },
      };
    },

    use: (patch) => api.appSettings.update(patch),

    async open(id, limitMs) {
      const started = performance.now();
      useCatalogStore.getState().setActivePhoto(id);
      api.navigation.goTo("develop");
      await until(() => onFinalSource(id), limitMs);
      const ms = Math.round(performance.now() - started);
      const { fullWidth, fullHeight } = useDevelopStore.getState().sourceSize;
      return { ms, width: fullWidth, height: fullHeight };
    },

    /** Edits as a slider drag does for `ms`, then draws and reads `reads` single edits. */
    async edit(ms, reads) {
      const store = useDevelopStore.getState();
      for (const [key, value] of Object.entries(EDIT)) store.setParam(key, value);
      const started = performance.now();
      while (performance.now() - started < ms) {
        store.setParam("exposure", Math.sin((performance.now() - started) / 400));
        await nextFrame();
      }
      const drawn = [];
      for (let i = 0; i < reads; i++) {
        store.setParam("exposure", 0.3 + i * 0.01);
        const took = await drawAndRead();
        if (took !== null) drawn.push(took);
      }
      store.setParam("exposure", EDIT.exposure);
      await store.commitEdit("Hardware check");
      const took = median(drawn);
      return { drawAndReadMs: took === null ? null : Math.round(took * 10) / 10, drawn: drawn.length, asked: reads };
    },

    /** Develop's 100% view, held for `ms` while its detail arrives. */
    async zoom(ms) {
      const press = (key) =>
        window.dispatchEvent(
          new KeyboardEvent("keydown", { key, code: `Digit${key}`, ctrlKey: true, bubbles: true, cancelable: true }),
        );
      const chosen = () =>
        document.querySelector('[role="radiogroup"][aria-label="Zoom"] [aria-checked="true"]')?.textContent?.trim() ?? null;
      press("1");
      await sleep(ms);
      const shown = chosen();
      const read = await drawAndRead();
      press("0");
      return { drawn: read !== null, shown };
    },

    /** One photo rendered as the Export panel would at full size. */
    async exportPhoto(id) {
      const photo = useCatalogStore.getState().photos.find((p) => p.id === id);
      const started = performance.now();
      const [made] = await api.export.renderPhotos([photo], { format: "image/jpeg", quality: 90, longEdge: null });
      return {
        ms: Math.round(performance.now() - started),
        width: made.width,
        height: made.height,
        bytes: made.blob?.size ?? 0,
        failure: made.failure ?? null,
        standIn: made.standIn ?? null,
        drawnWithout: made.stagesDrawnWithout ?? [],
      };
    },

    async health() {
      return {
        crashes: ((await native?.diagnostics?.crashes?.()) ?? []).map((c) => `${c.process}: ${c.reason}`),
        errors: [...errors],
        warnings: warnings.slice(-20),
      };
    },
  };
}

export function activate(api) {
  window.safelightHardwareCheck = createCheck(api);
}

export function deactivate() {
  delete window.safelightHardwareCheck;
}
