// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// The extension store's search over the registry index. People search for
// what they want done ("fix skin tone", "my photos are grainy"), not for what
// an extension is called, and they misspell. text-search.mjs does the
// matching; this file brings the catalogue's concepts and filler words, and
// ranks entries by where their words matched (name, then keywords,
// categories, description) and by how many of the query's words they
// matched. A query as typed still matches as a substring.

"use strict";

const { BASE_STOP_WORDS, indexText, matchFields, prepareQuery, wordsNeeded } = require("./text-search.mjs");

const STOP_WORDS = [
  ...BASE_STOP_WORDS,
  ..."fix fixing get give help im like look looking make more need tool tools extension extensions safelight file files photo photos picture pictures pic pics image images shot shots better improve less".split(
    " ",
  ),
];

// Everyday words beside the terms the catalogue uses for them. A query word
// in a group also searches for the group's other words, at a lower weight.
const CONCEPTS = [
  ["greyscale", "grayscale", "monochrome", "b&w", "bw", "sepia"],
  ["harmoniser", "harmony"],
  ["skin", "portrait", "face", "complexion", "retouch", "smoothing"],
  ["spot", "dust", "blemish", "heal", "clone", "remove", "removal", "erase"],
  ["noise", "noisy", "grainy", "denoise", "speckle"],
  ["sharp", "sharpen", "blurry", "crisp", "deblur", "unsharp"],
  ["dark", "underexposed", "underexposure", "brighten", "exposure", "shadows"],
  ["overexposed", "overexposure", "blown", "highlights", "clipping"],
  ["straight", "straighten", "crooked", "tilted", "tilt", "horizon", "rotate"],
  ["perspective", "keystone", "upright", "verticals", "buildings", "architecture"],
  ["crop", "trim", "aspect", "composition"],
  ["vintage", "analog", "analogue", "retro", "film"],
  ["cast", "yellow", "warm", "cool", "temperature", "tint", "kelvin", "balance"],
  ["haze", "hazy", "fog", "foggy", "dehaze", "mist"],
  ["contrast", "punch", "pop", "flat", "dull"],
  ["vibrant", "vibrance", "saturation", "saturated", "vivid", "muted", "washed"],
  ["glow", "dreamy", "bloom", "orton", "halation"],
  ["lens", "distortion", "fringe", "fringing", "aberration", "defringe"],
  ["duplicate", "similar", "dedupe", "deduplicate"],
  ["rename", "filename", "numbering"],
  ["metadata", "exif", "iptc", "caption", "copyright"],
  ["sidecar", "xmp", "lightroom", "adobe"],
  ["keyword", "tag", "tagging"],
  ["location", "gps", "geotag", "geolocation"],
  ["share", "social", "instagram", "post", "upload"],
  ["print", "printer", "paper"],
  ["theme", "appearance", "interface"],
  ["undo", "history", "revert"],
  ["compare", "before", "after", "comparison"],
  ["burst", "continuous"],
  ["timelapse", "flicker", "deflicker"],
  ["hdr", "bracket", "bracketing"],
  ["mask", "masking", "select", "selection", "local"],
  ["import", "ingest", "card", "offload"],
  ["rating", "rate", "star", "cull", "culling", "pick", "reject"],
  ["moire", "aliasing"],
  ["watermark", "logo", "signature", "branding"],
];

const FIELD_WEIGHT = { name: 6, repo: 5, tags: 4, category: 3, description: 2 };
const WHOLE_QUERY_BONUS = 10;
const PHRASE_BONUS = 6;
const FEW_RESULTS = 3;

// An entry's searchable text, split by where it came from.
function fieldsOf(item, labels) {
  const tags = [...(item.keywords || []), ...(item.topics || [])];
  const category = [...(item.categories || []), ...(item.groups || [])].map((slug) => (labels && labels.get(slug)) || "");
  return [
    { weight: FIELD_WEIGHT.name, index: indexText([item.name]) },
    { weight: FIELD_WEIGHT.repo, index: indexText([String(item.fullName || "").split("/")[1]]) },
    { weight: FIELD_WEIGHT.tags, index: indexText(tags) },
    { weight: FIELD_WEIGHT.category, index: indexText(category) },
    { weight: FIELD_WEIGHT.description, index: indexText([item.description]) },
  ];
}

/** The entries of `items` that match `query`, best match first; `labels`
 *  maps category and group slugs to their lowercase labels, so "colour" finds
 *  the Colour category. An empty query returns `items` itself. */
function searchCatalogue(items, query, labels = null) {
  const entries = items.map((item) => ({ item, fields: fieldsOf(item, labels) }));
  const knownWords = new Set(entries.flatMap((e) => e.fields.flatMap((f) => f.index.words)));
  const prepared = prepareQuery(query, { stopWords: STOP_WORDS, concepts: CONCEPTS, knownWords });
  if (!prepared) return String(query || "").trim() ? [] : items;

  const scored = entries.map(({ item, fields }, index) => {
    const m = matchFields(prepared, fields);
    const typedHit = m.typedHit || String(item.fullName).toLowerCase().includes(prepared.typed);
    const exact = (typedHit && !prepared.oneWord) || m.phraseHit;
    const score =
      m.score + (typedHit && !prepared.oneWord ? WHOLE_QUERY_BONUS : 0) + (m.phraseHit ? PHRASE_BONUS : 0);
    return { item, index, score, covered: m.hits.filter(Boolean).length, typedHit, exact };
  });

  const ranked = (need) =>
    scored
      .filter((s) => s.typedHit || (s.score > 0 && s.covered >= need))
      .sort((a, b) => b.score - a.score || a.index - b.index)
      .map((s) => s.item);
  const most = Math.max(0, ...scored.map((s) => s.covered));
  if (most === 0) return ranked(1);
  const strict = ranked(prepared.tokens.length >= 3 ? wordsNeeded(most) : most);
  // Too few full matches for a query of several words: list the entries that
  // missed one word too, below them, unless the query named one outright.
  if (strict.length >= FEW_RESULTS || most < 2 || scored.some((s) => s.exact)) return strict;
  return ranked(most - 1);
}

module.exports = { searchCatalogue };
