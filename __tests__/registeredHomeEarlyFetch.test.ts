import { afterEach, expect, it, vi } from "vitest";

const order = vi.hoisted(() => [] as string[]);
const profile = vi.hoisted(() => ({
  resolve: (() => {}) as (value: null) => void,
}));
vi.mock("@/components/home/HomeMain", () => ({ HomeMain: () => null }));
vi.mock("@/lib/todayWeather/national", () => ({
  getNationalWeather: vi.fn(async () => {
    order.push("weather");
    throw new Error("offline");
  }),
}));
vi.mock("@/lib/bunseki/marketSources", () => ({
  fetchCot: vi.fn(async () => {
    order.push("cot");
    throw new Error("offline");
  }),
}));
vi.mock("@/lib/todayWeather/registeredOrigin", () => ({
  getRegisteredProfile: vi.fn(() => {
    order.push("profile");
    return new Promise<null>((resolve) => {
      profile.resolve = resolve;
    });
  }),
}));

import RegisteredHomePage from "@/app/home-origin/registered/page";

afterEach(() => order.splice(0));

it("登録地を待たずに天気と CFTC を取り始め、失敗しても頁を落とさない", async () => {
  const page = RegisteredHomePage({ searchParams: Promise.resolve({}) });
  await vi.waitFor(() => expect(order).toContain("profile"));
  expect(order).toEqual(["weather", "cot", "profile"]);
  profile.resolve(null);
  await expect(page).resolves.toBeTruthy();
});
