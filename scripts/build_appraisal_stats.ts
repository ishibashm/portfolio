/** ローカル成約 DB を区画・築年帯・面積帯の集計 JSON に変換する。 */
import { DatabaseSync } from "node:sqlite";
import * as fs from "node:fs";
import * as path from "node:path";
import * as dotenv from "dotenv";
import {
  APPRAISAL_AREA_BANDS,
  APPRAISAL_BIN_BASE,
  APPRAISAL_BIN_MIN,
  binIndex,
  type AppraisalStats,
} from "../src/utils/appraisalStats";
import { cellIdFor } from "../src/utils/yieldStats";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
const dbPath =
  process.env.TX_SQLITE_PATH ||
  path.resolve(process.cwd(), ".data/property_transactions.sqlite");
const output = path.resolve(process.cwd(), "src/data/appraisalStats.json");
const db = new DatabaseSync(dbPath, { readOnly: true });
type Input = {
  trade_year: number;
  trade_quarter: number;
  area_sqm: number;
  unit_price_sqm: number | null;
  trade_price: number | null;
  building_year: number | null;
  lat: number;
  lon: number;
};
const latest = db
  .prepare(
    "SELECT max(trade_year) y FROM property_transactions WHERE property_type='中古マンション等'",
  )
  .get() as { y: number | null };
if (latest.y === null) throw new Error("中古マンションの成約がありません。");
const fromYear = latest.y - 2;
const rows = db
  .prepare(
    `SELECT trade_year, trade_quarter, area_sqm, unit_price_sqm, trade_price, building_year, lat, lon
 FROM property_transactions WHERE property_type='中古マンション等' AND trade_year BETWEEN ? AND ?
 AND area_sqm > 0 AND lat IS NOT NULL AND lon IS NOT NULL`,
  )
  .all(fromYear, latest.y) as Input[];
db.close();

type Group = { n: number; min: number; max: number; bins: Map<number, number> };
const groups = new Map<string, Group>();
const areaIndex = (area: number) => {
  for (let i = 0; i < APPRAISAL_AREA_BANDS.length - 1; i++)
    if (area < APPRAISAL_AREA_BANDS[i + 1]) return i;
  return APPRAISAL_AREA_BANDS.length - 2;
};
for (const r of rows) {
  // 既存の購入統計は unit_price_sqm を必須としている。欠損値を価格/面積で推定すると異なる定義を混ぜるため除外する。
  const price = Number(r.unit_price_sqm);
  if (!Number.isFinite(price) || price < 10_000 || price > 5_000_000) continue;
  const age = r.building_year === null ? -1 : Math.floor(r.building_year / 5);
  const key = `${cellIdFor(r.lat, r.lon)}|${age}|${areaIndex(r.area_sqm)}`;
  let group = groups.get(key);
  if (!group) {
    group = { n: 0, min: r.trade_year, max: r.trade_year, bins: new Map() };
    groups.set(key, group);
  }
  group.n++;
  group.min = Math.min(group.min, r.trade_year);
  group.max = Math.max(group.max, r.trade_year);
  const bin = binIndex(price);
  group.bins.set(bin, (group.bins.get(bin) ?? 0) + 1);
}
const maxQuarter = rows
  .filter((r) => r.trade_year === latest.y)
  .reduce((v, r) => Math.max(v, r.trade_quarter), 0);
const minQuarter = rows
  .filter((r) => r.trade_year === fromYear)
  .reduce((v, r) => Math.min(v, r.trade_quarter), Infinity);
const result: AppraisalStats = {
  source: "国土交通省 不動産情報ライブラリ（成約価格情報）",
  period: {
    fromYear,
    fromQuarter: minQuarter,
    toYear: latest.y,
    toQuarter: maxQuarter,
  },
  createdAt: new Date().toISOString().slice(0, 10),
  count: [...groups.values()].reduce((sum, g) => sum + g.n, 0),
  bin: {
    min: APPRAISAL_BIN_MIN,
    base: APPRAISAL_BIN_BASE,
    maxIndex: binIndex(5_000_000),
  },
  areaBands: APPRAISAL_AREA_BANDS.slice(0, -1).map((v, i) =>
    APPRAISAL_AREA_BANDS[i + 1] === Infinity
      ? `${v}㎡〜`
      : `${v}〜${APPRAISAL_AREA_BANDS[i + 1]}㎡`,
  ),
  ageBandYears: 5,
  rows: [...groups].map(([key, g]) => {
    const [cell, age, area] = key.split("|");
    return [
      cell,
      Number(age),
      Number(area),
      g.n,
      g.min,
      g.max,
      [...g.bins].sort((a, b) => a[0] - b[0]),
    ] as AppraisalStats["rows"][number];
  }),
};
// 有効期間は API 公表の年・四半期ベース。期間境界に欠損がある場合も観測できた取引を含める。
fs.writeFileSync(output, `${JSON.stringify(result)}\n`);
console.log(
  `集計 ${result.count.toLocaleString()} 件 / ${result.rows.length.toLocaleString()} キー`,
);
console.log(`期間 ${fromYear} Q${minQuarter}〜${latest.y} Q${maxQuarter}`);
console.log(
  `出力 ${output} (${(fs.statSync(output).size / 1024 / 1024).toFixed(2)} MB)`,
);
