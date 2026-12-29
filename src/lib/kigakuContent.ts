/**
 * 検索から入ってくる人向けの、方位に関する静的コンテンツを組み立てる。
 *
 * 数値はすべて src/utils/ephemerisEngine.ts の計算結果をそのまま使う。
 * ここで独自に定数表を持つと、ツール側の判定と食い違う記事ができてしまう。
 */
import { houiPublishedMonthYears } from "@/lib/houiCanonicalPath";
import { jstNoonOf } from "@/utils/boardInstant";
import { HIWA_VERDICT_NOTE, isHiwaPartner } from "@/utils/compatibleStars";
import { DIRECTION_LABELS } from "@/utils/directionGeo";
import {
  generateBoard,
  getClassicalYearStar,
  getClassicalMonthStar,
  getClassicalDayStar,
  getYearStar,
  getMonthStar,
  getDayStar,
  calculateVectorCollision,
  type Direction,
  type StarFrequency,
} from "@/utils/ephemerisEngine";

/**
 * エンジンには九星の求め方が 2 系統ある。
 *
 * - classical: 一般的な九星気学。9 年周期で、世間の資料と一致する。
 * - physical:  本サイト独自。木星の黄経から求めるため 9 年周期にならない。
 *              例: 1980年生まれは古典で二黒土星、独自モデルでは六白金星。
 *
 * スキャナー側は「古典盤を使用」で切り替えられるので、記事でも両方を出す。
 * 片方だけ載せると、記事を読んでツールを触った人が別の答えを見ることになる。
 * 本命星の番号そのものが系統で変わるため、記事の見出しは一般的な古典を
 * 基準にし、独自モデルは同じ本命星番号での比較として併記する。
 */
export type KigakuSystem = "classical" | "physical";

export const SYSTEM_LABELS: Record<KigakuSystem, string> = {
  classical: "一般的な九星気学",
  physical: "本サイト独自モデル",
};

// Direction 型には CENTER（中宮）も含まれるが、方位としては扱わない。
// as const で 8 方位だけに絞った型を作り、対応表の網羅漏れを型で防ぐ。
export const DIRECTIONS = [
  "N",
  "NE",
  "E",
  "SE",
  "S",
  "SW",
  "W",
  "NW",
] as const satisfies readonly Direction[];

export type CompassDirection = (typeof DIRECTIONS)[number];

/*
  方位の日本語ラベルは `utils/directionGeo` に移した（あちらは暦計算を
  引かない葉なので、ラベルだけ要る client 部品にこのファイル経由で
  lunar-javascript が乗らない）。このファイル自身も使うので import して
  再輸出する。既存の import 先はそのまま動く。
*/
export { DIRECTION_LABELS };

export const STAR_NAMES: Record<number, string> = {
  1: "一白水星",
  2: "二黒土星",
  3: "三碧木星",
  4: "四緑木星",
  5: "五黄土星",
  6: "六白金星",
  7: "七赤金星",
  8: "八白土星",
  9: "九紫火星",
};

export const STARS: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export function birthYearsThrough(currentYear: number): number[] {
  if (currentYear < 1950) return [];
  return Array.from({ length: currentYear - 1949 }, (_, index) => 1950 + index);
}

export const HOUI_BREADCRUMB_LABEL = "引越しの方位";

export function currentYearInJapan(now = new Date()): number {
  return Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Tokyo",
      year: "numeric",
    }).format(now),
  );
}

/** 判定コードを日本語の名称と説明に対応させる */
export const STATUS_INFO: Record<
  string,
  { label: string; kind: "good" | "neutral" | "bad"; note: string }
> = {
  OPTIMAL: {
    label: "吉方位",
    kind: "good",
    note: "本命星と相性の良い星が回座しており、凶方位にも当たっていません。",
  },
  OPTIMAL_REGULAR: {
    label: "吉方位",
    kind: "good",
    note: "本命星と相性の良い星が回座しており、凶方位にも当たっていません。",
  },
  SAFE: {
    label: "平",
    kind: "neutral",
    note: "凶方位ではありませんが、積極的に選ぶ理由もない方位です。",
  },
  WARNING: {
    label: "注意",
    kind: "neutral",
    note: "条件によって評価が変わる方位です。",
  },
  NOISE_DOYOU: {
    label: "土用殺",
    kind: "bad",
    note: "土用の期間はこの方位を避けるとされます（間日を除く）。",
  },
  NOISE_GOU: {
    label: "五黄殺",
    kind: "bad",
    note: "五黄土星が回座する方位。九星気学では最も避けるべき方位とされます。",
  },
  NOISE_ANKEN: {
    label: "暗剣殺",
    kind: "bad",
    note: "五黄殺の正反対にあたる方位。五黄殺と対で生じます。",
  },
  NOISE_HA: {
    label: "歳破",
    kind: "bad",
    note: "その年の十二支の正反対にあたる方位。約束事が壊れる方位とされます。",
  },
  NOISE_HONMEI: {
    label: "本命殺",
    kind: "bad",
    note: "自分の本命星そのものが回座する方位。自身に影響が出るとされます。",
  },
  NOISE_TEKI: {
    label: "本命的殺",
    kind: "bad",
    note: "本命殺の正反対にあたる方位。本命殺と対で生じます。",
  },
  NOISE_GETSUMEI: {
    label: "月命殺",
    kind: "bad",
    note: "月命星が回座する方位。月単位で影響するとされます。",
  },
  NOISE_GETSUTEKI: {
    label: "月命的殺",
    kind: "bad",
    note: "月命殺の正反対にあたる方位です。",
  },
  NOISE_VOID: {
    label: "空亡",
    kind: "bad",
    note: "十二支の欠けにあたる方位です。",
  },
};

export function statusInfo(status: string) {
  return (
    STATUS_INFO[status] ?? {
      label: "判定なし",
      kind: "neutral" as const,
      note: "この方位に特筆すべき条件はありません。",
    }
  );
}

/**
 * 吉の理由。比和で吉になった方位だけ、相生と文を分ける。
 * 凶が先に付いている方位には使わない（凶の注釈を比和で上書きしない）。
 */
export function directionNote(
  status: string,
  personalStar: number,
  occupyingStar: number | null,
): string {
  const info = statusInfo(status);
  if (
    (status === "OPTIMAL" || status === "OPTIMAL_REGULAR") &&
    occupyingStar !== null &&
    isHiwaPartner(personalStar, occupyingStar)
  ) {
    return HIWA_VERDICT_NOTE;
  }
  return info.note;
}

export interface DirectionVerdict {
  direction: CompassDirection;
  jp: string;
  status: string;
  label: string;
  kind: "good" | "neutral" | "bad";
  note: string;
  /** その方位に回座している星 */
  star: number | null;
}

/**
 * その年・その本命星における年盤の方位一覧。
 *
 * 九星気学の一年は立春（2月4日ごろ）で切り替わる。ここでは年の途中の
 * 日付を渡して「その年」を代表させているため、1月1日〜立春前は
 * 前年の盤になる点を利用者に伝える必要がある。
 */
export function getYearDirections(
  year: number,
  star: number,
  system: KigakuSystem = "classical",
): { centerStar: StarFrequency; verdicts: DirectionVerdict[] } {
  const d = new Date(Date.UTC(year, 5, 1));
  const classical = system === "classical";
  const centerStar = classical ? getClassicalYearStar(d) : getYearStar(d);
  const yearBoard = generateBoard(centerStar);
  const monthBoard = generateBoard(
    classical ? getClassicalMonthStar(d) : getMonthStar(d),
  );
  const dayBoard = generateBoard(
    classical ? getClassicalDayStar(d) : getDayStar(d),
  );

  const collision = calculateVectorCollision(
    star as StarFrequency,
    yearBoard,
    monthBoard,
    dayBoard,
    [],
    "MIGRATION",
    d,
  );

  const verdicts = DIRECTIONS.map((direction) => {
    const status = collision.yearLayer[direction] ?? "SAFE";
    const info = statusInfo(status);
    const occupying = (yearBoard as Record<string, number>)[direction] ?? null;
    return {
      direction,
      jp: DIRECTION_LABELS[direction],
      status,
      label: info.label,
      kind: info.kind,
      note: directionNote(status, star, occupying),
      star: occupying,
    };
  });

  return { centerStar, verdicts };
}

/**
 * 生まれ年から本命星を引く。
 * 立春前の生まれは前年扱いになるため、表示側で必ず注記すること。
 */
export function starForBirthYear(
  year: number,
  system: KigakuSystem = "classical",
): number {
  const d = new Date(Date.UTC(year, 5, 1));
  return system === "classical" ? getClassicalYearStar(d) : getYearStar(d);
}

/*
  記事を用意する年は**日本時間で**決める。

  `new Date().getFullYear()` は実行環境のタイムゾーンを見る。ビルドは
  UTC で走るので、元日の 0〜9 時（日本時間）に焼くと**前年**になり、
  その年に必要な頁が 1 年ぶん足りないまま配られていた。

  この判定は既に上の currentYearInJapan が持っている（本命星を引くのに
  使っている）。ここで書き直さず、そちらを呼ぶ。
*/

/**
 * 記事を用意する年。ビルド時に静的生成する対象になる。
 * 過ぎた年も含めて開ける年は houiPublishedYears（lib/houiCanonicalPath）。
 */
export function contentYears(): number[] {
  const current = currentYearInJapan();
  return [current, current + 1, current + 2];
}

/** 月盤の記事を用意する年。月別は 12 倍になるので直近 2 年に絞る。 */
export function monthContentYears(): number[] {
  const current = currentYearInJapan();
  return [current, current + 1];
}

export const MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];

/**
 * 月別の方位ページ（/houi/[year]/[star]/[month]）が存在するときだけ href を返す。
 * 存在しない年・星・月は null を返し、404 へのリンクを防ぐ。
 */
export function houiMonthHref(
  year: number,
  star: number,
  month: number,
): string | null {
  if (!houiPublishedMonthYears().includes(year)) return null;
  if (!STARS.includes(star) || !MONTHS.includes(month)) return null;
  return `/houi/${year}/${star}/${month}`;
}

/**
 * 記事の代表点。**日本時間の正午**を返す。
 *
 * 判定ツールは盤をその日の正午（JST）で出す（`forecastAnchorMs`）。
 * ここが `new Date(Date.UTC(y, m - 1, d))` ＝ 00:00 UTC ＝ **09:00 JST**
 * だったため、節入りが 09:00〜12:00 JST に来る日は「正午にはもう新しい
 * 月なのに、代表点ではまだ前の月」になり、下の走査が丸ごと 1 日ずれた。
 *
 * 記事が「7 月 8 日から」と書き、同じ日をツールに入れると 7 月 7 日から
 * 新しい月盤が出る、という食い違いが 2026〜2031 年の 72 か月中 10 か月で
 * 起きていた（`__tests__/kigakuMonthRangeNoon.test.ts`）。
 * #456 / #564 / #582 と同じ、時刻の基準の取りこぼし。
 */
function jstNoonOfYmd(year: number, month: number, day: number): Date {
  return jstNoonOf(new Date(Date.UTC(year, month - 1, day)));
}

/**
 * 九星気学の月は暦月ではなく節入りで切り替わる（毎月5〜8日ごろ）。
 * 実際に星が変わる日を走査して求める。おおよその日付を書くより、
 * 「いつからいつまでの話か」を正確に出したほうが記事として使える。
 */
/*
  ## 節月の範囲を月ごとに 1 回だけ求める（2026-12-14）

  節入りの前後を 1 日ずつ数えて端を探すので、1 回 10ms かかる（実測）。
  年・月・流派だけで決まるのに、呼ばれるたびに数え直していた。
  /bunseki と /houi/*、月の暦（monthlyCalendar）が何度も引く。

  **Date は作り直して返す。**呼び出し側は今のところ読むだけだが、
  覚えておいたものをそのまま渡すと、誰かが setUTCDate で動かした
  ときに記憶ごと壊れる。作り直す費用は 0 に等しい。
*/
const monthRangeCache = new Map<
  string,
  { start: number; end: number; centerStar: StarFrequency }
>();
const MONTH_RANGE_CACHE_LIMIT = 600;

export function kigakuMonthRange(
  year: number,
  month: number,
  system: KigakuSystem = "classical",
): { start: Date; end: Date; centerStar: StarFrequency } {
  const key = `${year}-${month}-${system}`;
  const cached = monthRangeCache.get(key);
  if (cached) {
    return {
      start: new Date(cached.start),
      end: new Date(cached.end),
      centerStar: cached.centerStar,
    };
  }

  const built = kigakuMonthRangeUncached(year, month, system);
  if (monthRangeCache.size >= MONTH_RANGE_CACHE_LIMIT) {
    const oldest = monthRangeCache.keys().next();
    if (!oldest.done) monthRangeCache.delete(oldest.value);
  }
  monthRangeCache.set(key, {
    start: built.start.getTime(),
    end: built.end.getTime(),
    centerStar: built.centerStar,
  });
  return built;
}

function kigakuMonthRangeUncached(
  year: number,
  month: number,
  system: KigakuSystem,
): { start: Date; end: Date; centerStar: StarFrequency } {
  const starOn = (d: Date) =>
    system === "classical" ? getClassicalMonthStar(d) : getMonthStar(d);

  // その暦月の 20 日はほぼ確実に節入り後なので、これを代表点にする
  const anchor = jstNoonOfYmd(year, month, 20);
  const centerStar = starOn(anchor);

  const start = new Date(anchor);
  while (starOn(new Date(start.getTime() - 86400000)) === centerStar) {
    start.setUTCDate(start.getUTCDate() - 1);
  }

  const end = new Date(anchor);
  while (starOn(new Date(end.getTime() + 86400000)) === centerStar) {
    end.setUTCDate(end.getUTCDate() + 1);
  }

  return { start, end, centerStar };
}

/** その月（節入り〜）の方位一覧 */
export function getMonthDirections(
  year: number,
  month: number,
  star: number,
  system: KigakuSystem = "classical",
): {
  centerStar: StarFrequency;
  start: Date;
  end: Date;
  verdicts: DirectionVerdict[];
} {
  const classical = system === "classical";
  const { start, end, centerStar } = kigakuMonthRange(year, month, system);
  const d = jstNoonOfYmd(year, month, 20);

  const yearBoard = generateBoard(
    classical ? getClassicalYearStar(d) : getYearStar(d),
  );
  const monthBoard = generateBoard(centerStar);
  const dayBoard = generateBoard(
    classical ? getClassicalDayStar(d) : getDayStar(d),
  );

  const collision = calculateVectorCollision(
    star as StarFrequency,
    yearBoard,
    monthBoard,
    dayBoard,
    [],
    "MIGRATION",
    d,
  );

  const verdicts = DIRECTIONS.map((direction) => {
    const status = collision.monthLayer[direction] ?? "SAFE";
    const info = statusInfo(status);
    // NOISE_HA は年の層では歳破、月の層では月破を指す。同じコードなので
    // 月のページでそのまま「歳破」と出すと誤った説明になる。
    const isHa = status === "NOISE_HA";
    const occupying = (monthBoard as Record<string, number>)[direction] ?? null;
    return {
      direction,
      jp: DIRECTION_LABELS[direction],
      status,
      label: isHa ? "月破" : info.label,
      kind: info.kind,
      note: isHa
        ? "その月の十二支の正反対にあたる方位。歳破の月版にあたります。"
        : directionNote(status, star, occupying),
      star: occupying,
    };
  });

  return { centerStar, start, end, verdicts };
}

export function formatDate(d: Date): string {
  return `${d.getUTCFullYear()}年${d.getUTCMonth() + 1}月${d.getUTCDate()}日`;
}

// 年・本命星・方式だけで決まる計算を、動的ページの訪問ごとに繰り返さない。
const monthlySummaryCache = new Map<
  string,
  { month: number; good: string[]; bad: string[] }[]
>();

/**
 * 1 年ぶんの月盤の吉方位・凶方位の要約（/houi/today の 12 か月早見表用）。
 * 五黄殺・暗剣殺は本命星に関係なく全員の凶方位として bad に入る。
 */
export function getMonthlySummary(
  year: number,
  star: number,
  system: KigakuSystem = "classical",
): { month: number; good: string[]; bad: string[] }[] {
  const key = `${year}:${star}:${system}`;
  const cached = monthlySummaryCache.get(key);
  if (cached)
    return cached.map((row) => ({
      ...row,
      good: [...row.good],
      bad: [...row.bad],
    }));
  const rows = MONTHS.map((month) => {
    const { verdicts } = getMonthDirections(year, month, star, system);
    return {
      month,
      good: verdicts.filter((v) => v.kind === "good").map((v) => v.jp),
      bad: verdicts.filter((v) => v.kind === "bad").map((v) => v.jp),
    };
  });
  monthlySummaryCache.set(key, rows);
  if (monthlySummaryCache.size > 64)
    monthlySummaryCache.delete(monthlySummaryCache.keys().next().value!);
  // 呼び出し元の変更が次の訪問の表示へ混ざらないよう、配列も複製する。
  return rows.map((row) => ({
    ...row,
    good: [...row.good],
    bad: [...row.bad],
  }));
}
