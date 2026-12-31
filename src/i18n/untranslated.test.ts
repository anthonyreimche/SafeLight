// @vitest-environment node
// Text a person reads goes through the catalogue. This reads the source for text
// that doesn't: words between JSX tags, in the attributes that are shown or read
// out, and in what Safelight's dialogs and notices are given. It can't see text
// that reaches the screen by another way, such as a constant.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Not the app's interface: `slu`, its engine, the development tools. */
const ELSEWHERE = /^(cli|dev|engine|test|types|extensions\/devtools)\//;

/** Files whose text is still English. Take a file off once it is translated; a
 *  new one isn't added. */
const STILL_ENGLISH: readonly string[] = [
  "App.tsx",
  "extensions/AllowedPrograms.tsx",
  "extensions/AllowedSockets.tsx",
  "extensions/DiscontinuedBar.tsx",
  "extensions/ExtensionDetail.tsx",
  "extensions/ExtensionManagerPanel.tsx",
  "extensions/ExtensionSecurityBanner.tsx",
  "extensions/KitPage.tsx",
  "extensions/KitShelf.tsx",
  "extensions/ReleaseNotes.tsx",
  "extensions/Screenshots.tsx",
  "extensions/SettingsFieldList.tsx",
  "extensions/Slot.tsx",
  "extensions/StoreCards.tsx",
  "extensions/StoreIndex.tsx",
  "extensions/StoreRail.tsx",
  "extensions/TrustBadges.tsx",
  "extensions/dialog-host.tsx",
  "extensions/install-gate.ts",
  "main.tsx",
  "modules/develop/DevelopCanvas.tsx",
  "modules/develop/MissingAdjustmentsNotice.tsx",
  "modules/develop/ProcessingUpdateControl.tsx",
  "modules/develop/view-toggles.tsx",
  "modules/library/CopySettingsDialog.tsx",
  "state/catalog-store.ts",
  "ui/DisplayTransformControl.tsx",
  "ui/PhotoMetadataControl.tsx",
  "ui/SurroundControl.tsx",
  "ui/ZoomControls.tsx",
  "ui/components/ErrorBoundary.tsx",
  "ui/components/EssentialsNotice.tsx",
  "ui/components/GraphicsKeepNotice.tsx",
  "ui/components/GraphicsNotice.tsx",
  "ui/components/GraphicsRevertNotice.tsx",
  "ui/components/Histogram.tsx",
  "ui/components/LayoutExtensionsEditor.tsx",
  "ui/components/ModuleView.tsx",
  "ui/components/ShortcutClashNotice.tsx",
  "ui/components/ShortcutField.tsx",
  "ui/components/SoftwareRenderingNotice.tsx",
  "ui/components/SupersededNotice.tsx",
  "ui/components/WorkspaceLockBar.tsx",
  "ui/components/WorkspaceLockEditor.tsx",
  "update/UpdateBanner.tsx",
  "whats-new/WhatsNewDialog.tsx",
  "workspace/apply.ts",
];

/** Names, the same in every language. */
const NAMES = /\b(Safelight|SAFELIGHT|GitHub|Electron|Chromium|RAW|Aa|px)\b/g;

const SHOWN_ATTRIBUTES = new Set(["title", "aria-label", "ariaLabel", "placeholder", "label", "alt", "hint", "tooltip"]);
const SHOWING_CALLS = new Set(["alertDialog", "confirmDialog", "choiceDialog", "notifyCore", "setCantShow"]);
const SHOWN_IN_CALLS = new Set(["title", "message", "label", "confirmLabel", "cancelLabel"]);
const SHOWN_STATE = new Set(["openError", "saveError", "storageNotice"]);

const hasWords = (text: string): boolean => /\p{L}{2,}/u.test(text.replace(NAMES, ""));

const nameOf = (node: ts.Node): string => (ts.isIdentifier(node) || ts.isStringLiteralLike(node) ? node.text : "");

/** Every literal text `node` can come to: through conditions, `??`, templates and
 *  joined strings, but not into a call's arguments, a comparison or a JSX child. */
function literalTexts(node: ts.Node): ts.Node[] {
  if (ts.isStringLiteralLike(node)) return hasWords(node.text) ? [node] : [];
  if (ts.isTemplateExpression(node)) {
    const own = [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(" ");
    return hasWords(own) ? [node] : node.templateSpans.flatMap((span) => literalTexts(span.expression));
  }
  if (ts.isConditionalExpression(node)) return [...literalTexts(node.whenTrue), ...literalTexts(node.whenFalse)];
  if (ts.isBinaryExpression(node)) {
    const passes = [
      ts.SyntaxKind.PlusToken,
      ts.SyntaxKind.QuestionQuestionToken,
      ts.SyntaxKind.BarBarToken,
      ts.SyntaxKind.AmpersandAmpersandToken,
    ];
    return passes.includes(node.operatorToken.kind) ? [...literalTexts(node.left), ...literalTexts(node.right)] : [];
  }
  if (ts.isParenthesizedExpression(node) || ts.isJsxExpression(node))
    return node.expression ? literalTexts(node.expression) : [];
  return [];
}

/** The texts a dialog's or notice's options object shows, its buttons' too. */
function optionTexts(node: ts.Node): ts.Node[] {
  if (ts.isArrayLiteralExpression(node)) return node.elements.flatMap(optionTexts);
  if (!ts.isObjectLiteralExpression(node)) return literalTexts(node);
  return node.properties.flatMap((property) => {
    if (!ts.isPropertyAssignment(property)) return [];
    const name = nameOf(property.name);
    if (SHOWN_IN_CALLS.has(name)) return literalTexts(property.initializer);
    return name === "choices" || name === "action" ? optionTexts(property.initializer) : [];
  });
}

/** The untranslated texts in `code`, as "line: text". */
export function untranslated(file: string, code: string): string[] {
  const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
  const found: ts.Node[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node) && hasWords(node.text)) found.push(node);
    else if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) found.push(...literalTexts(node));
    else if (ts.isJsxAttribute(node) && node.initializer && SHOWN_ATTRIBUTES.has(node.name.getText(source)))
      found.push(...literalTexts(node.initializer));
    else if (ts.isPropertyAssignment(node) && SHOWN_STATE.has(nameOf(node.name)))
      found.push(...literalTexts(node.initializer));
    else if (ts.isCallExpression(node) && SHOWING_CALLS.has(nameOf(node.expression)))
      // notifyCore's first argument is the notice's id.
      found.push(...node.arguments.slice(nameOf(node.expression) === "notifyCore" ? 1 : 0).flatMap(optionTexts));
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found.map((node) => {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    return `${line}: ${node.getText(source).replace(/\s+/g, " ").trim().slice(0, 100)}`;
  });
}

const sourceFiles = (readdirSync(SRC, { recursive: true }) as string[])
  .map((file) => file.split(path.sep).join("/"))
  .filter((file) => /\.tsx?$/.test(file) && !/\.(test|spec|fixtures|test-support|d)\.tsx?$/.test(file))
  .filter((file) => !ELSEWHERE.test(file));

describe("reading the source for untranslated text", () => {
  const texts = (code: string) => untranslated("Probe.tsx", code).map((found) => found.replace(/^\d+: /, ""));

  it("finds text between tags, in shown attributes, dialogs and notices", () => {
    expect(texts("<p>Hello there</p>")).toEqual(["Hello there"]);
    expect(texts('<p>{busy ? "Installing…" : t("a.b")}</p>')).toEqual(['"Installing…"']);
    expect(texts("<p title={`Zoom to ${n}`} />")).toEqual(["`Zoom to ${n}`"]);
    expect(texts('alertDialog({ title: "Rename photo", message: reason })')).toEqual(['"Rename photo"']);
    expect(texts('choiceDialog({ choices: [{ value: "keep", label: "Keep it" }] })')).toEqual(['"Keep it"']);
    expect(texts('notifyCore("moved", "It moved")')).toEqual(['"It moved"']);
    expect(texts('set({ openError: failed ? "It failed" : null })')).toEqual(['"It failed"']);
  });

  it("passes over keys, names, symbols and what isn't shown", () => {
    expect(texts('<p title={t("a.b")} className="flex gap-1">{t("a.c")} · {count}% Safelight</p>')).toEqual([]);
    expect(texts('<p title={mode === "dark" ? t("a.b") : undefined}>{open && <b />}</p>')).toEqual([]);
    expect(texts('confirmDialog({ title: t("a.b"), variant: "danger" })')).toEqual([]);
    expect(texts('console.warn("it could not be read"); throw new Error("not a photo")')).toEqual([]);
  });
});

describe("the interface's source", () => {
  const byFile = new Map(
    sourceFiles.map((file) => [file, untranslated(file, readFileSync(path.join(SRC, file), "utf8"))]),
  );

  it("shows no text outside the catalogue (src/i18n/locales)", () => {
    const found = [...byFile].flatMap(([file, texts]) =>
      STILL_ENGLISH.includes(file) ? [] : texts.map((text) => `${file}:${text}`),
    );
    expect(found).toEqual([]);
  });

  it("lists as still English only files that are", () => {
    expect(STILL_ENGLISH.filter((file) => !byFile.get(file)?.length)).toEqual([]);
  });
});
