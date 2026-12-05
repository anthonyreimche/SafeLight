// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// JSON as a project's history writes it, so the same value always gives the
// same bytes and a change shows as few lines as it can: keys sorted at every
// depth, two-space indent, "\n" line endings and one at the end. An array of a
// few plain values sits on one line; a longer one, or one holding objects, has
// an item per line, where an item holding only plain values is written on its
// line and anything deeper is opened out. So a slider move is one line, and a
// brush stroke the lines of the dabs it added. Numbers are written as
// JSON.stringify writes them and never rounded, so what is read back is the
// same double; -0 is written 0.

type Plain = string | number | boolean | null;

const INLINE_ARRAY = 8;

function isPlain(value: unknown): value is Plain {
  return value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean";
}

function plainText(value: Plain): string {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error(`A history can't hold the number ${value}`);
    return Object.is(value, -0) ? "0" : JSON.stringify(value);
  }
  return JSON.stringify(value);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function keysOf(value: Record<string, unknown>, order?: readonly string[]): string[] {
  const keys = Object.keys(value).filter((key) => value[key] !== undefined);
  if (!order) return keys.sort();
  const rank = (key: string) => {
    const at = order.indexOf(key);
    return at < 0 ? order.length : at;
  };
  return keys.sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
}

/** Holds plain values only, one level deep: written on one line. */
function isFlat(value: unknown): boolean {
  if (isPlain(value)) return true;
  if (Array.isArray(value)) return value.every(isPlain);
  if (isObject(value)) return Object.values(value).every((v) => v === undefined || isPlain(v));
  return false;
}

function compact(value: unknown): string {
  if (isPlain(value)) return plainText(value);
  if (Array.isArray(value)) return `[${value.map((item) => (item === undefined ? "null" : compact(item))).join(",")}]`;
  if (isObject(value)) return `{${keysOf(value).map((key) => `${JSON.stringify(key)}:${compact(value[key])}`).join(",")}}`;
  throw new Error(`A history can't hold a ${typeof value}`);
}

function write(value: unknown, indent: string, order?: readonly string[]): string {
  if (isPlain(value)) return plainText(value);
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    if (value.length <= INLINE_ARRAY && value.every(isPlain)) return compact(value);
    const items = value.map((item) => {
      const v = item === undefined ? null : item;
      return `${inner}${isFlat(v) ? compact(v) : write(v, inner)}`;
    });
    return `[\n${items.join(",\n")}\n${indent}]`;
  }
  if (isObject(value)) {
    const keys = keysOf(value, order);
    if (keys.length === 0) return "{}";
    const lines = keys.map((key) => `${inner}${JSON.stringify(key)}: ${write(value[key], inner)}`);
    return `{\n${lines.join(",\n")}\n${indent}}`;
  }
  throw new Error(`A history can't hold a ${typeof value}`);
}

/** `value` as a history file's text. `order` puts the top-level keys it names
 *  first, in that order; the rest follow sorted. */
export function stableText(value: unknown, order?: readonly string[]): string {
  return `${write(value, "", order)}\n`;
}
