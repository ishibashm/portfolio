import { describe, expect, it } from "vitest";
import { continuousPercentile } from "../src/utils/continuousPercentile";

describe("continuousPercentile (PostgreSQL percentile_cont)", () => {
  it("既知の配列を線形補間する", () => {
    const values = [1, 2, 3, 4, 5];
    expect(
      [0.1, 0.25, 0.5, 0.75, 0.9].map((p) => continuousPercentile(values, p)),
    ).toEqual([1.4, 2, 3, 4, 4.6]);
  });
  it("入力順に依存せず空なら null", () => {
    expect(continuousPercentile([9, 1], 0.5)).toBe(5);
    expect(continuousPercentile([], 0.5)).toBeNull();
  });
});
