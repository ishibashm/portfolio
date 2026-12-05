import {
  DECISION_FETCH_FAIL_REASON,
  type MonthlyPoint,
  type SourceInfo,
} from "./decisionSources";
import { cached, marketFetch } from "./marketSources";
import type { FetchResult } from "./marketTypes";
import {
  type XlsxCellValue,
  type XlsxSheet,
  excelSerialToIsoMonth,
  readXlsxWorkbook,
} from "./xlsxMini";

/**
 * 内閣府「景気ウォッチャー調査」季節調整値（全国の分野・業種別、地域別DIの推移）の Excel ファイル。
 * ※ watcher1.xlsx は原数値、watcher5.xlsx が季節調整値。
 */
export const WATCHER_SA_XLSX_URL =
  "https://www5.cao.go.jp/keizai3/watcher/watcher5.xlsx";

export const SOURCE_INFO: SourceInfo = {
  name: "景気ウォッチャー調査（季節調整値・地域別DI）",
  url: "https://www5.cao.go.jp/keizai3/watcher/watcher_menu.html",
  termsUrl: "https://www.cao.go.jp/notice/rule.html",
  termsLabel: "公共データ利用規約（第1.0版）（PDL1.0）・出典および加工表記",
  note: "出典：「景気ウォッチャー調査」（内閣府）を加工して作成。季節調整値の方向性DI（内閣府「ＤＩの算出方法」で5段階評価の「変わらない」を0.5点として算出するため、50が横ばいの目安。東海は静岡・岐阜・愛知・三重の4県）。",
};

export type WatcherRegion = "national" | "tokai";
export type WatcherKind = "current" | "outlook";

export interface WatcherSeries {
  readonly region: WatcherRegion;
  readonly regionLabel: string;
  readonly kind: WatcherKind;
  readonly kindLabel: string;
  readonly points: readonly MonthlyPoint[];
  readonly n: number;
  readonly from: string;
  readonly to: string;
  readonly latest: MonthlyPoint;
  readonly prevMonthDiff: number | null;
}

export interface CabinetWatcherData {
  readonly source: SourceInfo;
  readonly xlsxUrl: string;
  readonly fetchedAt: string;
  readonly from: string;
  readonly to: string;
  readonly current: {
    readonly national: WatcherSeries;
    readonly tokai: WatcherSeries;
  };
  readonly outlook: {
    readonly national: WatcherSeries;
    readonly tokai: WatcherSeries;
  };
}

function normalizeCellText(v: XlsxCellValue | undefined): string {
  if (typeof v !== "string") return "";
  return v.replace(/[\s\u3000]+/g, "").trim();
}

function parseYearCell(v: XlsxCellValue | undefined): number | null {
  if (typeof v === "number" && Number.isInteger(v) && v >= 1990 && v <= 2100) {
    return v;
  }
  if (typeof v === "string") {
    const m = /^(\d{4})年?$/.exec(normalizeCellText(v));
    if (m) {
      const y = Number(m[1]);
      if (y >= 1990 && y <= 2100) return y;
    }
  }
  return null;
}

function parseMonthCell(v: XlsxCellValue | undefined): number | null {
  if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 12) {
    return v;
  }
  if (typeof v === "string") {
    const m = /^(\d{1,2})月?$/.exec(normalizeCellText(v));
    if (m) {
      const mo = Number(m[1]);
      if (mo >= 1 && mo <= 12) return mo;
    }
  }
  return null;
}

function findRegionColumns(sheet: XlsxSheet): {
  headerRowIdx: number;
  nationalCol: number;
  tokaiCol: number;
} {
  const limit = Math.min(sheet.rows.length, 20);
  for (let i = 0; i < limit; i++) {
    const cells = sheet.rows[i].cells;
    let nationalCol = -1;
    let tokaiCol = -1;
    for (let c = 0; c < cells.length; c++) {
      const text = normalizeCellText(cells[c]);
      if (text === "全国") nationalCol = c;
      else if (text === "東海") tokaiCol = c;
    }
    if (nationalCol >= 0 && tokaiCol >= 0) {
      return { headerRowIdx: i, nationalCol, tokaiCol };
    }
  }
  throw new Error(
    `Cabinet Watcher region headers (全国/東海) not found in sheet: ${sheet.name}`,
  );
}

function parseRegionalSheet(
  sheet: XlsxSheet,
  date1904: boolean,
): { national: MonthlyPoint[]; tokai: MonthlyPoint[] } {
  const { headerRowIdx, nationalCol, tokaiCol } = findRegionColumns(sheet);
  const firstDataCol = Math.min(nationalCol, tokaiCol);

  const nationalByDate = new Map<string, number>();
  const tokaiByDate = new Map<string, number>();
  let currentYear: number | null = null;

  for (let i = headerRowIdx + 1; i < sheet.rows.length; i++) {
    const cells = sheet.rows[i].cells;
    let isoMonth: string | null = null;

    // まず Excel シリアル日付形式をチェック
    for (let c = 0; c < firstDataCol; c++) {
      const cell = cells[c];
      if (typeof cell === "number" && cell >= 30000 && cell < 100000) {
        const candidate = excelSerialToIsoMonth(cell, date1904);
        if (candidate) {
          isoMonth = candidate;
          break;
        }
      }
    }

    // 次に 年列（YYYY年）＋月列（1..12）形式をチェック
    if (!isoMonth) {
      let month: number | null = null;
      for (let c = 0; c < firstDataCol; c++) {
        const y = parseYearCell(cells[c]);
        if (y !== null) {
          currentYear = y;
          continue;
        }
        const m = parseMonthCell(cells[c]);
        if (m !== null) {
          month = m;
        }
      }
      if (currentYear !== null && month !== null) {
        isoMonth = `${currentYear}-${String(month).padStart(2, "0")}-01`;
      }
    }

    if (!isoMonth) continue;

    const natVal = cells[nationalCol];
    if (typeof natVal === "number" && Number.isFinite(natVal)) {
      nationalByDate.set(isoMonth, natVal);
    }
    const tokVal = cells[tokaiCol];
    if (typeof tokVal === "number" && Number.isFinite(tokVal)) {
      tokaiByDate.set(isoMonth, tokVal);
    }
  }

  const toSorted = (m: Map<string, number>): MonthlyPoint[] =>
    Array.from(m.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, value]) => ({ date, value }));

  return {
    national: toSorted(nationalByDate),
    tokai: toSorted(tokaiByDate),
  };
}

function buildWatcherSeries(
  region: WatcherRegion,
  regionLabel: string,
  kind: WatcherKind,
  kindLabel: string,
  points: MonthlyPoint[],
): WatcherSeries {
  if (points.length === 0) {
    throw new Error(`Empty Cabinet Watcher series: ${kind}/${region}`);
  }
  const latest = points[points.length - 1];
  const prevMonthDiff =
    points.length >= 2
      ? Number((latest.value - points[points.length - 2].value).toFixed(2))
      : null;

  return {
    region,
    regionLabel,
    kind,
    kindLabel,
    points,
    n: points.length,
    from: points[0].date,
    to: latest.date,
    latest,
    prevMonthDiff,
  };
}

function findSheetByKeywords(
  sheetNames: readonly string[],
  includeAll: readonly string[],
  excludeAny: readonly string[] = [],
): string | null {
  for (const name of sheetNames) {
    const norm = name.replace(/[\s\u3000]+/g, "");
    const okInclude = includeAll.every((k) => norm.includes(k));
    const hasExclude = excludeAny.some((k) => norm.includes(k));
    if (okInclude && !hasExclude) return name;
  }
  return null;
}

export function parseCabinetWatcherXlsx(
  data: ArrayBuffer | Uint8Array,
  fetchedAt: string,
): CabinetWatcherData {
  const wb = readXlsxWorkbook(data);

  const currentName = findSheetByKeywords(
    wb.sheetNames,
    ["地域別", "現状"],
    ["水準"],
  );
  const outlookName = findSheetByKeywords(
    wb.sheetNames,
    ["地域別", "先行き"],
    ["水準"],
  );

  if (!currentName || !outlookName) {
    throw new Error(
      "Cabinet Watcher regional sheets (地域別 現状/先行き) not found",
    );
  }

  const currentSheet = wb.sheets.get(currentName);
  const outlookSheet = wb.sheets.get(outlookName);
  if (!currentSheet || !outlookSheet) {
    throw new Error("Cabinet Watcher regional sheets could not be read");
  }

  const curParsed = parseRegionalSheet(currentSheet, wb.date1904);
  const outParsed = parseRegionalSheet(outlookSheet, wb.date1904);

  const current = {
    national: buildWatcherSeries(
      "national",
      "全国",
      "current",
      "現状判断DI（季節調整値）",
      curParsed.national,
    ),
    tokai: buildWatcherSeries(
      "tokai",
      "東海",
      "current",
      "現状判断DI（季節調整値）",
      curParsed.tokai,
    ),
  };

  const outlook = {
    national: buildWatcherSeries(
      "national",
      "全国",
      "outlook",
      "先行き判断DI（季節調整値）",
      outParsed.national,
    ),
    tokai: buildWatcherSeries(
      "tokai",
      "東海",
      "outlook",
      "先行き判断DI（季節調整値）",
      outParsed.tokai,
    ),
  };

  const allSeries = [
    current.national,
    current.tokai,
    outlook.national,
    outlook.tokai,
  ];
  const from = allSeries.reduce(
    (acc, s) => (s.from < acc ? s.from : acc),
    allSeries[0].from,
  );
  const to = allSeries.reduce(
    (acc, s) => (s.to > acc ? s.to : acc),
    allSeries[0].to,
  );

  return {
    source: SOURCE_INFO,
    xlsxUrl: WATCHER_SA_XLSX_URL,
    fetchedAt,
    from,
    to,
    current,
    outlook,
  };
}

export function fetchCabinetWatcher(
  now: () => number = Date.now,
): Promise<FetchResult<CabinetWatcherData>> {
  return cached(
    "cao:watcher:sa",
    async () => {
      try {
        const res = await marketFetch(WATCHER_SA_XLSX_URL);
        if (!res.ok) {
          return { ok: false, reason: DECISION_FETCH_FAIL_REASON };
        }
        const buf = await res.arrayBuffer();
        const fetchedAt = new Date(now()).toISOString();
        const parsed = parseCabinetWatcherXlsx(buf, fetchedAt);
        return { ok: true, data: parsed };
      } catch {
        return { ok: false, reason: DECISION_FETCH_FAIL_REASON };
      }
    },
    now,
  );
}
