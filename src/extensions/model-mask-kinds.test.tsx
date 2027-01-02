// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.imageModels.registerMaskKind: one call makes a mask component kind drawn
// from a model's mask, with Edge and Feather, the model's download, and what
// the panel says while it looks; an extension's kinds naming one model share
// that, and every kind naming the file is named in the download's tooltip.
// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ComponentType } from "react";
import type { ImageModelMask, ImageModelSpec, MaskShape, ModelMaskKind } from "./api/image-models";
import type { CachedFile } from "./api/network";
import type { MaskComponentControlsProps, MaskComponentKindContribution } from "@/rendering/mask-component-kinds";
import type { Slider } from "@/ui/components/Slider";
import type { Owner } from "@/image-models/photo-masks";
import { DOWNLOAD, TIPS, covers, createModelMaskKinds, wordsFor, type ModelMaskKindDeps } from "./model-mask-kinds";
import { updateSettings } from "@/state/settings-store";
import { textIn } from "@/i18n/i18n.test-support";
import { declareExtensionLanguages, forgetExtensionMessages, loadExtensionMessages } from "@/i18n/extension-messages";

type SliderProps = Parameters<typeof Slider>[0];

const sliders: SliderProps[] = [];
vi.mock("@/ui/components/Slider", () => ({
  Slider: (props: SliderProps) => {
    sliders.push(props);
    return <div data-slider={props.label} title={props.title} />;
  },
}));

const MODEL: ImageModelSpec = {
  url: "https://huggingface.co/m/resolve/abc/model_fp16.onnx",
  sha256: "D39B897CEB16AE654C1731F3DBA0CF9B368D9CAE74B5A57459B455CC8BFEC402",
  bytes: 114_538_221,
  name: "Fine-edge subject model",
  inputSize: 1024,
  mean: [0.485, 0.456, 0.406],
  std: [0.229, 0.224, 0.225],
  activation: "sigmoid",
  backends: ["webgpu"],
};
const SUBJECT: ModelMaskKind = { name: "subject", label: "Select Subject", icon: "◉", model: MODEL, finds: "subject" };
const BACKGROUND: ModelMaskKind = { name: "background", label: "Select Background", icon: "◎", model: MODEL, finds: "subject", invert: true };
const SS: Owner = { id: "select-subject", folder: "select-subject" };
const SB: Owner = { id: "select-background", folder: "select-background" };
const WORDS = wordsFor("subject");

const halfMask = (): ImageModelMask => ({ width: 8, height: 4, data: Uint8Array.from({ length: 32 }, (_, i) => (i % 8 < 4 ? 255 : 0)), final: true });

interface FakeFile {
  status: "missing" | "ready";
  downloads: number;
  progress?: (received: number, total: number) => void;
  finish?: (error?: Error) => void;
  signal?: AbortSignal;
}

function rig(opts: { kept?: boolean } = {}) {
  const registered = new Map<string, MaskComponentKindContribution>();
  const kindListeners = new Set<() => void>();
  const files = new Map<string, FakeFile>();
  const masks = new Map<string, ImageModelMask | Error>();
  const asked: { owner: string; photoId: string }[] = [];
  const shaped: MaskShape[] = [];
  const refreshes: string[] = [];
  const unregistered: string[] = [];
  const openPhoto = { id: null as string | null };
  let held: Promise<void> | null = null;
  let open = () => {};
  const fileOf = (owner: Owner): FakeFile => {
    let file = files.get(owner.id);
    if (!file) {
      file = { status: opts.kept === false ? "missing" : "ready", downloads: 0 };
      files.set(owner.id, file);
    }
    return file;
  };
  const changed = () => kindListeners.forEach((l) => l());
  const deps: ModelMaskKindDeps = {
    photoMask: async (owner, photoId) => {
      asked.push({ owner: owner.id, photoId });
      if (held) await held;
      if (fileOf(owner).status === "missing") return null;
      const mask = masks.get(photoId);
      if (mask instanceof Error) throw mask;
      return mask ?? null;
    },
    shapeMask: async (mask, shape) => {
      shaped.push(shape);
      return mask.data.slice();
    },
    file: (owner): CachedFile => ({
      status: async () => fileOf(owner).status,
      download: ({ onProgress, signal } = {}) =>
        new Promise<void>((resolve, reject) => {
          const file = fileOf(owner);
          file.downloads++;
          file.signal = signal;
          file.progress = (r, t) => onProgress?.(r, t);
          file.finish = (error) => {
            if (error) return reject(error);
            file.status = "ready";
            resolve();
          };
          signal?.addEventListener("abort", () => reject(new DOMException("stopped", "AbortError")));
        }),
      load: async () => new ArrayBuffer(0),
      remove: async () => {},
    }),
    register: (owner, kind) => {
      registered.set(`${owner}.${kind.name}`, kind);
      changed();
    },
    unregister: (owner, name) => {
      unregistered.push(`${owner}.${name}`);
      registered.delete(`${owner}.${name}`);
      changed();
    },
    registeredControls: (owner, name) => registered.get(`${owner}.${name}`)?.Controls,
    onKindsChanged: (listener) => {
      kindListeners.add(listener);
      return () => void kindListeners.delete(listener);
    },
    refresh: (owner) => void refreshes.push(owner),
    useOpenPhoto: () => openPhoto.id,
  };
  const kinds = createModelMaskKinds(deps);
  return {
    kinds,
    registered,
    files,
    masks,
    asked,
    shaped,
    refreshes,
    unregistered,
    openPhoto,
    /** Drop `type` as the registry does when its extension stops. */
    sweep: (type: string) => {
      registered.delete(type);
      changed();
    },
    hold: () => {
      held = new Promise<void>((r) => (open = r));
      return () => {
        held = null;
        open();
      };
    },
  };
}

type Rig = ReturnType<typeof rig>;

const request = (values: Record<string, unknown>, photoId = "p1", signal = new AbortController().signal) => ({
  photoId,
  componentId: "c1",
  values,
  signal,
});

function draw(kind: MaskComponentKindContribution, values: Record<string, unknown> = { edge: 0, feather: 10 }) {
  const patches: Record<string, unknown>[] = [];
  const commits: string[] = [];
  const Controls = kind.Controls as ComponentType<MaskComponentControlsProps>;
  const view = render(<Controls values={values} setValues={(p) => void patches.push(p)} commit={(l) => void commits.push(l)} />);
  return { ...view, patches, commits };
}

beforeEach(() => {
  sliders.length = 0;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("registerMaskKind", () => {
  it("registers a kind Masking makes at once from its menus, starting at Edge 0 and Feather 10", () => {
    const r = rig();
    r.kinds.register(SS, SUBJECT);
    const kind = r.registered.get("select-subject.subject")!;
    expect(kind).toMatchObject({ name: "subject", label: "Select Subject", icon: "◉", commitLabel: "Select Subject" });
    expect(kind.create()).toEqual({ edge: 0, feather: 10 });
    expect(kind.onPoint).toBeUndefined();
    expect(kind.markers).toBeUndefined();
  });

  // At Edge 0 and Feather 10 half of a bright background's light stays beside
  // the subject once the mask darkens it: a rim all round.
  it("starts a kind that covers what is around the find over its edge, at Edge 3 and Feather 3", () => {
    const r = rig();
    r.kinds.register(SB, BACKGROUND);
    expect(r.registered.get("select-background.background")!.create()).toEqual({ edge: 3, feather: 3 });
  });

  it("refuses a model or a `finds` that is wrong, registering nothing", () => {
    const r = rig();
    expect(() => r.kinds.register(SS, { ...SUBJECT, model: { ...MODEL, inputSize: 7 } })).toThrow(TypeError);
    expect(() => r.kinds.register(SS, { ...SUBJECT, finds: " " })).toThrow(TypeError);
    expect(r.registered.size).toBe(0);
  });

  it("takes the kind back when asked, and stops its download", async () => {
    const r = rig({ kept: false });
    const stop = r.kinds.register(SS, SUBJECT);
    draw(r.registered.get("select-subject.subject")!);
    fireEvent.click(await screen.findByRole("button", { name: DOWNLOAD }));
    stop();
    expect(r.unregistered).toEqual(["select-subject.subject"]);
    expect(r.files.get("select-subject")!.signal?.aborted).toBe(true);
    await act(async () => {});
    expect(r.refreshes).toEqual([]);
  });

  it("lets go of its state when Masking no longer holds the kind, as when its extension stops", async () => {
    const r = rig({ kept: false });
    r.kinds.register(SS, SUBJECT);
    draw(r.registered.get("select-subject.subject")!);
    fireEvent.click(await screen.findByRole("button", { name: DOWNLOAD }));
    act(() => r.sweep("select-subject.subject"));
    expect(r.files.get("select-subject")!.signal?.aborted).toBe(true);
  });
});

describe("a kind's coverage", () => {
  let r: Rig;
  let kind: MaskComponentKindContribution;
  let background: MaskComponentKindContribution;
  beforeEach(() => {
    r = rig();
    r.kinds.register(SS, SUBJECT);
    r.kinds.register(SB, BACKGROUND);
    kind = r.registered.get("select-subject.subject")!;
    background = r.registered.get("select-background.background")!;
  });

  it("is the photo's mask drawn with the component's Edge and Feather, the complement for an inverted kind", async () => {
    r.masks.set("p1", halfMask());
    await expect(kind.coverage(request({ edge: 30, feather: 5 }))).resolves.toEqual({ width: 8, height: 4, data: halfMask().data });
    await background.coverage(request({ edge: -10 }));
    expect(r.asked).toEqual([
      { owner: "select-subject", photoId: "p1" },
      { owner: "select-background", photoId: "p1" },
    ]);
    expect(r.shaped).toEqual([
      { edge: 30, feather: 5, invert: false },
      { edge: -10, feather: 10, invert: true },
    ]);
  });

  it("reads values from presets or older files safely", async () => {
    r.masks.set("p1", halfMask());
    await kind.coverage(request({ edge: "lots", feather: 1000 }));
    expect(r.shaped[0]).toMatchObject({ edge: 0, feather: 100 });
  });

  it("covers nothing, offering the download, while nothing is kept and the model isn't downloaded", async () => {
    r.files.set("select-subject", { status: "missing", downloads: 0 });
    await expect(kind.coverage(request({}))).resolves.toBeNull();
    draw(kind);
    expect(await screen.findByRole("button", { name: DOWNLOAD })).toBeTruthy();
    expect(r.shaped).toEqual([]);
  });

  it("says why the model couldn't run, until dismissed, and covers nothing", async () => {
    r.masks.set("p1", new Error("“Fine-edge subject model” needs a graphics card Safelight can use."));
    await expect(kind.coverage(request({}))).resolves.toBeNull();
    draw(kind);
    expect(screen.getByText(/needs a graphics card/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(/needs a graphics card/)).toBeNull();
  });

  it("stops quietly when aborted", async () => {
    r.masks.set("p1", new Error("late"));
    const ac = new AbortController();
    const open = r.hold();
    const pending = kind.coverage(request({}, "p1", ac.signal));
    ac.abort();
    open();
    await expect(pending).resolves.toBeNull();
    draw(kind);
    expect(screen.queryByText("late")).toBeNull();
  });

  it("leaves nothing behind once its kind is taken back", async () => {
    const r2 = rig();
    const stop = r2.kinds.register(SS, SUBJECT);
    const k = r2.registered.get("select-subject.subject")!;
    r2.masks.set("p1", new Error("late"));
    const open = r2.hold();
    const pending = k.coverage(request({}));
    stop();
    open();
    await expect(pending).resolves.toBeNull();
    r2.kinds.register(SS, SUBJECT);
    draw(r2.registered.get("select-subject.subject")!);
    expect(screen.queryByText("late")).toBeNull();
  });
});

describe("a kind's panel", () => {
  it("has Edge and Feather sliders with their tooltips, each committed by the kind's label", async () => {
    const r = rig();
    r.kinds.register(SS, SUBJECT);
    const { patches, commits } = draw(r.registered.get("select-subject.subject")!, { edge: -20, feather: 15 });
    await act(async () => {});
    const [edge, feather] = sliders.slice(-2);
    expect(edge).toMatchObject({ label: "Edge", value: -20, min: -100, max: 100, step: 1, defaultValue: 0, title: TIPS.edge });
    expect(feather).toMatchObject({ label: "Feather", value: 15, min: 0, max: 100, step: 1, defaultValue: 10, title: TIPS.feather });
    expect(TIPS).toEqual({ edge: "Grow (right) or shrink (left) the selection's outline.", feather: "Softens the edge of the selection." });
    edge.onChange(30);
    edge.onCommit?.();
    feather.onChange(5);
    feather.onCommit?.();
    expect(patches).toEqual([{ edge: 30 }, { feather: 5 }]);
    expect(commits).toEqual(["Select Subject Edge", "Select Subject Feather"]);
  });

  it("has the sliders go back to what the kind starts from", async () => {
    const r = rig();
    r.kinds.register(SB, BACKGROUND);
    draw(r.registered.get("select-background.background")!, { edge: -20, feather: 15 });
    await act(async () => {});
    expect(sliders.slice(-2).map((s) => s.defaultValue)).toEqual([3, 3]);
  });

  it("lays its parts out 6 px apart, the sliders 2", async () => {
    const r = rig();
    r.kinds.register(SS, SUBJECT);
    const { container } = draw(r.registered.get("select-subject.subject")!);
    await act(async () => {});
    const outer = container.firstElementChild as HTMLElement;
    expect(outer.style.gap).toBe("6px");
    expect((outer.firstElementChild as HTMLElement).style.gap).toBe("2px");
  });

  it("offers the download once for every kind naming the file, says where it runs, and shows its progress", async () => {
    const r = rig({ kept: false });
    r.kinds.register(SS, SUBJECT);
    r.kinds.register(SB, BACKGROUND);
    draw(r.registered.get("select-subject.subject")!);
    const button = await screen.findByRole("button", { name: DOWNLOAD });
    expect(button.title).toBe(
      "Downloads the subject model (about 115 MB) once and keeps it, for Select Subject and Select Background alike. It runs on this computer's graphics card: your photos are never uploaded.",
    );
    fireEvent.click(button);
    const file = r.files.get("select-subject")!;
    expect(file.downloads).toBe(1);
    act(() => file.progress?.(57_269_110, 114_538_221));
    expect(screen.getAllByText(WORDS.downloading).length).toBeGreaterThan(0);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("50");
    await act(async () => file.finish?.());
    expect(screen.queryByRole("button", { name: DOWNLOAD })).toBeNull();
    expect(r.refreshes).toEqual(["select-subject"]);
  });

  it("names its own kind first among those sharing the file, whichever registered first", async () => {
    const r = rig({ kept: false });
    r.kinds.register(SB, BACKGROUND);
    r.kinds.register(SS, SUBJECT);
    draw(r.registered.get("select-subject.subject")!);
    expect((await screen.findByRole("button", { name: DOWNLOAD })).title).toContain("for Select Subject and Select Background alike");
  });

  it("names only itself when no other kind shares the file, and the processor when it may run there", async () => {
    const r = rig({ kept: false });
    r.kinds.register(SS, { ...SUBJECT, model: { ...MODEL, backends: undefined, bytes: undefined } });
    draw(r.registered.get("select-subject.subject")!);
    expect((await screen.findByRole("button", { name: DOWNLOAD })).title).toBe(
      "Downloads the subject model once and keeps it. It runs on this computer: your photos are never uploaded.",
    );
  });

  it("shows a failed download's reason until dismissed, and offers the download again", async () => {
    const r = rig({ kept: false });
    r.kinds.register(SS, SUBJECT);
    draw(r.registered.get("select-subject.subject")!);
    fireEvent.click(await screen.findByRole("button", { name: DOWNLOAD }));
    await act(async () => r.files.get("select-subject")!.finish?.(new Error("“Fine-edge subject model” couldn't be downloaded: the server answered 404.")));
    expect(screen.getByText(/the server answered 404/)).toBeTruthy();
    expect(screen.getByRole("button", { name: DOWNLOAD })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.queryByText(/the server answered 404/)).toBeNull();
  });

  it("shows nothing to download when the model is kept", async () => {
    const r = rig();
    r.kinds.register(SS, SUBJECT);
    draw(r.registered.get("select-subject.subject")!);
    await act(async () => {});
    expect(screen.queryByRole("button", { name: DOWNLOAD })).toBeNull();
  });

  it("says when the open photo holds nothing clear, and while it looks, but nothing of another photo", async () => {
    vi.useFakeTimers();
    const r = rig();
    r.kinds.register(SS, SUBJECT);
    const kind = r.registered.get("select-subject.subject")!;
    r.openPhoto.id = "p1";
    r.masks.set("p1", { ...halfMask(), data: new Uint8Array(32) });
    r.masks.set("p2", { ...halfMask(), data: new Uint8Array(32) });
    await act(async () => void (await kind.coverage(request({}, "p2"))));
    draw(kind);
    expect(screen.queryByText(WORDS.nothing)).toBeNull();
    await act(async () => void (await kind.coverage(request({}, "p1"))));
    expect(screen.getByText(WORDS.nothing)).toBeTruthy();
    const open = r.hold();
    let pending: Promise<unknown> = Promise.resolve();
    act(() => void (pending = kind.coverage(request({}, "p1"))));
    expect(screen.queryByText(WORDS.nothing)).toBeNull();
    await act(async () => void vi.advanceTimersByTime(2_000));
    expect(screen.getByText(WORDS.finding)).toBeTruthy();
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBeNull();
    r.masks.set("p1", halfMask());
    open();
    await act(async () => void (await pending));
    expect(screen.queryByText(WORDS.finding)).toBeNull();
    expect(screen.queryByText(WORDS.nothing)).toBeNull();
  });
});

describe("a kind's panel in another language", () => {
  afterEach(() => {
    forgetExtensionMessages("select-subject");
    updateSettings({ language: "system" });
  });

  it("speaks it, naming what the model finds from the extension's own locale files", async () => {
    updateSettings({ language: "de" });
    declareExtensionLanguages("select-subject", { available: ["de"] }, async () => ({ subject: "Motiv", "Select Subject": "Motiv auswählen" }));
    await loadExtensionMessages("select-subject");
    const r = rig({ kept: false });
    r.kinds.register(SS, SUBJECT);
    draw(r.registered.get("select-subject.subject")!);
    const button = await screen.findByRole("button", { name: textIn("de", "maskKind.download") });
    expect(button.title).toBe(
      textIn("de", "maskKind.tip.join", {
        first: textIn("de", "maskKind.tip.downloadSize", { finds: "Motiv", mb: 115 }),
        second: textIn("de", "maskKind.tip.runsGpu"),
      }),
    );
    const [edge] = sliders.slice(-2);
    expect(edge).toMatchObject({ label: textIn("de", "maskKind.edge"), title: textIn("de", "maskKind.edge.tip") });
  });
});

describe("covers", () => {
  it("finds something over a thousandth of the photo, at more than half", () => {
    expect(covers(halfMask().data)).toBe(true);
    expect(covers(new Uint8Array(4000).fill(127))).toBe(false);
    const few = new Uint8Array(4000);
    few.fill(200, 0, 4);
    expect(covers(few)).toBe(true);
    expect(covers(new Uint8Array(4000))).toBe(false);
  });
});
