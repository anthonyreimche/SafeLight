import { expect, it } from "vitest";
import { idsInFile } from "./ids-in-file";

const [A, B, C] = ["a", "b", "c"].map((c) => c.repeat(32));

it("finds the ids a file holds as strings, wherever a piece ends", async () => {
  const file = new Blob([`{"é":"${A}","x":"y${B}","deep":[{"id":"${C}"}]`]);
  for (const atOnce of [1, 7, 33, 34, 35, 1000]) {
    expect([...(await idsInFile(file, new Set([A, B, C]), atOnce))]).toEqual([A, C]);
  }
});

it("looks for no others", async () => {
  expect((await idsInFile(new Blob([`"${A}"`]), new Set([B]))).size).toBe(0);
});
