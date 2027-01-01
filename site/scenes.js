// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The one-screen pages, index.html and developers.html. A page holds its scenes:
//
//   <div class="scene" data-scene="night" data-skin="amber" data-controls="precise"
//        data-more="sky" data-less="noise" data-with="RAW Denoise, …">
//
// and shows one at a time. The title takes the scene's two words, the page its
// theme, and the side its list. Pictures wait in data-src until their scene is
// near. look.js comes first. data-tour on <main> names the scenes a first visit plays through, once.

(function (root) {
  "use strict";

  /** Letters and digits alone, so "z6ii" finds the Z 6 II. */
  function bare(text) {
    return String(text).toLowerCase().replace(/[^a-z0-9+]/g, "");
  }

  /** The camera that fits what was typed best: its own name first, then the shortest that holds it. */
  function findCamera(makers, typed) {
    const wanted = bare(typed);
    if (!wanted) return null;
    let best = null;
    for (const { maker, models } of makers) {
      for (const [model, result] of models) {
        const name = bare(model);
        if (!bare(maker + model).includes(wanted)) continue;
        const found = { name: `${maker} ${model}`, result: result || "listed", exact: name === wanted, length: name.length };
        if (!best || (found.exact && !best.exact) || (found.exact === best.exact && found.length < best.length)) best = found;
      }
    }
    return best && { name: best.name, result: best.result };
  }

  const ANSWERS = {
    raw: "tried, and opens.",
    preview: "tried, and shows the camera's preview only.",
    listed: "on the list, not tried yet.",
  };

  /** Every picture comes in two sizes. The half-size one is enough for `pixels` or fewer across. */
  const HALF = 1314;
  function sized(src, pixels) {
    return pixels > HALF ? src : src.replace(/\.avif$/, "-s.avif");
  }

  /** The picture of the panels for what the visitor chose. With the panels hidden, no slider shows. */
  function lookPicture({ colours, sliders, tools }) {
    return `img/looks/${colours}-${tools === "none" ? "stock" : sliders}-${tools}.avif`;
  }

  root.SafelightScenes = { findCamera, sized, lookPicture, ANSWERS };
  const document = root.document;
  if (!document) return;

  const find = (selector, within) => (within || document).querySelector(selector);
  const all = (selector, within) => Array.from((within || document).querySelectorAll(selector));
  const calm = root.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const look = root.SafelightLook;
  const stage = find(".stage");
  const scenes = all(".scene");
  const ids = scenes.map((scene) => scene.dataset.scene);
  const last = ids[ids.length - 1];
  const sceneOf = (id) => scenes[ids.indexOf(id)];
  const tour = (find("[data-tour]").dataset.tour || "").split(" ");
  const pace = Number(find("[data-tour]").dataset.pace) || 2500;
  let now = null;

  // ---- Pictures

  /** How many pixels across the window is on this screen. */
  const across = () => (root.innerWidth <= 1060 ? 736 : stage.clientWidth) * root.devicePixelRatio;

  function load(id) {
    const scene = sceneOf(id);
    if (!scene) return;
    for (const picture of all("img[data-src]", scene)) {
      picture.src = sized(picture.dataset.src, across());
      picture.removeAttribute("data-src");
    }
  }

  root.addEventListener("resize", () => {
    if (across() <= HALF) return;
    for (const picture of all('img[src$="-s.avif"]')) picture.src = picture.getAttribute("src").replace("-s.avif", ".avif");
  });

  // ---- Title

  function title(scene) {
    const promise = scene.dataset.more;
    find("#promise").hidden = !promise;
    find("#invitation").hidden = !!promise;
    if (!promise) return;
    look.changeWord(find("#more"), promise, !now);
    look.changeWord(find("#less"), scene.dataset.less, !now);
  }

  // ---- The side

  const folds = all(".fold");
  function open(group) {
    for (const fold of folds) {
      const on = fold.dataset.group === group;
      fold.classList.toggle("open", on);
      find("h2 button", fold).setAttribute("aria-expanded", on);
    }
  }

  const wear = (scene) => look.wear(scene.dataset.skin, scene.dataset.controls);

  // ---- Showing a scene

  let settling = 0;
  function show(id) {
    if (id === now || !sceneOf(id)) return;
    const scene = sceneOf(id);
    load(id);
    root.setTimeout(() => {
      load(ids[(ids.indexOf(id) + 1) % ids.length]);
      load(tour[tour.indexOf(id) + 1]);
    }, 400);
    title(scene);
    wear(scene);
    open(scene.dataset.group);
    for (const line of all(".with")) line.textContent = scene.dataset.with || "";
    for (const button of all("[data-show]")) button.setAttribute("aria-pressed", button.dataset.show === id);
    for (const other of scenes) other.classList.toggle("on", other === scene);
    // It arrives the way its title says it was, and becomes what was promised.
    if (!calm) {
      root.clearTimeout(settling);
      for (const other of scenes) other.classList.remove("before");
      scene.classList.add("before");
      settling = root.setTimeout(() => scene.classList.remove("before"), 1150);
    }
    now = id;
  }

  // ---- The tour. Anything the visitor does ends it.

  const pause = find(".pause");
  let turn = 0;
  let playing = false;
  function stop() {
    turn += 1;
    playing = false;
    pause.textContent = "Play";
  }
  function play() {
    const mine = (turn += 1);
    playing = true;
    pause.textContent = "Pause";
    const step = (index) => {
      if (mine !== turn) return;
      if (index === tour.length) return stop();
      show(tour[index]);
      root.setTimeout(() => step(index + 1), pace);
    };
    step(0);
  }

  function go(id) {
    stop();
    root.history.replaceState(null, "", "#" + id);
    show(id);
  }

  pause.addEventListener("click", () => (playing ? stop() : play()));
  for (const button of all("[data-show]")) button.addEventListener("click", () => go(button.dataset.show));
  for (const fold of folds) {
    find("h2 button", fold).addEventListener("click", () => {
      stop();
      if (fold.classList.contains("open")) open("");
      else if (fold.dataset.group === sceneOf(last).dataset.group) go(last);
      else open(fold.dataset.group);
    });
  }
  document.addEventListener("keydown", (event) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.target.matches("input")) return;
    go(ids[(ids.indexOf(now) + step + ids.length) % ids.length]);
  });
  root.addEventListener("hashchange", () => {
    const id = root.location.hash.slice(1);
    if (!sceneOf(id)) return;
    stop();
    show(id);
  });

  // ---- "Make it yours"

  const choosing = find(".look");
  if (choosing) {
    const light = root.matchMedia("(prefers-color-scheme: light)").matches;
    const chosen = { colours: light ? "ivory" : "graphite", sliders: "stock", tools: "right" };
    const yours = sceneOf(last);
    const panels = find(".panels", choosing);

    const choose = () => {
      yours.dataset.skin = chosen.colours;
      yours.dataset.controls = chosen.sliders;
      if (now === last) wear(yours);
      for (const button of all("[data-choice]")) button.setAttribute("aria-pressed", chosen[button.dataset.choice] === button.dataset.value);
      // The new panels take over once they can be drawn, and move the photo with them.
      const picture = lookPicture(chosen);
      const arrange = () => {
        if (picture !== lookPicture(chosen)) return;
        panels.src = sized(picture, across());
        choosing.dataset.tools = chosen.tools;
      };
      if (panels.hasAttribute("data-src")) {
        panels.dataset.src = picture;
        choosing.dataset.tools = chosen.tools;
        return;
      }
      const next = new root.Image();
      next.src = sized(picture, across());
      next.decode().then(arrange, arrange);
    };

    for (const button of all("[data-choice]")) {
      button.addEventListener("click", () => {
        stop();
        load(last);
        chosen[button.dataset.choice] = button.dataset.value;
        choose();
      });
    }
    choose();
  }

  // ---- "Is your camera here?" The list is in cameras.js.

  const camera = find("#camera");
  const cameras = root.SafelightCameras;
  if (camera && cameras) {
    const said = find("#camera-said");
    const count = (n) => n.toLocaleString("en-CA");
    const answer = () => {
      const found = findCamera(cameras.makers, camera.value);
      if (!bare(camera.value)) said.textContent = `${count(cameras.listed)} cameras listed, ${count(cameras.tried)} tried in Safelight.`;
      else if (found) said.textContent = `${found.name}: ${ANSWERS[found.result]}`;
      else said.replaceChildren("Not on the list. It may open all the same. ", find("#camera-ask").content.cloneNode(true));
    };
    camera.addEventListener("input", answer);
    answer();
  }

  // ---- The download button names the visitor's system, and the line under it the newest version.

  const release = root.SafelightRelease;
  const button = find("[data-download]");
  if (button && release) {
    release.detectTarget().then((target) => {
      const system = release.family(target);
      button.textContent = system ? `Download for ${system}` : "See the downloads";
      if (!system) return;
      return release.latest().then((newest) => {
        const file = release.fileFor(newest, target);
        if (!file) return;
        const others = ["Windows", "macOS", "Linux"].filter((name) => name !== system).join(" and ");
        find("[data-download-facts]").textContent = `${release.version(newest)}, ${Math.round(file.size / 1e6)} MB. Also ${others}.`;
      });
    }).catch(() => {});
  }

  // ---- Start

  const asked = root.location.hash.slice(1);
  if (sceneOf(asked)) {
    show(asked);
    stop();
  } else {
    show(ids[0]);
    if (calm) stop();
    else play();
  }
})(typeof window === "undefined" ? globalThis : window);
