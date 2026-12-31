// Safelight — founded and principally authored by Anthony Reimche.
// Copyright (C) 2026 Anthony Reimche. Licensed under the GNU GPL v3 with an
// attribution-preservation term (GPL v3 §7b) — see LICENSE. This notice must
// be preserved in derived versions.

// What donations have covered of Safelight's costs, and the bars that show it: which cost
// a coffee counts towards, what is left out, and that nothing about a donor gets through.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { cover, drawBars, fetchCoffees, money, textPage } from "./cost-bars.mjs";

const apple = { name: "Apple certificate", why: "Opens without a warning on a Mac", amount: 99, words: ["apple", "mac"] };
const trademark = { name: "Trademark", why: "Keeps copycats off the name", amount: 200, words: ["trademark"] };
const costs = [apple, trademark];
const gift = (amount: number, note = "") => ({ cents: amount * 100, note });
const covered = (gifts: { cents: number; note: string }[]) => cover(costs, gifts).map((cost) => cost.covered / 100);

describe("what a coffee counts towards", () => {
  it("fills the costs in their order", () => {
    expect(covered([gift(60), gift(60)])).toEqual([99, 21]);
  });

  it("goes to the cost its note names, whatever the order", () => {
    expect(covered([gift(50, "For the TRADEMARK!")])).toEqual([0, 50]);
  });

  it("gives what the named cost didn't need to the others", () => {
    expect(covered([gift(120, "for the mac users")])).toEqual([99, 21]);
  });

  it("leaves room for a later coffee that names a cost", () => {
    expect(covered([gift(99), gift(50, "apple please")])).toEqual([99, 50]);
  });

  it("only takes whole words, and no side when a note names two costs", () => {
    expect(covered([gift(10, "love my machine")])).toEqual([10, 0]);
    expect(covered([gift(99), gift(10, "apple or trademark, you pick")])).toEqual([99, 10]);
  });

  it("never covers more than a cost is", () => {
    expect(covered([gift(1000)])).toEqual([99, 200]);
  });

  it("keeps cents exact", () => {
    expect(cover([{ ...apple, amount: 0.3 }], [gift(0.1), gift(0.2)])[0].covered).toBe(30);
  });
});

describe("reading Buy Me a Coffee", () => {
  const record = {
    support_id: 1,
    support_coffees: 2,
    support_coffee_price: "5.0000",
    support_currency: "USD",
    support_note: "for apple",
    is_refunded: null,
    payer_email: "someone@example.com",
    payer_name: "Someone Private",
  };
  const answering = (...pages: object[][]) =>
    vi.fn(async (url: string) => {
      const page = Number(new URL(url).searchParams.get("page"));
      return new Response(JSON.stringify({ current_page: page, last_page: pages.length, data: pages[page - 1] }));
    });

  it("reads every page, with the key in the header and not the address", async () => {
    const get = answering([record], [{ ...record, support_coffees: 1, support_note: null }]);
    expect(await fetchCoffees("key", "USD", get)).toEqual([
      { cents: 1000, note: "for apple" },
      { cents: 500, note: "" },
    ]);
    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls[0]).toEqual([
      expect.not.stringContaining("key"),
      expect.objectContaining({ headers: expect.objectContaining({ Authorization: "Bearer key" }) }),
    ]);
  });

  it("leaves refunded coffees out", async () => {
    expect(await fetchCoffees("key", "USD", answering([{ ...record, is_refunded: 1 }]))).toEqual([]);
  });

  it("stops at another currency instead of adding it up as if it were the same", async () => {
    await expect(fetchCoffees("key", "USD", answering([{ ...record, support_currency: "CAD" }]))).rejects.toThrow(
      /CAD.*USD/,
    );
  });

  it("stops when the site refuses, or answers with something else, and names no donor", async () => {
    const refusing = vi.fn(async () => new Response("no", { status: 403 }));
    await expect(fetchCoffees("key", "USD", refusing)).rejects.toThrow("403");
    const odd = fetchCoffees("key", "USD", answering([{ ...record, support_coffee_price: "?" }]));
    await expect(odd).rejects.toThrow(/amount/);
    await expect(odd).rejects.not.toThrow(/Someone|example\.com/);
  });
});

describe("the bars", () => {
  const rows = cover([apple, { ...trademark, paid: true }], [gift(33)]);

  it.each(["light", "dark"] as const)("say each cost, its price and what is covered (%s)", (theme) => {
    const svg = drawBars(rows, "USD", theme);
    for (const text of ["Apple certificate", "US$33 of US$99", "US$0 of US$200", "Paid"]) expect(svg).toContain(text);
  });

  it("are as long as the share that is covered", () => {
    const [track, fill] = [...drawBars(rows, "USD", "light").matchAll(/<rect class="(?:track|fill)"[^>]* width="([\d.]+)"/g)];
    expect(Number(fill[1]) / Number(track[1])).toBeCloseTo(33 / 99, 2);
  });

  it("show a cost that isn't covered at all with no red", () => {
    expect(drawBars(cover([apple], []), "USD", "light")).not.toContain('class="fill"');
  });

  it("escape what a name may hold", () => {
    expect(drawBars(cover([{ ...apple, name: "R&D <test>" }], []), "USD", "light")).toContain("R&amp;D &lt;test&gt;");
  });

  it("come with the same facts as text", () => {
    const page = textPage(rows, "USD");
    expect(page).toContain("| Apple certificate | US$33 | US$99 | Open |");
    expect(page).toContain("| Trademark | US$0 | US$200 | Paid |");
  });

  it("write whole amounts without cents", () => {
    expect([money(9900, "USD"), money(1250, "USD"), money(120000, "CAD")]).toEqual(["US$99", "US$12.50", "CA$1,200"]);
  });
});

describe("costs.json", () => {
  const read = (path: string) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), "utf8");
  const file = JSON.parse(read("docs/funding/costs.json")) as {
    costs: { name: string; why: string; amount: number; words: string[] }[];
  };

  it("has a price, a reason and its own words for every cost, short enough for its bar", () => {
    const words = file.costs.flatMap((cost) => cost.words);
    expect(new Set(words).size).toBe(words.length);
    for (const cost of file.costs) {
      expect(cost.amount).toBeGreaterThan(0);
      expect(cost.name.length).toBeLessThanOrEqual(30);
      expect(cost.why.length).toBeLessThanOrEqual(56);
    }
  });

  it.each(["README.md", "SPONSORS.md"])("is drawn in %s in both themes", (path) => {
    for (const theme of ["light", "dark"]) expect(read(path)).toContain(`/SafeLight/costs/costs-${theme}.svg`);
  });
});
