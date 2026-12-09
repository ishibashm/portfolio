import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getYearDirections } from "@/lib/kigakuContent";

/**
 * 下書き記事 family-different-lucky-directions-moving の数字を判定と照合する。
 *
 * 記事の「3人家族で、3つの基準を当てはめると」の表（2027 年の年盤で、
 * 一白水星・七赤金星・八白土星の各方位の判定）は、方位の頁と同じ
 * getYearDirections を回した結果をそのまま書いている。判定を直すと
 * 記事だけが古くなるので、ここで突き合わせる（blogSpring2027DirectionsClaims
 * と同じ考え方）。
 *
 * あわせて、まだ決まっていない話（拠点が移る日数・旅行の扱い）に触れて
 * いないことと、書き方の決めごと（サイト名を主語にしない）を固定する。
 */

const SLUG = "family-different-lucky-directions-moving";
const md = readFileSync(join(__dirname, `../content/blog/${SLUG}.md`), "utf-8");

const FAMILY: [string, number][] = [
  ["父（一白水星）", 1],
  ["母（七赤金星）", 7],
  ["子（八白土星）", 8],
];
const DIRS = ["北", "北東", "南", "東", "南東", "南西", "西", "北西"];

/** 表の記号。吉は「吉」、平は「平」、凶は殺の名前そのまま。 */
function cell(verdict: { kind: string; label: string }): string {
  if (verdict.kind === "good") return "吉";
  if (verdict.kind === "neutral") return "平";
  return verdict.label;
}

describe("例の表と判定", () => {
  // prettier が列をそろえるので、空白を詰めて 1 行ずつ比べる。
  const rows = md
    .slice(md.indexOf("| 方位 |"))
    .split("\n")
    .filter((l) => l.startsWith("|"))
    .map((l) =>
      l
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim()),
    );

  it("見出しの行が父・母・子の順で並ぶ", () => {
    expect(rows[0]).toEqual(["方位", ...FAMILY.map(([n]) => n)]);
  });

  it.each(DIRS)("%s の行が、2027 年の年盤の判定と同じ", (dir) => {
    const cells = FAMILY.map(([, star]) => {
      const v = getYearDirections(2027, star).verdicts.find(
        (x) => x.jp === dir,
      );
      expect(v, `${dir} の判定`).toBeDefined();
      return cell(v!);
    });
    expect(rows.find((r) => r[0] === dir)).toEqual([dir, ...cells]);
  });

  it("本文の結論（基準ごとの候補）が表から導ける", () => {
    const verdicts = FAMILY.map(
      ([, star]) => getYearDirections(2027, star).verdicts,
    );
    const of = (i: number, dir: string) =>
      verdicts[i].find((v) => v.jp === dir)!;
    const isBad = (i: number, dir: string) => of(i, dir).kind === "bad";
    const isGood = (i: number, dir: string) => of(i, dir).kind === "good";

    // 3 人に共通の凶は北・北東・南だけ
    const common = DIRS.filter((d) => [0, 1, 2].every((i) => isBad(i, d)));
    expect(common).toEqual(["北", "北東", "南"]);

    // 父に合わせる: 東と南西。東は母の本命殺
    expect(DIRS.filter((d) => isGood(0, d))).toEqual(["東", "南西"]);
    expect(of(1, "東").label).toBe("本命殺");

    // 全員: 誰にも凶が付かないのは南西だけ。吉は父と子の 2 人、母は平
    const noBad = DIRS.filter((d) => [0, 1, 2].every((i) => !isBad(i, d)));
    expect(noBad).toEqual(["南西"]);
    expect([0, 1, 2].filter((i) => isGood(i, "南西"))).toEqual([0, 1, 2]);
    expect(of(1, "南西").kind).toBe("good");

    // 母を優先: 南東・南西・北西。南東と北西は父と子に個人の凶が当たる
    expect(DIRS.filter((d) => isGood(1, d))).toEqual(["南東", "南西", "北西"]);
    for (const d of ["南東", "北西"]) {
      expect(isBad(0, d), `父 ${d}`).toBe(true);
      expect(isBad(2, d), `子 ${d}`).toBe(true);
    }
  });
});

describe("本文が「このサイトの判定」について言うこと", () => {
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const full = join(dir, name);
      return statSync(full).isDirectory()
        ? walk(full)
        : /\.(ts|tsx)$/.test(name)
          ? [full]
          : [];
    });

  it("八白土星の西は「吉」。2027 年は同じ土の二黒土星が西に入る（比和）", () => {
    const west = getYearDirections(2027, 8).verdicts.find((v) => v.jp === "西");
    expect(west?.star).toBe(2);
    expect(west?.kind).toBe("good");
    expect(west?.note).toContain("比和");
    expect(md).toContain("八白土星の西は凶に当たらず吉");
    expect(md).toContain("比和");
    expect(md).not.toContain("比和は吉に数えない");
  });

  it("例の表（年盤）には月命殺・月命的殺が出ない", () => {
    for (let star = 1; star <= 9; star++) {
      for (const v of getYearDirections(2027, star).verdicts) {
        expect(["月命殺", "月命的殺"]).not.toContain(v.label);
      }
    }
  });

  it("小児殺は src のどこにも無い（本文は「どの判定にも入れていない」と言う）", () => {
    const hits = walk(join(__dirname, "../src")).filter((f) =>
      readFileSync(f, "utf-8").includes("小児殺"),
    );
    expect(hits).toEqual([]);
    expect(md).toContain("小児殺は、サイトのどの判定にも入れていません");
  });

  it("月命殺・月命的殺は、判定の一部（月命星を渡す画面）には入っている", () => {
    const engine = readFileSync(
      join(__dirname, "../src/utils/ephemerisEngine.ts"),
      "utf-8",
    );
    expect(engine).toContain('res[dir] = "NOISE_GETSUMEI"');
    expect(md).toContain("月命星を出す一部の画面では軽い凶として見ています");
  });
});

describe("書き方の決めごと", () => {
  it("下書きのまま、公開日は 2026-12-02", () => {
    expect(md).toMatch(/^draft: true$/m);
    expect(md).toContain("publishedAt: 2026-12-02\n");
  });

  it("サイト名を主語にしない", () => {
    expect(md).not.toMatch(/Cloud ?Palette/);
  });

  it("拠点が移る日数・旅行の扱いには触れない（食い違いが未決のため）", () => {
    expect(md).not.toMatch(/75 ?日|60 ?日|拠点|旅行|単身赴任|二拠点/);
  });

  it("生年月日・住所など個人を特定する数字を書かない", () => {
    const body = md.replace(/^---[\s\S]*?---\n/, "");
    expect(body).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(body).not.toMatch(/\d{4}年\d{1,2}月\d{1,2}日生/);
  });

  it("同伴者・プランナー・時期分析への導線がある", () => {
    expect(md).toContain("(/relocation/simulator)");
    expect(md).toContain("(/houi/planner)");
    expect(md).toContain("(/relocation/timing)");
  });

  it("出典 5 件のリンクがある", () => {
    const sources = md.slice(md.indexOf("### 出典"));
    expect([...sources.matchAll(/\]\(https:\/\//g)]).toHaveLength(5);
  });
});
