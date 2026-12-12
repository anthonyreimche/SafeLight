import { describe, expect, it } from "vitest";
import { formatMessage, isMessage, placeholders } from "./format";

describe("formatMessage", () => {
  it("returns plain text as it is", () => {
    expect(formatMessage("Export", undefined, "en")).toBe("Export");
  });

  it("fills {name} placeholders from the values", () => {
    expect(formatMessage("Open {name} in {where}", { name: "Basic", where: "Develop" }, "en"))
      .toBe("Open Basic in Develop");
    expect(formatMessage("{n}%", { n: 150 }, "en")).toBe("150%");
  });

  it("leaves a placeholder with no value in view", () => {
    expect(formatMessage("Hello {name}", {}, "en")).toBe("Hello {name}");
  });

  it("keeps doubled braces as literal braces", () => {
    expect(formatMessage("{{name}} is {name}", { name: "x" }, "en")).toBe("{name} is x");
  });

  it("picks the plural form for count by the language's rules", () => {
    const photos = { one: "{count} photo", other: "{count} photos" };
    expect(formatMessage(photos, { count: 1 }, "en")).toBe("1 photo");
    expect(formatMessage(photos, { count: 0 }, "en")).toBe("0 photos");
    expect(formatMessage(photos, { count: 3 }, "en")).toBe("3 photos");
    // French counts 0 as one.
    const photosFr = { one: "{count} photo", other: "{count} photos" };
    expect(formatMessage(photosFr, { count: 0 }, "fr")).toBe("0 photo");
  });

  it("prefers an exact =N form over the category", () => {
    const m = { "=0": "No photos", one: "{count} photo", other: "{count} photos" };
    expect(formatMessage(m, { count: 0 }, "en")).toBe("No photos");
    expect(formatMessage(m, { count: 1 }, "en")).toBe("1 photo");
  });

  it("uses other when count is missing or the category isn't given", () => {
    expect(formatMessage({ one: "a", other: "many" }, {}, "en")).toBe("many");
    expect(formatMessage({ other: "{count} 张" }, { count: 1 }, "zh-Hans")).toBe("1 张");
  });

  it("uses English plural rules for a tag the runtime refuses", () => {
    expect(formatMessage({ one: "a", other: "b" }, { count: 1 }, "not a tag")).toBe("a");
  });
});

describe("isMessage", () => {
  it("accepts text and plural objects that have other", () => {
    expect(isMessage("x")).toBe(true);
    expect(isMessage({ one: "a", other: "b" })).toBe(true);
    expect(isMessage({ "=0": "none", other: "b" })).toBe(true);
  });

  it("refuses anything else", () => {
    expect(isMessage(3)).toBe(false);
    expect(isMessage(null)).toBe(false);
    expect(isMessage({ one: "a" })).toBe(false);
    expect(isMessage({ other: "b", lots: "c" })).toBe(false);
    expect(isMessage({ other: 2 })).toBe(false);
    expect(isMessage(["a"])).toBe(false);
  });
});

describe("placeholders", () => {
  it("lists a message's placeholder names, sorted and once each", () => {
    expect(placeholders("{b} and {a} and {b}")).toEqual(["a", "b"]);
    expect(placeholders({ one: "{count} file", other: "{count} files in {dir}" })).toEqual(["count", "dir"]);
    expect(placeholders("{{literal}}")).toEqual([]);
  });
});
