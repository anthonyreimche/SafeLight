// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// Draws what Safelight costs, and what donations have covered, for the README.
//
//   node build-scripts/cost-bars.mjs <folder>
//
// The costs come from docs/funding/costs.json. The donations are the coffees on Buy Me a
// Coffee, read with BMC_TOKEN when it's set, and whatever `received` lists by hand. Only
// totals are written or printed: never a name, a note or a single amount.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const COFFEES = "https://developers.buymeacoffee.com/api/v1/supporters";
const COSTS = new URL("../docs/funding/costs.json", import.meta.url);

/** The costs with the cents `gifts` cover of each. A gift whose note names one cost goes there
 *  first. The rest, and what a named cost didn't need, fills the costs in their order. */
export function cover(costs, gifts) {
  const rows = costs.map((cost) => ({ ...cost, price: Math.round(cost.amount * 100), covered: 0 }));
  const fill = (row, cents) => {
    const used = Math.min(cents, row.price - row.covered);
    row.covered += used;
    return cents - used;
  };
  let shared = 0;
  for (const gift of gifts) {
    const words = new Set(gift.note.toLowerCase().match(/\p{L}+/gu));
    const named = rows.filter((row) => row.words.some((word) => words.has(word)));
    const cents = Math.round(gift.cents);
    shared += named.length === 1 ? fill(named[0], cents) : cents;
  }
  for (const row of rows) shared = fill(row, shared);
  return rows;
}

/** Every coffee that wasn't refunded, as cents and its note. */
export async function fetchCoffees(token, currency, get = fetch) {
  const gifts = [];
  for (let page = 1, last = 1; page <= last; page++) {
    const res = await get(`${COFFEES}?page=${page}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`Buy Me a Coffee answered ${res.status}.`);
    const body = await res.json();
    if (!Array.isArray(body.data)) throw new Error("Buy Me a Coffee's answer has no list of coffees.");
    last = Number(body.last_page) || 1;
    for (const coffee of body.data) {
      if (coffee.is_refunded) continue;
      const cents = Math.round(Number(coffee.support_coffee_price) * Number(coffee.support_coffees) * 100);
      if (!(cents > 0)) throw new Error("A coffee has no amount that can be read.");
      if (coffee.support_currency !== currency) {
        throw new Error(`A coffee is in ${coffee.support_currency}, and the costs are in ${currency}.`);
      }
      gifts.push({ cents, note: coffee.support_note ?? "" });
    }
  }
  return gifts;
}

export function money(cents, currency) {
  const sign = { USD: "US$", CAD: "CA$" }[currency] ?? `${currency} `;
  const digits = cents % 100 === 0 ? 0 : 2;
  return sign + (cents / 100).toLocaleString("en-CA", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

const state = (row) => (row.paid ? "Paid" : row.covered === row.price ? "Covered" : "Open");

// The site's paper, ink and lamp (site/index.html). `quiet` is ink or paper mixed towards GitHub's page.
const THEMES = {
  light: { text: "#16110F", quiet: "#5E5652", track: "#DDD5CB", fill: "#C40F2C" },
  dark: { text: "#F3ECE0", quiet: "#A8A097", track: "#3A3532", fill: "#E5172F" },
};
const WIDTH = 480;
const ROW = 76;
const BAR = 12;

const escapeXml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export function drawBars(rows, currency, theme) {
  const colours = THEMES[theme];
  const height = rows.length * ROW - 12;
  const bars = rows.map((row, i) => {
    const y = i * ROW;
    const share = Math.round((WIDTH * row.covered * 10) / row.price) / 10;
    const status = state(row) === "Open" ? "" : `<tspan class="state">${state(row)}.</tspan> `;
    return [
      `<text class="name" x="0" y="${y + 18}">${escapeXml(row.name)}</text>`,
      `<text class="sum" x="${WIDTH}" y="${y + 18}">${money(row.covered, currency)} of ${money(row.price, currency)}</text>`,
      `<rect class="track" y="${y + 28}" width="${WIDTH}" height="${BAR}"/>`,
      ...(share > 0 ? [`<rect class="fill" y="${y + 28}" width="${share}" height="${BAR}"/>`] : []),
      `<text class="why" x="0" y="${y + 58}">${status}${escapeXml(row.why)}</text>`,
    ].join("\n");
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" width="${WIDTH}" height="${height}" role="img" aria-label="What Safelight costs and what donations have covered">
<style>
text{font:16px system-ui,-apple-system,"Segoe UI",sans-serif;fill:${colours.text}}
.name,.state{font-weight:600}
.sum{text-anchor:end;font-variant-numeric:tabular-nums}
.why{font-size:14px;fill:${colours.quiet}}
.track{fill:${colours.track}}
.fill{fill:${colours.fill}}
</style>
${bars.join("\n")}
</svg>
`;
}

/** The same facts as text, for the page the picture links to. */
export function textPage(rows, currency) {
  const cell = (text) => text.replace(/\|/g, "\\|");
  return `# What Safelight costs

Safelight is free and nobody has to pay for it. These are its bills, and what donations have covered of
each. A coffee fills the first open one, or the one its note names. Amounts are before Buy Me a Coffee's fees.

| Cost | Covered | Price | |
|---|---:|---:|---|
${rows.map((row) => `| ${cell(row.name)} | ${money(row.covered, currency)} | ${money(row.price, currency)} | ${state(row)} |`).join("\n")}

[Buy Me a Coffee](https://buymeacoffee.com/anthonyreimche) · [How to help for free](https://github.com/anthonyreimche/SafeLight/blob/main/SPONSORS.md)

Updated once a day by a script in the Safelight repository.
`;
}

async function main(out) {
  const { currency, costs, received } = JSON.parse(readFileSync(COSTS, "utf8"));
  const gifts = received.map(({ amount, note = "" }) => ({ cents: amount * 100, note }));
  const token = process.env.BMC_TOKEN?.trim();
  if (token) gifts.push(...(await fetchCoffees(token, currency)));
  else console.log("No BMC_TOKEN: only donations typed into costs.json are counted.");
  const rows = cover(costs, gifts);
  mkdirSync(out, { recursive: true });
  for (const theme of Object.keys(THEMES)) {
    writeFileSync(path.join(out, `costs-${theme}.svg`), drawBars(rows, currency, theme));
  }
  writeFileSync(path.join(out, "README.md"), textPage(rows, currency));
  for (const row of rows) console.log(`${row.name}: ${money(row.covered, currency)} of ${money(row.price, currency)}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) throw new Error("Usage: node build-scripts/cost-bars.mjs <folder>");
  await main(process.argv[2]);
}
