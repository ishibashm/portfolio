/**
 * J-Quants API（V2）の小さなクライアント。本人だけに出す騰落レシオの
 * データ源。**このモジュールは本人だけが通る経路からしか呼ばない**
 * （判定は lib/adminApi の getOwnerAccess。呼ぶ側の責任）。
 *
 * ## 仕様の根拠（2026-12-09 に公開の説明書を読んで確認。API は呼んでいない）
 *
 * - 株価四本値 GET https://api.jquants.com/v2/equities/bars/daily
 *   https://jpx-jquants.com/ja/spec/eq-bars-daily
 *   - 認証はヘッダー `x-api-key` だけ（Authorization と同時に送れない）
 *   - 応答は `data` の配列。続きがあると `pagination_key` が付き、次の
 *     要求のクエリに同じ値を渡す。空か無くなるまで繰り返す
 *   - 取引の無い日は四本値・出来高・売買代金が null
 *   - 調整後の値（AdjC など）は分割・併合を考慮したもの
 *   - 429 はレート制限の超過
 * - V1 → V2 の変更点 https://jpx-jquants.com/spec/migration-v1-v2
 *   （/v1/prices/daily_quotes が /v2/equities/bars/daily に。V1 の
 *   refresh token / ID token は使わない）
 * - 上場銘柄情報 GET https://api.jquants.com/v2/equities/master
 *   項目 Mkt（市場区分コード。プライム = "0111"）。**この頁の説明は今回
 *   読めておらず、本人の依頼文（2026-12-09）に書かれた仕様に従った**
 * - Light プランのレート制限 60 回/分も依頼文による（未確認）
 *
 * 応答の形が説明と違っても黙って空にしない。`data` が配列でなければ
 * 失敗として返す（空の配列は「取引の無い日」として正しい応答）。
 *
 * ## 鍵
 *
 * 環境変数 `JQUANTS_API_KEY`。値はログにも例外の文にも入れない。
 */

import type { DailyBarRow, MasterRow } from "./ratio/primeAdvanceDecline";

export const JQUANTS_BASE_URL = "https://api.jquants.com/v2";
/**
 * 鍵を読む環境変数の名前。定数名に KEY を入れないのは、accountData の
 * 検査（端末に残る localStorage の鍵の数え上げ）が `const …KEY… = "…"` の
 * 字面を鍵として拾うため。これは端末の鍵ではなく環境変数の名前。
 */
export const JQUANTS_ENV_VAR = "JQUANTS_API_KEY";

/** 1 回の要求の待ち時間の上限 */
const FETCH_TIMEOUT_MS = 20_000;
/** 429 の再試行は 3 回まで（有限） */
export const MAX_RETRIES_ON_429 = 3;
/** Retry-After が無いときの待ち（秒）。1・2・4 秒と延ばす */
const BACKOFF_BASE_SECONDS = 1;
/** ページ送りの上限（応答がおかしくても回り続けないため） */
const MAX_PAGES = 50;

export interface JQuantsClient {
  /** 実データか、開発用のサンプルか。サンプルは画面で必ずそう書く */
  readonly kind: "live" | "sample";
  /** 指定日の全銘柄の日足。取引の無い日は空配列 */
  dailyBars(date: string): Promise<DailyBarRow[]>;
  /** 指定日の上場銘柄情報 */
  master(date: string): Promise<MasterRow[]>;
}

export class JQuantsError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = "JQuantsError";
  }
}

export interface LiveClientDeps {
  readonly apiKey: string;
  readonly fetchImpl?: typeof fetch;
  readonly sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function numOrNull(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function toBar(row: unknown): DailyBarRow | null {
  if (!isRecord(row)) return null;
  if (typeof row.Date !== "string" || typeof row.Code !== "string") return null;
  return {
    Date: row.Date,
    Code: row.Code,
    C: numOrNull(row.C),
    AdjC: numOrNull(row.AdjC),
  };
}

function toMaster(row: unknown): MasterRow | null {
  if (!isRecord(row)) return null;
  if (typeof row.Code !== "string" || typeof row.Mkt !== "string") return null;
  return { Code: row.Code, Mkt: row.Mkt };
}

function retryAfterMs(res: Response, attempt: number): number {
  const header = res.headers.get("retry-after");
  const sec = header === null ? NaN : Number(header);
  if (Number.isFinite(sec) && sec >= 0) return sec * 1000;
  return BACKOFF_BASE_SECONDS * 2 ** attempt * 1000;
}

/** 本物の API を呼ぶクライアント。鍵が要る */
export function createLiveClient(deps: LiveClientDeps): JQuantsClient {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const sleep = deps.sleep ?? defaultSleep;

  async function getJson(url: string): Promise<unknown> {
    for (let attempt = 0; ; attempt++) {
      const res = await fetchImpl(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        headers: { "x-api-key": deps.apiKey },
      });
      if (res.status === 429 && attempt < MAX_RETRIES_ON_429) {
        await sleep(retryAfterMs(res, attempt));
        continue;
      }
      if (!res.ok) {
        // 鍵や URL のクエリは文に入れない
        throw new JQuantsError(`J-Quants の応答が ${res.status}`, res.status);
      }
      return res.json();
    }
  }

  async function getAllPages<T>(
    path: string,
    date: string,
    convert: (row: unknown) => T | null,
  ): Promise<T[]> {
    const out: T[] = [];
    let paginationKey: string | null = null;
    for (let page = 0; page < MAX_PAGES; page++) {
      const params = new URLSearchParams({ date });
      if (paginationKey) params.set("pagination_key", paginationKey);
      const body = await getJson(`${JQUANTS_BASE_URL}${path}?${params}`);
      if (!isRecord(body) || !Array.isArray(body.data)) {
        throw new JQuantsError("J-Quants の応答に data の配列が無い", null);
      }
      for (const row of body.data) {
        const v = convert(row);
        if (v !== null) out.push(v);
      }
      const next = body.pagination_key;
      if (typeof next !== "string" || next === "") return out;
      paginationKey = next;
    }
    throw new JQuantsError("J-Quants のページ送りが上限を超えた", null);
  }

  return {
    kind: "live",
    dailyBars: (date) => getAllPages("/equities/bars/daily", date, toBar),
    master: (date) => getAllPages("/equities/master", date, toMaster),
  };
}

// ── 開発用のサンプル ─────────────────────────────────────────
//
// 鍵が無い開発環境で画面の形を確かめるための、**決まった作り物の値**。
// 実在の銘柄コードは使わない（9xxx0 の連番で、実在の銘柄に見えない桁に
// してある）。本番では使わない（selectJQuantsClient を参照）。

const SAMPLE_CODES = Array.from({ length: 40 }, (_, i) =>
  String(99000 + i * 10),
);

function sampleIsTradingDay(date: string): boolean {
  const wd = new Date(`${date}T00:00:00Z`).getUTCDay();
  return wd !== 0 && wd !== 6;
}

/** 日付と銘柄から決まる作り物の終値（乱数を使わず、毎回同じ値） */
function sampleClose(date: string, idx: number): number | null {
  const n = Number(date.replaceAll("-", ""));
  if ((n + idx * 7) % 53 === 0) return null; // ときどき取引なし
  const wave = ((n * 31 + idx * 17) % 97) - 48;
  return 1000 + idx * 10 + wave;
}

export function createSampleClient(): JQuantsClient {
  return {
    kind: "sample",
    async dailyBars(date) {
      if (!sampleIsTradingDay(date)) return [];
      return SAMPLE_CODES.map((Code, i) => {
        const c = sampleClose(date, i);
        return { Date: date, Code, C: c, AdjC: c };
      });
    },
    async master() {
      // 3 銘柄に 1 つはプライム以外
      return SAMPLE_CODES.map((Code, i) => ({
        Code,
        Mkt: i % 3 === 2 ? "0112" : "0111",
      }));
    },
  };
}

/**
 * どのクライアントを使うか。
 *
 * - 鍵があれば本物
 * - 鍵が無く、本番でなければサンプル（画面に「サンプルデータ」と出す）
 * - **鍵が無い本番は null（カードを出さない）。**本番でサンプルの値を出すと、
 *   「サンプル」と書いてあっても本物の値と取り違えうる。出さないほうが安全
 */
export function selectJQuantsClient(
  env: Readonly<Record<string, string | undefined>> = process.env,
  deps: Omit<LiveClientDeps, "apiKey"> = {},
): JQuantsClient | null {
  const key = env[JQUANTS_ENV_VAR]?.trim();
  if (key) return createLiveClient({ ...deps, apiKey: key });
  if (env.NODE_ENV === "production") return null;
  return createSampleClient();
}
