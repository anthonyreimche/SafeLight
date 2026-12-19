// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import { useT } from "@/i18n";
import { useVisibleStack } from "@/modules/library/photo-navigation";
import { useUIStore } from "@/state/ui-store";

/** The member count on a stacked photo's cell, or inline in its list row;
 *  clicking it expands or collapses the stack. Renders only for a photo in a
 *  stack the grid is showing. */
export function StackBadge({ photoId, inline = false }: { photoId: string; inline?: boolean }) {
  const stack = useVisibleStack(photoId);
  const toggleStack = useUIStore((s) => s.toggleStack);
  const t = useT();
  if (!stack) return null;
  const name = t(stack.expanded ? "stack.collapse" : "stack.expand", { count: stack.size });
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      aria-expanded={stack.expanded}
      className={`flex items-center gap-0.5 rounded bg-black/50 px-1 text-[10px] leading-tight hover:bg-black/70 ${
        inline ? "shrink-0" : "absolute right-1 bottom-1 z-10"
      } ${stack.expanded ? "text-on-media" : "text-on-media-muted"}`}
      onClick={(e) => {
        e.stopPropagation();
        toggleStack(stack.stackId);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <span aria-hidden="true">{"⧉"}</span>
      <span>{stack.size}</span>
    </button>
  );
}

/** Room the tray leaves round a cell where nothing joins it. */
const TRAY_PAD = "3px";
const TRAY_RADIUS = "5px";

/** The tray behind a member of an expanded stack, so its members read as one
 *  group (#372): it reaches halfway across the gap to a neighbour in the same
 *  run, along the way the list flows, and is closed and rounded at the run's
 *  first and last cell. The surface the cells sit on says how far that is:
 *  --sl-stack-x (left and right, a grid filling rows) or --sl-stack-y (top and
 *  bottom, a column), half its gap; a surface that sets neither is taken for a
 *  row with 4px gaps. Nothing for a collapsed stack or a photo in no stack. */
export function StackTray({ photoId }: { photoId: string }) {
  const stack = useVisibleStack(photoId);
  if (!stack?.expanded) return null;
  const { runStart, runEnd } = stack;
  const x = `calc(-1 * var(--sl-stack-x, 2px))`;
  const y = `calc(-1 * var(--sl-stack-y, ${TRAY_PAD}))`;
  const pad = `-${TRAY_PAD}`;
  const r = (closed: boolean) => (closed ? TRAY_RADIUS : "0");
  return (
    <div
      aria-hidden="true"
      data-stack-tray={runStart && runEnd ? "alone" : runStart ? "start" : runEnd ? "end" : "middle"}
      className="pointer-events-none absolute bg-surface-4"
      style={{
        left: runStart ? pad : x,
        right: runEnd ? pad : x,
        top: runStart ? pad : y,
        bottom: runEnd ? pad : y,
        borderRadius: `${r(runStart)} ${r(runEnd)} ${r(runEnd)} ${r(runStart)}`,
      }}
    />
  );
}
