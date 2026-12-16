"use client";

import React, { useState, useEffect } from "react";
import { usePlaceName } from "@/lib/placeLabel";
import { PROFILE_FIELDS } from "@/lib/profileFields";
import {
  Database,
  MapPin,
  CalendarClock,
  Crosshair,
  Fingerprint,
} from "lucide-react";
import { loadProfilePresets } from "@/lib/profilePresetSync";
import { ProfilePicker } from "@/components/profile/ProfilePicker";
import { getProfileStorageMode } from "@/lib/profilePresentation";

interface PersonalProfileProps {
  birthDate: string;
  setBirthDate: (v: string) => void;
  birthLat: number;
  setBirthLat: (v: number) => void;
  birthLon: number;
  setBirthLon: (v: number) => void;
  /**
   * 出生地が**利用者の値**か（SolarTimeClock の birthPlaceOwned。#1100）。
   * birthLat / birthLon は初期値の東京駅を持っているので、この旗が無いと
   * 「未入力」と「東京」を区別できず、控えに東京駅が書かれる。偽の
   * あいだは控えに出生地を入れない（上書きでも元の控えの値に触らない）。
   */
  birthPlaceOwned?: boolean;
  baseLat: number;
  setBaseLat: (v: number) => void;
  baseLon: number;
  setBaseLon: (v: number) => void;
  onSave?: () => void;
  isSaving?: boolean;
  onLoad?: () => void;
  onGetGPS?: () => void;
  voidZodiacOverride?: string;
  setVoidZodiacOverride?: (v: string) => void;
  baselineHrvMean?: number;
  setBaselineHrvMean?: (v: number) => void;
  baselineHrvStd?: number;
  setBaselineHrvStd?: (v: number) => void;
  baselineGsrMean?: number;
  setBaselineGsrMean?: (v: number) => void;
  baselineGsrStd?: number;
  setBaselineGsrStd?: (v: number) => void;
  baseSyncTimestamp?: string | null;
  setBaseSyncTimestamp?: (v: string | null) => void;
  // --- Timing Optimizer Preferences ---
  usePsychologyScorer?: boolean;
  setUsePsychologyScorer?: (v: boolean) => void;
  useKigakuScorer?: boolean;
  setUseKigakuScorer?: (v: boolean) => void;
  useAstrologyScorer?: boolean;
  setUseAstrologyScorer?: (v: boolean) => void;
  // --- Derived Metrics (Read-only feedback) ---
  derivedHonmeiStar?: {
    physical: number | string;
    classical: number | string;
  } | null;
  derivedPersonalVoid?: string[];
}

export function PersonalProfileConfig({
  birthDate,
  birthLat,
  birthLon,
  baseLat,
  baseLon,
  birthPlaceOwned = false,
  onSave,
  isSaving,
  onLoad,
  onGetGPS,
  voidZodiacOverride,
  setVoidZodiacOverride,
  setBaseSyncTimestamp,
  usePsychologyScorer,
  setUsePsychologyScorer,
  useKigakuScorer,
  setUseKigakuScorer,
  useAstrologyScorer,
  setUseAstrologyScorer,
  derivedHonmeiStar,
  derivedPersonalVoid,
}: PersonalProfileProps) {
  /**
   * 詳細設定（天中殺の上書き・判定に使う要素）を
   * 畳んでおく。既定は閉じる。初めて開いた人が設定すべきなのは
   * 生年月日と現在地だけで、専門項目が同列に並んでいると、全部
   * 埋めないと使えないように見える（利用者の指摘で画面を整理した）。
   */
  const [showAdvanced, setShowAdvanced] = useState(false);
  /* 場所は座標ではなく地名で出す（lib/placeLabel。利用者の指摘、2026-09-12）。
     出生地は利用者の値のときだけ（初期値の東京駅に地名を付けない） */
  const birthPlaceName = usePlaceName(
    birthPlaceOwned ? birthLat : null,
    birthPlaceOwned ? birthLon : null,
  );
  const basePlaceName = usePlaceName(baseLat, baseLon);

  /* 控えの呼び出し・新規保存・更新・削除はここから外し、ProfilePicker と
     /profile・/account に一本化した（lib/activeProfile。利用者の指摘、
     2026-09-12）。残すのは「保存先がクラウドか端末か」の札のための読み込みだけ。 */
  const [presetCloudSynced, setPresetCloudSynced] = useState<boolean | null>(
    null,
  );
  // トップページは保護対象外なので未ログインでも開ける。その状態では
  // クラウドのプリセットが 401 で読めず「登録が無い」ように見えるため、
  // 通信エラーと区別してログインを促す。
  const [needsLogin, setNeedsLogin] = useState(false);

  useEffect(() => {
    const loadPresets = async () => {
      if (typeof window === "undefined") return;
      const result = await loadProfilePresets(fetch, window.localStorage);
      setPresetCloudSynced(result.cloudSynced);
      setNeedsLogin(result.reason === "unauthenticated");
    };

    void loadPresets();
  }, []);

  const storageMode = getProfileStorageMode(presetCloudSynced, needsLogin);

  return (
    /*
      幅の上限はここでは持たない。以前は max-w-4xl（896px）で、外側を
      1700px にしても効かず、画面の両端に余白が残っていた（利用者の指摘）。
      置かれる側（プロフィールのタブ）が列で幅を決める。
    */
    <div className="w-full h-full mt-4 bg-theme-surface border border-theme-border p-5 rounded-2xl shadow-lg md:backdrop-blur-md relative overflow-hidden group">
      <div className="absolute top-0 right-0 p-2 opacity-10 group-hover:opacity-20 transition-opacity">
        <Database size={120} className="text-ink-muted" />
      </div>

      <div className="flex items-center gap-2 mb-4 relative z-10 border-b border-theme-border pb-2 justify-between">
        <div className="flex items-center gap-2">
          <Database
            size={14}
            className="text-blue-700 dark:text-theme-link md:animate-pulse"
          />
          <h2 className="text-[10px] uppercase font-mono tracking-widest text-ink-muted">
            初期設定・ベース同期座標
          </h2>
        </div>
        <div className="flex items-center">
          <span
            className={`text-[10px] font-mono tracking-widest flex items-center gap-1 ${
              storageMode.tone === "synced"
                ? "text-emerald-700 dark:text-theme-good"
                : storageMode.tone === "local"
                  ? "text-amber-700 dark:text-theme-gold"
                  : "text-ink-muted"
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                storageMode.tone === "synced"
                  ? "bg-emerald-500 md:animate-pulse"
                  : storageMode.tone === "local"
                    ? "bg-amber-500"
                    : "bg-stone-400"
              }`}
            ></span>
            {storageMode.label}
          </span>
        </div>
      </div>

      {/* 使用中のプロフィールの切り替え（全頁共通の 1 つの部品）。
          作る・直す・消すは /profile と /account */}
      <div className="mb-6 relative z-10">
        <ProfilePicker />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 relative z-10 font-mono text-xs">
        {/* Factory Settings (Birth) */}
        <div className="space-y-4">
          <div className="flex items-center gap-1.5 mb-2 border-b border-theme-border pb-1">
            <CalendarClock size={12} className="text-ink-muted" />
            <span className="text-[10px] text-ink-muted tracking-wider">
              生まれたとき（生年月日・出生地）
            </span>
          </div>

          {/*
            生年月日の入力は頁の上（まずここを入れる）に移した。同じ欄が
            2 か所にあると、どちらが効いているのか分からなくなる。
            ここには**入っている値と、そこから出た結果だけ**を出す。
          */}
          <div className="flex flex-col gap-1">
            <span className="text-[10px] text-ink-muted uppercase">
              {PROFILE_FIELDS.birthDate.label}
            </span>
            <span className="text-sm text-ink font-bold">
              {birthDate || "未設定"}
            </span>
            <span className="text-xs text-ink-muted mt-0.5 text-justify">
              {
                "変えるときは頁の上の「まずここを入れる」から。本命星と天中殺はここから決まります。"
              }
            </span>
          </div>

          {/* Derived Identity Summary Box */}
          <div className="bg-blue-50 border border-blue-200 p-2.5 rounded-xl mt-2 dark:bg-theme-accent-soft dark:border-theme-border">
            <div className="flex items-center gap-1.5 mb-1.5">
              <Fingerprint
                size={12}
                className="text-blue-700 dark:text-theme-link"
              />
              <span className="text-[10px] text-blue-700 font-bold uppercase tracking-widest dark:text-theme-link">
                あなたの星（生年月日から自動算出）
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 mt-1">
              <div>
                <span className="text-[10px] text-ink-muted block mb-0.5">
                  本命星（物理・天体基準）
                </span>
                <span className="text-sm text-emerald-700 font-bold dark:text-theme-good">
                  {derivedHonmeiStar?.physical || "---"}
                </span>
              </div>
              <div>
                <span className="text-[10px] text-ink-muted block mb-0.5">
                  本命星（古典・暦基準）
                </span>
                <span className="text-sm text-ink-muted font-bold">
                  {derivedHonmeiStar?.classical || "---"}
                </span>
              </div>
              <div className="col-span-2 border-t border-blue-200 pt-1 mt-1 dark:border-theme-border">
                <span className="text-[10px] text-ink-muted block mb-0.5">
                  天中殺
                </span>
                <span className="text-xs text-red-700 font-bold tracking-widest dark:text-theme-bad">
                  {derivedPersonalVoid?.join("・") || "---"}
                </span>
              </div>
            </div>
          </div>

          {/* ここから下は詳細設定。既定では畳む */}
          {showAdvanced && (
            <div className="flex flex-col gap-1 mt-2">
              <label
                htmlFor="profile-void"
                className="text-[10px] text-ink-muted uppercase"
              >
                天中殺の上書き
              </label>
              <select
                id="profile-void"
                value={voidZodiacOverride || ""}
                onChange={(e) => setVoidZodiacOverride?.(e.target.value)}
                className="bg-theme-surface border border-theme-border text-ink-muted px-2 py-1.5 rounded-xl outline-none focus:border-rose-400 transition-colors w-full uppercase"
              >
                <option value="">生年月日から自動計算</option>
                <option value="戌亥">戌亥</option>
                <option value="申酉">申酉</option>
                <option value="午未">午未</option>
                <option value="辰巳">辰巳</option>
                <option value="寅卯">寅卯</option>
                <option value="子丑">子丑</option>
              </select>
              <span className="text-xs text-ink-muted mt-0.5 text-justify">
                流派や自覚が自動算出と違うときだけ使います。通常は自動計算のままで構いません。
              </span>
            </div>
          )}

          {/* 出生地の入力も上へ移した（地名・郵便番号でも入れられる）。 */}
          <div className="flex flex-col gap-1 mt-2">
            <span className="text-[10px] text-ink-muted uppercase">出生地</span>
            <span className="text-xs text-ink font-bold">{birthPlaceName}</span>
            <span className="text-xs text-ink-muted mt-0.5 text-justify">
              {
                "任意。天体ライン（補助的な判定）に使います。未入力でも方位の吉凶は出ます。変えるときは頁の上から。"
              }
            </span>
          </div>

          {/*
            ここに「Gemini API キー（AI 相談用）」の欄があったが消した。
            入力しても送っていたのは「キーがあるか」の真偽値だけで、
            キー本体はどこにも保存されず、AI に相談する機能もサイトに無い
            （総点検 2026-09-12）。無い機能の入力欄を置かない。
          */}
        </div>

        {/* Current Anchor (Base) */}
        <div className="space-y-4">
          <div className="flex items-center gap-1.5 mb-2 border-b border-theme-border pb-1">
            <Crosshair size={12} className="text-ink-muted" />
            <span className="text-[10px] text-ink-muted tracking-wider">
              {PROFILE_FIELDS.base.label}
            </span>
          </div>

          {/* 現在地の入力も上へ移した（地名・郵便番号でも入れられる）。 */}
          <div className="flex flex-col gap-1 mt-2">
            <span className="text-[10px] text-ink-muted uppercase">現在地</span>
            <span className="text-xs text-ink font-bold">{basePlaceName}</span>
            <span className="text-xs text-ink-muted mt-0.5 text-justify">
              {PROFILE_FIELDS.base.help}
            </span>
          </div>

          <div className="mt-4 p-2 bg-blue-50 border border-blue-200 rounded-xl dark:bg-theme-accent-soft dark:border-theme-border">
            <div className="flex gap-2 items-start">
              <MapPin
                size={10}
                className="text-blue-700 mt-0.5 min-w-[10px] dark:text-theme-link"
              />
              <p className="text-xs text-ink-muted leading-relaxed text-justify">
                生年月日・現在地・生まれたところは、
                <strong className="text-ink">
                  頁の上の「まずここを入れる」
                </strong>
                {
                  "で変えます。地名や郵便番号でも入れられます。ここは算出結果と、普段は触らない設定だけを置いています。"
                }
              </p>
            </div>
          </div>

          {/*
            体調の基準値（HRV・GSR）の欄は外した（利用者の判断、2026-09-28
            「履歴・生体は頁から外す」）。値を比べる「履歴」タブを外したので
            入れても見る所が無く、GSR 標準偏差の欄は親から値が渡されて
            おらず常に空だった。受け口（props）は呼び出し側とずらさない
            ために残す（CLAUDE.md 3 節「未使用に見えても props を消さない」）。
          */}
          {/* Timing Optimizer Engine Configuration（詳細設定） */}
          {showAdvanced && (
            <div className="mt-4 pt-4 border-t border-theme-border">
              <div className="flex items-center gap-1.5 mb-2">
                <span className="text-[10px] text-purple-700 dark:text-purple-300 tracking-wider font-bold">
                  日取りの判定に使う要素
                </span>
              </div>

              <div className="flex flex-col gap-3 mt-3">
                {/* 心理学スコアラー */}
                <div className="flex items-center justify-between">
                  <div className="flex flex-col">
                    <span className="text-[10px] text-ink-muted font-bold">
                      行動心理（月初・月曜・誕生日）
                    </span>
                    <span className="text-xs text-ink-muted">
                      月初や月曜、誕生日などのモチベーションブーストを加味します
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={usePsychologyScorer ?? true}
                      onChange={(e) =>
                        setUsePsychologyScorer?.(e.target.checked)
                      }
                    />
                    <div className="w-7 h-4 bg-stone-100 dark:bg-theme-subtle peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-zinc-400 after:border-zinc-400 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-slate-900"></div>
                  </label>
                </div>

                {/* 気学スコアラー */}
                <div className="flex items-center justify-between">
                  <div className="flex flex-col">
                    <span className="text-[10px] text-ink-muted font-bold">
                      九星気学（五行と本命星）
                    </span>
                    <span className="text-xs text-ink-muted">
                      五行の相性（相生・相剋）と本命星から方位の吉凶を判定します
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={useKigakuScorer ?? true}
                      onChange={(e) => setUseKigakuScorer?.(e.target.checked)}
                    />
                    <div className="w-7 h-4 bg-stone-100 dark:bg-theme-subtle peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-zinc-400 after:border-zinc-400 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-slate-900"></div>
                  </label>
                </div>

                {/* 西洋占星術スコアラー */}
                <div className="flex items-center justify-between">
                  <div className="flex flex-col">
                    <span className="text-[10px] text-ink-muted font-bold">
                      西洋占星術（月星座・ボイドタイム）
                    </span>
                    <span className="text-xs text-ink-muted">
                      月星座やボイドタイムによる警告と適性を判定します
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      className="sr-only peer"
                      checked={useAstrologyScorer ?? true}
                      onChange={(e) =>
                        setUseAstrologyScorer?.(e.target.checked)
                      }
                    />
                    <div className="w-7 h-4 bg-stone-100 dark:bg-theme-subtle peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-zinc-400 after:border-zinc-400 after:border after:rounded-full after:h-3 after:w-3 after:transition-all peer-checked:bg-slate-900"></div>
                  </label>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 詳細設定の開閉。専門項目（天中殺の上書き・判定に使う要素・
            ）はここを開いたときだけ出す */}
        <div className="md:col-span-2">
          <button
            type="button"
            onClick={() => setShowAdvanced(!showAdvanced)}
            aria-expanded={showAdvanced}
            className="w-full px-4 py-2 rounded-xl text-xs font-bold border border-theme-border text-slate-600 dark:text-ink-muted hover:bg-theme-subtle transition-colors cursor-pointer text-left"
          >
            {showAdvanced
              ? "▲ 詳細設定を閉じる"
              : "▼ 詳細設定（天中殺の上書き・判定に使う要素）"}
          </button>
        </div>

        {/* ボタンの見た目はサイト共通の 2 種類だけにする。以前は括弧書きの
            ラベル（[ ... ]）に等幅・大文字・角丸 sm で、色も緑・紫・青が
            並んでいた。同じ頁の他の場所（丸いボタン、slate の主ボタン）と
            揃わず「浮いて見える」と指摘があった。
            主＝slate-900 の丸ボタン、副＝白地に slate の枠、の 2 段。 */}
        <div className="md:col-span-2 pt-4 flex justify-between gap-3 border-t border-theme-border mt-2 flex-wrap">
          <div className="flex gap-2 flex-wrap items-center">
            <button
              onClick={onGetGPS}
              className="px-4 py-2 rounded-full border border-theme-border bg-theme-surface text-xs font-bold text-ink transition-colors hover:bg-theme-subtle cursor-pointer"
            >
              デバイスの GPS を取得
            </button>
            <button
              onClick={onLoad}
              className="px-4 py-2 rounded-full border border-theme-border bg-theme-surface text-xs font-bold text-ink transition-colors hover:bg-theme-subtle cursor-pointer"
            >
              画面設定を再読込
            </button>
          </div>
          {/* 保存先を名前で示す。「永久保存」と書いてあったが実体は端末の
              localStorage だけで、別の端末で開くと空になる。何が起きるのか
              分からないまま押させない。 */}
          <div className="flex flex-col items-end gap-1">
            <button
              onClick={onSave}
              disabled={isSaving}
              className="px-6 py-3 rounded-full bg-accent text-on-accent hover:brightness-110 disabled:opacity-60 font-bold text-sm transition-transform shadow-md active:scale-95 disabled:cursor-wait cursor-pointer"
            >
              {isSaving
                ? "保存中..."
                : !presetCloudSynced
                  ? "この端末に保存"
                  : "設定を保存（クラウド同期）"}
            </button>
            <span className="text-[11px] text-ink-muted">
              {!presetCloudSynced
                ? "この端末に保存します。サーバー保存の選択は /profile で変更できます"
                : "他の端末でも同じ設定が使えます"}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
