import { DatabaseSync } from "node:sqlite";
import * as path from "node:path";
import { prefectureCodes, downloadPrefecture } from "./isjFetch";
import {
  unzipEntries,
  pickCsv,
  decode,
  parseCsv,
  averagePoint,
  push,
  stripChome,
} from "./isjParse";

const dbPath =
  process.env.TX_SQLITE_PATH ||
  path.resolve(process.cwd(), ".data/property_transactions.sqlite");
async function main() {
  const exact = new Map<string, { lat: number; lon: number }>();
  const baseGroups = new Map<string, { lat: number; lon: number }[]>();
  const cityGroups = new Map<string, { lat: number; lon: number }[]>();
  for (const pref of prefectureCodes()) {
    const zip = await downloadPrefecture(pref);
    if (!zip) {
      console.log(`${pref}: ISJ を取得できずスキップ`);
      continue;
    }
    const rows = parseCsv(decode(pickCsv(unzipEntries(zip.buf)).body));
    for (const r of rows) {
      const point = { lat: r.lat, lon: r.lon };
      exact.set(`${r.pref}${r.city}${r.town}`, point);
      push(baseGroups, `${r.pref}${r.city}${stripChome(r.town)}`, point);
      push(cityGroups, `${r.pref}${r.city}`, point);
    }
    console.log(`${pref}: ISJ ${rows.length} 件を読み込み`);
  }
  const base = new Map([...baseGroups].map(([k, v]) => [k, averagePoint(v)]));
  const city = new Map([...cityGroups].map(([k, v]) => [k, averagePoint(v)]));
  const db = new DatabaseSync(dbPath);
  const update = db.prepare(
    "UPDATE property_transactions SET lat=?,lon=? WHERE id=?",
  );
  let filled = 0;
  db.exec("BEGIN");
  try {
    for (const row of db
      .prepare(
        "SELECT id,prefecture,municipality,district_name FROM property_transactions WHERE lat IS NULL OR lon IS NULL",
      )
      .iterate() as Iterable<{
      id: string;
      prefecture: string;
      municipality: string;
      district_name: string | null;
    }>) {
      const prefix = `${row.prefecture}${row.municipality}`;
      const district = row.district_name ?? "";
      const p =
        exact.get(`${prefix}${district}`) ??
        base.get(`${prefix}${stripChome(district)}`) ??
        city.get(prefix);
      if (!p) continue;
      update.run(p.lat, p.lon, row.id);
      filled++;
    }
    db.exec("COMMIT");
  } catch (e) {
    db.exec("ROLLBACK");
    db.close();
    throw e;
  }
  const remaining = Number(
    db
      .prepare(
        "SELECT count(*) n FROM property_transactions WHERE lat IS NULL OR lon IS NULL",
      )
      .get()?.n ?? 0,
  );
  db.close();
  console.log(
    `ISJ で座標を埋めた件数: ${filled} / 残り ${remaining} 件（残りの個別 geocode は実施しません）`,
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
