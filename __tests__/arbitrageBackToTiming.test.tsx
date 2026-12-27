import React, { act } from "react";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { HousingStatsByDirection } from "@/components/relocation/HousingStatsByDirection";

/** 京都市南区（公開の代表点）。 */
const KYOTO = { lat: 34.9819, lon: 135.7444 };

const RESPONSE = {
  directions: ["N", "NE", "E", "SE", "S", "SW", "W", "NW"].map((d) => ({
    direction: d,
    count: 1,
    rentCount: 1,
    medianRentPerSqm: 1800,
    medianMonthlyRentEstimate: null,
    vacancyRate: null,
    vacancyCount: 0,
    nearestKm: 20,
    topMunicipalities: [],
    municipalities: [],
    truncated: false,
  })),
  meta: {
    municipalitiesScanned: 8,
    dataYear: 2023,
    minKm: 5,
    maxKm: 150,
    nodeMapping: "traditional",
    source: "出典：政府統計の総合窓口(e-Stat)",
    credit: "e-Stat",
  },
};

const verdict = (tier: string, blocked = false) => ({ tier, blocked });

describe("方位ごとの街: 塞がっている方位から日取りカレンダーへ", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("塞がっている方位にだけ、日取りカレンダーへのリンクを出す", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => RESPONSE })),
    );
    render(
      <HousingStatsByDirection
        lat={KYOTO.lat}
        lon={KYOTO.lon}
        radiusKm={150}
        hasBase
        nodeMapping="traditional"
        verdicts={{
          N: verdict("S"),
          NE: verdict("X"),
          E: verdict("A"),
          SE: verdict("A", true),
          S: verdict("B"),
          SW: verdict("C"),
          W: verdict("B"),
          NW: verdict("A"),
        }}
      />,
    );
    const links = await screen.findAllByRole("link", {
      name: /開く日を日取りカレンダーで探す/,
    });
    expect(links.map((l) => l.getAttribute("href"))).toEqual([
      "/calendar",
      "/calendar",
    ]);
  });

  it("判定が無ければ出さない（塞がっているかどうか分からない）", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, json: async () => RESPONSE })),
    );
    render(
      <HousingStatsByDirection
        lat={KYOTO.lat}
        lon={KYOTO.lon}
        radiusKm={150}
        hasBase
        nodeMapping="traditional"
      />,
    );
    await screen.findByText(/方位別の家賃相場/);
    await act(async () => {
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(
      screen.queryByRole("link", { name: /開く日を日取りカレンダーで探す/ }),
    ).toBeNull();
  });
});
