import { describe, expect, it } from "vitest";
import {
  buildBunsekiHref,
  canonicalizeBunsekiQuery,
} from "@/lib/bunseki/query";

function canonical(raw: string) {
  return canonicalizeBunsekiQuery(new URLSearchParams(raw));
}

describe("/bunseki query canonicalization", () => {
  it("keeps the root URL as the default state", () => {
    expect(canonical("")).toEqual({ search: "", changed: false });
    expect(
      canonical("range=3m&s=usdjpy,us10y,jp10y,cpanxw,temp&tf=d&stl=0"),
    ).toEqual({ search: "", changed: true });
  });

  it("normalizes values and parameter order", () => {
    expect(canonical("tf=w&s=wti,usdjpy,wti&pref=01&range=1y")).toEqual({
      search: "range=1y&s=usdjpy,wti&pref=1&tf=w",
      changed: true,
    });
    expect(canonical("range=1y&s=usdjpy,wti&pref=1&tf=w")).toEqual({
      search: "range=1y&s=usdjpy,wti&pref=1&tf=w",
      changed: false,
    });
  });

  it("drops unknown and invalid values instead of rendering them", () => {
    expect(
      canonical("range=garbage&s=bad&pref=48&tf=1h&stl=yes&foo=bar"),
    ).toEqual({ search: "", changed: true });
  });

  it("keeps range with monthly and yearly charts (range still drives the lower sections)", () => {
    // 5年に広がるのは主グラフだけ。下の重ね合わせ・比較表は range の期間を使うので寄せない。
    expect(canonical("range=3m&tf=m")).toEqual({
      search: "tf=m",
      changed: true,
    });
    expect(canonical("range=1y&tf=m")).toEqual({
      search: "range=1y&tf=m",
      changed: false,
    });
    expect(canonical("range=5y&tf=y")).toEqual({
      search: "range=5y&tf=y",
      changed: false,
    });
  });

  it("collapses repeated parameters to the first normalized value", () => {
    expect(canonical("range=1y&range=5y&s=usdjpy&s=wti")).toEqual({
      search: "range=1y&s=usdjpy",
      changed: true,
    });
  });

  it("builds canonical shareable URLs for controls", () => {
    expect(
      buildBunsekiHref({
        range: "3m",
        selected: ["usdjpy", "us10y", "jp10y", "cpanxw", "temp"],
        tf: "d",
      }),
    ).toBe("/bunseki");
    expect(
      buildBunsekiHref(
        { range: "3m", selected: ["wti", "usdjpy"], pref: 23, tf: "m" },
        "#timeline",
      ),
    ).toBe("/bunseki?s=usdjpy,wti&pref=23&tf=m#timeline");
  });
});
