import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 地価の地点（land_price_points）の取り込み先。
 *
 * 購入相場の集計は成約をローカル SQLite から読む。地価の照合は
 * `.data/land_price_medians.json`（または LAND_PRICE_JSON）があればそれを使い、
 * 無ければ ENV_FILE の DATABASE_URL を読み取り専用で使う。
 * 旧ホストへ向ける apply-db-override.sh は購入集計では使わない。
 *
 * 地点そのものの取り込み（import-land-prices.yml）は、従来どおり
 * 上書きを当てて書き先を取り違えない。
 */

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

const IMPORT = ".github/workflows/import-land-prices.yml";
const BUILD = ".github/workflows/build-purchase-stats.yml";

describe("地価の地点の取り込み先", () => {
  it("購入の集計は旧ホスト上書きを使わず、地点の取り込みは上書きを当てる", () => {
    expect(read(BUILD)).not.toContain("bash scripts/apply-db-override.sh");
    expect(read(IMPORT)).toContain("bash scripts/apply-db-override.sh");
  });

  it("スキーマには触れず、地点だけを書く", () => {
    // 註（# の行）は理由を書くので除いて、実際に走る行だけを見る
    const wf = read(IMPORT)
      .split("\n")
      .filter((l) => !l.trimStart().startsWith("#"))
      .join("\n");
    expect(wf).not.toMatch(/prisma db push/);
    expect(wf).not.toMatch(/--accept-data-loss/);
    expect(wf).toMatch(/LAND_PRICE_POINTS_ONLY:\s*"1"/);
    expect(wf).toContain("scripts/import_land_prices.ts");
    // クライアントを作らないと「.prisma/client/default が無い」で落ちる
    expect(wf.indexOf("npx prisma generate")).toBeGreaterThan(-1);
    expect(wf.indexOf("npx prisma generate")).toBeLessThan(
      wf.indexOf("scripts/import_land_prices.ts"),
    );
  });

  it("地点だけのモードでは municipality_wealth を更新しない", () => {
    const src = read("scripts/import_land_prices.ts");
    expect(src).toContain('process.env.LAND_PRICE_POINTS_ONLY === "1"');
    // 更新の枝は POINTS_ONLY でないときだけ通る
    const guard = src.indexOf("count > 0 && POINTS_ONLY");
    const update = src.indexOf("prisma.municipalityWealth.update");
    expect(guard).toBeGreaterThan(-1);
    expect(update).toBeGreaterThan(guard);
  });
});
