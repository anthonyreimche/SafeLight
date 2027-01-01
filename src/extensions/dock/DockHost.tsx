// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The dock's React surface: side and bottom rails, floating windows, panel
// headers and the drag overlay, all hosted by DockHost around a module's view.

import {
  createContext,
  memo,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { useShallow } from "zustand/react/shallow";
import { ContextMenu, type ContextMenuEntry } from "@/ui/components/ContextMenu";
import { ErrorBoundary } from "@/ui/components/ErrorBoundary";
import { ResizeSeparator } from "@/ui/components/ResizeSeparator";
import { Button } from "../ui-kit";
import {
  useRegistry,
  usePanelHeaderAccessories,
  usePanelTitle,
  usePanelSource,
  panelTitle,
  registeredPanelTitle,
} from "../registry";
import { panelIsPreviewable } from "@/modules/develop/panel-bypass";
import { usePanelSwitch } from "@/modules/develop/panel-switch";
import { PanelSwitchBody, PanelSwitchButton } from "@/modules/develop/PanelSwitchControls";
import { releasePickDragExcept } from "@/modules/develop/pick-drag";
import { releaseCanvasToolExcept } from "@/modules/develop/canvas-tool";
import { PanelEffectDot } from "./PanelEffectDot";
import { SliderLabelColumn } from "@/ui/components/SliderLabelColumn";
import { onMac } from "@/state/keybindings-store";
import { getSettings, useSettings } from "@/state/settings-store";
import type { AppModule } from "@/catalog/types";
import type { PanelPlacement } from "../types";
import { boundaryKey } from "../guard";
import { initModule } from "./layouts";
import {
  DEFAULT_BOTTOM,
  MAX_BOTTOM,
  MAX_RAIL,
  MIN_BOTTOM,
  MIN_FLOAT,
  MIN_FLOAT_HEIGHT,
  MIN_RAIL,
  spotlitPanel,
  useDockStore,
  type DockSide,
  type RailState,
} from "./store";
import {
  bringToFront,
  closeDockPanel,
  setActivePanel,
  setFloatSize,
  setRailHeight,
  setRailWidth,
  clickHeader,
  returnToPlace,
  togglePinned,
} from "./actions";
import { clamp, startFloatResize, startHeaderDrag, startResize, stepFloatSize } from "./dnd";
import { closeWithFocus, keepHeaderFocus } from "./header-focus";
import { panelMoves } from "./moves";
import { usePanelExtensionItems } from "./panel-extension-menu";
import { prewarmPanel } from "./prewarm";
import { revealPanel } from "./reveal";
import { EASE_OUT, MOTION_FAST_MS } from "@/ui/motion";
import { reducedMotion } from "@/ui/reduced-motion";
import { useT } from "@/i18n";

function PanelErrorBoundary({ id, children }: { id: string; children: ReactNode }) {
  return (
    <ErrorBoundary part="panel" id={id} className="p-3 text-[11px] text-danger">
      {children}
    </ErrorBoundary>
  );
}

/** The hosting dock panel's title. A Panel whose own title matches renders
 *  without its collapsible header — the dock header already names it. */
export const DockPanelTitleCtx = createContext<string | null>(null);

const ContainerCtx = createContext<RefObject<HTMLDivElement | null> | null>(null);

const PLACEMENTS: Record<PanelPlacement["side"], PanelPlacement> = {
  left: { side: "left" },
  right: { side: "right" },
  bottom: { side: "bottom" },
  float: { side: "float" },
};
const PlacementCtx = createContext<PanelPlacement>(PLACEMENTS.float);

/** Where the hosting dock panel currently sits — lets a panel adapt its layout
 *  to its rail (e.g. a strip renders horizontal in a bottom rail). "float"
 *  covers floating windows and any render outside the dock. */
export function useDockPlacement(): PanelPlacement {
  return useContext(PlacementCtx);
}

const PanelBody = memo(function PanelBody({ id }: { id: string }) {
  const reg = useRegistry((s) => s.panels[id]);
  const t = useT();
  if (!reg) return <div className="p-3 text-[11px] text-text-muted">{t("dock.missing", { id })}</div>;
  const C = reg.component;
  return (
    <DockPanelTitleCtx.Provider value={reg.title}>
      <SliderLabelColumn>
        {reg.switch ? (
          <SwitchedBody key={boundaryKey(id, reg.switch)} id={id}>
            <C />
          </SwitchedBody>
        ) : (
          <C />
        )}
      </SliderLabelColumn>
    </DockPanelTitleCtx.Provider>
  );
});

/** The panel's body, governed by its own switch (PanelContribution.switch). */
function SwitchedBody({ id, children }: { id: string; children: ReactNode }) {
  return <PanelSwitchBody panelSwitch={usePanelSwitch(id)}>{children}</PanelSwitchBody>;
}

/** The panel's own on/off switch, drawn where Panel Switches draws its own,
 *  which leaves these panels out. */
function HeaderSwitch({ id, title }: { id: string; title: string }) {
  return <PanelSwitchButton panelSwitch={usePanelSwitch(id)} title={title} />;
}

function PinIcon() {
  return (
    <svg
      width={11}
      height={11}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M12 17v5" />
      <path d="M5 17h14v-1.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6h1a2 2 0 0 0 0-4H8a2 2 0 0 0 0 4h1v4.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24Z" />
    </svg>
  );
}

// A middle press starts Chromium's autoscroll, which swallows the press after
// it, so a hold on a header control right after does nothing. Headers and the
// rail around the panels have nothing to scroll that way; a panel's body keeps it.
const MIDDLE_BUTTON = 1;
const noAutoscroll = (e: ReactMouseEvent) => {
  if (e.button === MIDDLE_BUTTON) e.preventDefault();
};
const noRailAutoscroll = (e: ReactMouseEvent) => {
  if (e.target instanceof Element && e.target.closest("[data-dock-panel]")) return;
  noAutoscroll(e);
};

// A held pick-drag tool (HSL's target) or canvas tool (a brush) belongs to the
// extension that armed it: a press on another extension's panel, or on a
// control it adds to a header, lets it go. `data-extension` marks whose each
// part is. The picker goes by the innermost part; a canvas tool stays through
// a press anywhere inside its own panel (Masking's mask sub-panels).
const releaseHeldToolElsewhere = (e: ReactPointerEvent) => {
  const owners: string[] = [];
  let part = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-extension]") : null;
  while (part) {
    if (part.dataset.extension) owners.push(part.dataset.extension);
    part = part.parentElement?.closest<HTMLElement>("[data-extension]") ?? null;
  }
  if (owners.length === 0) return;
  releasePickDragExcept(owners[0]);
  releaseCanvasToolExcept(owners);
};

// A header control that draws nothing (Panel Switches beside a panel's own
// switch) leaves no gap, so every panel's switch and title line up (#388).
const HEADER_CONTROL = "flex items-center leading-none empty:hidden";

function PanelHeader({ id }: { id: string }) {
  const containerRef = useContext(ContainerCtx);
  const title = usePanelTitle(id);
  const source = usePanelSource(id);
  const onReset = useRegistry((s) => s.panels[id]?.onReset);
  const Accessory = useRegistry((s) => s.panels[id]?.headerAccessory);
  // Controls an extension contributes to EVERY panel header (e.g. a preview-off
  // eye). Each gets the panel's identity so one component can decorate all.
  const headerAccessories = usePanelHeaderAccessories();
  const module = useRegistry((s) => s.panels[id]?.defaultDock?.module);
  const extensionId = useRegistry((s) => s.panels[id]?.extensionId ?? "");
  const previewable = useRegistry((s) => panelIsPreviewable(id, s));
  const ownSwitch = useRegistry((s) => s.panels[id]?.switch);
  const collapsed = useDockStore((s) => !!s.collapsed[id]);
  const soloPanels = useSettings((s) => s.soloPanels);
  const t = useT();
  const clickHint = t(soloPanels ? "dock.header.clickSolo" : "dock.header.click");
  // The marker points the way the body will go: a column folds up to the right,
  // a bottom strip folds down out of the canvas's way.
  const { side } = useDockPlacement();
  const marker = side === "bottom" ? (collapsed ? "▴" : "▾") : collapsed ? "▸" : "▾";
  // Only a side column scrolls, so only there is there a top to pin to.
  const pinnable = side === "left" || side === "right";
  const pinned = useSettings((s) => pinnable && s.pinnedPanels.includes(id));
  const returnable = useDockStore(
    (s) => id in s.floating && (!!s.floating[id].home || (!!module && module === s.module)),
  );
  const extensionItems = usePanelExtensionItems(extensionId);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  // Read as the menu opens: a header that followed the rails would redraw with
  // every step of a resize.
  const moves = menu ? panelMoves(useDockStore.getState(), id) : [];
  const moveItems = moves.map(({ label, run }) => ({
    label: t(label),
    onClick: () => {
      keepHeaderFocus(id, run);
      revealPanel(id);
    },
  }));
  const panelItems = [
    ...(returnable ? [{ label: t("dock.returnToPlace"), onClick: () => keepHeaderFocus(id, () => void returnToPlace(id)) }] : []),
    ...(pinnable ? [{ label: t(pinned ? "dock.unpin" : "dock.pin"), onClick: () => togglePinned(id) }] : []),
    ...(onReset ? [{ label: t("dock.resetDefaults"), onClick: onReset }] : []),
  ];
  const menuItems: ContextMenuEntry[] = [panelItems, moveItems, extensionItems]
    .filter((group) => group.length > 0)
    .flatMap((group, i) => (i > 0 ? ["separator" as const, ...group] : group));
  // Led by the full title, which the rail's width may cut short.
  const headerTip = [
    source ? t("shell.panelFromSource", { title, source }) : title,
    [
      clickHint,
      ...(returnable ? [t(onMac() ? "dock.header.returnMac" : "dock.header.return")] : []),
      t("dock.header.drag"),
      t("dock.header.menu"),
    ].join(" · "),
  ].join("\n");
  return (
    <div
      onPointerDown={(e) => startHeaderDrag(id, e, containerRef?.current ?? null)}
      onMouseDown={noAutoscroll}
      onPointerEnter={() => prewarmPanel(id)}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu({ x: e.clientX, y: e.clientY });
      }}
      className="flex h-7 shrink-0 cursor-grab select-none items-center gap-1.5 border-b border-border-subtle bg-surface-2 px-2"
    >
      <span className="w-2 text-[9px] text-text-muted" aria-hidden="true">
        {marker}
      </span>
      {Accessory && (
        <span className={HEADER_CONTROL}>
          <ErrorBoundary
            key={boundaryKey(id, Accessory)}
            part="panelHeader"
            id={id}
            className="truncate text-[11px] text-danger"
          >
            <Accessory />
          </ErrorBoundary>
        </span>
      )}
      {headerAccessories.map(({ id: accId, extensionId: accExtension, component: A }) => (
        <span key={accId} data-extension={accExtension} className={HEADER_CONTROL}>
          <ErrorBoundary
            key={boundaryKey(accId, A)}
            part="headerControl"
            id={accId}
            className="truncate text-[11px] text-danger"
          >
            <A
              panelId={id}
              title={title}
              registeredTitle={registeredPanelTitle(id)}
              module={module}
              extensionId={extensionId}
              previewable={previewable}
              hasSwitch={!!ownSwitch}
              offTransform={null}
            />
          </ErrorBoundary>
        </span>
      ))}
      {ownSwitch && (
        <span data-extension={extensionId} className={HEADER_CONTROL}>
          <ErrorBoundary
            key={boundaryKey(id, ownSwitch)}
            part="panelSwitch"
            id={id}
            className="truncate text-[11px] text-danger"
          >
            <HeaderSwitch id={id} title={title} />
          </ErrorBoundary>
        </span>
      )}
      {/* Not a <button>: the header starts its collapse-or-drag gesture on any
          press outside a button, and the title is most of the header. */}
      <span
        role="button"
        tabIndex={0}
        data-panel-title={id}
        aria-expanded={!collapsed}
        title={headerTip}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          keepHeaderFocus(id, () => clickHeader(id, e));
        }}
        className="flex-1 truncate text-[11px] uppercase tracking-wider text-text-secondary"
      >
        {title}
      </span>
      {previewable && <PanelEffectDot id={id} title={title} />}
      {pinned && (
        <Button
          variant="header"
          size="icon"
          title={t("dock.pinned.tooltip")}
          aria-label={t("dock.unpinPanel", { title })}
          onClick={(e) => (e.detail === 0 ? keepHeaderFocus(id, () => togglePinned(id)) : togglePinned(id))}
        >
          <PinIcon />
        </Button>
      )}
      <button
        type="button"
        title={t("dock.close.tooltip")}
        aria-label={t("dock.closePanel", { title })}
        // A press from the keyboard has no click count. After the pointer's, the
        // focus stays off the panels, so Space is still the photo's.
        onClick={(e) => (e.detail === 0 ? closeWithFocus(id) : closeDockPanel(id))}
        className="ml-1 flex h-5 w-5 shrink-0 items-center justify-center rounded text-[12px] leading-none text-text-muted hover:bg-surface-3 hover:text-text-primary"
      >
        ×
      </button>
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems} onClose={() => setMenu(null)} />}
    </div>
  );
}

/** True from the moment a panel that was collapsed is expanded until it is
 *  collapsed again. Sticky so the body's wrapper keeps one shape, and the body
 *  inside it stays mounted, once the enter has played. A panel that mounts
 *  expanded never enters. */
function useExpandedEnter(collapsed: boolean): boolean {
  const wasCollapsed = useRef(collapsed);
  const entering = useRef(false);
  if (collapsed) entering.current = false;
  else if (wasCollapsed.current) entering.current = true;
  useLayoutEffect(() => {
    wasCollapsed.current = collapsed;
  });
  return entering.current;
}

/** Expanding folds the body open (0fr to 1fr rows) instead of popping in. The body is
 *  clipped only while it folds open: settled, it may overflow its panel as before.
 *  The wrapper stays once settled, so the body isn't remounted when the class goes. */
function ExpandEnter({
  enter,
  className,
  children,
}: {
  enter: boolean;
  /** For the wrapper the body is in once it has entered. */
  className?: string;
  children: ReactNode;
}) {
  const [settled, setSettled] = useState(false);
  if (!enter && settled) setSettled(false);
  // Under Reduce motion the animation never runs, so it would never end and unclip.
  const folding = enter && !settled && !reducedMotion();
  const wrapRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!folding || !el) return;
    const onEnd = (e: Event) => {
      if (e.target === el) setSettled(true);
    };
    // Cancelled (the rail hidden mid-fold) counts as done, or the body stays clipped.
    el.addEventListener("animationend", onEnd);
    el.addEventListener("animationcancel", onEnd);
    return () => {
      el.removeEventListener("animationend", onEnd);
      el.removeEventListener("animationcancel", onEnd);
    };
  }, [folding]);
  if (!enter) return <>{children}</>;
  return (
    <div
      ref={wrapRef}
      className={[folding && "sl-enter-expand", className].filter(Boolean).join(" ") || undefined}
    >
      {children}
    </div>
  );
}

/** Marks the panel last pressed or focused for stylesheets (`.sl-dock-panel`,
 *  `data-active`), and the one index.css leaves alone as it dims around an
 *  expanded panel (`data-spotlit`). React events bubble out of portals, so a panel's popups
 *  count as the panel. */
function usePanelInUse(id: string) {
  const active = useDockStore((s) => s.active === id);
  const spotlit = useDockStore((s) => spotlitPanel(s) === id);
  const use = () => setActivePanel(id);
  return {
    "data-active": active ? "" : undefined,
    "data-spotlit": spotlit ? "" : undefined,
    onPointerDownCapture: use,
    onFocusCapture: use,
  };
}

/** `stretch` panels fill the remaining rail space and let the body scroll
 *  itself (fill panels in side rails; every panel in a bottom rail). A pinned
 *  panel gets `stickTop`: the height of the pinned panels above it, where it
 *  sticks once the column scrolls it up that far. */
const DockedPanel = memo(function DockedPanel({
  id,
  stretch = false,
  stickTop,
}: {
  id: string;
  stretch?: boolean;
  stickTop?: number;
}) {
  const collapsed = useDockStore((s) => !!s.collapsed[id]);
  const extensionId = useRegistry((s) => s.panels[id]?.extensionId);
  const enter = useExpandedEnter(collapsed);
  const inUse = usePanelInUse(id);
  const title = usePanelTitle(id);
  const body = (
    <PanelErrorBoundary id={id}>
      <PanelBody id={id} />
    </PanelErrorBoundary>
  );
  return (
    <div
      data-dock-panel={id}
      data-extension={extensionId}
      role="group"
      aria-label={title}
      {...inUse}
      className={`sl-dock-panel border-b border-border ${
        stretch ? "flex min-h-0 min-w-0 flex-1 flex-col" : "shrink-0"
      } ${stickTop === undefined ? "" : "sticky z-[1] bg-surface-1"}`}
      style={stickTop === undefined ? undefined : { top: stickTop }}
    >
      <PanelHeader id={id} />
      {!collapsed &&
        (stretch ? (
          // A stretched body can't fold open (its height is the leftover space),
          // so it rises in instead.
          <div className={`min-h-0 flex-1 overflow-hidden ${enter ? "sl-enter-rise" : ""}`}>
            {body}
          </div>
        ) : (
          <ExpandEnter enter={enter}>{body}</ExpandEnter>
        ))}
    </div>
  );
});

/** Where each pinned panel of a scrolling column sticks: below the pinned
 *  panels above it, measured again as any of them changes height. */
function usePinnedTops(
  columnRef: RefObject<HTMLDivElement | null>,
  pinnedIds: string[],
): Record<string, number> {
  const [tops, setTops] = useState<Record<string, number>>({});
  useLayoutEffect(() => {
    const column = columnRef.current;
    const panels = column
      ? Array.from(column.children).filter(
          (el): el is HTMLElement =>
            el instanceof HTMLElement && pinnedIds.includes(el.dataset.dockPanel ?? ""),
        )
      : [];
    const measure = () => {
      const next: Record<string, number> = {};
      let top = 0;
      for (const el of panels) {
        next[el.dataset.dockPanel!] = top;
        top += el.offsetHeight;
      }
      setTops((prev) => {
        const keys = Object.keys(next);
        const same =
          keys.length === Object.keys(prev).length && keys.every((k) => prev[k] === next[k]);
        return same ? prev : next;
      });
    };
    measure();
    if (!panels.length || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    for (const el of panels) observer.observe(el);
    return () => observer.disconnect();
  }, [columnRef, pinnedIds]);
  return tops;
}

const Rail = memo(function Rail({ rail }: { rail: RailState }) {
  // Expanded fill panels share the leftover height; while any is expanded the
  // rail stops scrolling and each of them scrolls itself.
  const fillIds = useRegistry(
    useShallow((s) => rail.panels.filter((id) => s.panels[id]?.fill)),
  );
  const stretched = useDockStore(
    useShallow((s) => fillIds.filter((id) => !s.collapsed[id])),
  );
  const fillExpanded = stretched.length > 0;
  // With a fill panel expanded the column doesn't scroll, so nothing sticks.
  const pinnedIds = useSettings(
    useShallow((s) =>
      fillExpanded ? [] : rail.panels.filter((id) => s.pinnedPanels.includes(id)),
    ),
  );
  const columnRef = useRef<HTMLDivElement>(null);
  const t = useT();
  const tops = usePinnedTops(columnRef, pinnedIds);
  return (
    <PlacementCtx.Provider value={PLACEMENTS[rail.side]}>
      <div
        data-rail={rail.id}
        role="region"
        data-focus-area=""
        aria-label={t(rail.side === "left" ? "dock.leftPanels" : "dock.rightPanels")}
        onMouseDown={noRailAutoscroll}
        className={`relative h-full shrink-0 bg-surface-1 ${
          rail.side === "left" ? "border-r" : "border-l"
        } border-border`}
        style={{ width: rail.width }}
      >
        <div
          ref={columnRef}
          data-dock-scrolls={fillExpanded ? undefined : ""}
          className={
            fillExpanded
              ? "flex h-full flex-col overflow-hidden"
              : "h-full overflow-y-auto overflow-x-hidden"
          }
        >
          {rail.panels.map((id) => (
            <DockedPanel
              key={id}
              id={id}
              stretch={stretched.includes(id)}
              stickTop={pinnedIds.includes(id) ? (tops[id] ?? 0) : undefined}
            />
          ))}
        </div>
        <ResizeSeparator
          label={t(rail.side === "left" ? "dock.leftWidth" : "dock.rightWidth")}
          orientation="vertical"
          value={rail.width}
          min={MIN_RAIL}
          max={MAX_RAIL}
          grows={rail.side === "left" ? "ArrowRight" : "ArrowLeft"}
          onStep={(by) => setRailWidth(rail.id, clamp(rail.width + by, MIN_RAIL, MAX_RAIL))}
          onPointerDown={(e) =>
            startResize(e, rail.width, MIN_RAIL, MAX_RAIL,
              rail.side === "left" ? 1 : -1,
              (w) => setRailWidth(rail.id, w))
          }
          className={`absolute top-0 z-10 h-full w-1 cursor-col-resize hover:bg-accent/40 ${
            rail.side === "left" ? "-right-0.5" : "-left-0.5"
          }`}
        />
      </div>
    </PlacementCtx.Provider>
  );
});

const BottomRail = memo(function BottomRail({ rail }: { rail: RailState }) {
  // Collapsing a bottom panel folds the strip downward: with every panel in the
  // rail collapsed it drops its fixed height and sizes to the headers alone, so
  // the canvas takes back the band instead of looking at an empty strip. (One
  // collapsed panel beside an expanded one just narrows to its own header.)
  const allCollapsed = useDockStore((s) => rail.panels.every((id) => s.collapsed[id]));
  const t = useT();
  const height = rail.height ?? DEFAULT_BOTTOM;
  return (
    <PlacementCtx.Provider value={PLACEMENTS.bottom}>
      <div
        data-rail={rail.id}
        role="region"
        data-focus-area=""
        aria-label={t("dock.bottomPanels")}
        onMouseDown={noRailAutoscroll}
        className="relative w-full shrink-0 border-t border-border bg-surface-1"
        style={allCollapsed ? undefined : { height }}
      >
        <div
          className={`flex overflow-hidden [&>*:not(:last-child)]:border-r ${
            allCollapsed ? "" : "h-full"
          }`}
        >
          {rail.panels.map((id) => (
            <DockedPanel key={id} id={id} stretch />
          ))}
        </div>
        {/* Nothing to resize while it's folded away; the stored height comes
            back when a panel is expanded again. */}
        {!allCollapsed && (
          <ResizeSeparator
            label={t("dock.bottomHeight")}
            orientation="horizontal"
            value={height}
            min={MIN_BOTTOM}
            max={MAX_BOTTOM}
            grows="ArrowUp"
            onStep={(by) => setRailHeight(rail.id, clamp(height + by, MIN_BOTTOM, MAX_BOTTOM))}
            onPointerDown={(e) =>
              startResize(e, height, MIN_BOTTOM, MAX_BOTTOM, -1,
                (h) => setRailHeight(rail.id, h), "y")
            }
            className="absolute -top-0.5 left-0 z-10 h-1 w-full cursor-row-resize hover:bg-accent/40"
          />
        )}
      </div>
    </PlacementCtx.Provider>
  );
});

const FloatingPanel = memo(function FloatingPanel({ id }: { id: string }) {
  const containerRef = useContext(ContainerCtx);
  const pos = useDockStore((s) => s.floating[id]);
  const z = useDockStore((s) => s.zOrder.indexOf(id));
  const collapsed = useDockStore((s) => !!s.collapsed[id]);
  const fill = useRegistry((s) => !!s.panels[id]?.fill);
  const extensionId = useRegistry((s) => s.panels[id]?.extensionId);
  const heightOn = useSettings((s) => s.floatPanelHeight);
  const enter = useExpandedEnter(collapsed);
  const inUse = usePanelInUse(id);
  const title = usePanelTitle(id);
  const t = useT();
  if (!pos) return null;
  // Given a height, the window holds it and the body fills what the header
  // leaves (a fill panel scrolling itself, as in a rail). Without one, or with
  // the setting off, it takes the panel's natural height, capped so a tall
  // panel's header stays reachable.
  const sized = heightOn && pos.height !== undefined;
  // Centred windows track the workspace centre by CSS, so they stay centred
  // whatever the panel's natural height; the cap keeps a tall one's header on
  // screen instead of centring it off both edges.
  const placement = pos.centered
    ? {
        left: `calc(50% + ${pos.x}px)`,
        top: `calc(50% + ${pos.y}px)`,
        transform: "translate(-50%, -50%)",
        ...(sized ? {} : { maxHeight: "calc(100% - 16px)" }),
      }
    : { left: pos.x, top: pos.y };
  const resize = (axes: "x" | "y" | "xy") => (e: ReactPointerEvent) =>
    startFloatResize(id, e, axes, containerRef?.current ?? null);
  const step = (axis: "x" | "y") => (by: number, edge: HTMLElement) =>
    stepFloatSize(id, edge, axis, by, containerRef?.current ?? null);
  const fitHeight = () => setFloatSize(id, { height: null });
  return (
    <div
      data-extension={extensionId}
      data-focus-area=""
      role="group"
      aria-label={title}
      {...inUse}
      onPointerDown={() => bringToFront(id)}
      className="sl-dock-panel sl-floating-panel absolute flex flex-col overflow-hidden rounded border border-border bg-surface-1 shadow-2xl"
      style={{
        ...placement,
        width: pos.width,
        ...(sized && !collapsed ? { height: pos.height } : {}),
        zIndex: 30 + Math.max(z, 0),
      }}
    >
      <PanelHeader id={id} />
      {!collapsed && (
        <ExpandEnter enter={enter} className={sized ? "flex min-h-0 flex-1 flex-col" : undefined}>
          <div
            className={
              sized
                ? `min-h-0 flex-1 ${fill ? "overflow-hidden" : "overflow-y-auto"}`
                : "max-h-[calc(70vh/var(--sl-ui-scale,1))] overflow-y-auto"
            }
          >
            <PanelErrorBoundary id={id}>
              <PanelBody id={id} />
            </PanelErrorBoundary>
          </div>
        </ExpandEnter>
      )}
      <ResizeSeparator
        data-float-resize="x"
        label={t("dock.windowWidth", { title })}
        orientation="vertical"
        value={pos.width}
        min={MIN_FLOAT}
        max={window.innerWidth}
        grows="ArrowRight"
        onStep={step("x")}
        onPointerDown={resize("x")}
        className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-accent/40"
      />
      {/* A folded window is its header alone: no height to set. */}
      {heightOn && !collapsed && (
        <>
          <ResizeSeparator
            data-float-resize="y"
            label={t("dock.windowHeight", { title })}
            orientation="horizontal"
            value={pos.height ?? MIN_FLOAT_HEIGHT}
            min={MIN_FLOAT_HEIGHT}
            max={window.innerHeight}
            aria-valuetext={sized ? undefined : t("dock.naturalHeight")}
            grows="ArrowDown"
            onStep={step("y")}
            onFit={fitHeight}
            title={t("dock.fitHeight")}
            onPointerDown={resize("y")}
            onDoubleClick={fitHeight}
            className="absolute bottom-0 left-0 h-1 w-full cursor-row-resize hover:bg-accent/40"
          />
          <div
            data-float-resize="xy"
            aria-hidden="true"
            title={t("dock.fitHeight")}
            onPointerDown={resize("xy")}
            onDoubleClick={fitHeight}
            className="absolute bottom-0 right-0 z-10 h-3 w-3 cursor-nwse-resize hover:bg-accent/40"
          />
        </>
      )}
    </div>
  );
});

function DragOverlay() {
  const drag = useDockStore((s) => s.drag);
  const target = useDockStore((s) => s.target);
  const title = useRegistry((s) => (drag ? panelTitle(s.panels, drag.id) : ""));
  if (!drag) return null;
  // These coords are visual px (client coords / getBoundingClientRect from
  // hitTest); the fixed elements are <body>-zoom descendants whose CSS left/top
  // are layout px, so map back through the zoom (see frame-point.ts).
  const z = getSettings().uiScale || 1;
  return (
    <>
      {target && target.kind !== "float" && (
        <div
          className={`pointer-events-none fixed z-50 ${
            target.kind === "rail" ? "bg-accent" : "bg-accent/70"
          }`}
          style={{
            left: target.line.x / z,
            top: target.line.y / z,
            width: target.line.w / z,
            height: target.line.h / z,
          }}
        />
      )}
      <div
        className="pointer-events-none fixed z-50 rounded border border-accent bg-surface-2 px-3 py-1 text-[11px] uppercase tracking-wider text-text-primary opacity-90 shadow-(--shadow-menu)"
        style={{ left: drag.x / z + 10, top: drag.y / z + 10 }}
      >
        {title}
      </div>
    </>
  );
}

export function DockHost({
  module,
  children,
}: {
  module: AppModule;
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const ready = useDockStore((s) => s.module === module);
  const hidden = useDockStore((s) => s.hidden);
  const rails = useDockStore((s) => s.rails);
  const floatIds = useDockStore((s) => s.zOrder);

  // A layout effect so the incoming module's rails commit before the browser
  // paints; `ready` keeps the outgoing module's rails off the screen until then.
  const workspaceRef = useRef<HTMLDivElement>(null);
  const shownModule = useRef(module);
  useLayoutEffect(() => {
    initModule(module);
    // Fade the same elements in rather than keying them: the canvas measures its
    // box, and a remount would drop the dock's panels.
    const el = workspaceRef.current;
    const switched = shownModule.current !== module;
    shownModule.current = module;
    if (!switched || !el || typeof el.animate !== "function" || reducedMotion()) return;
    el.animate({ opacity: [0, 1] }, { duration: MOTION_FAST_MS, easing: EASE_OUT });
  }, [module]);

  const shown = (side: DockSide) => ready && !hidden[side];
  const left = shown("left") ? rails.filter((r) => r.side === "left") : [];
  const right = shown("right") ? rails.filter((r) => r.side === "right") : [];
  const bottom = shown("bottom") ? rails.filter((r) => r.side === "bottom") : [];

  return (
    <ContainerCtx.Provider value={containerRef}>
      <div
        ref={containerRef}
        onPointerDownCapture={releaseHeldToolElsewhere}
        className="relative flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <div ref={workspaceRef} className="flex min-h-0 flex-1 overflow-hidden">
          {left.map((r) => (
            <Rail key={r.id} rail={r} />
          ))}
          <div data-dock-main data-focus-area="" className="flex h-full min-w-0 flex-1 flex-col">
            {children}
          </div>
          {right.map((r) => (
            <Rail key={r.id} rail={r} />
          ))}
        </div>
        {bottom.map((r) => (
          <BottomRail key={r.id} rail={r} />
        ))}
        {shown("floating") && floatIds.map((id) => <FloatingPanel key={id} id={id} />)}
        <DragOverlay />
      </div>
    </ContainerCtx.Provider>
  );
}
