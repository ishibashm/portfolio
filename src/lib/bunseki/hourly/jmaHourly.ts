import { DEFAULT_PREF_CODE } from "@/lib/bunseki/region";
import {
  JMA_REVALIDATE_SECONDS,
  jmaForecastUrl,
  parseJmaForecast,
} from "@/lib/todayWeather/jma";
import { PREFECTURES, type Prefecture } from "@/lib/todayWeather/prefectures";
import { getZonedDateTimeFields } from "@/utils/solarTime";

export const JMA_HOURLY_FAIL_REASON = "取得できませんでした";
export const JMA_AMEDAS_LATEST_TIME_URL =
  "https://www.jma.go.jp/bosai/amedas/data/latest_time.txt";

/** 観測のサーバー内キャッシュ（10分） */
export const HOURLY_OBS_TTL_SECONDS = 600;
/** 府県予報のサーバー内キャッシュ（30分） */
export const HOURLY_FORECAST_TTL_SECONDS = JMA_REVALIDATE_SECONDS;
/** 取得失敗時の短期キャッシュ（2分） */
const HOURLY_FAIL_TTL_SECONDS = 120;
const FETCH_TIMEOUT_MS = 5000;

export const JMA_HOURLY_SOURCE = {
  shortLabel: "気象庁（アメダス・府県予報）",
  attribution: "出典：気象庁（アメダス・府県予報）を加工して作成",
  licenseNote:
    "気象庁ホームページ利用規約は公共データ利用規約（第1.0版）準拠。出典の明記と加工した旨の記載が求められている。",
} as const;

export interface AmedasPointRecord {
  /** YYYYMMDDHHmmss（日本時間） */
  readonly stamp: string;
  /** YYYY-MM-DD（日本時間） */
  readonly date: string;
  /** 時（0〜23） */
  readonly hour: number;
  /** 分（0〜59） */
  readonly minute: number;
  /** 秒（0〜59） */
  readonly second: number;
  /** 日本時間の ISO 8601 時刻 */
  readonly timestamp: string;
  /** 気温（℃）。欠測・品質異常は null */
  readonly temp: number | null;
  /** 1時間降水量（mm）。欠測・品質異常は null */
  readonly precipitation1h: number | null;
}

export interface HourlyObservation {
  /** 時（0〜23、毎正時のみ） */
  readonly hour: number;
  /** 日本時間の ISO 8601 時刻 */
  readonly timestamp: string;
  /** 気温（℃）。欠測は null */
  readonly temp: number | null;
  /** 1時間降水量（mm）。欠測は null */
  readonly precipitation1h: number | null;
}

export interface ForecastPopBand {
  /** 開始時（0〜23） */
  readonly startHour: number;
  /** 終了時（1〜24） */
  readonly endHour: number;
  /** 降水確率（0〜100%） */
  readonly pop: number;
}

export interface TodayForecastSummary {
  /** YYYY-MM-DD（日本時間） */
  readonly date: string;
  readonly areaName: string;
  readonly reportDatetime: string;
  /** 府県予報が公表する時間帯ごとの降水確率（6時間ごと。毎時へ補間しない） */
  readonly pops: readonly ForecastPopBand[];
  /** 今日の最高気温の予報（℃）。未発表・欠測は null */
  readonly tempMax: number | null;
  /** 今日の最低気温の予報（℃）。未発表・経過済みの場合は null */
  readonly tempMin: number | null;
}

export interface TodayHourlyData {
  /** YYYY-MM-DD（日本時間） */
  readonly date: string;
  readonly prefCode: number;
  readonly prefName: string;
  readonly city: string;
  readonly amedasCode: string;
  /** latest_time.txt の時刻（JST ISO 文字列） */
  readonly latestTime: string;
  /** 0〜24 の小数時刻（現在時刻の縦線位置用） */
  readonly nowHour: number;
  /** 今日0時〜最新の毎正時観測（補間しない） */
  readonly observations: readonly HourlyObservation[];
  /** 府県予報の降水確率帯と最高・最低気温（取得失敗時は null） */
  readonly forecast: TodayForecastSummary | null;
}

export type FetchTodayHourlyResult =
  | { readonly ok: true; readonly data: TodayHourlyData; readonly error: null }
  | { readonly ok: false; readonly data: null; readonly error: string };

export interface FetchTodayHourlyOptions {
  readonly prefCode: number;
  readonly fetchImpl?: typeof fetch;
  readonly now?: () => number;
  readonly bypassCache?: boolean;
}

export interface ParsedLatestTime {
  readonly date: Date;
  readonly isoJst: string;
  readonly todayJst: string;
  readonly hour: number;
  readonly minute: number;
  readonly nowHour: number;
}

const PREF_BY_CODE = new Map<number, Prefecture>(
  PREFECTURES.map((p) => [p.code, p]),
);

const memo = new Map<string, { at: number; value: FetchTodayHourlyResult }>();
const inFlight = new Map<string, Promise<FetchTodayHourlyResult>>();

export function __resetHourlyCacheForTests(): void {
  memo.clear();
  inFlight.clear();
}

/**
 * 都道府県コードから実在する気象庁代表地点（AMeDAS・府県予報区）を引く。
 * 未登録コードの場合は東京（44132）にフォールバックし、推測で埋めない。
 */
export function resolveAmedasStation(prefCode: number): Prefecture {
  return PREF_BY_CODE.get(prefCode) ?? PREF_BY_CODE.get(DEFAULT_PREF_CODE)!;
}

export function jmaAmedasPointUrl(
  amedasCode: string,
  yyyymmdd: string,
  blockHour: number,
): string {
  const hh = String(blockHour).padStart(2, "0");
  return `https://www.jma.go.jp/bosai/amedas/data/point/${amedasCode}/${yyyymmdd}_${hh}.json`;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/**
 * AMeDAS の latest_time.txt を日本時間の時刻情報へ変換する。
 */
export function parseLatestTime(raw: string): ParsedLatestTime | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return null;
  const date = new Date(ms);
  const f = getZonedDateTimeFields(date, 9);
  const todayJst = `${f.year}-${pad2(f.month)}-${pad2(f.day)}`;
  const isoJst = `${todayJst}T${pad2(f.hours)}:${pad2(f.minutes)}:${pad2(f.seconds)}+09:00`;
  const nowHour = Math.max(
    0,
    Math.min(24, f.hours + f.minutes / 60 + f.seconds / 3600),
  );
  return {
    date,
    isoJst,
    todayJst,
    hour: f.hours,
    minute: f.minutes,
    nowHour,
  };
}

function readAmedasQualityZero(
  raw: unknown,
  nonNegativeOnly: boolean,
): number | null {
  if (!Array.isArray(raw) || raw.length < 2) return null;
  const [val, quality] = raw;
  if (quality !== 0) return null;
  if (typeof val !== "number" || !Number.isFinite(val)) return null;
  if (nonNegativeOnly && val < 0) return null;
  return val;
}

/**
 * AMeDAS 地点データ（3時間ごとの 10 分値 JSON）をパースする。
 * 品質コード 0 の値のみ採用し、欠測や品質異常は null にする。
 */
export function parseAmedasPointFile(json: unknown): AmedasPointRecord[] {
  if (!json || typeof json !== "object" || Array.isArray(json)) {
    return [];
  }
  const records: AmedasPointRecord[] = [];
  for (const [stamp, rawRow] of Object.entries(json)) {
    if (!/^\d{14}$/.test(stamp)) continue;
    const year = Number(stamp.slice(0, 4));
    const month = Number(stamp.slice(4, 6));
    const day = Number(stamp.slice(6, 8));
    const hour = Number(stamp.slice(8, 10));
    const minute = Number(stamp.slice(10, 12));
    const second = Number(stamp.slice(12, 14));
    if (hour > 23 || minute > 59 || second > 59) continue;

    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    ) {
      continue;
    }

    const date = `${year}-${pad2(month)}-${pad2(day)}`;
    const timestamp = `${date}T${pad2(hour)}:${pad2(minute)}:${pad2(second)}+09:00`;
    if (!Number.isFinite(Date.parse(timestamp))) continue;

    const row =
      rawRow && typeof rawRow === "object" && !Array.isArray(rawRow)
        ? (rawRow as Record<string, unknown>)
        : null;
    records.push({
      stamp,
      date,
      hour,
      minute,
      second,
      timestamp,
      temp: row ? readAmedasQualityZero(row.temp, false) : null,
      precipitation1h: row
        ? readAmedasQualityZero(row.precipitation1h, true)
        : null,
    });
  }

  records.sort((a, b) => a.stamp.localeCompare(b.stamp));
  return records;
}

/**
 * 10分値レコード群から当日（todayJst）の毎正時（00分00秒）だけを抽出する。
 * latestTime を超える時刻は除外し、欠けている時刻を補間しない。
 */
export function pickHourlyObservations(
  records: readonly AmedasPointRecord[],
  todayJst: string,
  latestTime?: Date,
): HourlyObservation[] {
  const latestMs = latestTime ? latestTime.getTime() : Number.POSITIVE_INFINITY;
  const byHour = new Map<number, HourlyObservation>();

  for (const r of records) {
    if (r.date !== todayJst) continue;
    if (r.minute !== 0 || r.second !== 0) continue;
    const ms = Date.parse(r.timestamp);
    if (!Number.isFinite(ms) || ms > latestMs) continue;

    const prev = byHour.get(r.hour);
    if (!prev) {
      byHour.set(r.hour, {
        hour: r.hour,
        timestamp: r.timestamp,
        temp: r.temp,
        precipitation1h: r.precipitation1h,
      });
    } else {
      byHour.set(r.hour, {
        hour: r.hour,
        timestamp: r.timestamp,
        temp: r.temp ?? prev.temp,
        precipitation1h: r.precipitation1h ?? prev.precipitation1h,
      });
    }
  }

  return [...byHour.values()].sort((a, b) => a.hour - b.hour);
}

/**
 * 気象庁の府県予報 JSON から当日分の降水確率（6時間ごと）と最高・最低気温の予報を読む。
 * 毎時の補間は行わず、公表された時間帯をそのまま返す。
 */
export function parseForecastPops(
  json: unknown,
  pref: Pick<Prefecture, "area" | "amedas">,
  todayJst: string,
): TodayForecastSummary | null {
  const forecast = parseJmaForecast(json, pref, 2);
  if (!forecast) return null;

  const todayDay = forecast.days.find((d) => d.date === todayJst);
  const popByStart = new Map<number, ForecastPopBand>();

  for (const item of forecast.pops) {
    if (item.date !== todayJst) continue;
    if (!Number.isFinite(item.startHour) || !Number.isFinite(item.endHour)) {
      continue;
    }
    const startHour = Math.max(0, Math.min(23, Math.trunc(item.startHour)));
    const endHour = Math.max(startHour, Math.min(24, Math.trunc(item.endHour)));
    if (endHour <= startHour) continue;
    if (!Number.isFinite(item.pop) || item.pop < 0 || item.pop > 100) continue;
    popByStart.set(startHour, {
      startHour,
      endHour,
      pop: item.pop,
    });
  }

  const pops = [...popByStart.values()].sort(
    (a, b) => a.startHour - b.startHour,
  );
  if (!todayDay && pops.length === 0) return null;

  return {
    date: todayJst,
    areaName: forecast.areaName,
    reportDatetime: forecast.reportDatetime,
    pops,
    tempMax: todayDay?.max ?? null,
    tempMin: todayDay?.min ?? null,
  };
}

async function fetchText(
  url: string,
  revalidateSeconds: number,
  fetchImpl: typeof fetch,
): Promise<string | null> {
  try {
    const res = await fetchImpl(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      next: { revalidate: revalidateSeconds },
    } as RequestInit);
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  }
}

async function fetchJsonRaw(
  url: string,
  revalidateSeconds: number,
  fetchImpl: typeof fetch,
): Promise<unknown | null> {
  try {
    const res = await fetchImpl(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      next: { revalidate: revalidateSeconds },
    } as RequestInit);
    if (!res.ok) return null;
    return (await res.json()) as unknown;
  } catch {
    return null;
  }
}

async function loadTodayHourly(
  station: Prefecture,
  fetchImpl: typeof fetch,
): Promise<FetchTodayHourlyResult> {
  const latestRaw = await fetchText(
    JMA_AMEDAS_LATEST_TIME_URL,
    HOURLY_OBS_TTL_SECONDS,
    fetchImpl,
  );
  const latest = latestRaw ? parseLatestTime(latestRaw) : null;
  if (!latest) {
    return { ok: false, data: null, error: JMA_HOURLY_FAIL_REASON };
  }

  const yyyymmdd = latest.todayJst.replaceAll("-", "");
  const maxBlock = Math.floor(latest.hour / 3) * 3;
  const blockHours: number[] = [];
  for (let h = 0; h <= maxBlock; h += 3) {
    blockHours.push(h);
  }

  const [blockResults, forecastJson] = await Promise.all([
    Promise.all(
      blockHours.map(async (blockHour) => {
        const isOlderBlock = blockHour + 4 <= latest.hour;
        const ttl = isOlderBlock
          ? HOURLY_FORECAST_TTL_SECONDS
          : HOURLY_OBS_TTL_SECONDS;
        return fetchJsonRaw(
          jmaAmedasPointUrl(station.amedas, yyyymmdd, blockHour),
          ttl,
          fetchImpl,
        );
      }),
    ),
    fetchJsonRaw(
      jmaForecastUrl(station.office),
      HOURLY_FORECAST_TTL_SECONDS,
      fetchImpl,
    ),
  ]);

  let okBlockCount = 0;
  const allRecords: AmedasPointRecord[] = [];
  for (const json of blockResults) {
    if (json && typeof json === "object" && !Array.isArray(json)) {
      okBlockCount += 1;
      allRecords.push(...parseAmedasPointFile(json));
    }
  }

  const observations = pickHourlyObservations(
    allRecords,
    latest.todayJst,
    latest.date,
  );
  const forecast = forecastJson
    ? parseForecastPops(forecastJson, station, latest.todayJst)
    : null;

  if (okBlockCount === 0 && forecast === null) {
    return { ok: false, data: null, error: JMA_HOURLY_FAIL_REASON };
  }

  return {
    ok: true,
    data: {
      date: latest.todayJst,
      prefCode: station.code,
      prefName: station.name,
      city: station.city,
      amedasCode: station.amedas,
      latestTime: latest.isoJst,
      nowHour: latest.nowHour,
      observations,
      forecast,
    },
    error: null,
  };
}

/**
 * 当日の気象庁 AMeDAS 毎時観測＋府県予報（降水確率帯・最高最低予報）を取得する。
 * 失敗時は `{ ok: false, data: null, error: "取得できませんでした" }` を返す。
 */
export function fetchTodayHourly(
  options: FetchTodayHourlyOptions,
): Promise<FetchTodayHourlyResult> {
  const station = resolveAmedasStation(options.prefCode);
  const fetchImpl = options.fetchImpl ?? fetch;
  const now = options.now ?? Date.now;

  if (options.bypassCache) {
    return loadTodayHourly(station, fetchImpl);
  }

  const key = `jma:hourly:${station.code}`;
  const hit = memo.get(key);
  if (hit) {
    const ttlMs = hit.value.ok
      ? HOURLY_OBS_TTL_SECONDS * 1000
      : HOURLY_FAIL_TTL_SECONDS * 1000;
    if (now() - hit.at < ttlMs) {
      return Promise.resolve(hit.value);
    }
  }

  const pending = inFlight.get(key);
  if (pending) return pending;

  const promise = loadTodayHourly(station, fetchImpl)
    .then((value) => {
      memo.set(key, { at: now(), value });
      return value;
    })
    .finally(() => {
      inFlight.delete(key);
    });

  inFlight.set(key, promise);
  return promise;
}
