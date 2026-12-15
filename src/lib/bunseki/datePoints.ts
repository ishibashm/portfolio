import type { DatePoint } from "./correlation";

/*
  日付つきの点列の正規化。**同じ処理が 3 か所に写されていた**ので、
  ここ 1 つに寄せる（2026-12-14）。

  - `chart/timeframe.ts` … 共有版（この葉を再輸出する）
  - `hero/stats.ts` … 私物の写し（字面まで同じだった）
  - `behavior/crowd.ts` … todayJst で切る変種

  置き場を `chart/timeframe.ts` にできない理由は循環参照。timeframe は
  `hero/stats` の `quantileSorted` を引いているので、stats からこの関数を
  引くと互いに輸入し合う。**重い所に寄せず、型しか引かない葉に出す**
  （CLAUDE.md 3 節の `parseActionIntent` と同じ直し方）。
*/

/*
  ## 同じ系列を 1 回の表示で何十回も並べ替えない（2026-12-14）

  日付で重複を潰して並べ替える処理。1 本 1,900 点で 0.31ms だが、
  /bunseki は取ってきた同じ系列をこの関数に**何十回も通す**
  （指標・扇形・変化点・逆張り・バックテストがそれぞれ呼ぶ）。
  暖まった状態の CPU プロファイルで、アプリ側の自前時間の 1 位だった。

  **鍵は配列そのもの**（WeakMap）。長さや両端で鍵を作ると、たまたま
  一致した別の系列に化ける余地が残る。配列の同一性なら取り違えは
  起きえないし、系列を捨てれば記憶も一緒に消える。

  **返すものは毎回作り直す。**今までこの関数は呼ばれるたびに新しい
  `{date, value}` を作っていたので、呼び出し側は返り値を書き換えても
  安全だった。覚えたものをそのまま配るとその前提が変わる。作り直す
  費用は 0.029ms で、並べ替え直す 0.313ms の 1/10。
*/
const cleanSortedCache = new WeakMap<readonly DatePoint[], DatePoint[]>();

export function cleanSortedPoints(points: readonly DatePoint[]): DatePoint[] {
  const cached = cleanSortedCache.get(points);
  if (cached) return cached.map((p) => ({ date: p.date, value: p.value }));

  const byDate = new Map<string, number>();
  for (const p of points) {
    if (!Number.isFinite(p.value)) continue;
    byDate.set(p.date, p.value);
  }
  const sorted = Array.from(byDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));
  cleanSortedCache.set(points, sorted);
  return sorted.map((p) => ({ date: p.date, value: p.value }));
}

/**
 * `todayJst` より後の点を落とした正規化。
 *
 * 同じものが `behavior/crowd.ts`・`chart/reading.ts`・`behavior/anchors.ts` に
 * 写されていた（2026-12-15 に寄せはじめた）。点が無いときは空配列を返す。
 *
 * **切るのは正規化の「あと」。**先に filter で新しい配列を作ると、上の記憶
 * （鍵は配列そのもの）が毎回外れる。日付だけで切るので順序は変わらず、同じ
 * 日付の重複も正規化の時点で潰れているため、答えは切る順序に依らない。
 */
export function cleanSortedPointsUntil(
  points: readonly DatePoint[] | undefined,
  todayJst?: string,
): DatePoint[] {
  if (!points || points.length === 0) return [];
  const sorted = cleanSortedPoints(points);
  return todayJst ? sorted.filter((p) => p.date <= todayJst) : sorted;
}
