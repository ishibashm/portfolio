import { markAccountCleared } from "@/lib/accountCleared";
import { hasAuthCookie } from "@/lib/authCookie";
import { USER_SPOTS_STORAGE_KEY, withUserSpotsLock } from "@/lib/userSpots";

export const ASK_DATA_STORAGE_KEY = "cloud_palette_ask_data_v2";
const ASK_PERSISTENCE_KEY = "cloud_palette_ask_persist_v1";
export const ASK_CONVERSATION_STORAGE_KEY = "cloud_palette_ask_chat_v1";

/**
 * 「登録した内容をすべて消す」の中身。
 *
 * 消す先は 2 か所ある。**どちらか片方だけだと、消したはずのものが
 * 戻ってくる。**
 *
 *   クラウド … listing_candidates（候補履歴）、user_spots（登録した地点）、残した分析、
 *              日取りのお気に入り、user_configs の行（生年月日・場所・保存済み
 *              プロフィール・設定バーの好み・AI相談データ）。DELETE /api/user-config
 *   この端末 … localStorage。設定・保存済みプロフィール・目的地・登録した地点・
 *              AI相談の会話。それと案内役の入力の Cookie（annai_move）
 *
 * クラウドだけ消して端末に残すと、次に保存したときに端末の値が
 * 上がっていって元に戻る（`userSettings.loadSettings` は端末の値を
 * 土台にする）。端末だけ消すと、次のログインでクラウドから降ってくる。
 *
 * **消すのはアカウントに紐づく登録内容だけ。**Google のアカウント自体、
 * ログインの記録、送った問い合わせは対象外。別の同意で覚える案内役の
 * 記憶（annai_mem）も対象外で、/annai/memory で消す。画面にもそう書く。
 */

/**
 * 端末から消す鍵。
 *
 * 由来を書いておく（増えたときに、どれを足すべきか分かるように）。
 *   tactical_config_v1 … userSettings.SETTINGS_KEY（生年月日・場所・基準値）
 *   profile_presets_v1 / wealth_presets … profilePresetSync の 2 つ
 *   profile_presets_cloud_ids_v1 … クラウドにあると最後に確かめた id
 *   presets_initialized … クラウドが空だと分かっている印
 *   arb_* / wealth_* … 画面ごとの写し（下記）
 *   relocation_simulator_draft … シミュレータの下書き（出発地の名前が入る）
 *   cloud_palette_ask_data_v2 … AI相談の複数会話・相談メモ・人物プロフィール
 *   cloud_palette_ask_chat_v1 … 上記へ移行する前の単一会話（古い端末にも残りうる）
 *
 * ## 画面ごとの写しが消えていなかった（2026-09-07）
 *
 * 生年月日と座標は `tactical_config_v1` のほかに、**画面ごとの鍵にも
 * 写されている。**物件検索は `arb_birthDate` / `arb_baseLat` /
 * `arb_baseLon`、資産マップとホームの時計は `wealth_birthDate` /
 * `wealth_birthLat` / `wealth_birthLon` / `wealth_baseLat` /
 * `wealth_baseLon` を直に読み書きする（`userSettings` を通さない）。
 *
 * ここに入れていなかったので、**「すべて消す」を押しても生年月日が
 * 端末に残り**、九星の診断（`HonmeiLookup`）やシミュレータの入口
 * （`SimulatorStart`）が次に開いたときそれを拾って入力欄を埋めていた。
 * 画面には「アカウントからもこの端末からも消します」と書いてある。
 *
 * **同じ値を別の鍵にも書く画面を足したら、ここに足すこと。**下の
 * 検査が、src の中の鍵を数え上げて突き合わせる。
 *
 * ## 消さないもの
 *
 * - **お気に入り物件（favorite_properties_v1）**。いまは読み書きする画面が無い
 * - **計測の停止（cp:metrics-opt-out）**。これは登録内容ではなく
 *   「集めないでほしい」という意思表示で、**消すと黙って計測が
 *   再開する**。消してはいけない側
 * - 地図の見え方（下地・重ねる層・タブ）と検索の絞り込み。個人の値では
 *   なく画面の状態
 *
 * 地図に登録した地点（user_spots_v1）は、以前ここにあった。端末だけの控え
 * だった頃の決まりで、2026-09-13 から DB にも置くようになった後も残っていた。
 * 端末に残すと、次に地図を開いたときに DB へ送り直されて元に戻る。
 */
export const ACCOUNT_LOCAL_KEYS = [
  "tactical_config_v1",
  "profile_presets_v1",
  "wealth_presets",
  "profile_presets_cloud_ids_v1",
  "presets_initialized",
  /* 物件検索が直に持つ写し */
  "arb_birthDate",
  "arb_baseLat",
  "arb_baseLon",
  /* 資産マップ・ホームの時計が直に持つ写し */
  "wealth_birthDate",
  "wealth_birthLat",
  "wealth_birthLon",
  "wealth_baseLat",
  "wealth_baseLon",
  /* シミュレータの下書き（出発地の名前が入る） */
  "relocation_simulator_draft",
  /* AI相談の会話・下書き・相談プロフィール */
  ASK_DATA_STORAGE_KEY,
  ASK_PERSISTENCE_KEY,
  ASK_CONVERSATION_STORAGE_KEY,
  /*
    物件検索の設定。**同行者の生年月日と出発地が入る**（partyMembers）。
    「一覧の並べ方」として残す側に置いていたが、同行者を足すと本人の
    写しと同じ個人の値がここに残る（2026-09-17 に気付いた。鍵の名前に
    birth が無いので、下の検査をすり抜けていた）。候補の切り出し方や
    天中殺の扱いも一緒に消えるが、どれも「登録した内容」の側。
  */
  "arb_axis_prefs_v1",
  /* 時期ツールの同行者（生年月日と出発地が入る）。物件検索とは別の鍵 */
  "timing_party_v1",
  /* 時期ツールの合流先（県）。目的地と同じ扱い */
  "timing_dest_pref_v1",
  /*
    時期ツールの直近の走査の結果（lib/timingViewState）。生年月日から出た
    段階が日ごとに入る。見え方（timing_view_v1）は画面の状態なので残す側
  */
  "timing_scan_v1",
  /* 端末に残した分析（lib/timingReport）。生年月日から出た結果なので消す */
  "saved_analyses_v1",
  /* 日取りのお気に入り（lib/favoriteDays）。生年月日から出た判定が入る */
  "favorite_days_v1",
  /* 地図に登録した地点（lib/userSpots）。名前と座標が入る */
  USER_SPOTS_STORAGE_KEY,
  /*
    目的地。**いまは tactical_config_v1 の中の項目**なので、上の 1 行目で
    既に消えている（destinationSetting は writeLocalSettings 経由で書く）。
    ここに残すのは、独立した鍵に移した日に消し忘れないための保険。
  */
  "dest_lat",
  "dest_lon",
  "dest_label",
] as const;

/** localStorage のうち、この処理が使う部分だけ。 */
export interface AccountStorage {
  removeItem(key: string): void;
}

export type Fetcher = typeof fetch;

export function clearLocalAccountData(storage: AccountStorage): void {
  for (const key of ACCOUNT_LOCAL_KEYS) {
    try {
      storage.removeItem(key);
    } catch {
      /* プライベートモードなどで消せないことがある。残りを続ける */
    }
  }
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.removeItem(ASK_DATA_STORAGE_KEY);
    } catch {
      /* 保存無効でも他の削除を続ける */
    }
    window.dispatchEvent(new Event("account-data-cleared"));
    /* 消し終えてから知らせる。先だと、読み直した別のタブが古い値を拾う */
    markAccountCleared();
  }
}

/**
 * - cleared … アカウントと端末の両方から消えた
 * - local-only … ログインしていないので、端末からだけ消した
 * - session-expired … ログインの期限が切れている。何も消していない
 * - failed … サーバーで消せた確認が取れない。端末の内容は残している
 */
export type DeleteOutcome =
  | "cleared"
  | "local-only"
  | "session-expired"
  | "failed";

/**
 * クラウド、端末の順に消す。
 *
 * **クラウドを消せたと確かめるまで、端末には触らない。**元に戻せない操作
 * なので、片方だけ消えた状態で止めない。サーバーの削除は 1 つの
 * トランザクションで、失敗すれば何も消えていない。以前は失敗しても端末を
 * 消していたため、端末にしか無い目的地などだけが失われていた。
 */
export async function deleteAccountData(
  fetcher: Fetcher,
  storage: AccountStorage,
): Promise<DeleteOutcome> {
  /* 応答で cookie が消えることがあるので、先に見ておく */
  const hadSession = hasAuthCookie();

  const outcome = await withUserSpotsLock(async (): Promise<DeleteOutcome> => {
    let response: Response;
    try {
      response = await fetcher("/api/user-config", { method: "DELETE" });
    } catch {
      return "failed";
    }
    if (response.status === 401 && hadSession) return "session-expired";
    if (!response.ok && response.status !== 401) return "failed";
    clearLocalAccountData(storage);
    return response.ok ? "cleared" : "local-only";
  });

  if (outcome === "cleared" || outcome === "local-only") {
    /* 案内役に入れた生年月日と出発地。HttpOnly なのでサーバーに消させる
       （画面の「入力を消す」と同じ口）。届かなくても 30 分で消える */
    try {
      await fetcher("/annai/go", {
        method: "POST",
        body: new URLSearchParams({ action: "clear" }),
        redirect: "manual",
      });
    } catch {
      /* 本体は消えているので、結果は変えない */
    }
  }
  return outcome;
}
