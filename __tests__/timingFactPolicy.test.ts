import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function listFiles(dir: string, ext: string): string[] {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) return [];
  return fs
    .readdirSync(full)
    .filter((f) => f.endsWith(ext))
    .map((f) => path.join(dir, f));
}

const TARGET_FILES = [
  ...listFiles("src/components/timing", ".tsx"),
  ...listFiles("src/lib/timing", ".ts"),
  "src/app/rekishi/page.tsx",
  "src/app/koyomi-jijitsu/page.tsx",
];

const FORBIDDEN_CODE_TOKENS = [
  '"use client"',
  "'use client'",
  "useState",
  "useEffect",
  "onClick",
  "localStorage",
  "emerald",
  "green-",
  "red-",
  "rose-",
  "lime-",
  "teal-",
  "theme-good",
  "theme-bad",
];

const FORBIDDEN_WORDS = [
  "当たる",
  "的中",
  "効果がある",
  "儲かる",
  "勝てる",
  "買い時",
  "売り時",
  "売買の目安",
  "過熱",
  "買われすぎ",
  "売られすぎ",
  "暴落サイン",
  "恐怖のピーク",
  "開運指数",
  "運気スコア",
  "ご利益ランキング",
  "科学が占いを証明",
  "統計学的に正しい",
];

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === r) {
    h = (g - b) / d + (g < b ? 6 : 0);
  } else if (max === g) {
    h = (b - r) / d + 2;
  } else {
    h = (r - g) / d + 4;
  }
  h *= 60;
  return { h, s, l };
}

describe("timing fact policy", () => {
  it("checks all target files exist and contain no client JS, green/red classes, or forbidden words", () => {
    expect(TARGET_FILES.length).toBeGreaterThanOrEqual(8);
    for (const rel of TARGET_FILES) {
      const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
      for (const token of FORBIDDEN_CODE_TOKENS) {
        expect(content, `${rel} must not contain ${token}`).not.toContain(
          token,
        );
      }
      for (const word of FORBIDDEN_WORDS) {
        expect(content, `${rel} must not contain ${word}`).not.toContain(word);
      }
    }
  });

  it("keeps factLabels.ts hex colors outside green (80-165) and red (340-360, 0-20) hues when saturated", () => {
    const content = fs.readFileSync(
      path.join(ROOT, "src/lib/timing/factLabels.ts"),
      "utf8",
    );
    const matches = content.match(/#[0-9A-Fa-f]{6}/g) ?? [];
    expect(matches.length).toBeGreaterThan(0);

    for (const hex of matches) {
      const { h, s } = hexToHsl(hex);
      if (s >= 0.08) {
        expect(
          h >= 80 && h <= 165,
          `${hex} has green-range hue ${h.toFixed(1)}`,
        ).toBe(false);
        expect(
          h >= 340 || h <= 20,
          `${hex} has red-range hue ${h.toFixed(1)}`,
        ).toBe(false);
      }
    }
  });
});
