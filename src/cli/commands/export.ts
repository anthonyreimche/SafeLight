// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { statSync } from "node:fs";
import { extname, resolve } from "node:path";
import type { EngineEvent, ExportTarget, ExportWireSettings, LookOverride } from "@/engine/protocol";
import type { StandInKind } from "@/extensions/api/export";
import { PHOTO_OPTIONS } from "../args";
import {
  createExportTracker,
  engineError,
  isFrame,
  newRequestId,
  projectWire,
  tryOverrides,
  withLamp,
} from "../preview";
import { applyWorkingSet, buildSelectRequest, missingError, stdinPathsOf } from "../select";
import { CliError, type CommandSpec, type ParsedArgs, COMMAND } from "../types";
import { TRY_OPTION, requireTry } from "./shared";

const FORMATS = ["jpg", "png", "tiff", "webp"] as const;
const SPACES = ["srgb", "display-p3", "adobe-rgb", "prophoto-rgb"] as const;
const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".tif", ".tiff", ".webp"]);

function oneOf<T extends string>(flag: string, value: string, allowed: readonly T[]): T {
  const found = allowed.find((a) => a === value.toLowerCase());
  if (!found) throw new CliError(1, `--${flag} ${value} isn't one of ${allowed.join(", ")}.`);
  return found;
}

function numberIn(flag: string, value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    throw new CliError(1, `--${flag} takes a number from ${min} to ${max}.`);
  }
  return value;
}

/** Only what the person typed: the engine fills the rest from Preferences ▸ Export. */
export function exportSettings(args: ParsedArgs): ExportWireSettings {
  const o = args.options;
  const settings: ExportWireSettings = {};
  if (typeof o.format === "string") settings.format = oneOf("format", o.format === "jpeg" ? "jpg" : o.format, FORMATS);
  if (o.quality !== undefined) settings.quality = Math.round(numberIn("quality", o.quality, 1, 100));
  if (o["long-edge"] !== undefined) settings.longEdge = Math.round(numberIn("long-edge", o["long-edge"], 1, 100000));
  if (o.size !== undefined) {
    if (o.size !== "original") throw new CliError(1, `--size ${String(o.size)} isn't a size.`, "Use --size original, or --long-edge <px>.");
    if (settings.longEdge !== undefined) throw new CliError(1, "--size original and --long-edge disagree.");
    settings.longEdge = "original";
  }
  if (typeof o["colour-space"] === "string") settings.colourSpace = oneOf("colour-space", o["colour-space"], SPACES);
  if (o["bit-depth"] !== undefined) {
    if (o["bit-depth"] !== 8 && o["bit-depth"] !== 16) throw new CliError(1, "--bit-depth is 8 or 16.");
    settings.bitDepth = o["bit-depth"];
  }
  if (typeof o.name === "string") settings.nameTemplate = o.name;
  if (typeof o.existing === "string") settings.existing = oneOf("existing", o.existing, ["number", "replace"] as const);
  return settings;
}

function isDirectory(path: string): boolean {
  try { return statSync(path).isDirectory(); } catch { return false; }
}

export function exportTarget(output: unknown, cwd: string, photoCount: number): ExportTarget {
  if (output === undefined) return { kind: "dir", dir: cwd };
  if (typeof output !== "string" || output === "") throw new CliError(1, "-o takes a folder, a file name, or - for stdout.");
  if (output === "-") {
    if (photoCount !== 1) throw new CliError(1, `-o - writes one image, and this is ${photoCount}.`, "Name one photo, or use -o <folder>.");
    return { kind: "stdout" };
  }
  const path = resolve(cwd, output);
  const looksLikeFile = IMAGE_EXTENSIONS.has(extname(path).toLowerCase()) && !isDirectory(path);
  if (!looksLikeFile) return { kind: "dir", dir: path };
  if (photoCount !== 1) throw new CliError(1, `${output} is a file name, and there are ${photoCount} photos.`, "Use -o <folder>.");
  return { kind: "file", path };
}

interface PhotoResult {
  photo: string;
  ok: boolean;
  path?: string;
  width?: number;
  height?: number;
  colourSpace?: string;
  bytes?: number;
  standIn?: StandInKind;
  error?: string;
}

/** How a photo was exported, when that wasn't from its original in full. */
const MADE_FROM: Record<StandInKind, string> = {
  preview: "from the camera's preview: Safelight can't open the RAW yet.",
  decoder: "with a backup decoder: the usual one failed, so colours and detail may differ.",
  still: "as a still picture: the file isn't a photo.",
  smaller: "smaller than asked: it is too large for this computer to read or draw in full.",
  incomplete: "from what could be read: its file is cut short on disk, so part of the photo may be missing.",
};

export const exportPhotosCommand: CommandSpec = {
  verb: "export",
  group: "Output",
  summary: "Renders through Safelight's export, with Preferences ▸ Export as the defaults.",
  usage: "export <photos> [-o dir|file|-] [options]",
  examples: [
    `${COMMAND} export IMG_4021.ARW -o ~/out --format jpg --quality 90 --long-edge 3000`,
    `${COMMAND} export . --flag pick -o ../web --long-edge 2048`,
  ],
  options: [
    ...PHOTO_OPTIONS,
    { name: "output", alias: "o", kind: "string", summary: "A folder, a file, or - for stdout." },
    { name: "format", kind: "string", summary: "jpg, png, tiff or webp." },
    { name: "quality", kind: "number", summary: "1-100, for JPEG and WebP." },
    { name: "long-edge", kind: "number", summary: "The long edge in pixels." },
    { name: "size", kind: "string", summary: "original: full size." },
    { name: "colour-space", kind: "string", summary: "srgb, display-p3, adobe-rgb or prophoto-rgb." },
    { name: "bit-depth", kind: "number", summary: "8 or 16, for PNG and TIFF." },
    { name: "name", kind: "string", summary: "A filename template id an extension registered." },
    { name: "existing", kind: "string", summary: "When the file exists: number or replace." },
    TRY_OPTION,
  ],
  writes: false,
  ownsStop: true,
  async run(ctx, args) {
    const settings = exportSettings(args);
    requireTry(args);
    const request = applyWorkingSet(buildSelectRequest(args, args.positionals, await stdinPathsOf(ctx, args)), ctx.working);
    const selection = await ctx.select.read(request);
    const results: PhotoResult[] = [];
    const stops = ctx.stops;
    const startedAt = Date.now();
    try {
      const total = selection.groups.reduce((n, g) => n + g.photos.length, 0);
      if (total === 0 && selection.missing[0]) throw missingError(selection.missing[0]);
      if (total === 0) throw new CliError(2, "No photos to export.", "Name photos, or use --all.");
      for (const m of selection.missing) {
        const problem = missingError(m);
        results.push({ photo: m.spec, ok: false, error: problem.message });
        ctx.out.error({ message: problem.message, hint: problem.hint });
      }
      const target = exportTarget(args.options.output, ctx.env.cwd, total);
      if (target.kind === "stdout" && (ctx.env.isTTY.stdout || ctx.json)) {
        throw new CliError(1, "Not writing an image to the terminal.", `Redirect it: ${COMMAND} export IMG_4021.ARW -o - > out.jpg`);
      }
      const tracker = createExportTracker(
        selection.groups.flatMap((g) => g.photos.map((p) => ({ id: p.id, name: p.relPath.split(/[\/]/).pop() ?? p.relPath }))),
        target.kind === "dir" ? target.dir : undefined,
      );
      const showProgress = (): void => ctx.out.progress(tracker.snapshot("Exporting"));
      tracker.begin();

      for (const group of selection.groups) {
        if (stops?.signal.aborted) break;
        const project = group.session.project;
        const names = new Map(group.photos.map((p) => [p.id, p.relPath]));
        let overrides: LookOverride | undefined;
        if (args.assignments.length) {
          if (total > 1) throw new CliError(1, "--try renders one photo at a time.", "Name one photo.");
          overrides = await tryOverrides(
            { projects: ctx.projects, values: ctx.values, out: ctx.out, strict: ctx.strict },
            project,
            group.photos[0],
            args.assignments,
          );
        }
        const frames = new Map<number, Uint8Array>();
        const stdoutFrames: number[] = [];
        const events = ctx.engine().request({
          id: newRequestId(),
          type: "export",
          project: projectWire(project),
          photoIds: group.photos.map((p) => p.id),
          settings,
          target,
          overrides,
        }, stops);
        for await (const item of withLamp(ctx.out, "Starting the engine…", events)) {
          if (isFrame(item)) {
            frames.set(item.frame, item.bytes);
          } else if (item.type === "progress") {
            showProgress();
          } else if (item.type === "exported") {
            tracker.exported(item.photoId, { path: item.path, bytes: item.bytes });
            noteExported(item);
            showProgress();
          } else if (item.type === "error") {
            if (item.photoId === undefined) throw engineError(item);
            const photo = names.get(item.photoId) ?? item.photoId;
            results.push({ photo, ok: false, error: item.message });
            tracker.failed(item.photoId, item.message);
            ctx.out.error({ message: `${photo}: ${item.message}` });
            showProgress();
          }
        }
        for (const frame of stdoutFrames) {
          const bytes = frames.get(frame);
          if (!bytes) throw new CliError(3, "The engine finished without sending the image.");
          ctx.out.writeRaw(bytes);
        }

        function noteExported(item: Extract<EngineEvent, { type: "exported" }>): void {
          if (item.frame !== undefined) stdoutFrames.push(item.frame);
          const photo = names.get(item.photoId) ?? item.photoId;
          results.push({
            photo,
            ok: true,
            path: item.path,
            width: item.width,
            height: item.height,
            colourSpace: item.colourSpace,
            bytes: item.bytes,
            ...(item.standIn ? { standIn: item.standIn } : {}),
          });
          if (item.standIn) ctx.out.warn({ message: `${photo} was exported ${MADE_FROM[item.standIn]}` });
          if (item.path !== undefined && !ctx.json) {
            ctx.out.finished(ctx.out.exported({ path: item.path, width: item.width, height: item.height, colourSpace: item.colourSpace, bytes: item.bytes }));
          }
        }
      }
      ctx.out.progress(null);

      const failed = results.filter((r) => !r.ok);
      if (ctx.json) ctx.out.json({ slu: 1, photos: results });
      else if (total > 1 || ctx.out.options.caps?.rich.stdout === true) {
        const written = results.filter((r) => r.ok);
        ctx.out.print(ctx.out.exportSummary({
          exported: written.length,
          failed: failed.map((r) => ({ name: r.photo, error: r.error ?? "" })),
          ...(target.kind === "dir" && { folder: target.dir }),
          bytes: written.reduce((sum, r) => sum + (r.bytes ?? 0), 0),
          ms: Date.now() - startedAt,
        }));
      }
      if (stops?.signal.aborted) return { code: 130 };
      return { code: failed.length === 0 ? 0 : failed.length === results.length ? 2 : 6 };
    } finally {
      ctx.out.progress(null);
      await selection.close();
      await ctx.engine().shutdown();
    }
  },
};
