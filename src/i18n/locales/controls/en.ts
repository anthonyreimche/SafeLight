// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The kit's controls: sliders, colour fields, curve and band editors, marker
// strips, the histogram, ratings and thumbnail badges. Most of it is tooltips
// and screen-reader text, which every panel using these controls shows.

export default {
  "slider.tip": "Drag to adjust · hold Shift for fine control · Shift+scroll to step · double-click to reset",
  "slider.tip.auto": "Drag to adjust · hold Shift for fine control · Shift+scroll to step · double-click to reset · Shift+double-click for auto",
  "slider.tip.jump": "Click to set · drag to adjust · hold Shift for fine control · Shift+scroll to step · double-click to reset",
  "slider.tip.jump.auto": "Click to set · drag to adjust · hold Shift for fine control · Shift+scroll to step · double-click to reset · Shift+double-click for auto",
  "slider.value": "{name} value",

  "colour.choose": "Choose: {name}",
  "colour.pick": "Pick {name} from the photo",
  "colour.pick.tip": "Click the photo to take its colour",
  "colour.area": "{name} hue and saturation",
  "colour.area.value": "Hue {hue}°, saturation {saturation}%",
  "colour.hue": "{name} hue",
  "colour.lightness": "{name} lightness",
  "colour.opacity": "{name} opacity",
  "colour.hex": "{name} hex",

  "curve.channels": "Curve channel",
  "curve.label": "Tone curve, {channel} channel. {point}.",
  "curve.point": "Point {n} of {count}: input {input}, output {output}",
  "curve.added": "Added. {point}",
  "curve.endpoints": "Endpoints can't be removed",
  "curve.removed": { one: "Removed point. {count} point remains", other: "Removed point. {count} points remain" },
  "curve.tip": "Click to add a point · drag to move · double-click to remove",
  "curve.tip.keys": "Click to add a point · drag to move · double-click to remove. Focused: arrows nudge, Page Up/Down select, Enter adds, Delete removes",
  "curve.previous": "Select previous point",
  "curve.next": "Select next point",
  "curve.in": "In",
  "curve.out": "Out",
  "curve.in.level": "Selected point input level (0–255)",
  "curve.out.level": "Selected point output level (0–255)",
  "curve.add": "Add point",
  "curve.remove": "Remove selected point",
  "curve.help": "Tone curve graph editor. Arrow keys move the selected point; hold Shift for larger steps. Page Up and Page Down select the next or previous point; Home and End select the first or last. Enter adds a point; Delete removes the selected one.",

  "nodes.point": "Point {n} of {count} at {x}, {y}",
  "nodes.noRoom": "No room for another point here",
  "nodes.minimum": { one: "The curve keeps at least {count} point", other: "The curve keeps at least {count} points" },
  "nodes.corner": "Put back in its corner. {point}",
  "nodes.drag": "Drag a point to move it",
  "nodes.add": "drag elsewhere to add one",
  "nodes.addOnCurve": "Ctrl+click to add one on the curve",
  "nodes.wheel": "Shift+wheel to move one",
  "nodes.dragPast": "drag one past a neighbour to remove it",
  "nodes.remove": "right-click to remove one",
  "nodes.removeOrCorner": "right-click to remove one or put an end back in its corner",
  "nodes.flatten": "Ctrl+right-click to put it back on the line",
  "nodes.focused": "Focused: arrows nudge, Page Up/Down select, Enter adds, Delete removes",
  "nodes.focused.steps": "Focused: arrows nudge (Shift ×10, Ctrl ×0.1), Page Up/Down select, Enter adds, Delete removes",
  "nodes.help": "Curve graph editor. Arrow keys move the selected point; hold Shift for larger steps. Page Up and Page Down select the next or previous point; Home and End select the first or last. Enter adds a point; Delete removes the selected one.",
  "nodes.help.fine": "Curve graph editor. Arrow keys move the selected point; hold Shift for larger steps or Ctrl for smaller ones. Page Up and Page Down select the next or previous point; Home and End select the first or last. Enter adds a point; Delete removes the selected one.",
  "gesture.reset": "double-click to reset",
  "gesture.withKeys": "{gestures}. {keys}",

  "bands.band": "Band {n}",
  "bands.raise": "Drag up or down to raise or lower the curve around the pointer",
  "bands.pull": "Drag to pull the curve toward the pointer",
  "bands.reach": "the wheel sets how far a drag reaches",
  "bands.move": "drag under the graph to move a band",
  "bands.keys": "Focused: Up and Down move the selected band (Shift for larger steps), Left and Right, Page Up and Page Down select",
  "bands.keys.switch": "Focused: Up and Down move the selected band (Shift for larger steps), Left and Right, Page Up and Page Down select, T switches the curve",
  "bands.keys.movable": "Focused: Up and Down move the selected band (Shift for larger steps), Left and Right move it along, Page Up and Page Down select",
  "bands.keys.movable.switch": "Focused: Up and Down move the selected band (Shift for larger steps), Left and Right move it along, Page Up and Page Down select, T switches the curve",
  "bands.help": "Band curve editor. Up and Down move the selected band; hold Shift for larger steps. Left and Right, Page Up and Page Down select the next or previous band; Home and End select the first or last.",
  "bands.help.switch": "Band curve editor. Up and Down move the selected band; hold Shift for larger steps. Left and Right, Page Up and Page Down select the next or previous band; Home and End select the first or last. T switches to the next curve.",
  "bands.help.movable": "Band curve editor. Up and Down move the selected band; hold Shift for larger steps. Left and Right move it along; Page Up and Page Down select the next or previous band; Home and End select the first or last.",
  "bands.help.movable.switch": "Band curve editor. Up and Down move the selected band; hold Shift for larger steps. Left and Right move it along; Page Up and Page Down select the next or previous band; Home and End select the first or last. T switches to the next curve.",

  "markers.tip": "Drag a handle to move it",
  "markers.tip.span": "Drag a handle to move it · drag between the handles to move both",
  "markers.span": "{from} to {to}",

  "histogram.channels": "Histogram channel",
  "histogram.clipping": "Toggle clipping overlay ({key})",
  "histogram.zone.blacks": "Blacks",
  "histogram.zone.shadows": "Shadows",
  "histogram.zone.exposure": "Exposure",
  "histogram.zone.highlights": "Highlights",
  "histogram.zone.whites": "Whites",

  "rating.label": "Rating: {value} of 5 stars",
  "rating.star": { one: "{count} star", other: "{count} stars" },

  "badge.edited": "Edited",
  "badge.fileType": "{type} file",
  "stack.expand": "Expand stack of {count}",
  "stack.collapse": "Collapse stack of {count}",
} as const;
