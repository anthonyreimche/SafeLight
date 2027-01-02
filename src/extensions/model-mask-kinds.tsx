// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// api.imageModels.registerMaskKind: a mask component kind drawn from a model's
// mask, made in one call. Safelight registers the kind Masking lists, gives it
// the Edge and Feather panel every model-backed component shares, offers the
// model's download the first time it is needed, and says while the model
// looks, when it fails and when it finds nothing. The kinds of one extension
// that name one model share that state, and its download.

import { useEffect, useSyncExternalStore, type ComponentType } from "react";
import type { ImageModelMask, ImageModelSpec, MaskShape, ModelMaskKind } from "./api/image-models";
import type { CachedFile } from "./api/network";
import { Button, ProgressBar, Row, Stack, Text } from "./ui-kit";
import { checkedModel } from "@/image-models/spec";
import type { Owner } from "@/image-models/photo-masks";
import type {
  MaskComponentControlsProps,
  MaskComponentKindContribution,
  MaskCoverageBitmap,
  MaskCoverageRequest,
} from "@/rendering/mask-component-kinds";
import { Slider } from "@/ui/components/Slider";
import { useDelayedFlag } from "@/ui/use-delayed-flag";
import { currentLanguage, listed, useLanguage, useT, type Translate } from "@/i18n";
import { extensionLabel } from "@/i18n/extension-messages";

export const DEFAULT_EDGE = 0;
export const DEFAULT_FEATHER = 10;
/** What a kind that covers what is around its find starts from. A mask that
 *  only reaches half its strength at the find's edge leaves a rim of untouched
 *  background there: this one reaches a little over the edge, and softens less. */
const AROUND_EDGE = 3;
const AROUND_FEATHER = 3;
/** The share of the photo a mask must cover, at more than half, for its model
 *  to have found something. */
export const FOUND_SHARE = 0.001;
/** A batch export notes every photo it covers: the newest few are enough. */
const MAX_EMPTY = 64;

// The English of the panel's words, as the catalogue's "maskKind.*" messages
// give it; the panel shows them through the catalogue in the language in use.
export const TIPS = {
  edge: "Grow (right) or shrink (left) the selection's outline.",
  feather: "Softens the edge of the selection.",
};

export const DOWNLOAD = "Download model";

/** The words a kind's panel shows, from what its model finds ("subject"). */
export const wordsFor = (finds: string) => ({
  downloading: `Downloading the ${finds} model`,
  finding: `Finding the ${finds}`,
  nothing: `No clear ${finds} found in this photo.`,
});

export interface MaskKindValues {
  /** -100 (shrink) to 100 (grow). */
  edge: number;
  /** 0 to 100. */
  feather: number;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const finiteOr = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);

/** What a new component of a kind starts from, and its sliders go back to. */
const startOf = (invert: boolean): MaskKindValues =>
  invert ? { edge: AROUND_EDGE, feather: AROUND_FEATHER } : { edge: DEFAULT_EDGE, feather: DEFAULT_FEATHER };

// raw is a mask component's persisted values bag: it may come from presets,
// sidecars or older files, so every field is checked here. One left out reads
// the same for every kind, as it always has, so a kept mask never changes.
export function normalizeValues(raw: Record<string, unknown>): MaskKindValues {
  return {
    edge: Math.round(clamp(finiteOr(raw.edge, DEFAULT_EDGE), -100, 100)),
    feather: Math.round(clamp(finiteOr(raw.feather, DEFAULT_FEATHER), 0, 100)),
  };
}

/** Whether `data` holds what its model finds anywhere in the photo. */
export function covers(data: Uint8Array): boolean {
  const needed = Math.max(1, Math.round(data.length * FOUND_SHARE));
  let hits = 0;
  for (let i = 0; i < data.length; i++) if (data[i] >= 128 && ++hits >= needed) return true;
  return false;
}

type ModelState = "unknown" | "missing" | "ready" | "downloading";

export interface KindState {
  model: ModelState;
  /** The download's progress, 0 to 1. */
  progress: number;
  /** The photos the model is looking at. */
  finding: readonly string[];
  /** The photos it found nothing clear in. */
  empty: readonly string[];
  error: string | null;
}

const INITIAL: KindState = { model: "unknown", progress: 0, finding: [], empty: [], error: null };

export interface ModelMaskKindDeps {
  photoMask(owner: Owner, photoId: string, model: ImageModelSpec, options: { signal?: AbortSignal }): Promise<ImageModelMask | null>;
  shapeMask(mask: ImageModelMask, shape: MaskShape, options: { signal?: AbortSignal }): Promise<Uint8Array>;
  file(owner: Owner, model: ImageModelSpec): CachedFile;
  register(owner: string, kind: MaskComponentKindContribution): void;
  unregister(owner: string, name: string): void;
  /** The panel registered now as `owner`'s kind `name`, to tell whether it is
   *  still the one made here. */
  registeredControls(owner: string, name: string): ComponentType<MaskComponentControlsProps> | undefined;
  onKindsChanged(listener: () => void): () => void;
  /** Ask `owner`'s mask component kinds for coverage again. */
  refresh(owner: string): void;
  useOpenPhoto(): string | null;
}

const isAbort = (e: unknown) => e instanceof DOMException && e.name === "AbortError";
const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** What one extension's kinds that name one model share: the panel's state,
 *  the model's file and its downloads. */
class KindGroup {
  state: KindState = INITIAL;
  readonly kinds = new Set<string>();
  private readonly listeners = new Set<() => void>();
  private readonly downloads = new Set<AbortController>();
  /** Moves on when the group stops: work begun before leaves nothing behind. */
  private generation = 0;
  private cached: CachedFile | null = null;
  readonly owner: Owner;
  readonly model: ImageModelSpec;
  private readonly deps: ModelMaskKindDeps;

  constructor(owner: Owner, model: ImageModelSpec, deps: ModelMaskKindDeps) {
    this.owner = owner;
    this.model = model;
    this.deps = deps;
  }

  readonly get = (): KindState => this.state;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  set(patch: Partial<KindState> | ((s: KindState) => Partial<KindState>)): void {
    this.state = { ...this.state, ...(typeof patch === "function" ? patch(this.state) : patch) };
    for (const listener of this.listeners) listener();
  }

  private file(): CachedFile {
    this.cached ??= this.deps.file(this.owner, this.model);
    return this.cached;
  }

  /** Learns whether the model is downloaded (without reading it), for the
   *  panel's first draw. */
  async check(): Promise<void> {
    if (this.state.model !== "unknown") return;
    const mine = this.generation;
    let status: "missing" | "ready";
    try {
      status = await this.file().status();
    } catch {
      status = "missing";
    }
    if (mine === this.generation && this.state.model === "unknown") this.set({ model: status });
  }

  /** Downloads the model; the person asked for it. Every component waiting on
   *  it is drawn once it is kept. */
  async download(): Promise<void> {
    if (this.state.model === "downloading") return;
    const controller = new AbortController();
    this.downloads.add(controller);
    this.set({ model: "downloading", progress: 0, error: null });
    try {
      await this.file().download({
        signal: controller.signal,
        onProgress: (received, total) => {
          if (!controller.signal.aborted) this.set({ progress: total > 0 ? received / total : 0 });
        },
      });
      if (controller.signal.aborted) return;
      this.set({ model: "ready" });
      this.deps.refresh(this.owner.id);
    } catch (e) {
      if (controller.signal.aborted) return;
      this.set({ model: "missing", ...(isAbort(e) ? {} : { error: reasonOf(e) }) });
    } finally {
      this.downloads.delete(controller);
    }
  }

  private noteFound(photoId: string, found: boolean): void {
    if (found === !this.state.empty.includes(photoId)) return;
    this.set((s) => ({ empty: found ? s.empty.filter((id) => id !== photoId) : [...s.empty, photoId].slice(-MAX_EMPTY) }));
  }

  private stopFinding(photoId: string): void {
    this.set((s) => {
      const at = s.finding.indexOf(photoId);
      return at < 0 ? {} : { finding: [...s.finding.slice(0, at), ...s.finding.slice(at + 1)] };
    });
  }

  /** Notes whether the model is kept, once the photo had no mask to give. */
  private async noteModel(): Promise<void> {
    if (this.get().model === "downloading") return;
    const status = await this.file().status();
    if (this.get().model !== "downloading") this.set({ model: status });
  }

  async coverage(req: MaskCoverageRequest, invert: boolean): Promise<MaskCoverageBitmap | null> {
    const { photoId, signal } = req;
    if (signal.aborted) return null;
    const { edge, feather } = normalizeValues(req.values);
    const mine = this.generation;
    this.set((s) => ({ finding: [...s.finding, photoId] }));
    try {
      const mask = await this.deps.photoMask(this.owner, photoId, this.model, { signal });
      if (mine !== this.generation) return null;
      if (!mask) {
        await this.noteModel();
        return null;
      }
      if (this.state.model !== "ready" && this.state.model !== "downloading") this.set({ model: "ready" });
      this.noteFound(photoId, covers(mask.data));
      const data = await this.deps.shapeMask(mask, { edge, feather, invert }, { signal });
      return signal.aborted ? null : { width: mask.width, height: mask.height, data };
    } catch (e) {
      if (!signal.aborted && !isAbort(e) && mine === this.generation) this.set({ error: reasonOf(e) });
      return null;
    } finally {
      if (mine === this.generation) this.stopFinding(photoId);
    }
  }

  /** Stops its downloads and forgets what it showed: its last kind is gone. */
  stop(): void {
    for (const controller of this.downloads) controller.abort();
    this.downloads.clear();
    this.generation++;
    this.cached = null;
    this.state = INITIAL;
    for (const listener of this.listeners) listener();
  }
}

interface Held {
  owner: string;
  name: string;
  label: string;
  sha256: string;
  group: KindGroup;
  Controls: ComponentType<MaskComponentControlsProps>;
}

export function createModelMaskKinds(deps: ModelMaskKindDeps) {
  const groups = new Map<string, KindGroup>();
  const held = new Map<string, Held>();
  let stopListening: (() => void) | null = null;

  const typeOf = (owner: string, name: string) => `${owner}.${name}`;

  function release(entry: Held): void {
    const type = typeOf(entry.owner, entry.name);
    if (held.get(type) !== entry) return;
    held.delete(type);
    entry.group.kinds.delete(entry.name);
    if (entry.group.kinds.size === 0) {
      entry.group.stop();
      groups.delete(`${entry.owner}\n${entry.sha256}`);
    }
    if (held.size === 0) {
      stopListening?.();
      stopListening = null;
    }
  }

  /** Lets go of every kind Masking no longer holds as made here: its extension
   *  stopped, or replaced it. */
  function sweep(): void {
    for (const entry of [...held.values()]) if (deps.registeredControls(entry.owner, entry.name) !== entry.Controls) release(entry);
  }

  /** The download button's tooltip: the model's size, which kinds share it
   *  (`label`'s own first), and where it runs. */
  function downloadTip(t: Translate, group: KindGroup, finds: string, owner: string, label: string): string {
    const { bytes, backends } = group.model;
    const others = [...held.values()]
      .filter((h) => h.sha256 === group.model.sha256 && h.label !== label)
      .map((h) => extensionLabel(h.owner, h.label));
    const sharing = [...new Set([extensionLabel(owner, label), ...others])];
    const values = { finds, mb: bytes ? Math.round(bytes / 1e6) : 0, kinds: listed(sharing, currentLanguage()) };
    const first = t(
      bytes
        ? sharing.length > 1 ? "maskKind.tip.downloadSizeShared" : "maskKind.tip.downloadSize"
        : sharing.length > 1 ? "maskKind.tip.downloadShared" : "maskKind.tip.download",
      values,
    );
    const gpu = backends && backends.every((b) => b === "webgpu");
    return t("maskKind.tip.join", { first, second: t(gpu ? "maskKind.tip.runsGpu" : "maskKind.tip.runs") });
  }

  function controlsFor(
    group: KindGroup,
    owner: string,
    label: string,
    finds: string,
    start: MaskKindValues,
  ): ComponentType<MaskComponentControlsProps> {
    return function ModelMaskControls({ values, setValues, commit }: MaskComponentControlsProps) {
      const t = useT();
      useLanguage();
      // What the model finds is the extension's word, in its own locale files.
      const shownFinds = extensionLabel(owner, finds);
      const words = {
        downloading: t("maskKind.downloading", { finds: shownFinds }),
        finding: t("maskKind.finding", { finds: shownFinds }),
        nothing: t("maskKind.nothing", { finds: shownFinds }),
      };
      const { edge, feather } = normalizeValues(values);
      const ui = useSyncExternalStore(group.subscribe, group.get);
      const photoId = deps.useOpenPhoto();
      const finding = useDelayedFlag(photoId !== null && ui.finding.includes(photoId));
      const nothing = photoId !== null && !ui.finding.includes(photoId) && ui.empty.includes(photoId);

      useEffect(() => void group.check(), []);

      return (
        <Stack gap={6}>
          <Stack gap={2}>
            <Slider
              title={t("maskKind.edge.tip")}
              label={t("maskKind.edge")}
              value={edge}
              min={-100}
              max={100}
              step={1}
              defaultValue={start.edge}
              onChange={(v) => setValues({ edge: v })}
              onCommit={() => commit(`${label} Edge`)}
            />
            <Slider
              title={t("maskKind.feather.tip")}
              label={t("maskKind.feather")}
              value={feather}
              min={0}
              max={100}
              step={1}
              defaultValue={start.feather}
              onChange={(v) => setValues({ feather: v })}
              onCommit={() => commit(`${label} Feather`)}
            />
          </Stack>
          {ui.model === "missing" && (
            <Button variant="primary" size="sm" title={downloadTip(t, group, shownFinds, owner, label)} onClick={() => void group.download()}>
              {t("maskKind.download")}
            </Button>
          )}
          {ui.model === "downloading" && (
            <Stack gap={4}>
              <Text tone="secondary">{words.downloading}</Text>
              <ProgressBar value={ui.progress} label={words.downloading} />
            </Stack>
          )}
          {finding && (
            <Stack gap={4}>
              <Text tone="secondary">{words.finding}</Text>
              <ProgressBar indeterminate label={words.finding} />
            </Stack>
          )}
          {nothing && <Text tone="secondary">{words.nothing}</Text>}
          {ui.error && (
            <Row gap={6} align="flex-start">
              <div style={{ flex: 1 }}>
                <Text tone="secondary" selectable>
                  {ui.error}
                </Text>
              </div>
              <Button variant="ghost" size="sm" aria-label={t("maskKind.dismiss")} onClick={() => group.set({ error: null })}>
                ✕
              </Button>
            </Row>
          )}
        </Stack>
      );
    };
  }

  return {
    /** See ImageModelsAPI.registerMaskKind. */
    register(owner: Owner, kind: ModelMaskKind): () => void {
      const model = checkedModel(kind.model);
      const finds = typeof kind.finds === "string" ? kind.finds.trim() : "";
      if (!finds) throw new TypeError("A model's mask kind needs `finds`: what its model finds, such as \"subject\".");
      const prior = held.get(typeOf(owner.id, kind.name));
      if (prior) release(prior);
      const key = `${owner.id}\n${model.sha256}`;
      let group = groups.get(key);
      if (!group) {
        group = new KindGroup(owner, { ...kind.model, sha256: model.sha256 }, deps);
        groups.set(key, group);
      }
      const invert = kind.invert === true;
      const target = group;
      const start = startOf(invert);
      const Controls = controlsFor(target, owner.id, kind.label, finds, start);
      const entry: Held = { owner: owner.id, name: kind.name, label: kind.label, sha256: model.sha256, group: target, Controls };
      target.kinds.add(kind.name);
      held.set(typeOf(owner.id, kind.name), entry);
      stopListening ??= deps.onKindsChanged(sweep);
      deps.register(owner.id, {
        name: kind.name,
        label: kind.label,
        ...(kind.icon !== undefined ? { icon: kind.icon } : {}),
        commitLabel: kind.label,
        create: () => ({ ...start }),
        Controls,
        coverage: (req) => target.coverage(req, invert),
      });
      if (deps.registeredControls(owner.id, kind.name) !== Controls) {
        release(entry);
        return () => {};
      }
      return () => {
        if (held.get(typeOf(owner.id, kind.name)) !== entry) return;
        deps.unregister(owner.id, kind.name);
        release(entry);
      };
    },
  };
}
