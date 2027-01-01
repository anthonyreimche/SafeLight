// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What every page that changes its title or its theme shares.

(function (root) {
  "use strict";

  const calm = () => !root.matchMedia || root.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /** A word in the title leaves upwards and the next one arrives from below. */
  function changeWord(element, text, still) {
    if (element.textContent === text) return;
    if (still || calm()) {
      element.textContent = text;
      return;
    }
    const gone = { transform: "translateY(-.28em)", opacity: 0 };
    const waiting = { transform: "translateY(.28em)", opacity: 0 };
    const here = { transform: "none", opacity: 1 };
    element.animate([here, gone], { duration: 150, easing: "ease-in" }).onfinish = () => {
      element.textContent = text;
      element.animate([waiting, here], { duration: 220, easing: "cubic-bezier(.2,0,0,1)" });
    };
  }

  /** The page takes on a theme, and a control style when one is named. */
  function wear(skin, controls) {
    const body = root.document.body;
    body.dataset.skin = skin;
    if (controls) body.dataset.controls = controls;
  }

  root.SafelightLook = { changeWord, wear };
  if (root.document) root.document.documentElement.classList.remove("no-script");
})(typeof window === "undefined" ? globalThis : window);
