// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The node edits NodeCurveEditor's gestures make: each returns new nodes, keeps
// a node's fields of its own and leaves its input alone.

import { describe, expect, it } from "vitest";
import {
  cornerNode,
  crowded,
  flattenNode,
  insertNode,
  moveNode,
  nearestNode,
  removeNode,
  type NodeCurveRules,
} from "./node-curve-edit";

const RULES: NodeCurveRules = { minGap: 0.01, periodic: false, minNodes: 2, maxNodes: 5 };
const PERIODIC: NodeCurveRules = { ...RULES, periodic: true };

interface Tangent {
  x: number;
  y: number;
  left: number;
  right: number;
}

const THREE = Object.freeze([
  { x: 0.1, y: 0.5 },
  { x: 0.5, y: 0.5 },
  { x: 0.9, y: 0.5 },
]);

describe("insertNode", () => {
  it("puts the node in x order and says where", () => {
    expect(insertNode(THREE, { x: 0.3, y: 0.8 }, RULES)).toEqual({
      nodes: [
        { x: 0.1, y: 0.5 },
        { x: 0.3, y: 0.8 },
        { x: 0.5, y: 0.5 },
        { x: 0.9, y: 0.5 },
      ],
      index: 1,
    });
  });

  it("refuses one within the least gap of a neighbour", () => {
    expect(insertNode(THREE, { x: 0.505, y: 0.2 }, RULES)).toBeNull();
    expect(insertNode(THREE, { x: 0.095, y: 0.2 }, RULES)).toBeNull();
  });

  it("refuses one past the most nodes", () => {
    const four = [...THREE, { x: 0.95, y: 0.5 }];
    const five = insertNode(four, { x: 0.3, y: 0.5 }, RULES);
    expect(five?.nodes).toHaveLength(5);
    expect(insertNode(five!.nodes, { x: 0.7, y: 0.5 }, RULES)).toBeNull();
  });

  it("on a periodic curve, refuses one too near the other end across the wrap", () => {
    expect(insertNode(THREE, { x: 0.995, y: 0.5 }, RULES)).not.toBeNull();
    const ends = [
      { x: 0.005, y: 0.5 },
      { x: 0.5, y: 0.5 },
    ];
    expect(insertNode(ends, { x: 0.999, y: 0.5 }, PERIODIC)).toBeNull();
    expect(insertNode(ends, { x: 0.98, y: 0.5 }, PERIODIC)).not.toBeNull();
  });

  it("leaves its input alone", () => {
    insertNode(THREE, { x: 0.3, y: 0.8 }, RULES);
    expect(THREE).toHaveLength(3);
  });
});

describe("moveNode", () => {
  it("moves the node and holds y to the plot", () => {
    expect(moveNode(THREE, 1, 0.6, 1.4, RULES)[1]).toEqual({ x: 0.6, y: 1 });
    expect(moveNode(THREE, 1, 0.6, -0.2, RULES)[1]).toEqual({ x: 0.6, y: 0 });
  });

  it("stops a node the least gap short of its neighbours rather than passing them", () => {
    expect(moveNode(THREE, 1, 0.95, 0.5, RULES)[1].x).toBeCloseTo(0.89, 9);
    expect(moveNode(THREE, 1, 0.02, 0.5, RULES)[1].x).toBeCloseTo(0.11, 9);
  });

  it("lets the end nodes reach the plot's edges", () => {
    expect(moveNode(THREE, 0, -0.3, 0.5, RULES)[0].x).toBe(0);
    expect(moveNode(THREE, 2, 1.3, 0.5, RULES)[2].x).toBe(1);
  });

  it("on a periodic curve, keeps the end nodes the least gap apart across the wrap", () => {
    const ends = [
      { x: 0.2, y: 0.5 },
      { x: 0.5, y: 0.5 },
      { x: 0.995, y: 0.5 },
    ];
    expect(moveNode(ends, 0, 0, 0.5, PERIODIC)[0].x).toBeCloseTo(0.005, 9);
    const first = [
      { x: 0.003, y: 0.5 },
      { x: 0.5, y: 0.5 },
      { x: 0.8, y: 0.5 },
    ];
    expect(moveNode(first, 2, 1, 0.5, PERIODIC)[2].x).toBeCloseTo(0.993, 9);
  });

  it("keeps the node's fields of its own", () => {
    const nodes: Tangent[] = [
      { x: 0, y: 0.5, left: 0.35, right: 0.35 },
      { x: 1, y: 0.5, left: 0.2, right: 0.4 },
    ];
    expect(moveNode(nodes, 1, 0.8, 0.7, RULES)[1]).toEqual({ x: 0.8, y: 0.7, left: 0.2, right: 0.4 });
  });
});

describe("removeNode", () => {
  it("takes the node out", () => {
    expect(removeNode(THREE, 1, RULES)).toEqual([
      { x: 0.1, y: 0.5 },
      { x: 0.9, y: 0.5 },
    ]);
  });

  it("refuses to go under the fewest nodes", () => {
    expect(removeNode(THREE.slice(0, 2), 0, RULES)).toBeNull();
    expect(removeNode(THREE.slice(0, 2), 0, { ...RULES, minNodes: 1 })).toEqual([{ x: 0.5, y: 0.5 }]);
  });
});

describe("flattenNode", () => {
  it("puts the node back on a flat curve's baseline", () => {
    expect(flattenNode(THREE.map((n) => ({ ...n, y: 0.9 })), 1, 0.5)[1]).toEqual({ x: 0.5, y: 0.5 });
  });

  it("puts the node back on the diagonal without a baseline", () => {
    expect(flattenNode(THREE, 2)[2]).toEqual({ x: 0.9, y: 0.9 });
  });
});

describe("nearestNode", () => {
  const toPx = (p: { x: number; y: number }) => ({ x: p.x * 100, y: (1 - p.y) * 100 });

  it("finds the closest node within reach, in pixels", () => {
    expect(nearestNode(THREE, toPx, 48, 52, 10)).toBe(1);
    expect(nearestNode(THREE, toPx, 31, 50, 10)).toBe(-1);
  });

  it("prefers the nearer of two in reach", () => {
    const close = [
      { x: 0.5, y: 0.5 },
      { x: 0.56, y: 0.5 },
    ];
    expect(nearestNode(close, toPx, 54, 50, 10)).toBe(1);
  });
});

describe("cornerNode", () => {
  it("puts the first node in the lower left corner and the last in the upper right, keeping its own fields", () => {
    const tangents = THREE.map((n) => ({ ...n, left: 0.2 }));
    expect(cornerNode(tangents, 0)[0]).toEqual({ x: 0, y: 0, left: 0.2 });
    expect(cornerNode(tangents, 2)[2]).toEqual({ x: 1, y: 1, left: 0.2 });
    expect(cornerNode(tangents, 2).slice(0, 2)).toEqual(tangents.slice(0, 2));
  });
});

describe("crowded", () => {
  it("is true for an x within the gap of a neighbour, at the gap too", () => {
    expect(crowded(THREE, 0.52, 0.025)).toBe(true);
    expect(crowded(THREE, 0.48, 0.025)).toBe(true);
    expect(crowded(THREE, 0.6, 0.1)).toBe(true);
    expect(crowded(THREE, 0.3, 0.025)).toBe(false);
    expect(crowded([], 0.5, 0.025)).toBe(false);
  });
});
