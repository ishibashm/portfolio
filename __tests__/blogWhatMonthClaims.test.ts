import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  STARS,
  getMonthDirections,
  getYearDirections,
} from "@/lib/kigakuContent";
import { extractFaq, hasEnoughFaq } from "@/lib/articleFaq";

/**
 * 公開記事 what-month-is-best-for-moving の、2027 年春の方位の一文と
 * FAQPage を判定と頁の文言で固定する（2026-12-20、P0-2 ②）。
 *
 * 「3 月の節月には、どの本命星でも年盤と月盤がそろう方位が無かった」と
 * 書いていたが、リンク先の春の記事（と判定）は「五黄土星と八白土星の東」
 * だった。数え方は春の記事のテスト（blogSpring2027DirectionsClaims）と同じ。
 */

const SLUG = "what-month-is-best-for-moving";
const md = readFileSync(join(__dirname, `../content/blog/${SLUG}.md`), "utf-8");
const title = /^title: (.+)$/m.exec(md)![1];

const good = (vs: { kind: string; jp: string }[]) =>
  vs.filter((v) => v.kind === "good").map((v) => v.jp);

function bothGood(m: number, star: number): string[] {
  const year = good(getYearDirections(2027, star).verdicts);
  return good(getMonthDirections(2027, m, star).verdicts).filter((d) =>
    year.includes(d),
  );
}

describe(`記事 ${SLUG} の 2027 年春の方位`, () => {
  it("3 月の節月に両方吉が開くのは五黄土星と八白土星の東だけ", () => {
    const march = STARS.map((s) => [s, bothGood(3, s)] as const).filter(
      ([, d]) => d.length > 0,
    );
    expect(march).toEqual([
      [5, ["東"]],
      [8, ["東"]],
    ]);
    expect(md).toContain(
      "3月の節月（2027年3月6日〜4月4日）に年盤と月盤の両方で吉になる方位が開くのは五黄土星と八白土星の東だけ",
    );
    expect(md).not.toContain("どの本命星でも年盤と月盤がそろう方位が無かった");
  });

  it("2 月と 4 月の節月は、それぞれ 6 つの星に開く", () => {
    const count = (m: number) =>
      STARS.filter((s) => bothGood(m, s).length > 0).length;
    expect([count(2), count(4)]).toEqual([6, 6]);
    expect(md).toContain(
      "2月の節月（2月4日〜3月5日）と4月の節月（4月5日〜5月5日）はそれぞれ6つの星に開く",
    );
  });
});

describe(`記事 ${SLUG} の FAQPage`, () => {
  it("既存の 5 問を保ち、調べ方の 1 問を足して 6 問。頁の文言のまま", () => {
    const faq = extractFaq(md, title);
    expect(hasEnoughFaq(faq)).toBe(true);
    expect(faq.map((f) => f.question)).toEqual([
      "引越しにいちばん安い月はいつですか？",
      "6月の引越しはよくないのですか？",
      "引越ししてはいけない月はありますか？",
      "九星気学では、引越しの月は年盤と月盤のどちらで見ますか？",
      "3月の引越しは避けたほうがいいですか？",
      "自分の場合に引越しの時期を調べるには、どのページを使えばいいですか？",
    ]);
    const flat = md
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
      .replace(/[*`]/g, "")
      .replace(/\s+/g, " ");
    for (const { question, answer } of faq) {
      expect(md).toContain(`## ${question}\n`);
      expect(answer.endsWith("…"), question).toBe(false);
      expect(flat, question).toContain(answer);
    }
  });
});
