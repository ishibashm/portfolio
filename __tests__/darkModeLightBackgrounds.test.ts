import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * ダークモードで、明るい地色を直書きしたまま `dark:` を付けない。
 *
 * /houi/relocation-calendar の「全方位凶」の行が `bg-rose-100` だけで、
 * ダークでは淡いピンクの地に白い文字（1.05:1）になって読めなかった
 * （2026-12-16 に報告）。文字色はテーマ任せ（ダークで明るくなる）なのに、
 * 地色だけがライト用に固定されている、という組み合わせが原因。
 * 同じ形がサイト全体で 100 か所以上あった。
 *
 * 明るい地色（`bg-white` と `bg-<色>-50/100/200`）を書いた className には、
 * 同じ文字列の中に `dark:` の指定を置く。テーマの色
 * （`dark:bg-theme-bad-soft` など）を使えばライトは変わらない。
 *
 * 例外は理由つきで下に並べる。
 */

const ROOT = join(process.cwd(), "src");

/**
 * `palette-flip`（globals.css）の中で描く部品。ダークでは色段を
 * 50↔950 … 400↔600 で入れ替えるので、`bg-emerald-50` は暗い地に、
 * `text-emerald-700` は明るい文字になる。`dark:` を足さなくてよい。
 */
const PALETTE_FLIP_TREE = [
  "components/SolarTimeClock.tsx",
  "components/SolarTimeTable.tsx",
  "components/TacticalMagneticMap.tsx",
  "components/BioMagneticDashboard.tsx",
  "components/MagneticMapInner.tsx",
  "components/ClockDisplay.tsx",
  "components/MagneticSpatialHUD.tsx",
  "components/KigakuBoard.tsx",
  "components/TelemetryChart.tsx",
  "components/home/ConsultPanel.tsx",
  "components/home/DestinationMapPanel.tsx",
  "components/home/ScorecardPanel.tsx",
  "lib/scoreTier.ts",
];

const EXCEPTIONS: Record<string, string> = {
  // Leaflet の吹き出し（popup）は地図の CSS で白地のまま。中の文字は
  // ライト用の濃い色でよく、`dark:` で明るくすると白地に白になる。
  "utils/tierDisplay.ts": "LIGHT_TIER_BADGE_CLASS は吹き出し用（白地のまま）",
  "components/map/PowerSpotLayer.tsx": "Leaflet の吹き出し",
  "components/map/StationLayer.tsx": "Leaflet の吹き出し",
  "components/map/UserSpotLayer.tsx": "Leaflet の吹き出し",
  "components/ArbitrageMapInner.tsx": "Leaflet の吹き出しと地図上の注記",
  // 地図の上に置く注記。文字色も濃い琥珀で直書きしてあり、地図の上では
  // ライト・ダークどちらでも同じ見え方にしている。
  "components/map/CurrentLocationControl.tsx": "地図上の注記（文字色も固定）",
  // どこからも import されていない（2026-12-16 時点）。
  "components/realestate/AstroGridCalendar.tsx": "未使用",
};

const HUE =
  "red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|slate|gray|zinc|neutral|stone";

/** 明るい地色。`hover:` などの前置きが付いたものは対象にしない。 */
const LIGHT_BG = new RegExp(
  `(?<![:\\w/\\[-])bg-(?:white|(?:${HUE})-(?:50|100|200))(?:/\\d+)?(?![\\w-])`,
);

/** ソースの文字列リテラル（"…"・'…'・`…`）。 */
const STRING = /"([^"\n]*)"|`([^`]*)`|'([^'\n]*)'/g;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(tsx|ts)$/.test(name) && !/\.test\./.test(name)) out.push(p);
  }
  return out;
}

const rel = (p: string) => relative(ROOT, p).split("\\").join("/");

function lightBackgroundsWithoutDark(src: string): string[] {
  const bad: string[] = [];
  for (const m of src.matchAll(STRING)) {
    const s = m[1] ?? m[2] ?? m[3] ?? "";
    if (LIGHT_BG.test(s) && !s.includes("dark:")) bad.push(s.trim());
  }
  return bad;
}

describe("ダークモードで明るい地色を直書きのまま残さない", () => {
  const files = walk(ROOT);

  it("見張りが空回りしていない（頁と部品を読めている）", () => {
    expect(files.length).toBeGreaterThan(200);
    expect(
      files.some((p) => rel(p) === "app/houi/relocation-calendar/page.tsx"),
    ).toBe(true);
  });

  it("例外に挙げたファイルが実在する（消えたら例外からも外す）", () => {
    const all = new Set(files.map(rel));
    for (const p of [...PALETTE_FLIP_TREE, ...Object.keys(EXCEPTIONS)]) {
      expect(all.has(p), p).toBe(true);
    }
  });

  it("明るい地色には同じ className に dark: の指定がある", () => {
    const skip = new Set([...PALETTE_FLIP_TREE, ...Object.keys(EXCEPTIONS)]);
    const bad: string[] = [];
    for (const p of files) {
      if (skip.has(rel(p))) continue;
      for (const s of lightBackgroundsWithoutDark(readFileSync(p, "utf8"))) {
        bad.push(`${rel(p)}: ${s.slice(0, 120)}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("検出そのものが空回りしていない（元の「全方位凶」の行を拾う）", () => {
    expect(
      lightBackgroundsWithoutDark(
        `className={w.allDirectionsBad ? "border-b bg-rose-100" : "border-b"}`,
      ),
    ).toEqual(["border-b bg-rose-100"]);
    expect(
      lightBackgroundsWithoutDark(
        `"border-b bg-rose-100 dark:bg-theme-bad-soft"`,
      ),
    ).toEqual([]);
    // 前置きつき・不透明度つきの扱い
    expect(lightBackgroundsWithoutDark(`"hover:bg-stone-100"`)).toEqual([]);
    expect(lightBackgroundsWithoutDark(`"bg-amber-50/60 p-4"`)).toEqual([
      "bg-amber-50/60 p-4",
    ]);
    expect(lightBackgroundsWithoutDark(`"bg-emerald-500/10"`)).toEqual([]);
  });
});

describe("palette-flip の範囲", () => {
  const css = readFileSync(join(ROOT, "app", "globals.css"), "utf8");
  const block = css.match(/\.dark \.palette-flip \{([^}]*)\}/)?.[1] ?? "";

  it("ダッシュボードの根に palette-flip が付いている", () => {
    const src = readFileSync(
      join(ROOT, "components", "SolarTimeClock.tsx"),
      "utf8",
    );
    expect(src).toMatch(/className="palette-flip /);
  });

  it("どの色も 50〜400・600〜950 の 10 段を入れ替えている（500 は触らない）", () => {
    for (const hue of HUE.split("|")) {
      for (const n of [50, 100, 200, 300, 400, 600, 700, 800, 900, 950]) {
        expect(block, `${hue}-${n}`).toContain(`--color-${hue}-${n}:`);
      }
      expect(block).not.toContain(`--color-${hue}-500:`);
    }
  });

  it("範囲の中の部品は dark: に色段を書かない（書くと反転されて逆になる）", () => {
    const shade = new RegExp(
      `dark:[\\w:-]*(?:bg|text|border|ring|fill|stroke)-(?:${HUE})-\\d+`,
      "g",
    );
    const bad: string[] = [];
    for (const p of PALETTE_FLIP_TREE) {
      const src = readFileSync(join(ROOT, p), "utf8");
      for (const m of src.matchAll(shade)) bad.push(`${p}: ${m[0]}`);
    }
    expect(bad).toEqual([]);
  });
});
