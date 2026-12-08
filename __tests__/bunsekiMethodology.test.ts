import fs from "node:fs";
import path from "node:path";
import katex from "katex";
import { describe, expect, it } from "vitest";
import {
  METHODOLOGY_POLICY,
  UNREVIEWED_NOTICE,
  VIX_NOTICE,
} from "@/lib/bunseki/methodologyConfig";
import {
  COMMON_ACADEMIC_REFERENCES,
  COMMON_FORMULAS,
  COMMON_RULES,
  ENTRANCE_CARDS,
  ENTRANCE_DATA_SOURCES,
  getAllFormulas,
  getIndicator,
  GLOBAL_CHANGELOG,
  INDICATOR_IDS,
  isKnownVersion,
} from "@/lib/bunseki/methodologyContent";

const ROOT = process.cwd();

const NEW_TSX_FILES = [
  "src/components/bunseki/ServerMath.tsx",
  "src/components/bunseki/FormulaBlock.tsx",
  "src/components/bunseki/MethodologyToc.tsx",
  "src/components/bunseki/MethodologyJsonLd.tsx",
  "src/components/bunseki/IndicatorArticle.tsx",
  "src/app/bunseki/methodology/layout.tsx",
  "src/app/bunseki/methodology/page.tsx",
  "src/app/bunseki/methodology/[id]/page.tsx",
  "src/app/bunseki/methodology/[id]/[version]/page.tsx",
  "src/app/bunseki/page.tsx",
];

const ALL_NEW_SOURCE_FILES = [
  "src/lib/bunseki/methodologyConfig.ts",
  "src/lib/bunseki/methodologyTypes.ts",
  "src/lib/bunseki/methodologyContent.ts",
  "src/app/bunseki/methodology/[id]/latest/route.ts",
  ...NEW_TSX_FILES,
];

const BANNED_WORDS = [
  "当たる",
  "儲かる",
  "買い時",
  "売買の目安",
  "過熱",
  "買われすぎ",
  "売られすぎ",
  "開運指数",
  "科学が占いを証明",
];

const FORBIDDEN_CODE_TOKENS = [
  "use client",
  "emerald",
  "rose-",
  "red-",
  "green-",
  "theme-good",
  "theme-bad",
  "ScholarlyArticle",
];

function readRepoFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

function roundHalfUp1(x: number): number {
  return Math.floor(10 * x + 0.5) / 10;
}

describe("bunseki methodology", () => {
  it("renders every Formula.latex with KaTeX without throwing and includes MathML", () => {
    const formulas = getAllFormulas();
    expect(formulas.length).toBeGreaterThan(0);

    for (const formula of formulas) {
      const html = katex.renderToString(formula.latex, {
        throwOnError: true,
        strict: "ignore",
        output: "htmlAndMathml",
        trust: false,
        displayMode: true,
      });
      expect(html).toContain("katex-html");
      expect(html).toContain("<math");
      expect(html).not.toContain("katex-error");
    }
  });

  it("ensures every Formula has non-empty plainExplanation and at least one symbol", () => {
    for (const formula of getAllFormulas()) {
      expect(formula.plainExplanation.trim().length).toBeGreaterThan(0);
      expect(formula.symbols.length).toBeGreaterThanOrEqual(1);
    }
  });

  it("contains no banned words in content or new .tsx files", () => {
    const allContent = JSON.stringify({
      METHODOLOGY_POLICY,
      UNREVIEWED_NOTICE,
      VIX_NOTICE,
      COMMON_FORMULAS,
      COMMON_RULES,
      ENTRANCE_CARDS,
      ENTRANCE_DATA_SOURCES,
      GLOBAL_CHANGELOG,
      COMMON_ACADEMIC_REFERENCES,
      indicators: INDICATOR_IDS.map((id) => getIndicator(id)),
    });

    for (const word of BANNED_WORDS) {
      expect(allContent).not.toContain(word);
    }

    for (const relPath of NEW_TSX_FILES) {
      const src = readRepoFile(relPath);
      for (const word of BANNED_WORDS) {
        expect(src, `${relPath} must not contain "${word}"`).not.toContain(
          word,
        );
      }
    }
  });

  it("includes VIX notice and un-reviewed notice in entrance page and IndicatorArticle", () => {
    const configSrc = readRepoFile("src/lib/bunseki/methodologyConfig.ts");
    expect(configSrc).toContain(
      "これは VIX（恐怖指数）そのものではありません。公開データから作った別の指標です。",
    );
    expect(configSrc).toContain(
      "本文書は外部の専門家による査読を受けた学術論文ではありません。",
    );

    const entranceSrc = readRepoFile("src/app/bunseki/methodology/page.tsx");
    expect(entranceSrc).toContain("VIX_NOTICE");
    expect(entranceSrc).toContain("UNREVIEWED_NOTICE");

    const articleSrc = readRepoFile(
      "src/components/bunseki/IndicatorArticle.tsx",
    );
    expect(articleSrc).toContain("VIX_NOTICE");
    expect(articleSrc).toContain("UNREVIEWED_NOTICE");
  });

  it("contains no client directives, red/green classes, or ScholarlyArticle in new files", () => {
    for (const relPath of ALL_NEW_SOURCE_FILES) {
      const src = readRepoFile(relPath);
      for (const token of FORBIDDEN_CODE_TOKENS) {
        expect(src, `${relPath} must not contain "${token}"`).not.toContain(
          token,
        );
      }
    }
  });

  it("imports katex.min.css only in src/app/bunseki/methodology/layout.tsx", () => {
    const methodologyLayout = readRepoFile(
      "src/app/bunseki/methodology/layout.tsx",
    );
    expect(methodologyLayout).toContain("katex/dist/katex.min.css");

    const rootLayout = readRepoFile("src/app/layout.tsx");
    expect(rootLayout).not.toContain("katex.min.css");

    const globalsCss = readRepoFile("src/app/globals.css");
    expect(globalsCss).not.toContain("katex.min.css");

    for (const relPath of ALL_NEW_SOURCE_FILES) {
      if (relPath === "src/app/bunseki/methodology/layout.tsx") continue;
      expect(readRepoFile(relPath)).not.toContain("katex.min.css");
    }
  });

  it("matches CP-ANX-W and CP-COT real-data calculation examples", () => {
    const cpAnxW = (95.8333 + 81.7308 + 59.9359) / 3;
    expect(roundHalfUp1(cpAnxW)).toBe(79.2);

    const cpCotVix = (100 * (149 + 0.5)) / 156;
    expect(roundHalfUp1(cpCotVix)).toBe(95.8);

    const doc = getIndicator("cp-anx-w");
    expect(doc).not.toBeNull();
    const serialized = JSON.stringify(doc);
    expect(serialized).toContain("79.2");
    expect(serialized).toContain("95.8");
  });

  it("validates known and unknown versions via isKnownVersion", () => {
    expect(isKnownVersion("cp-anx-w", "v1.0")).toBe(true);
    expect(isKnownVersion("cp-anx-w", "v9.9")).toBe(false);
    expect(isKnownVersion("cp-anx-m", "v1.0")).toBe(true);
    expect(isKnownVersion("unknown", "v1.0")).toBe(false);
  });
});
