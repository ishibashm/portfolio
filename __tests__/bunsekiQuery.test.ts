import { describe, expect, it } from "vitest";
import { canonicalizeBunsekiQuery } from "@/lib/bunseki/query";

function canonical(raw: string) {
  return canonicalizeBunsekiQuery(new URLSearchParams(raw));
}

describe("/bunseki query canonicalization", () => {
  it("keeps the root URL unchanged when there are no query parameters", () => {
    expect(canonical("")).toEqual({ search: "", changed: false });
  });

  it("canonicalizes any query parameters to the bare /bunseki URL", () => {
    expect(
      canonical("range=3m&s=usdjpy,us10y,jp10y,cpanxw,temp&tf=d&stl=0"),
    ).toEqual({ search: "", changed: true });
    expect(canonical("tf=w&s=wti,usdjpy,wti&pref=01&range=1y")).toEqual({
      search: "",
      changed: true,
    });
    expect(
      canonical("range=garbage&s=bad&pref=48&tf=1h&stl=yes&foo=bar"),
    ).toEqual({ search: "", changed: true });
    expect(canonical("pref=23")).toEqual({ search: "", changed: true });
  });
});
