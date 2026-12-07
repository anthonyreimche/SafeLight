// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

import type { CurvePoint } from "@/catalog/types";

/** What a node curve allows. Nodes are sorted by x, in 0..1 on both axes. */
export interface NodeCurveRules {
  /** The least distance in x between two nodes. */
  minGap: number;
  /** The curve wraps at x = 1 (a hue axis): its first and last nodes also keep
   *  `minGap` apart across the wrap. */
  periodic: boolean;
  minNodes: number;
  maxNodes: number;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** `node` put in x order, or null when the curve is full or a neighbour sits
 *  within `minGap` of it. */
export function insertNode<N extends CurvePoint>(
  nodes: readonly N[],
  node: N,
  rules: NodeCurveRules,
): { nodes: N[]; index: number } | null {
  if (nodes.length >= rules.maxNodes) return null;
  const { x } = node;
  let index = nodes.findIndex((n) => n.x > x);
  if (index === -1) index = nodes.length;
  if (index > 0 && x - nodes[index - 1].x < rules.minGap) return null;
  if (index < nodes.length && nodes[index].x - x < rules.minGap) return null;
  if (rules.periodic && nodes.length > 0) {
    const first = nodes[0].x;
    const last = nodes[nodes.length - 1].x;
    if (index === 0 && x + 1 - last < rules.minGap) return null;
    if (index === nodes.length && first + 1 - x < rules.minGap) return null;
  }
  const next = nodes.slice();
  next.splice(index, 0, node);
  return { nodes: next, index };
}

/** Node `index` moved to (x, y): y held to the plot, x to the plot and
 *  `minGap` short of its neighbours, so a node never passes another. */
export function moveNode<N extends CurvePoint>(
  nodes: readonly N[],
  index: number,
  x: number,
  y: number,
  rules: NodeCurveRules,
): N[] {
  const last = nodes.length - 1;
  let lo = index > 0 ? nodes[index - 1].x + rules.minGap : 0;
  let hi = index < last ? nodes[index + 1].x - rules.minGap : 1;
  if (rules.periodic && last > 0) {
    if (index === 0) lo = Math.max(lo, nodes[last].x - 1 + rules.minGap);
    if (index === last) hi = Math.min(hi, nodes[0].x + 1 - rules.minGap);
  }
  const nx = lo > hi ? nodes[index].x : Math.min(Math.max(x, lo), hi);
  return nodes.map((n, k) => (k === index ? { ...n, x: nx, y: clamp01(y) } : n));
}

/** Node `index` taken out, or null when that would leave fewer than
 *  `minNodes`. */
export function removeNode<N extends CurvePoint>(nodes: readonly N[], index: number, rules: NodeCurveRules): N[] | null {
  if (nodes.length <= rules.minNodes) return null;
  return nodes.filter((_, k) => k !== index);
}

/** Node `index` put back on the line that changes nothing: a flat curve's
 *  `baseline`, or the diagonal y = x without one. */
export function flattenNode<N extends CurvePoint>(nodes: readonly N[], index: number, baseline?: number): N[] {
  return nodes.map((n, k) => (k === index ? { ...n, y: baseline ?? n.x } : n));
}

/** Node `index`, the first or the last, put back in its corner: (0, 0) for
 *  the first, (1, 1) for the last. */
export function cornerNode<N extends CurvePoint>(nodes: readonly N[], index: number): N[] {
  const v = index === 0 ? 0 : 1;
  return nodes.map((n, k) => (k === index ? { ...n, x: v, y: v } : n));
}

/** Whether a node at x would sit within `gap` of a neighbour, or at it. */
export function crowded(nodes: readonly CurvePoint[], x: number, gap: number): boolean {
  let i = nodes.findIndex((n) => n.x > x);
  if (i === -1) i = nodes.length;
  return (i > 0 && x - nodes[i - 1].x <= gap) || (i < nodes.length && nodes[i].x - x <= gap);
}

/** The node nearest the pointer at (px, py) within `radius`, measured in the
 *  pixels `toPx` maps a node to; -1 for none. */
export function nearestNode(
  nodes: readonly CurvePoint[],
  toPx: (p: CurvePoint) => { x: number; y: number },
  px: number,
  py: number,
  radius: number,
): number {
  let best = radius * radius;
  let nearest = -1;
  nodes.forEach((n, k) => {
    const p = toPx(n);
    const d = (p.x - px) * (p.x - px) + (p.y - py) * (p.y - py);
    if (d <= best) {
      best = d;
      nearest = k;
    }
  });
  return nearest;
}
