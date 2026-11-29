import { DatabaseSync } from "node:sqlite";
import * as fs from "node:fs";
import * as path from "node:path";
import * as dotenv from "dotenv";
import { gunzipSync } from "node:zlib";
import { pickRecords, toRows, checkMapping } from "./propertyTxParse";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
const key = process.env.LIBRARY_API_KEY;
if (!key) throw new Error("LIBRARY_API_KEY が設定されていません。");
const endpoint = "https://www.reinfolib.mlit.go.jp/ex-api/external/XIT001";
const dbPath =
  process.env.TX_SQLITE_PATH ||
  path.resolve(process.cwd(), ".data/property_transactions.sqlite");
const from = Number(process.env.TX_YEAR_FROM || 2020);
const to = Number(process.env.TX_YEAR_TO || new Date().getFullYear());
const budget = Number(process.env.TX_TIME_BUDGET_MIN || 50) * 60_000;
const started = Date.now();
fs.mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec(`PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS property_transactions (
 id TEXT PRIMARY KEY, trade_year INTEGER, trade_quarter INTEGER, municipality_code TEXT,
 prefecture TEXT, municipality TEXT, district_name TEXT, property_type TEXT, trade_price REAL,
 area_sqm REAL, unit_price_sqm REAL, building_year INTEGER, structure TEXT, use_type TEXT,
 total_floor_area_sqm REAL, est_building_price REAL, est_land_price REAL, building_ratio REAL,
 road_direction TEXT, road_classification TEXT, road_breadth_m REAL, lat REAL, lon REAL)`);
const columns = [
  "id",
  "trade_year",
  "trade_quarter",
  "municipality_code",
  "prefecture",
  "municipality",
  "district_name",
  "property_type",
  "trade_price",
  "area_sqm",
  "unit_price_sqm",
  "building_year",
  "structure",
  "use_type",
  "total_floor_area_sqm",
  "est_building_price",
  "est_land_price",
  "building_ratio",
  "road_direction",
  "road_classification",
  "road_breadth_m",
];
const stmt = db.prepare(
  `INSERT INTO property_transactions (${columns.join(",")}) VALUES (${columns.map(() => "?").join(",")}) ON CONFLICT(id) DO UPDATE SET ${columns
    .slice(1)
    .map((c) => `${c}=excluded.${c}`)
    .join(",")}`,
);
/** 未公表の四半期は 0 件または HTTP エラーで飛ばす。年で打ち切らない。 */
function quarters() {
  return [1, 2, 3, 4];
}
async function main() {
  let total = Number(
    db.prepare("SELECT count(*) n FROM property_transactions").get()?.n ?? 0,
  );
  const check = db
    .prepare("SELECT id FROM property_transactions LIMIT 1")
    .get();
  let mappingChecked = !!check;
  for (let p = 1; p <= 47; p++)
    for (let year = from; year <= to; year++)
      for (const quarter of quarters()) {
        if (budget > 0 && Date.now() - started >= budget) {
          console.log(
            `時間上限で中断。累計 ${total} 件。再実行で続行できます。`,
          );
          return;
        }
        const area = String(p).padStart(2, "0");
        try {
          const url = `${endpoint}?${new URLSearchParams({ year: String(year), quarter: String(quarter), area })}`;
          const res = await fetch(url, {
            headers: { "Ocp-Apim-Subscription-Key": key, Accept: "*/*" },
            signal: AbortSignal.timeout(60000),
          });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          let bytes = Buffer.from(await res.arrayBuffer());
          // fetch は通常 gzip を透過展開する。未展開の gzip の場合だけ解凍する。
          if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes);
          const records = pickRecords(JSON.parse(bytes.toString("utf8")));
          if (!records.length) {
            console.log(`${area} ${year} Q${quarter}: 0 件 / 累計 ${total}`);
            continue;
          }
          const rows = toRows(records, year, quarter);
          if (!mappingChecked) {
            const problem = checkMapping(records[0]);
            if (problem) throw new Error(problem);
            mappingChecked = true;
            console.log("対応づけの確認: OK");
          }
          db.exec("BEGIN");
          try {
            for (const row of rows)
              stmt.run(
                ...columns.map(
                  (c) =>
                    (row as unknown as Record<string, string | number | null>)[
                      c
                    ] ?? null,
                ),
              );
            db.exec("COMMIT");
          } catch (e) {
            db.exec("ROLLBACK");
            throw e;
          }
          total = Number(
            db.prepare("SELECT count(*) n FROM property_transactions").get()
              ?.n ?? total,
          );
          console.log(
            `${area} ${year} Q${quarter}: ${rows.length} 件 / 累計 ${total}`,
          );
        } catch (e) {
          console.log(
            `${area} ${year} Q${quarter}: 取得をスキップ (${e instanceof Error ? e.message : "HTTP/API error"}) / 累計 ${total}`,
          );
        }
      }
}
main()
  .finally(() => db.close())
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  });
