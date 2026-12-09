/**
 * 本人だけに出す「騰落レシオ（25日）・東証プライム」を取りに行く。
 *
 * **入口は loadOwnerAdvanceDecline だけ。**本人でなければ、クライアントを
 * 選ぶことも API を呼ぶこともせずに null を返す（数値が HTML・RSC の
 * 応答に入らないよう、取得そのものを走らせない）。本人の判定は
 * lib/adminApi の getOwnerAccess（ADMIN_EMAIL とログイン中のメール）。
 *
 * 取得した結果は、ほかの /bunseki の系列と同じくサーバーのメモリに
 * 24 時間置く（marketSources の cached）。キーにサンプルか本物かを入れ、
 * サンプルの値が本物として返らないようにする。DB は使わない。
 */

import { addDays } from "./anomalyRules";
import type { JQuantsClient } from "./jquantsClient";
import { cached } from "./marketSources";
import type { FetchResult } from "./marketTypes";
import {
  ADR_WINDOW_DAYS,
  primeAdvanceDecline,
  type TradingDayBars,
} from "./ratio/primeAdvanceDecline";

/** 25 比較に要る営業日（前日の 1 日ぶん多い） */
const TRADING_DAYS_NEEDED = ADR_WINDOW_DAYS + 1;
/** 営業日を探してさかのぼる暦日の上限（連休を含めても 26 営業日は収まる） */
export const MAX_CALENDAR_DAYS_BACK = 45;

export const OWNER_ADR_FAIL_REASON = "取得できませんでした";

export interface OwnerAdvanceDecline {
  readonly kind: JQuantsClient["kind"];
  readonly latest: { readonly date: string; readonly value: number | null };
  /** 古い順。営業日ごとの 25 日騰落レシオ */
  readonly series: readonly {
    readonly date: string;
    readonly value: number | null;
  }[];
  readonly primeCodes: number;
  readonly tradingDays: number;
}

export type OwnerAccess = "anonymous" | "forbidden" | "owner";

async function collectTradingDays(
  client: JQuantsClient,
  todayJst: string,
): Promise<TradingDayBars[]> {
  const days: TradingDayBars[] = [];
  for (
    let back = 0;
    back <= MAX_CALENDAR_DAYS_BACK && days.length < TRADING_DAYS_NEEDED;
    back++
  ) {
    const date = addDays(todayJst, -back);
    const bars = await client.dailyBars(date);
    // 空は休場日（または当日の値がまだ出ていない）
    if (bars.length > 0) days.push({ date, bars });
  }
  return days.reverse();
}

/** 取得と計算（キャッシュなし）。テストと cached の中身 */
export async function computeOwnerAdvanceDecline(
  client: JQuantsClient,
  todayJst: string,
): Promise<FetchResult<OwnerAdvanceDecline>> {
  try {
    const master = await client.master(todayJst);
    const days = await collectTradingDays(client, todayJst);
    const res = primeAdvanceDecline(days, master);
    if (!res) return { ok: false, reason: OWNER_ADR_FAIL_REASON };
    return {
      ok: true,
      data: {
        kind: client.kind,
        latest: res.latest,
        series: res.series,
        primeCodes: res.primeCodes,
        tradingDays: days.length,
      },
    };
  } catch {
    // 例外の文には鍵を入れていないが、画面には理由の詳細を出さない
    return { ok: false, reason: OWNER_ADR_FAIL_REASON };
  }
}

/** 24 時間のメモリキャッシュつき */
export function fetchOwnerAdvanceDecline(
  client: JQuantsClient,
  todayJst: string,
  now: () => number = Date.now,
): Promise<FetchResult<OwnerAdvanceDecline>> {
  return cached(
    `jquants-prime-adr:${client.kind}:${todayJst}`,
    () => computeOwnerAdvanceDecline(client, todayJst),
    now,
  );
}

/**
 * 本人だけが通る入口。
 *
 * - 本人でなければ null（selectClient も fetch も呼ばない）
 * - 本人でも、クライアントが選べなければ null（本番で鍵が無いとき。
 *   カードを出さない）
 */
export async function loadOwnerAdvanceDecline(params: {
  readonly access: OwnerAccess;
  readonly todayJst: string;
  readonly selectClient: () => JQuantsClient | null;
  readonly fetcher?: typeof fetchOwnerAdvanceDecline;
}): Promise<FetchResult<OwnerAdvanceDecline> | null> {
  if (params.access !== "owner") return null;
  const client = params.selectClient();
  if (!client) return null;
  const fetcher = params.fetcher ?? fetchOwnerAdvanceDecline;
  return fetcher(client, params.todayJst);
}
