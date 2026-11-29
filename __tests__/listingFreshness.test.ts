import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  LISTING_STALE_AFTER_DAYS,
  LISTING_CRAWL_STOPPED_ON,
  listingCoverageScope,
  describeListingFreshness,
  listingFreshnessMessage,
  listingSnapshotNote,
} from "@/lib/listingFreshness";
import {
  LIVE_LISTING_MAX_AGE_DAYS,
  LIVE_LISTING_SQL,
} from "@/lib/rentalListingSql";

/*
  巡回を止めたあと、掲載がどうなっていくかを画面に書くための判定。

  ## 気にしていること

  1. **SQL の窓と、画面の断りが同じ数字を見ている。**別々に持つと
     「もう 0 件のはずなのに『あと 5 日』」になる
  2. **止めた日を焼き込んでいない。**再開したら案内が消えること
  3. **境目。**3 日目に出始め、30 日目に文言が変わる
*/

const DAY = 86_400_000;
const NOW = new Date("2026-10-01T12:00:00+09:00");

/** NOW から n 日前の ISO。 */
function daysAgo(n: number): string {
  return new Date(NOW.getTime() - n * DAY).toISOString();
}

describe("掲載の窓は 1 か所だけにある", () => {
  it("SQL が定数から組まれている（字面の 30 を別に持っていない）", () => {
    expect(LIVE_LISTING_SQL).toContain(
      `interval '${LIVE_LISTING_MAX_AGE_DAYS} days'`,
    );
  });

  it("0 件になるまでの日数は、その窓から数えている", () => {
    const f = describeListingFreshness(daysAgo(10), NOW);
    expect(f.kind).toBe("stopped");
    if (f.kind !== "stopped") return;
    /* 空回り防止: 窓を変えたらこの数も動く、という関係を固定する */
    expect(f.daysSince + f.daysUntilEmpty).toBe(LIVE_LISTING_MAX_AGE_DAYS);
  });
});

describe("鮮度の読み取り", () => {
  it("日時が無ければ何も言わない", () => {
    expect(describeListingFreshness(null, NOW).kind).toBe("unknown");
    expect(describeListingFreshness(undefined, NOW).kind).toBe("unknown");
    expect(describeListingFreshness("こわれた値", NOW).kind).toBe("unknown");
  });

  it("巡回が続いていれば何も言わない（再開したら案内が消える）", () => {
    for (const d of [0, 1, LISTING_STALE_AFTER_DAYS - 1]) {
      const f = describeListingFreshness(daysAgo(d), NOW);
      expect(f.kind, `${d} 日前`).toBe("fresh");
      expect(listingFreshnessMessage(f), `${d} 日前`).toBeNull();
    }
  });

  it("止まっていれば、あと何日で 0 件になるかまで言う", () => {
    const f = describeListingFreshness(daysAgo(LISTING_STALE_AFTER_DAYS), NOW);
    expect(f.kind).toBe("stopped");
    const msg = listingFreshnessMessage(f);
    expect(msg).toContain("止まっています");
    expect(msg).toContain(
      `${LIVE_LISTING_MAX_AGE_DAYS - LISTING_STALE_AFTER_DAYS} 日`,
    );
  });

  it("窓を越えたら、0 件の理由と「まだ使えるもの」を言う", () => {
    const f = describeListingFreshness(daysAgo(LIVE_LISTING_MAX_AGE_DAYS), NOW);
    expect(f.kind).toBe("empty");
    const msg = listingFreshnessMessage(f) ?? "";
    /* 掲載が無いだけで、道具そのものは動く。そう書かないと壊れて見える */
    expect(msg).toContain("方位の判定と地図は今までどおり");
  });

  it("時計が進んでいても負の日数を出さない", () => {
    const future = new Date(NOW.getTime() + 5 * DAY).toISOString();
    const f = describeListingFreshness(future, NOW);
    expect(f.kind).toBe("fresh");
    if (f.kind === "fresh") expect(f.daysSince).toBe(0);
  });
});

describe("境目", () => {
  it("止まりはじめる日と、0 件になる日がずれていない", () => {
    const kinds = Array.from(
      { length: LIVE_LISTING_MAX_AGE_DAYS + 2 },
      (_, d) => describeListingFreshness(daysAgo(d), NOW).kind,
    );
    expect(kinds[LISTING_STALE_AFTER_DAYS - 1]).toBe("fresh");
    expect(kinds[LISTING_STALE_AFTER_DAYS]).toBe("stopped");
    expect(kinds[LIVE_LISTING_MAX_AGE_DAYS - 1]).toBe("stopped");
    expect(kinds[LIVE_LISTING_MAX_AGE_DAYS]).toBe("empty");
  });

  it("止まっている間、残り日数は 1 日ずつ減る（0 未満にならない）", () => {
    for (let d = LISTING_STALE_AFTER_DAYS; d < LIVE_LISTING_MAX_AGE_DAYS; d++) {
      const f = describeListingFreshness(daysAgo(d), NOW);
      if (f.kind !== "stopped") throw new Error(`${d} 日前が stopped でない`);
      expect(f.daysUntilEmpty).toBe(LIVE_LISTING_MAX_AGE_DAYS - d);
      expect(f.daysUntilEmpty).toBeGreaterThan(0);
    }
  });
});

/**
 * 掲載から作った**静止した数字**に添える断り（市区町村ページ・県ページ）。
 *
 * 物件検索とは事情が違う。あちらは DB を毎回引くので 30 日の窓から外れて
 * **0 件に向かって減る**。市区町村ページが読む `areaDirections.json` を焼く
 * `build_area_dataset` は `scrape-rentals.yml` の中にしか無いので、巡回を
 * 止めた時点で**その日の値のまま凍結している。**
 */
describe("静止した数字の断り", () => {
  it("巡回が続いていれば何も言わない", () => {
    for (const d of [0, 1, LISTING_STALE_AFTER_DAYS - 1]) {
      expect(listingSnapshotNote(daysAgo(d), NOW), `${d} 日前`).toBeNull();
    }
  });

  it("止まっていれば「以降は更新していません」と書く", () => {
    const note = listingSnapshotNote(daysAgo(LISTING_STALE_AFTER_DAYS), NOW);
    expect(note).toContain("以降は更新していません");
    expect(note).toContain("規約に従って止めています");
  });

  it("窓を越えても文言は変わらない（0 件にはならないので）", () => {
    /* 物件検索は 30 日で 0 件になるが、こちらは凍結するだけ。
       「0 件になります」と書くと嘘になる */
    const a = listingSnapshotNote(daysAgo(LISTING_STALE_AFTER_DAYS), NOW);
    const b = listingSnapshotNote(daysAgo(365), NOW);
    expect(b).toBe(a);
    expect(b).not.toContain("0 件");
  });

  it("日数を出さない（静的生成なのでビルド時刻が焼き込まれる）", () => {
    /* この頁は generateStaticParams で焼くので、`new Date()` はビルド
       時刻になる。「3 日前」と焼かれた頁が 3 か月後も「3 日前」と言う */
    const note = listingSnapshotNote(daysAgo(200), NOW) ?? "";
    expect(note).not.toMatch(/\d+\s*日前/);
    expect(note).not.toMatch(/あと\s*\d+/);
  });

  it("日時が無ければ何も言わない", () => {
    expect(listingSnapshotNote(null, NOW)).toBeNull();
    expect(listingSnapshotNote("こわれた値", NOW)).toBeNull();
  });

  it("物件検索の地図が「毎晩更新」と言っていない", () => {
    /*
      **地図の吹き出しは「掲載物件数: N 件（毎晩更新）」と書いていた**
      （2026-09-20 に訂正）。灰色の丸が出す数は build_area_dataset.ts が
      焼く静的な値で、scrape-rentals.yml の中にしか無い。取り込みを
      止めたので、**0 件にはならず止まった日のまま動かない。**

      候補の件数（DB を毎回引く側）は 30 日の窓で減っていくので、
      **同じ画面に「減る数」と「止まった数」が並ぶ。**どちらがどちらか
      書かないと、止まったほうが今日の数に見える。
    */
    for (const file of [
      "src/components/ArbitrageMapInner.tsx",
      "src/components/ArbitrageMap.tsx",
    ]) {
      const src = readFileSync(join(process.cwd(), file), "utf8");
      expect(src, `${file} に「毎晩」が残っている`).not.toContain("毎晩");
    }
  });

  it("家賃市場の分析は、止めたことを書いている", () => {
    /*
      **「毎晩の巡回データから自動更新」と書いていた**（2026-09-20 に訂正）。
      この頁が読む marketStats.json を焼く build_market_stats.ts は
      scrape-rentals.yml の中にしか無いので、巡回を止めた時点で
      **0 件にはならず、その日の集計のまま止まっている。**

      市区町村ページ・県ページは公開統計へ移したが、この頁は掲載そのものを
      分析する道具なので置き換え先が無い。集計した時点を書いて残す。
    */
    const page = readFileSync(
      join(process.cwd(), "src/app/relocation/market/page.tsx"),
      "utf8",
    );
    expect(page).not.toContain("毎晩の巡回データから自動更新");
    expect(page).toContain("listingSnapshotNote");
    /* 道具の一覧の説明も同じ（頁だけ直すと入口で嘘が残る） */
    const structure = readFileSync(
      join(process.cwd(), "src/lib/siteStructure.ts"),
      "utf8",
    );
    expect(structure).not.toContain(
      "ヘドニック回帰・分布分析・生存分析で毎晩集計する",
    );
  });

  it("家賃市場の metadata は集計日と更新停止を示し、毎晩とは言わない", () => {
    const layout = readFileSync(
      join(process.cwd(), "src/app/relocation/market/layout.tsx"),
      "utf8",
    );
    expect(layout).toContain("LISTING_CRAWL_STOPPED_ON");
    expect(layout).toContain("ヘドニック回帰・分布分析・生存分析");
    expect(layout).toContain("以降は更新していません");
    expect(layout).not.toContain("毎晩");
    expect(layout).not.toContain("毎日更新");
  });

  it("県ページももう掲載の数字を出していない", () => {
    /* 市区町村ページ（#1454）に続けて、県ページも公開統計へ移した
       （2026-09-20）。凍結した数字を出さなくなったので断りも要らない。 */
    const page = readFileSync(
      join(process.cwd(), "src/app/houi/pref/[code]/page.tsx"),
      "utf8",
    );
    expect(page).not.toContain("listingSnapshotNote");
    expect(page).not.toContain("medianOfMedians");
  });

  it("市区町村ページはもう掲載の数字を出していない", () => {
    /*
      **2026-09-19 に出どころを移した。**掲載から作った中央値と ㎡単価を
      公開統計（e-Stat）に置き換えたので、凍結の断りも要らなくなった。
      断りが要るのは**凍結した数字を出している頁だけ**で、出さなくなった
      頁に残すと「何が古いのか」が分からない文が 1 つ増えるだけになる。

      家賃の出どころそのものは `houiAreaHousingSource` が見張る。
    */
    const page = readFileSync(
      join(process.cwd(), "src/app/houi/area/[code]/page.tsx"),
      "utf8",
    );
    expect(page).not.toContain("listingSnapshotNote");
  });
});

describe("県の方位一覧の収録範囲", () => {
  it("停止日を helper から出し、当時集計できた街だけと断る", () => {
    expect(LISTING_CRAWL_STOPPED_ON).toBe("2026-09-13");
    expect(listingCoverageScope()).toBe(
      `${LISTING_CRAWL_STOPPED_ON} に巡回を止めた時点で掲載を集計できていた市区町村だけ`,
    );
    const page = readFileSync(
      join(process.cwd(), "src/app/houi/pref/[code]/page.tsx"),
      "utf8",
    );
    expect(page).toContain(
      'import { listingCoverageScope } from "@/lib/listingFreshness"',
    );
    expect(page).toContain("<b>{listingCoverageScope()}</b>");
    expect(page).toContain("以降は更新していません");
    expect(page).toContain("「その方位に街が無い」とは限りません。");
    expect(page).not.toContain("巡回がまだ届いていない");
  });
});
