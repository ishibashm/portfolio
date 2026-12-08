import { cached, marketFetch } from "./marketSources";
import type { FetchResult } from "./marketTypes";
import { DEFAULT_PREF_CODE, ETRN_STATION_OF_PREF } from "./region";
import { todayInJapan } from "@/utils/japanDate";

const FETCH_FAIL_REASON = "取得できませんでした";
const CONCURRENCY = 3;
const NAGOYA_PREF_CODE = 23;
const NAGOYA_PREC = 51;
const NAGOYA_BLOCK = 47636;

export interface WeatherHistorySource {
  readonly name: string;
  readonly url: string;
  readonly attribution: string;
  readonly licenseNote: string;
}

export function weatherHistorySource(prefCode: number): WeatherHistorySource {
  const st =
    ETRN_STATION_OF_PREF[prefCode] ?? ETRN_STATION_OF_PREF[DEFAULT_PREF_CODE];
  return {
    name: `気象庁「過去の気象データ検索」（${st.station}）`,
    url: `https://www.data.jma.go.jp/stats/etrn/view/daily_s1.php?prec_no=${st.prec}&block_no=${st.block}&year=&month=&day=&view=`,
    attribution: `出典：気象庁ホームページ（過去の気象データ検索：${st.station}）を加工して作成`,
    licenseNote:
      "気象庁ホームページ利用規約は公共データ利用規約（第1.0版）準拠。出典の明記と加工した旨の記載が求められている。",
  };
}

export const WEATHER_HISTORY_SOURCE = {
  name: "気象庁「過去の気象データ検索」（名古屋）",
  url: "https://www.data.jma.go.jp/stats/etrn/view/daily_s1.php?prec_no=51&block_no=47636&year=&month=&day=&view=",
  attribution:
    "出典：気象庁ホームページ（過去の気象データ検索：名古屋）を加工して作成",
  licenseNote:
    "気象庁ホームページ利用規約は公共データ利用規約（第1.0版）準拠。出典の明記と加工した旨の記載が求められている。",
} as const;

export interface WeatherDay {
  readonly date: string;
  readonly tempMean: number | null;
  readonly tempMax: number | null;
  readonly tempMin: number | null;
  readonly precip: number | null;
}

export function etrnDailyUrl(
  year: number,
  month: number,
  prec: number = NAGOYA_PREC,
  block: number = NAGOYA_BLOCK,
): string {
  return `https://www.data.jma.go.jp/stats/etrn/view/daily_s1.php?prec_no=${prec}&block_no=${block}&year=${year}&month=${month}&day=&view=`;
}

function stripTags(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, "")
    .trim();
}

function parseValue(raw: string, dashAsZero: boolean): number | null {
  const s = stripTags(raw);
  if (
    s === "" ||
    s.includes("]") ||
    s.includes("×") ||
    s.includes("///") ||
    s.includes("#")
  ) {
    return null;
  }
  if (s === "--") {
    return dashAsZero ? 0 : null;
  }
  const cleaned = s.endsWith(")") ? s.slice(0, -1).trim() : s;
  if (cleaned === "") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function parseEtrnDailyHtml(
  html: string,
  year: number,
  month: number,
): WeatherDay[] {
  const days: WeatherDay[] = [];
  const rowRe = /<tr\s+class="mtx"[^>]*>([\s\S]*?)<\/tr>/gi;
  const cellRe = /<td[^>]*>([\s\S]*?)<\/td>/gi;

  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(html)) !== null) {
    const rowHtml = rowMatch[1];
    const cells: string[] = [];
    cellRe.lastIndex = 0;
    let cellMatch: RegExpExecArray | null;
    while ((cellMatch = cellRe.exec(rowHtml)) !== null) {
      cells.push(cellMatch[1]);
    }
    if (cells.length < 9) continue;

    const dayStr = stripTags(cells[0]);
    if (!/^\d{1,2}$/.test(dayStr)) continue;
    const day = Number(dayStr);
    if (day < 1 || day > 31) continue;

    const dt = new Date(Date.UTC(year, month - 1, day));
    if (
      dt.getUTCFullYear() !== year ||
      dt.getUTCMonth() !== month - 1 ||
      dt.getUTCDate() !== day
    ) {
      continue;
    }

    const date = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    days.push({
      date,
      tempMean: parseValue(cells[6], false),
      tempMax: parseValue(cells[7], false),
      tempMin: parseValue(cells[8], false),
      precip: parseValue(cells[3], true),
    });
  }

  return days;
}

function enumerateMonths(
  from: string,
  to: string,
): { year: number; month: number; ym: string }[] {
  const fy = Number(from.slice(0, 4));
  const fm = Number(from.slice(5, 7));
  const ty = Number(to.slice(0, 4));
  const tm = Number(to.slice(5, 7));
  if (
    !Number.isFinite(fy) ||
    !Number.isFinite(fm) ||
    !Number.isFinite(ty) ||
    !Number.isFinite(tm)
  ) {
    return [];
  }

  const out: { year: number; month: number; ym: string }[] = [];
  let y = fy;
  let m = fm;
  while (y < ty || (y === ty && m <= tm)) {
    out.push({
      year: y,
      month: m,
      ym: `${y}-${String(m).padStart(2, "0")}`,
    });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

function fetchMonth(
  prec: number,
  block: number,
  year: number,
  month: number,
  ym: string,
): Promise<FetchResult<WeatherDay[]>> {
  return cached(`jma:etrn:${prec}:${block}:${ym}`, async () => {
    try {
      const res = await marketFetch(etrnDailyUrl(year, month, prec, block));
      if (!res.ok) return { ok: false, reason: FETCH_FAIL_REASON };
      const html = await res.text();
      const parsed = parseEtrnDailyHtml(html, year, month);
      if (parsed.length === 0) {
        return { ok: false, reason: FETCH_FAIL_REASON };
      }
      return { ok: true, data: parsed };
    } catch {
      return { ok: false, reason: FETCH_FAIL_REASON };
    }
  });
}

export async function fetchDailyWeather(
  prefCode: number,
  from: string,
  to: string,
  now: Date = new Date(),
): Promise<FetchResult<{ days: WeatherDay[]; missingMonths: string[] }>> {
  const station = ETRN_STATION_OF_PREF[prefCode];
  if (!station) {
    return { ok: false, reason: FETCH_FAIL_REASON };
  }
  if (from > to) {
    return { ok: false, reason: FETCH_FAIL_REASON };
  }
  const today = todayInJapan(now);
  const effectiveTo = to < today ? to : today;
  if (from >= today) {
    return { ok: false, reason: FETCH_FAIL_REASON };
  }

  const months = enumerateMonths(from, effectiveTo);
  if (months.length === 0) {
    return { ok: false, reason: FETCH_FAIL_REASON };
  }

  const results: FetchResult<WeatherDay[]>[] = new Array(months.length);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (cursor < months.length) {
      const idx = cursor++;
      const item = months[idx];
      results[idx] = await fetchMonth(
        station.prec,
        station.block,
        item.year,
        item.month,
        item.ym,
      );
    }
  }

  const workerCount = Math.min(CONCURRENCY, months.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  const missingMonths: string[] = [];
  const days: WeatherDay[] = [];

  for (let i = 0; i < months.length; i++) {
    const r = results[i];
    if (!r || !r.ok) {
      missingMonths.push(months[i].ym);
      continue;
    }
    for (const d of r.data) {
      if (d.date >= from && d.date <= to && d.date < today) {
        days.push(d);
      }
    }
  }

  if (days.length === 0) {
    return { ok: false, reason: FETCH_FAIL_REASON };
  }

  days.sort((a, b) => a.date.localeCompare(b.date));
  return { ok: true, data: { days, missingMonths } };
}

export function fetchNagoyaDailyWeather(
  from: string,
  to: string,
  now: Date = new Date(),
): Promise<FetchResult<{ days: WeatherDay[]; missingMonths: string[] }>> {
  return fetchDailyWeather(NAGOYA_PREF_CODE, from, to, now);
}
