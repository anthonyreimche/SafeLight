// @vitest-environment node
// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// A control a screen reader can't name is read as "button" or as its glyph, "↻"
// (#425). This reads the source for buttons drawn as a glyph alone and for fields,
// and wants a name on each. A title isn't one: the glyph is read in its place.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const FIELDS = new Set(["input", "select", "textarea"]);

type Element = ts.JsxElement | ts.JsxSelfClosingElement;

const openingOf = (el: Element) => (ts.isJsxElement(el) ? el.openingElement : el);
const tagOf = (el: Element) => openingOf(el).tagName.getText();

/** Named by an attribute, or possibly by one spread onto it. */
const isNamed = (el: Element): boolean =>
  openingOf(el).attributes.properties.some(
    (p) => ts.isJsxSpreadAttribute(p) || ["aria-label", "aria-labelledby", "aria-hidden"].includes(p.name.getText()),
  );

/** What `node` shows is known from the source, and none of it can be read out. */
function isGlyphs(node: ts.JsxChild): boolean {
  if (ts.isJsxText(node)) return !/[\p{L}\p{N}]/u.test(node.text);
  if (ts.isJsxExpression(node)) {
    const { expression } = node;
    if (!expression) return true;
    if (ts.isConditionalExpression(expression)) {
      return [expression.whenTrue, expression.whenFalse].every((e) => ts.isStringLiteralLike(e) && !/[\p{L}\p{N}]/u.test(e.text));
    }
    return ts.isStringLiteralLike(expression) && !/[\p{L}\p{N}]/u.test(expression.text);
  }
  if (ts.isJsxElement(node)) return node.children.every(isGlyphs);
  return tagOf(node as ts.JsxSelfClosingElement) === "svg";
}

function insideLabel(node: ts.Node): boolean {
  for (let n = node.parent; n; n = n.parent) if (ts.isJsxElement(n) && tagOf(n) === "label") return true;
  return false;
}

export function unnamedControls(file: string, code: string): string[] {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if ((ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) && !isNamed(node)) {
      const tag = tagOf(node);
      const glyphButton = tag === "button" && ts.isJsxElement(node) && node.children.every(isGlyphs);
      if (glyphButton || (FIELDS.has(tag) && !insideLabel(node))) {
        found.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1} <${tag}>`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("unnamedControls", () => {
  it.each([
    ["a glyph button", `<button title="Reload">↻</button>`, 1],
    ["a glyph in a span", `<button title="Close"><span>{"×"}</span></button>`, 1],
    ["a named glyph button", `<button aria-label="Reload">↻</button>`, 0],
    ["a button with words", `<button>Reload ↻</button>`, 0],
    ["a button whose words come from code", `<button>{t("common.save")}</button>`, 0],
    ["a bare field", `<input value={v} />`, 1],
    ["a field in its label", `<label><input value={v} />Width</label>`, 0],
    ["a named field", `<input aria-label="Width" />`, 0],
  ])("counts %s", (_, jsx, count) => {
    expect(unnamedControls("x.tsx", `const x = ${jsx};`)).toHaveLength(count);
  });
});

describe("the interface", () => {
  // Read here rather than in the test, whose time limit a busy computer can pass.
  const unnamed = (readdirSync(SRC, { recursive: true }) as string[])
    .map((f) => f.replaceAll("\\", "/"))
    .filter((f) => f.endsWith(".tsx") && !/\.test\.tsx$|test-support/.test(f))
    .flatMap((f) => unnamedControls(f, readFileSync(path.join(SRC, f), "utf8")));

  it("has a name on every glyph button and field", () => {
    expect(unnamed).toEqual([]);
  });
});
