import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * 購入の相場は四半期公表後に手動で更新するため、定期 cron が無いことを確認。
 *
 * ## 何が起きていたか
 *
 * 頁も道具の一覧も「毎晩の集計で更新されます」と書いていたが、
 * 全国 API の再取得時間と一時 runner の SQLite を継続運用で確認できないため、
 * 失敗を繰り返す定期実行を避けて workflow_dispatch のみにした。
 *
 * ## なぜ字面で見張るか
 *
 * 更新タイミングの表示を実際の手順に合わせ、workflow の dispatch 専用設定と照合する。
 *
 * 掲載（賃貸の巡回）とは別の話。あちらは取り込みそのものを止めたので
 * `listingFreshness` が見ている。こちらは動いているが**頻度の記述が
 * 違っていた**だけ。
 */

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

const WORKFLOW = ".github/workflows/build-purchase-stats.yml";
const PAGE = "src/app/relocation/purchase/page.tsx";
const STRUCTURE = "src/lib/siteStructure.ts";

describe("購入の相場が書いている集計の頻度", () => {
  const yml = read(WORKFLOW);

  it("定期実行を持たず、手動 dispatch のみ", () => {
    expect(yml).toContain("workflow_dispatch:");
    expect(yml).not.toContain("schedule:");
    expect(yml).not.toContain("- cron:");
  });

  it("頁が「毎晩」「毎日」と書いていない", () => {
    const page = read(PAGE);
    /* 毎日でない以上、この 2 語は嘘になる。 */
    for (const word of ["毎晩の集計", "毎日の集計", "毎晩更新", "毎日更新"]) {
      expect(page, `頁に「${word}」が残っている`).not.toContain(word);
    }
    expect(page).toContain("四半期公表後に集計へ反映します");
  });

  it("道具の一覧も同じ頻度を書いている", () => {
    /* 頁だけ直すと入口で嘘が残る（#1457 で家賃市場でも同じことがあった）。 */
    const structure = read(STRUCTURE);
    expect(structure).not.toContain("都道府県別の相場を毎晩集計する");
    expect(structure).toContain("都道府県別の相場を四半期公表後に集計する");
  });
});
