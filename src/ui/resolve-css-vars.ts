// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Theme variables as the browser computes them, for drawing that can't read a
// `var()` (a canvas's fillStyle, font, shadowColor).

/** How a variable's value is computed: through a probe's `color`, `box-shadow`
 *  or `font-size`, or `raw`, as the cascade gives it with its variables
 *  substituted. */
export type ResolveAs = "color" | "box-shadow" | "font-size" | "raw";

const VAR_NAME = /^var\((--[\w-]+)\)$/;
const SRGB_FN = /^color\(srgb ([\d.e+-]+) ([\d.e+-]+) ([\d.e+-]+)(?: \/ ([\d.e+-]+))?\)$/;

/** A relative colour computes to `color(srgb …)`, where core's own colours
 *  compute to `rgb()`; an in-gamut one is written the same way, so a caller
 *  that parses or compares colours sees one form. */
function legacySrgb(colour: string): string {
  const m = SRGB_FN.exec(colour);
  if (!m) return colour;
  const channels = [m[1], m[2], m[3]].map(Number);
  if (channels.some((c) => !(c >= 0 && c <= 1))) return colour;
  const [r, g, b] = channels.map((c) => Math.round(c * 255));
  const alpha = m[4] === undefined ? 1 : Number(m[4]);
  return alpha >= 1 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/** Each `var(--name)` in `vars`, computed on `el` (the document root by
 *  default). A custom property's computed value still holds what the theme
 *  wrote, a relative colour or a `color-mix()`, so a probe computes it the way
 *  a real property would. A value the probe property rejects stays raw; an
 *  undefined variable gives "". */
export function resolveCssVars<K extends string>(
  vars: Readonly<Record<K, string>>,
  as: (key: K) => ResolveAs,
  el?: Element,
): Record<K, string> {
  const doc = el?.ownerDocument ?? document;
  const view = doc.defaultView ?? window;
  const source = view.getComputedStyle(el ?? doc.documentElement);
  const probe = doc.createElement("span");
  probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none";
  (doc.body ?? doc.documentElement).appendChild(probe);
  const out = {} as Record<K, string>;
  try {
    for (const key of Object.keys(vars) as K[]) {
      const name = VAR_NAME.exec(vars[key])?.[1];
      const raw = name ? source.getPropertyValue(name).trim() : "";
      const property = as(key);
      if (!raw || property === "raw") {
        out[key] = raw;
        continue;
      }
      probe.style.setProperty(property, raw);
      const computed = probe.style.getPropertyValue(property)
        ? view.getComputedStyle(probe).getPropertyValue(property)
        : raw;
      out[key] = property === "color" ? legacySrgb(computed) : computed;
      probe.style.removeProperty(property);
    }
  } finally {
    probe.remove();
  }
  return out;
}

function sameValues<T extends object>(a: T, b: T): boolean {
  const keys = Object.keys(a) as (keyof T)[];
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
}

export interface RootStyleStore<T> {
  subscribe(listener: () => void): () => void;
  getSnapshot(): T;
}

/** A `useSyncExternalStore` source for values read from the root's styles.
 *  Themes, accessibility layers, Larger text and the window material all write
 *  the root's `style` or `class`, so one observer of those re-reads after any
 *  of them has finished writing, rather than on the store change that precedes
 *  the write. The snapshot keeps its identity until a value differs. */
export function createRootStyleStore<T extends object>(read: () => T): RootStyleStore<T> {
  const listeners = new Set<() => void>();
  let observer: MutationObserver | null = null;
  let snapshot: T | null = null;

  const refresh = (): T => {
    const next = read();
    if (!snapshot || !sameValues(snapshot, next)) snapshot = next;
    return snapshot;
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      if (!observer) {
        observer = new MutationObserver(() => {
          const before = snapshot;
          if (refresh() !== before) for (const l of [...listeners]) l();
        });
        observer.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class"] });
        const before = snapshot;
        if (refresh() !== before) listener();
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          observer?.disconnect();
          observer = null;
        }
      };
    },
    getSnapshot() {
      return observer && snapshot ? snapshot : refresh();
    },
  };
}
