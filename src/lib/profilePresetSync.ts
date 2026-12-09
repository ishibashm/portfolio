import { hasAuthCookie } from "@/lib/authCookie";
import { gatePersonalData } from "@/lib/personalDataPolicy";
import { SETTINGS_KEY } from "@/lib/userSettings";

export interface ProfilePreset {
  id: string;
  name: string;
  birthDate: string;
  /**
   * 出生地。**任意。**入れていないなら「入れていない」まま運ぶ。
   *
   * 必須にしていたせいで、控えに入れる時点で書く側が何かを埋めざるを
   * 得なかった（ホームは東京駅、設定バーは現住地）。控えを呼び出すと
   * その座標が `birth_lat` としてクラウドに書かれ、サイト全体が
   * 「出生地を登録済み」として読む。以後、物件検索と移住先の比較が
   * **東京または現住地で生まれた人として天体ラインの加点を付ける。**
   *
   * API 側は出生地が無ければ加点を付けない作りになっている
   * （`hasBirthLocation`）。分からないものを分からないまま運べれば、
   * 加点が付かないのが正しい答え。偏角を「取れなければ 0」にしたのと
   * 同じ考え方（CLAUDE.md 3 節）。
   *
   * **緯度と経度は必ず揃える。**片方だけの控えは作らない（`isProfilePreset`
   * と API の zod が両方で弾く）。片方だけだと、読む側が「有る」と見て
   * NaN を計算に入れる。
   */
  birthLat?: number;
  birthLon?: number;
  baseLat: number;
  baseLon: number;
  /**
   * **使用中**か。一覧の中で 1 件だけ真（`lib/activeProfile` の
   * `markActive` が保証する）。
   *
   * 「登録内容（設定）」と「保存済みプロフィール（控え）」が別の概念
   * だったので、/profile で登録しても一覧には出ず、どの控えが判定に
   * 使われているのかも画面から分からなかった（利用者の指摘、
   * 2026-09-12）。使用中の 1 件の値が設定（user_configs）と同じ、と
   * 決めて、一覧・/profile・各道具の表示を 1 つの概念にそろえる。
   *
   * 旗の無い古い控えは「使用中でない」。設定と同じ値を持つ控えは
   * `findActiveProfile` が使用中と見なす（旗を立てる前に作った控えの
   * ため）。
   */
  active?: boolean;
  /**
   * 地名で選んだときの表示用の名前（「東京駅」「大阪市北区」）。判定には
   * 使わない。無ければ表示側が座標から最寄りの市区町村を引く
   * （lib/placeLabel）。座標を手で直したときは付けない。
   */
  birthLabel?: string;
  baseLabel?: string;
  voidZodiacOverride?: string;
  baselineHrvMean?: number;
  baselineHrvStd?: number;
  baselineGsrMean?: number;
  baselineGsrStd?: number;
  usePsychologyScorer?: boolean;
  useKigakuScorer?: boolean;
  useAstrologyScorer?: boolean;
  // Relocation Matrix (/relocation/wealth) 固有。他の画面では使わないので任意。
  targetDate?: string;
  engineType?: string;
  layerMode?: string;
  createdAt: string;
}

type Fetcher = (
  input: RequestInfo | URL,
  init?: RequestInit,
) => Promise<Response>;

const STORAGE_KEYS = ["profile_presets_v1", "wealth_presets"] as const;

/**
 * クラウドにあると最後に確かめた id の一覧。
 *
 * **別の端末で消したプリセットを、この端末の控えで復活させないため。**
 * 読み込みは「クラウド ∪ 端末」で合わせ、端末にしか無いものを上げる。
 * その規則だけだと、端末 A で消した 1 件が端末 B の控えに残っていて、
 * B が開いた瞬間に「B にしか無い」と見なして上げ直す（消しても
 * 3 件中 1 件は決して減らない）。
 *
 * 端末にしか無くても、**前にクラウドにあった**と分かっていれば、それは
 * 「他所で消された」であって「まだ上げていない」ではない。ここに残す。
 * 無い（同期前に足した・ログイン前の控え）ものは今までどおり上げる。
 */
const CLOUD_IDS_KEY = "profile_presets_cloud_ids_v1";

function readCloudIds(storage: Storage): Set<string> {
  try {
    const raw = storage.getItem(CLOUD_IDS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return new Set(
      Array.isArray(parsed)
        ? parsed.filter((v): v is string => typeof v === "string")
        : [],
    );
  } catch {
    return new Set();
  }
}

function writeCloudIds(storage: Storage, presets: ProfilePreset[]) {
  try {
    storage.setItem(CLOUD_IDS_KEY, JSON.stringify(presets.map((p) => p.id)));
  } catch {
    /* プライベートモードなどで書けないことがある。同期は続ける */
  }
}

/**
 * 端末の控えから、他所で消されたものを外す。クラウドに無く、しかし
 * 前にクラウドにあった id がそれ。
 */
function dropDeletedElsewhere(
  localPresets: ProfilePreset[],
  cloudPresets: ProfilePreset[],
  storage: Storage,
): ProfilePreset[] {
  const known = readCloudIds(storage);
  const inCloud = new Set(cloudPresets.map((p) => p.id));
  return localPresets.filter((p) => inCloud.has(p.id) || !known.has(p.id));
}

/** 任意の座標の組。両方が数値、または両方が無い（null は「無い」扱い）。 */
function hasBothOrNeither(lat: unknown, lon: unknown): boolean {
  const hasLat = typeof lat === "number" && Number.isFinite(lat);
  const hasLon = typeof lon === "number" && Number.isFinite(lon);
  if (hasLat && hasLon) return true;
  const missing = (v: unknown) => v === undefined || v === null;
  return missing(lat) && missing(lon);
}

function isProfilePreset(value: unknown): value is ProfilePreset {
  if (!value || typeof value !== "object") return false;
  const preset = value as Record<string, unknown>;
  return (
    typeof preset.id === "string" &&
    typeof preset.name === "string" &&
    typeof preset.birthDate === "string" &&
    // 出生地は任意。**両方あるか、両方無いか**だけを通す（片方だけだと
    // 読む側が「有る」と見て NaN を計算に入れる）。
    hasBothOrNeither(preset.birthLat, preset.birthLon) &&
    typeof preset.baseLat === "number" &&
    typeof preset.baseLon === "number" &&
    typeof preset.createdAt === "string"
  );
}

/**
 * /relocation/wealth が独自に localStorage へ書いていた旧形式。
 * 緯度経度が文字列で createdAt を持たないため isProfilePreset を通らず、
 * 変換しないとクラウドへ上がらないまま端末内に取り残される。
 */
function migrateLegacyWealthPreset(value: unknown): ProfilePreset | null {
  if (!value || typeof value !== "object") return null;
  const p = value as Record<string, unknown>;
  if (typeof p.id !== "string" || typeof p.name !== "string") return null;

  const num = (v: unknown) =>
    typeof v === "number" ? v : parseFloat(String(v ?? ""));
  const birthLat = num(p.birthLat);
  const birthLon = num(p.birthLon);
  const baseLat = num(p.baseLat);
  const baseLon = num(p.baseLon);

  // 現住地が読めないものは捨てる。0,0 で埋めると別の地点として計算されてしまう。
  if (![baseLat, baseLon].every(Number.isFinite)) {
    return null;
  }

  /*
    **出生地が読めなくても控えは捨てない**（2026-09-11）。出生地が任意に
    なるまでは、片方でも読めなければ控えごと捨てていた。旧形式（wealth が
    独自に localStorage へ書いていたもの）は緯度経度が文字列で、出生地を
    入れずに保存された控えがある。捨てると利用者は**控えを失う**。
    出生地だけ落として、現住地と日付は残す。
  */
  const hasBirthPlace = [birthLat, birthLon].every(Number.isFinite);

  return {
    id: p.id,
    name: p.name,
    birthDate: typeof p.birthDate === "string" ? p.birthDate : "",
    ...(hasBirthPlace ? { birthLat, birthLon } : {}),
    baseLat,
    baseLon,
    ...(typeof p.targetDate === "string" ? { targetDate: p.targetDate } : {}),
    ...(typeof p.engineType === "string" ? { engineType: p.engineType } : {}),
    ...(typeof p.layerMode === "string" ? { layerMode: p.layerMode } : {}),
    createdAt: new Date().toISOString(),
  };
}

function readLocalPresets(storage: Storage): ProfilePreset[] {
  // 先に見つかったキーで打ち切ると、もう一方のキーにしかないプリセットを
  // 取りこぼす（wealth 側は別スキーマで別キーに書いていた）。両方を統合する。
  const merged = new Map<string, ProfilePreset>();

  for (const key of STORAGE_KEYS) {
    const value = storage.getItem(key);
    if (!value) continue;

    try {
      const parsed: unknown = JSON.parse(value);
      if (!Array.isArray(parsed)) continue;

      for (const candidate of parsed) {
        const preset = isProfilePreset(candidate)
          ? candidate
          : migrateLegacyWealthPreset(candidate);
        if (preset && !merged.has(preset.id)) merged.set(preset.id, preset);
      }
    } catch {
      // 壊れたキーは飛ばして、もう一方のキーを見る。
    }
  }

  return [...merged.values()];
}

function cachePresets(storage: Storage, presets: ProfilePreset[]) {
  const serialized = JSON.stringify(presets);
  for (const key of STORAGE_KEYS) {
    storage.setItem(key, serialized);
  }
}

function mergePresets(
  cloudPresets: ProfilePreset[],
  localPresets: ProfilePreset[],
) {
  const merged = new Map(localPresets.map((preset) => [preset.id, preset]));
  for (const preset of cloudPresets) {
    merged.set(preset.id, preset);
  }
  return [...merged.values()];
}

/** 保存同意の撤回が通信できなくても、この端末から再送しない。 */
function locallyDisabled(storage: Storage): boolean {
  try {
    const settings: unknown = JSON.parse(storage.getItem(SETTINGS_KEY) ?? "{}");
    return Boolean(
      settings &&
      typeof settings === "object" &&
      "personal_cloud_opt_in" in settings &&
      settings.personal_cloud_opt_in === false,
    );
  } catch {
    return false;
  }
}

async function uploadPresets(
  fetcher: Fetcher,
  presets: ProfilePreset[],
  optedIn?: boolean,
): Promise<{ ok: boolean; reason?: SyncFailureReason }> {
  if (optedIn === undefined) {
    const config = await fetcher("/api/profile-presets");
    if (!config.ok)
      return {
        ok: false,
        reason: config.status === 401 ? "unauthenticated" : "offline",
      } satisfies { ok: boolean; reason: SyncFailureReason };
    const body: unknown = await config.json();
    optedIn = Boolean(
      body &&
      typeof body === "object" &&
      "personal_cloud_opt_in" in body &&
      body.personal_cloud_opt_in === true,
    );
  }
  // 同意を読み込むまでは、同行者の一覧をリクエストに載せない。
  if (!optedIn)
    return { ok: false, reason: "browser-only" } satisfies {
      ok: boolean;
      reason: SyncFailureReason;
    };
  const response = await fetcher("/api/profile-presets", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      presets: presets.map(
        (preset) => gatePersonalData({ ...preset }, true).data,
      ),
    }),
  });

  const reason: SyncFailureReason | undefined = response.ok
    ? undefined
    : response.status === 401
      ? "unauthenticated"
      : "offline";

  return { ok: response.ok, reason };
}

/**
 * 未同期の理由は 3 つあり、利用者への案内が変わる:
 *   "unauthenticated" — ログインすれば直る（プリセットが空に見える主因）
 *   "offline"         — 通信の問題。待てば直る
 *   "browser-only"    — 同意なし。端末だけで使う
 */
export type SyncFailureReason = "unauthenticated" | "offline" | "browser-only";

export interface LoadResult {
  presets: ProfilePreset[];
  cloudSynced: boolean;
  reason?: SyncFailureReason;
}

export async function loadProfilePresets(
  fetcher: Fetcher,
  storage: Storage,
): Promise<LoadResult> {
  const localPresets = readLocalPresets(storage);

  try {
    /*
      認証 cookie が無ければ未ログイン。401 のときと同じく端末の控えを
      返し、開いただけでは取りに行かない。
    */
    if (!hasAuthCookie()) {
      return {
        presets: localPresets,
        cloudSynced: false,
        reason: "unauthenticated",
      };
    }
    const response = await fetcher("/api/profile-presets");
    if (!response.ok) {
      return {
        presets: localPresets,
        cloudSynced: false,
        reason: response.status === 401 ? "unauthenticated" : "offline",
      };
    }

    const data: unknown = await response.json();
    const optedIn = Boolean(
      data &&
      typeof data === "object" &&
      "personal_cloud_opt_in" in data &&
      data.personal_cloud_opt_in === true &&
      !locallyDisabled(storage),
    );
    const maybePresets =
      data && typeof data === "object"
        ? (data as Record<string, unknown>).presets
        : undefined;
    const presetsInitialized =
      data &&
      typeof data === "object" &&
      (data as Record<string, unknown>).presets_initialized === true;
    const cloudPresets =
      Array.isArray(maybePresets) && maybePresets.every(isProfilePreset)
        ? maybePresets
        : [];

    if (cloudPresets.length > 0) {
      const mergedPresets = optedIn
        ? mergePresets(
            cloudPresets,
            dropDeletedElsewhere(localPresets, cloudPresets, storage),
          )
        : mergePresets(localPresets, cloudPresets);
      const hasLocalOnlyPresets = mergedPresets.length > cloudPresets.length;
      const upload: { ok: boolean; reason?: SyncFailureReason } =
        hasLocalOnlyPresets
          ? await uploadPresets(fetcher, mergedPresets, optedIn)
          : {
              ok: optedIn,
              reason: optedIn
                ? undefined
                : ("browser-only" satisfies SyncFailureReason),
            };
      cachePresets(storage, mergedPresets);
      if (upload.ok) writeCloudIds(storage, mergedPresets);
      return {
        presets: mergedPresets,
        cloudSynced: upload.ok,
        reason: upload.reason,
      };
    }

    if (presetsInitialized && optedIn) {
      cachePresets(storage, []);
      writeCloudIds(storage, []);
      return { presets: [], cloudSynced: optedIn };
    }

    if (localPresets.length > 0) {
      const upload = await uploadPresets(fetcher, localPresets, optedIn);
      if (upload.ok) writeCloudIds(storage, localPresets);
      return {
        presets: localPresets,
        cloudSynced: upload.ok,
        reason: upload.reason,
      };
    }

    cachePresets(storage, []);
    return { presets: [], cloudSynced: true };
  } catch {
    return { presets: localPresets, cloudSynced: false, reason: "offline" };
  }
}

export interface SaveResult {
  cloudSynced: boolean;
  reason?: SyncFailureReason;
  /** 保存後の一覧（クラウドと端末を合わせた最新）。呼び出し側はこれで state を差し替える */
  presets: ProfilePreset[];
}

/**
 * いま分かっている最新の一覧（クラウド ∪ 端末）。
 *
 * 保存の直前に読む。呼び出し側が持っている一覧は古いことがある——
 * 別の頁・別のタブ・別の端末で足したものが無い。**その古い一覧で
 * 全体を置き換えると、その間に足したものが消える。**実際に起きた
 * （設定バー・ホーム・ダッシュボード・wealth の 4 か所がそれぞれ
 * マウント時の一覧を持っていて、後から保存した所が先に足したものを
 * 消していた）。
 *
 * クラウドが明示的に空（presets_initialized）なら空を最新とする
 * （loadProfilePresets と同じ判断。別の端末で全部消したのを、古い
 * 端末の控えで復活させない）。
 */
async function latestPresets(
  fetcher: Fetcher,
  storage: Storage,
): Promise<{ presets: ProfilePreset[]; optedIn?: boolean }> {
  const localPresets = readLocalPresets(storage);
  try {
    const response = await fetcher("/api/profile-presets");
    if (!response.ok) return { presets: localPresets };
    const data: unknown = await response.json();
    const record =
      data && typeof data === "object" ? (data as Record<string, unknown>) : {};
    const maybePresets = record.presets;
    const cloudPresets =
      Array.isArray(maybePresets) && maybePresets.every(isProfilePreset)
        ? maybePresets
        : [];
    const optedIn =
      record.personal_cloud_opt_in === true && !locallyDisabled(storage);
    if (cloudPresets.length > 0)
      return {
        optedIn,
        presets: optedIn
          ? mergePresets(
              cloudPresets,
              dropDeletedElsewhere(localPresets, cloudPresets, storage),
            )
          : mergePresets(localPresets, cloudPresets),
      };
    if (record.presets_initialized === true && optedIn)
      return { presets: [], optedIn };
    return { presets: localPresets, optedIn };
  } catch {
    return { presets: localPresets };
  }
}

async function persist(
  presets: ProfilePreset[],
  fetcher: Fetcher,
  storage: Storage,
  optedIn: boolean | undefined,
): Promise<SaveResult> {
  cachePresets(storage, presets);
  try {
    const upload = await uploadPresets(fetcher, presets, optedIn);
    if (upload.ok) writeCloudIds(storage, presets);
    return { cloudSynced: upload.ok, reason: upload.reason, presets };
  } catch {
    return { cloudSynced: false, reason: "offline", presets };
  }
}

/**
 * 足す・上書きする。**消さない。**
 *
 * 渡された一覧の項目を、最新の一覧（latestPresets）に id で重ねる。
 * 渡された一覧に無い id は残す——呼び出し側が知らないだけで、他所で
 * 足したものだから。消したいときは deleteProfilePreset を使う。
 */
export async function saveProfilePresets(
  presets: ProfilePreset[],
  fetcher: Fetcher,
  storage: Storage,
): Promise<SaveResult> {
  const { presets: base, optedIn } = await latestPresets(fetcher, storage);
  const merged = new Map(base.map((preset) => [preset.id, preset]));
  for (const preset of presets) merged.set(preset.id, preset);
  return persist([...merged.values()], fetcher, storage, optedIn);
}

/** 1 件消す。最新の一覧から id を外して保存する。 */
export async function deleteProfilePreset(
  id: string,
  fetcher: Fetcher,
  storage: Storage,
): Promise<SaveResult> {
  const { presets: base, optedIn } = await latestPresets(fetcher, storage);
  return persist(
    base.filter((preset) => preset.id !== id),
    fetcher,
    storage,
    optedIn,
  );
}

/**
 * 1 件の名前だけ変える。
 *
 * `saveProfilePresets` に「名前だけ差し替えた 1 件」を渡しても同じことが
 * できるが、そのためには呼び出し側が**その 1 件の全項目**（生年月日・
 * 座標・基準値）を持っていなければならない。一覧を出しているだけの画面は
 * 名前と id しか扱っていないので、他の項目を undefined で埋めた形を渡して
 * しまうと、**名前を変えただけで中身が消える。**
 *
 * 最新の一覧から本体を引いて名前だけ差し替える。中身には触らない。
 */
export async function renameProfilePreset(
  id: string,
  name: string,
  fetcher: Fetcher,
  storage: Storage,
): Promise<SaveResult> {
  const { presets: base, optedIn } = await latestPresets(fetcher, storage);
  return persist(
    base.map((preset) => (preset.id === id ? { ...preset, name } : preset)),
    fetcher,
    storage,
    optedIn,
  );
}

/** 画面で直せる項目だけ。`ProfilePreset` の他の項目はここに出さない。 */
export interface PresetEdits {
  birthDate: string;
  birthLat: number | null;
  birthLon: number | null;
  baseLat: number | null;
  baseLon: number | null;
}

/**
 * 直した項目だけを重ねた控えを作る。
 *
 * `/profile` の入力欄は生年月日と 2 つの場所しか扱わない。控えにはそれ
 * 以外（Gemini の鍵、基準値、どの評価を使うかの選択）も入っているので、
 * 画面の値だけで組み立て直すと**見えていない項目が消える。**元の控えを
 * 土台にして、直した項目だけを重ねる。
 *
 * **座標が null のときは元の値を残す。**控えの型は座標を必須にしていて、
 * 「場所が無い控え」を表せない。空にしたつもりが 0 度 0 分（ギニア湾）に
 * なるほうが害が大きいので、消せないことにしてある。
 */
export function applyPresetEdits(
  preset: ProfilePreset,
  edits: PresetEdits,
): ProfilePreset {
  return {
    ...preset,
    birthDate: edits.birthDate || preset.birthDate,
    birthLat: edits.birthLat ?? preset.birthLat,
    birthLon: edits.birthLon ?? preset.birthLon,
    baseLat: edits.baseLat ?? preset.baseLat,
    baseLon: edits.baseLon ?? preset.baseLon,
  };
}
