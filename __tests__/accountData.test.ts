import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import path from "path";
import {
  ACCOUNT_LOCAL_KEYS,
  clearLocalAccountData,
  deleteAccountData,
} from "@/lib/accountData";

/**
 * 「登録した内容をすべて消す」。見張るのは 3 つ。
 *
 *   1. **クラウドを消せたと分かるまで、端末を消さない。**元に戻せない
 *      操作なので、片方だけ消えた状態で止めない
 *   2. 消す鍵を取りこぼさない（設定・保存済みプロフィール 2 つ・
 *      初期化済みの印・目的地 3 つ）
 *   3. **消すつもりの無いものを巻き込まない**（計測の停止など）
 */

function fakeStorage() {
  const removed: string[] = [];
  return {
    removed,
    storage: {
      removeItem(key: string) {
        removed.push(key);
      },
    },
  };
}

describe("消す鍵", () => {
  it("設定・保存済みプロフィール・目的地をすべて消す", () => {
    const { removed, storage } = fakeStorage();
    clearLocalAccountData(storage);

    expect(removed).toEqual([
      "tactical_config_v1",
      "profile_presets_v1",
      "wealth_presets",
      "profile_presets_cloud_ids_v1",
      "presets_initialized",
      "arb_birthDate",
      "arb_baseLat",
      "arb_baseLon",
      "wealth_birthDate",
      "wealth_birthLat",
      "wealth_birthLon",
      "wealth_baseLat",
      "wealth_baseLon",
      "relocation_simulator_draft",
      "cloud_palette_ask_data_v2",
      "cloud_palette_ask_persist_v1",
      "cloud_palette_ask_chat_v1",
      "arb_axis_prefs_v1",
      "timing_party_v1",
      "timing_dest_pref_v1",
      "timing_scan_v1",
      "saved_analyses_v1",
      "favorite_days_v1",
      "user_spots_v1",
      "dest_lat",
      "dest_lon",
      "dest_label",
    ]);
  });

  it("同行者の生年月日を持つ物件検索の設定は消す側にある", () => {
    /* 鍵の名前に birth が無いので、下の「写しは必ず消す側」の検査を
       すり抜けていた。partyMembers に同行者の生年月日と出発地が入る */
    expect(ACCOUNT_LOCAL_KEYS).toContain("arb_axis_prefs_v1");
  });

  it("1 つ消せなくても残りを消す（プライベートモード）", () => {
    const removed: string[] = [];
    const storage = {
      removeItem(key: string) {
        if (key === "profile_presets_v1") throw new Error("QuotaExceeded");
        removed.push(key);
      },
    };

    expect(() => clearLocalAccountData(storage)).not.toThrow();
    expect(removed).toContain("dest_label");
    expect(removed).toHaveLength(ACCOUNT_LOCAL_KEYS.length - 1);
  });
});

describe("クラウド、端末の順", () => {
  const AUTH = "sb-test-auth-token";
  afterEach(() => {
    document.cookie = `${AUTH}=; max-age=0`;
  });

  async function run(respond: () => Promise<unknown>) {
    const { removed, storage } = fakeStorage();
    const fetcher = vi.fn(async (url: string) => {
      if (url === "/annai/go") return { ok: false, status: 0 };
      /* 応答を待っている間に、端末を先に消していないこと */
      expect(removed).toEqual([]);
      return respond();
    });
    const outcome = await deleteAccountData(
      fetcher as unknown as typeof fetch,
      storage,
    );
    return { outcome, removed, urls: fetcher.mock.calls.map((c) => c[0]) };
  }

  it("クラウドを消せたら端末と案内役の Cookie も消す", async () => {
    document.cookie = `${AUTH}=1`;
    const r = await run(async () => ({ ok: true, status: 200 }));
    expect(r.outcome).toBe("cleared");
    expect(r.removed).toHaveLength(ACCOUNT_LOCAL_KEYS.length);
    expect(r.urls).toEqual(["/api/user-config", "/annai/go"]);
  });

  it("ログインしていなければ端末だけ消す", async () => {
    const r = await run(async () => ({ ok: false, status: 401 }));
    expect(r.outcome).toBe("local-only");
    expect(r.removed).toHaveLength(ACCOUNT_LOCAL_KEYS.length);
  });

  it("ログインの期限切れでは何も消さない", async () => {
    document.cookie = `${AUTH}=1`;
    const r = await run(async () => ({ ok: false, status: 401 }));
    expect(r).toEqual({
      outcome: "session-expired",
      removed: [],
      urls: ["/api/user-config"],
    });
  });

  it.each([
    ["サーバーの失敗", async () => ({ ok: false, status: 500 })],
    ["通信の失敗", () => Promise.reject(new Error("offline"))],
  ])("%sでは端末を残す", async (_name, respond) => {
    document.cookie = `${AUTH}=1`;
    const r = await run(respond);
    expect(r.outcome).toBe("failed");
    expect(r.removed).toEqual([]);
  });
});

/**
 * **端末に残る鍵を数え上げて、消す／残すのどちらかに必ず入れる。**
 *
 * 生年月日と座標は `tactical_config_v1` のほかに画面ごとの鍵にも
 * 写されていて（`arb_birthDate` など）、消す一覧に入っていなかった。
 * 「すべて消す」を押しても生年月日が端末に残り、九星の診断や
 * シミュレータの入口が次に開いたときそれを拾っていた。
 *
 * 字面で数え上げるのは、**画面を足した人がこの一覧を知らないから。**
 * 知らないまま `localStorage.setItem("xxx_birthDate", …)` と書けるので、
 * 一覧の側で気付けるようにする（#552 の教訓と同じ考え方）。
 */
const SRC = path.join(process.cwd(), "src");

/** 消さないと決めた鍵。**理由を必ず書く。** */
const KEPT: Record<string, string> = {
  /* 個人の値だが、「登録した内容」に含めていない別系統の控え */
  favorite_properties_v1: "お気に入り物件。いまは読み書きする画面が無い",
  /* **消してはいけない側。**消すと黙って計測が再開する */
  "cp:metrics-opt-out": "「集めないでほしい」という意思表示",
  /* 広告の選択。生年月日や座標は入っていない。サーバーへ送らない */
  "cp:account-cleared":
    "一括削除を別のタブに知らせる印。意味のない文字列だけで、値は入らない",
  cp_ad_consent: "広告をパーソナライズしてよいか。登録内容ではない",
  /* 画面の状態。個人の値ではない */
  arb_layerMode: "盤の見せ方",
  arb_prefecture: "絞り込みの都道府県",
  arb_radiusKm: "絞り込みの半径",
  arb_targetDate: "見ている日付",
  arb_useTrueNorth: "真北で見るか",
  arb_searchArea: "地図の表示範囲",
  arb_base_map: "下地の種類",
  arb_zoning_on: "用途地域を重ねるか",
  arb_overview_paint: "全国の地図で扇形と県のどちらを塗るか",
  arbitrage_show_rings: "距離の輪を出すか",
  arbitrage_show_sectors: "方位の扇を出すか",
  arbitrage_show_spots: "名所を出すか",
  arbitrage_show_stations: "駅を出すか",
  dashboard_show_spots: "名所を出すか（ダッシュボード）",
  dashboard_show_stations: "駅を出すか（ダッシュボード）",
  simulator_show_spots: "名所を出すか（シミュレータ）",
  simulator_show_stations: "駅を出すか（シミュレータ）",
  map_theme: "地図の明暗",
  theme: "サイトの表示テーマ",
  map_hazard_tab_v1: "災害情報のタブ",
  stc_activeTab: "ホームの時計のタブ",
  timing_view_v1: "時期ツールの範囲と絞り込み",
  "threeBoard.orientation": "三盤の方位盤の向き（北を上／南を上）",
  "cloud-palette:chunk-reload-at": "読み込み失敗の再試行時刻",
  "home-day-refresh": "ホームを今日の内容へ取り直した日付と回数",
  "shirube:hidden": "案内役しるべを休ませたか（表示の好み）",
};

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.tsx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** src の中で localStorage の鍵として書かれている字面を集める。 */
function storageKeysInSource(): string[] {
  const found = new Set<string>();
  for (const file of walk(SRC)) {
    const text = fs.readFileSync(file, "utf8");
    /* localStorage.getItem("x") / storage.setItem("x", …) の直書き */
    for (const m of text.matchAll(
      /(?:localStorage|storage)\.(?:get|set|remove)Item\(\s*"([^"]+)"/g,
    )) {
      found.add(m[1]);
    }
    /* 定数に置いてから使う形（const XXX_KEY = "x"） */
    for (const m of text.matchAll(
      /(?:const|let)\s+[A-Z0-9_]*KEY[A-Z0-9_]*\s*=\s*"([^"]+)"/g,
    )) {
      found.add(m[1]);
    }
  }
  return [...found];
}

describe("端末に残る鍵の数え上げ", () => {
  it("消す一覧にも残す一覧にも入っていない鍵が無い", () => {
    const known = new Set<string>([
      ...ACCOUNT_LOCAL_KEYS,
      ...Object.keys(KEPT),
      /* 鍵ではないもの（開発用の伏せ字） */
      "dev_only_insecure_key_do_not_use_in_production",
    ]);
    const unknown = storageKeysInSource().filter((k) => !known.has(k));
    expect(unknown).toEqual([]);
  });

  it("数え上げが空回りしていない", () => {
    const keys = storageKeysInSource();
    expect(keys).toContain("tactical_config_v1");
    /* 旧頁の写し（arb_birthDate）は 2026-09-20 の組み替えで書く側が消えた。
       消す一覧には残す（古い端末にはまだある）。証人は今も書いている鍵にする */
    expect(keys).toContain("arb_axis_prefs_v1");
    expect(keys.length).toBeGreaterThan(20);
  });

  it("生年月日と座標の写しは、必ず消す側にある", () => {
    /* 名前に birth / baseLat / baseLon を含む鍵は個人の値。残す側に
       置いてはいけない */
    const personal = storageKeysInSource().filter((k) =>
      /birth|baseLat|baseLon/i.test(k),
    );
    for (const key of personal) {
      expect(ACCOUNT_LOCAL_KEYS, key).toContain(key);
    }
    /*
      2026-09-21 に画面側の書き手を全部消したので、ここは 0 件になった。
      **一覧からは外さない** — 古い端末にはまだ入っていて、「すべて消す」
      で消えなければならない。空回りの検査は一覧の側で行う。
    */
    const ledger = ACCOUNT_LOCAL_KEYS.filter((k) =>
      /birth|baseLat|baseLon/i.test(k),
    );
    expect(ledger).toEqual([
      "arb_birthDate",
      "arb_baseLat",
      "arb_baseLon",
      "wealth_birthDate",
      "wealth_birthLat",
      "wealth_birthLon",
      "wealth_baseLat",
      "wealth_baseLon",
    ]);
  });

  it("計測の停止は消さない（消すと黙って再開する）", () => {
    expect(ACCOUNT_LOCAL_KEYS).not.toContain("cp:metrics-opt-out");
  });
});
