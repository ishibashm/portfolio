import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  judgeDayAllDirections,
  gradeVerdict,
  ALL_DIRECTIONS,
} from "@/utils/auspiciousDays";
import { getHonmeiStar, getPersonalVoidZodiac } from "@/utils/ephemerisEngine";
import { forecastAnchorMs } from "@/utils/boardInstant";
import { parseJapanDateTime } from "@/utils/japanDate";
import { directionLabelName } from "@/lib/directionLabels";
import { DIRECTION_LABELS } from "@/utils/directionGeo";
import type { TenchusatsuMode } from "@/utils/tenchusatsuPolicy";
import { DEFAULT_TENCHUSATSU_MODE } from "@/utils/tenchusatsuPolicy";

/**
 * 公開記事 what-this-tool-can-and-cannot-decide の数字をエンジンと照合する。
 *
 * この記事は**判定エンジンを回した結果をそのまま表に書いている**。
 * 段階の割り当て（gradeVerdict）や年盤の塞ぎ方を直すと、記事だけが
 * 古くなる。散文は tsc も lint も守ってくれないので、ここで突き合わせる
 * （blogFengShuiClaims・blogHonmeisatsuClaims と同じ考え方）。
 *
 * ## 何を固定して、何を固定しないか
 *
 * **固定する**のは暦と判定エンジンから出る数字だけ。これは入力
 * （生年月日・期間・経度・天中殺の効かせ方）が同じなら必ず同じ値になる。
 *
 * **固定しないのは巡回のデータから出る数字**（記事の「数えられないもの」
 * にある空の方位の内訳 117 / 364 / 7 / 233）。あれは `areaDirections.json`
 * が更新されるたびに動くので、ここに書くと**関係の無いデータ更新で CI が
 * 落ちる**。記事側は測った日付を添えて「毎晩動く」と明記する扱いにした
 * （実際 4 日前は 714 方位で 113 / 365 / 7 / 229 だった）。
 */

const md = readFileSync(
  join(__dirname, "../content/blog/what-this-tool-can-and-cannot-decide.md"),
  "utf-8",
);

/** 記事が条件として書いている値。ここを変えたら記事の表も変わる。 */
const FROM = "2026-10-01T12:00:00+09:00";
const TO = "2027-09-30T12:00:00+09:00";
const LON = 139.6917;
const YEAR_BOARD_AT = "2026-11-01T12:00:00+09:00";

/** 記事が並べている 4 人。 */
const BIRTHS = [
  "1990-01-02",
  "1985-07-20",
  "1972-11-11",
  "2000-03-15",
] as const;

/** 生年月日ごとの時刻（記事には出さないが計算には要る）。 */
const BIRTH_TIME: Record<string, string> = {
  "1990-01-02": "05:30",
  "1985-07-20": "12:00",
  "1972-11-11": "09:00",
  "2000-03-15": "18:00",
};

const ORDER = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;

function paramsFor(birth: string) {
  const d = parseJapanDateTime(`${birth}T${BIRTH_TIME[birth]}`);
  return {
    honmeiStar: getHonmeiStar(d).classical,
    voidZodiacs: getPersonalVoidZodiac(d),
    lon: LON,
    tenchusatsuMode: DEFAULT_TENCHUSATSU_MODE as TenchusatsuMode,
  };
}

interface Tally {
  /** 段階ごとの「方位 × 日」の数。 */
  tiers: Record<string, number>;
  /** 吉（S・A・B）の方位が 1 つでもある日。 */
  goodDays: number;
  /** 八方位すべてが X の日。 */
  allBadDays: number;
  /** 期間内に 1 日でも吉が出た方位（記事と同じ日本語表記・記事の並び順）。 */
  goodDirections: string[];
  /** 走査した日数。 */
  days: number;
}

/** 記事と同じ期間・同じ条件で 1 人ぶん数える。 */
function tally(birth: string): Tally {
  const p = paramsFor(birth);
  const tiers: Record<string, number> = {};
  const good = new Set<string>();
  let cursor = new Date(forecastAnchorMs(new Date(FROM)));
  const end = new Date(forecastAnchorMs(new Date(TO)));
  let days = 0;
  let goodDays = 0;
  let allBadDays = 0;

  while (cursor <= end && days < 400) {
    const all = judgeDayAllDirections(cursor, p);
    let hasGood = false;
    let allBad = true;
    for (const dir of ALL_DIRECTIONS) {
      const t = gradeVerdict(all[dir]);
      tiers[t] = (tiers[t] ?? 0) + 1;
      if (t === "S" || t === "A" || t === "B") {
        hasGood = true;
        good.add(dir);
      }
      if (t !== "X") allBad = false;
    }
    if (hasGood) goodDays++;
    if (allBad) allBadDays++;
    days++;
    cursor = new Date(cursor.getTime() + 86400000);
  }

  return {
    tiers,
    goodDays,
    allBadDays,
    // 記事は方位盤の並び（北→北西）で書く。Set の挿入順に依存させない。
    goodDirections: ORDER.filter((d) => good.has(d)).map(
      (d) => DIRECTION_LABELS[d],
    ),
    days,
  };
}

/** 記事の表から、先頭のセルが `head` の行を拾う。 */
function rowsFor(head: string): string[][] {
  const rows = md
    .split("\n")
    .filter((l) => l.startsWith(`| ${head} `))
    .map((l) =>
      l
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim()),
    );
  expect(rows.length, `記事に「${head}」の行が無い`).toBeGreaterThan(0);
  return rows;
}

/**
 * 列数で 1 行に決める。
 *
 * 生年月日は 2 つの表に出る（段階の内訳が 9 列、日数と方位が 4 列）。
 * 最初に見つかった行を返すと取り違えるので、列数で選ばせる。
 */
function rowFor(head: string, columns: number): string[] {
  const hit = rowsFor(head).filter((r) => r.length === columns);
  expect(hit, `「${head}」の ${columns} 列の行が 1 本でない`).toHaveLength(1);
  return hit[0];
}

const TALLIES = new Map(BIRTHS.map((b) => [b, tally(b)]));

describe("記事: この道具で決められること、決められないこと", () => {
  it("条件として書いている値が記事と一致する", () => {
    // 数字だけ合っていても、前提が違えば再現できない。
    expect(md).toContain("2026-10-01 〜 2027-09-30（365 日）");
    expect(md).toContain("139.6917");
    for (const b of BIRTHS) expect(md).toContain(b);
    // 走査した日数そのもの。うるう年の扱いが変わればここで出る。
    for (const b of BIRTHS) expect(TALLIES.get(b)!.days).toBe(365);
  });

  it.each(BIRTHS)("%s の段階の内訳が engine と一致する", (birth) => {
    const t = TALLIES.get(birth)!;
    const [, , ...cells] = rowFor(birth, 9);
    // 列は S / A / B / C / D / X / X の割合。
    const [s, a, b, c, d, x, ratio] = cells;
    const num = (v: string) => Number(v.replace(/,/g, ""));

    expect(num(s), "S").toBe(t.tiers.S ?? 0);
    expect(num(a), "A").toBe(t.tiers.A ?? 0);
    expect(num(b), "B").toBe(t.tiers.B ?? 0);
    expect(num(c), "C").toBe(t.tiers.C ?? 0);
    expect(num(d), "D").toBe(t.tiers.D ?? 0);
    expect(num(x), "X").toBe(t.tiers.X ?? 0);

    const total = t.days * ALL_DIRECTIONS.length;
    expect(ratio).toBe(`${(((t.tiers.X ?? 0) / total) * 100).toFixed(1)}%`);
  });

  it("本文の幅（〜）の書き方が、表の最小と最大に一致する", () => {
    /*
      表の値は上の it.each で engine と照合していたが、**結論と本文に
      書いた幅は誰も見ていなかった。**「どの方位も凶しかない日が
      115〜175 日」と書いていたのに、表の六白の行は 176 だった
      （2026-11-23 に気付いて直した。2026-09-19 の再計算で表だけ
      更新され、幅が古いまま残ったとみられる）。
    */
    const ts = BIRTHS.map((b) => TALLIES.get(b)!);
    const range = (xs: number[]) => [Math.min(...xs), Math.max(...xs)];
    const total = 365 * ALL_DIRECTIONS.length;

    const [badMin, badMax] = range(ts.map((t) => t.allBadDays));
    // 結論の箇条書きと「どの方位も凶」の節の 2 か所。
    expect(md.split(`**${badMin}〜${badMax} 日**`)).toHaveLength(3);

    const [xMin, xMax] = range(ts.map((t) => ((t.tiers.X ?? 0) / total) * 100));
    expect(md).toContain(
      `**大凶（X）が ${Math.floor(xMin)}〜${Math.floor(xMax)}%**`,
    );

    const goodPct = ts.map(
      (t) =>
        (((t.tiers.S ?? 0) + (t.tiers.A ?? 0) + (t.tiers.B ?? 0)) / total) *
        100,
    );
    const [gMin, gMax] = range(goodPct);
    expect(md).toContain(`**${gMin.toFixed(1)}〜${gMax.toFixed(1)}%**`);

    const [dMin, dMax] = range(ts.map((t) => t.goodDirections.length));
    expect(md).toContain(`**${dMin}〜${dMax} つだけ**`);

    const [gdMin, gdMax] = range(ts.map((t) => t.goodDays));
    expect(md).toContain(`**${gdMin} 日の人と ${gdMax} 日の人**`);
  });

  it("2,920 通り（365 日 × 8 方位）という書き方が合っている", () => {
    expect(md).toContain("2,920 通り（365 日 × 8 方位）");
    expect(365 * ALL_DIRECTIONS.length).toBe(2920);
  });

  it.each(BIRTHS)("%s の日数と使えた方位が engine と一致する", (birth) => {
    const t = TALLIES.get(birth)!;
    // 4 列の表（生年月日 / 吉の方位がある日 / どの方位も凶の日 / 方位）。
    const [, good, allBad, dirs] = rowFor(birth, 4);
    expect(good).toBe(`${t.goodDays} / ${t.days}`);
    expect(Number(allBad)).toBe(t.allBadDays);
    expect(dirs).toBe(t.goodDirections.join("・"));
  });

  it("北と南は4人とも0日（記事の主張）", () => {
    /*
      **2026-09-19 に 4 方位から 2 方位へ減った。**以前は北東と南西も
      0 日で、記事はそう書いていた。どちらも月交点（羅睺・計都軸）が
      月盤・日盤で塞いでいたためで、判定から月交点を外したら日が出た。

      残る北と南は五黄殺・暗剣殺で、**盤の側の理由**なので誰にとっても
      同じ。ここが 3 方位になったら記事の読みどころが変わる。
    */
    const never = ["北", "南"];
    for (const b of BIRTHS) {
      const got = TALLIES.get(b)!.goodDirections;
      for (const n of never) {
        expect(got, `${b} で ${n} に吉が出ている`).not.toContain(n);
      }
    }
    expect(md).toContain("北と南だけは、4 人とも 365 日すべて 0 日");
  });

  it("2026 年盤の表が engine と一致する", () => {
    const boards = BIRTHS.map((b) =>
      judgeDayAllDirections(
        new Date(forecastAnchorMs(new Date(YEAR_BOARD_AT))),
        paramsFor(b),
      ),
    );

    for (const dir of ORDER) {
      const row = rowFor(DIRECTION_LABELS[dir], 5);
      // 先頭は方位名。以降が 4 人ぶん。
      expect(row.slice(1)).toEqual(
        boards.map((b) =>
          // 記事は大吉を強調している。札の名前そのものは同じ。
          directionLabelName(b[dir].yearLayer) === "大吉"
            ? "**大吉**"
            : directionLabelName(b[dir].yearLayer),
        ),
      );
    }
  });

  it("「年盤の札だけでは決まらない」という記事の芯が engine と合っている", () => {
    /*
      **記事の芯が 2026-09-19 に向きを変えた。**それまでは「二黒の人は
      年盤に大吉を 1 つ持っているのに、そこへ動ける日が 1 日も無い」
      だった。当時は月交点（羅睺・計都軸）が月盤・日盤で南西を塞いで
      いたため。

      判定から月交点を外したので（利用者の判断。backlog 6 節）、南西には
      日が出るようになった。代わりに逆向きの事実が残る — **年盤が
      「平穏」の方位にも吉の日は出る。**どちらの向きでも言っている
      ことは同じで、年盤の札 1 枚では決まらない。
    */
    const board = judgeDayAllDirections(
      new Date(forecastAnchorMs(new Date(YEAR_BOARD_AT))),
      paramsFor("1990-01-02"),
    );
    const names = ORDER.map((d) => directionLabelName(board[d].yearLayer));

    // 比和を足して、年盤の大吉は東と南西の 2 つ。
    expect(names.filter((n) => n === "大吉")).toHaveLength(2);
    expect(directionLabelName(board.E.yearLayer)).toBe("大吉");
    expect(directionLabelName(board.SW.yearLayer)).toBe("大吉");
    expect(names).not.toContain("吉");
    // **月交点は年盤にも月盤・日盤にも出ない。**戻ると記事の表も主張も崩れる。
    expect(names).not.toContain("羅睺・計都軸");

    // 年盤が「平穏」の北東と西は、1 年のうちに吉の日が出ている。
    const calm = ORDER.filter(
      (d) => directionLabelName(board[d].yearLayer) === "平穏",
    );
    expect(calm).toEqual(["NE", "W"]);
    const t = TALLIES.get("1990-01-02")!;
    for (const d of calm) {
      expect(
        t.goodDirections,
        `年盤が平穏の ${DIRECTION_LABELS[d]} に吉の日が無い`,
      ).toContain(DIRECTION_LABELS[d]);
    }

    expect(md).toContain("**3. 年盤が「平穏」でも、吉の日は出る**");
    expect(md).toContain("それ以外の方位は年盤の札を見ただけでは決まりません");
  });
});
