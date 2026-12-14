import type { Area } from "@/lib/areaContent";
import {
  housingFiguresFor,
  type HousingSnapshotData,
} from "@/lib/housingSnapshot";

/**
 * 県ページ（/houi/pref/[code]）の「方位別にみた家賃の傾向」。
 *
 * 県ページの地の文（prefEditorial）は変わりうる数字を書かない決め事で、
 * 数字の読み方は県ごとに手で書けない。そこで、**その県の公表値だけから**
 * 方位ごとの中央値と差を組み立てる。どの県でも同じ文を数字だけ差し替えて
 * 並べるのではなく、方位の並び・差の大きさ・比べられる方位の数が県ごとに
 * 変わるので、比べられない県では文を出さない。
 *
 * AdSense の「有用性の低いコンテンツ」への手当て（2026-12）。
 */

/** 順位を言うのに要る、公表値のある市区町村の数。1〜2 件の中央値で方位を比べない。 */
export const MIN_AREAS_FOR_RANKING = 3;

/** 差を月額に直すときの例の広さ（㎡）。単身向けの広さの例で、統計の値ではない。 */
export const EXAMPLE_ROOM_SQM = 30;

export interface DirectionRentRow {
  dir: string;
  jp: string;
  /** 1 ㎡あたり家賃の公表値がある市区町村の数 */
  count: number;
  /** 1 ㎡あたり家賃（円/月）の中央値。公表値が 0 件なら null */
  median: number | null;
  /** いちばん安い市区町村（公表値がある中で） */
  cheapest: { code: string; city: string; rentPerSqm: number } | null;
}

export interface DirectionRentSummary {
  rows: DirectionRentRow[];
  /** 順位を言える方位が 2 つ以上あるときだけ入る */
  comparison: {
    low: DirectionRentRow & { median: number };
    high: DirectionRentRow & { median: number };
    /** 1 ㎡あたりの差（円/月） */
    diffPerSqm: number;
    /** EXAMPLE_ROOM_SQM の部屋に直した差（円/月、100 円単位） */
    diffExampleRoom: number;
  } | null;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 === 1 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

export function directionRentSummary(
  snapshot: HousingSnapshotData,
  byDirection: readonly { dir: string; jp: string; areas: readonly Area[] }[],
): DirectionRentSummary {
  const rows: DirectionRentRow[] = byDirection.map((g) => {
    const priced = g.areas
      .map((a) => ({
        code: a.code,
        city: a.city,
        rentPerSqm: housingFiguresFor(snapshot, a.code)?.rentPerSqm ?? null,
      }))
      .filter(
        (a): a is { code: string; city: string; rentPerSqm: number } =>
          a.rentPerSqm !== null,
      )
      .sort(
        (a, b) => a.rentPerSqm - b.rentPerSqm || a.code.localeCompare(b.code),
      );
    return {
      dir: g.dir,
      jp: g.jp,
      count: priced.length,
      median: median(priced.map((a) => a.rentPerSqm)),
      cheapest: priced[0] ?? null,
    };
  });

  const rankable = rows
    .filter(
      (r): r is DirectionRentRow & { median: number } =>
        r.median !== null && r.count >= MIN_AREAS_FOR_RANKING,
    )
    .sort((a, b) => a.median - b.median || a.dir.localeCompare(b.dir));
  if (rankable.length < 2) return { rows, comparison: null };
  const low = rankable[0];
  const high = rankable[rankable.length - 1];
  const diffPerSqm = high.median - low.median;
  if (diffPerSqm <= 0) return { rows, comparison: null };
  return {
    rows,
    comparison: {
      low,
      high,
      diffPerSqm,
      diffExampleRoom: Math.round((diffPerSqm * EXAMPLE_ROOM_SQM) / 100) * 100,
    },
  };
}
