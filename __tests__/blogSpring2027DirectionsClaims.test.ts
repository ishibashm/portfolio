import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildMonthlyCalendar } from "@/lib/monthlyCalendar";
import {
  STAR_NAMES,
  STARS,
  getMonthDirections,
  getYearDirections,
  kigakuMonthRange,
} from "@/lib/kigakuContent";
import { toJapanDateString } from "@/utils/japanDate";
import { extractFaq, hasEnoughFaq } from "@/lib/articleFaq";

/**
 * 公開記事 spring-2027-moving-directions-by-star の数字を判定と照合する。
 *
 * 記事の表（本命星ごとの両方吉、節月の期間、立春をまたぐ年盤の吉、
 * 節月ごとの向く日）は、方位の頁（getYearDirections / getMonthDirections）
 * と月ごとの一覧（buildMonthlyCalendar）を回した結果をそのまま書いている。
 * 判定や暦の計算を直すと記事だけが古くなるので、ここで突き合わせる
 * （blogHidoriClaims と同じ考え方）。
 */

const SLUG = "spring-2027-moving-directions-by-star";
const md = readFileSync(join(__dirname, `../content/blog/${SLUG}.md`), "utf-8");

/** [暦の年, 暦の月, 使う年盤の年] */
const TERMS: [number, number, number][] = [
  [2026, 12, 2026],
  [2027, 1, 2026],
  [2027, 2, 2027],
  [2027, 3, 2027],
  [2027, 4, 2027],
  [2027, 5, 2027],
];

const good = (vs: { kind: string; jp: string }[]) =>
  vs.filter((v) => v.kind === "good").map((v) => v.jp);

function bothGood(y: number, m: number, yb: number, star: number): string {
  const year = good(getYearDirections(yb, star).verdicts);
  const month = good(getMonthDirections(y, m, star).verdicts);
  const both = month.filter((d) => year.includes(d));
  return both.length ? both.join("・") : "なし";
}

function section(heading: string): string {
  const start = md.indexOf(heading);
  expect(start, heading).toBeGreaterThan(-1);
  const end = md.indexOf("\n## ", start + heading.length);
  return md.slice(start, end === -1 ? undefined : end);
}

/**
 * 表の行。1 列目は本命星別の頁へのリンク（[一白水星](/houi/2027/1)）に
 * なっていることがあるので、リンクでも素の名前でも拾う。
 */
function row(table: string, head: string): string[] {
  const re = new RegExp(
    `^\\| (?:\\[${head}\\]\\([^)]*\\)|${head})\\s*\\|(.+)\\|\\s*$`,
    "m",
  );
  const r = re.exec(table);
  if (!r) throw new Error(`${head} の行が無い`);
  return r[1].split("|").map((s) => s.trim());
}

const ymd = (d: Date) => toJapanDateString(d);

describe(`記事 ${SLUG} の数字`, () => {
  it.each(STARS)("本命星 %i: 両方吉の表", (star) => {
    const t = section("## 本命星ごとの、両方吉の方位");
    const cells = row(t, STAR_NAMES[star]);
    const yearGood = good(getYearDirections(2027, star).verdicts).join("・");
    expect(cells[0]).toBe(yearGood);
    TERMS.forEach(([y, m, yb], i) => {
      expect(cells[i + 1], `${y}-${m}`).toBe(bothGood(y, m, yb, star));
    });
  });

  it.each(TERMS)("%i 年 %i 月: 節月の期間と中宮", (y, m, yb) => {
    const t = section("## 本命星ごとの、両方吉の方位");
    const r = kigakuMonthRange(y, m);
    const cells = row(t, `${y} 年 ${m} 月`);
    expect(cells[0]).toBe(`${ymd(r.start)} 〜 ${ymd(r.end)}`);
    expect(cells[1]).toBe(STAR_NAMES[r.centerStar]);
    expect(cells[2]).toBe(`${yb} 年`);
  });

  it("3 月に両方吉が開くのは五黄と八白、4 月は 6 つの星", () => {
    const march = STARS.filter((s) => bothGood(2027, 3, 2027, s) !== "なし");
    const april = STARS.filter((s) => bothGood(2027, 4, 2027, s) !== "なし");
    expect(march).toEqual([5, 8]);
    expect(april).toEqual([2, 5, 6, 7, 8, 9]);
  });

  it.each(STARS)("本命星 %i: 立春をまたぐ年盤の吉", (star) => {
    const t = section("## 立春をまたぐと");
    const [y2026, y2027] = row(t, STAR_NAMES[star]);
    expect(y2026).toBe(good(getYearDirections(2026, star).verdicts).join("・"));
    expect(y2027).toBe(good(getYearDirections(2027, star).verdicts).join("・"));
  });

  it.each([
    [2027, 2],
    [2027, 3],
    [2027, 4],
  ])("%i 年 %i 月: 節月の向く日とうち土日", (y, m) => {
    const t = section("## 節月ごとの「引越しに向く日」の数");
    const r = kigakuMonthRange(y, m);
    const s = ymd(r.start);
    const e = ymd(r.end);
    const rec = [m, m + 1]
      .flatMap((mm) => buildMonthlyCalendar(y, mm).recommended)
      .filter((d) => d.date >= s && d.date <= e);
    const weekend = rec.filter((d) => d.weekday === 0 || d.weekday === 6);
    const [count, wk, dates] = row(t, `${y} 年 ${m} 月`);
    expect(count).toBe(`${rec.length} 日`);
    expect(wk).toBe(`${weekend.length} 日`);
    const listed = dates.split("・").map((x) => x.replace(/（.）/, ""));
    expect(listed).toEqual(
      rec.map(
        (d) => `${Number(d.date.slice(5, 7))}/${Number(d.date.slice(8))}`,
      ),
    );
  });

  it("2027 年 4 月の土用は 4 月 17 日から 5 月 5 日まで", () => {
    const c = buildMonthlyCalendar(2027, 4);
    expect(c.doyou).toEqual({ start: "2027-04-17", end: "2027-05-05" });
    expect(md).toContain("4 月 17 日から 5 月 5 日まで土用");
  });
});

/*
  2026-12-20 の AIO 改稿（P0-2 ①）。題・冒頭の結論・早見表のリンク・
  末尾の問答を、判定と頁の FAQPage の両方から固定する。
*/
describe(`記事 ${SLUG} の検索向けの形`, () => {
  const title = /^title: (.+)$/m.exec(md)![1];

  it("題に 2027年・引越し・吉方位・本命星別・月盤・タイミングが入る", () => {
    for (const w of [
      "2027年",
      "引越し",
      "吉方位",
      "本命星別",
      "月盤",
      "タイミング",
    ]) {
      expect(title).toContain(w);
    }
  });

  it("先に結論の最初の段落が、3 月は 2 星・2 月と 4 月は 6 星と答える", () => {
    const lead = /## 先に結論\n\n([^\n]+)\n/.exec(md)![1];
    expect(lead).toContain("3 月は五黄土星・八白土星（東）の 2 星だけ");
    expect(lead).toContain("2 月と 4 月はそれぞれ 6 星");
    const count = (m: number) =>
      STARS.filter((s) => bothGood(2027, m, 2027, s) !== "なし").length;
    expect([count(2), count(3), count(4)]).toEqual([6, 2, 6]);
  });

  it.each(STARS)(
    "本命星 %i: 早見表の星名が /houi/2027/{星} へリンクする",
    (star) => {
      const t = section("## 本命星ごとの、両方吉の方位");
      expect(t).toContain(`| [${STAR_NAMES[star]}](/houi/2027/${star}) |`);
    },
  );

  it("FAQPage は末尾の 4 問だけで、問いも答えも頁の文言のまま", () => {
    const faq = extractFaq(md, title);
    expect(hasEnoughFaq(faq)).toBe(true);
    expect(faq.map((f) => f.question)).toEqual([
      "2027年3月に吉方位がない本命星は、引越しを避けるべきですか？",
      "2027年1月と2月の引越しは、どちらの年盤で見ますか？",
      "四緑木星と三碧木星は、2027年春に年盤と月盤がそろう月がないのですか？",
      "2027年4月の土日に、暦注の条件を満たす引越しの日はありますか？",
    ]);
    // 頁に出る文字（リンクは表示文字だけ）に均して照らす
    const flat = md
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*`]/g, "")
      .replace(/\s+/g, " ");
    for (const { question, answer } of faq) {
      expect(md).toContain(`### ${question}\n`);
      // 300 字で切られる（…が付く）と頁の文と一致しなくなる
      expect(answer.endsWith("…"), question).toBe(false);
      expect(flat, question).toContain(answer);
    }
  });

  it("4 月の節月の向く日に土日は無い（問答の答えどおり）", () => {
    const r = kigakuMonthRange(2027, 4);
    const rec = [4, 5]
      .flatMap((mm) => buildMonthlyCalendar(2027, mm).recommended)
      .filter((d) => d.date >= ymd(r.start) && d.date <= ymd(r.end));
    expect(rec.filter((d) => d.weekday === 0 || d.weekday === 6)).toEqual([]);
    expect(md).toContain(
      "4/6・4/9・4/15・4/21・5/3 の 5 日で、土日に当たる日はありません",
    );
  });
});
