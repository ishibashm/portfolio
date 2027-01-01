"use client";

import { useEffect, useState } from "react";
import {
  loadSettings,
  readSettingsSync,
  settingString,
} from "@/lib/userSettings";
import type { buildCurrentDirections } from "@/lib/todayDirections";
import { todayInJapan } from "@/utils/japanDate";

type Result = Pick<
  ReturnType<typeof buildCurrentDirections>,
  "date" | "branch" | "start" | "end" | "starName" | "lucky" | "unlucky"
>;
const TOKYO_LONGITUDE = 139.6917;
const time = (value: string) =>
  new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(value));

/** サーバーが出した刻が、いまも続いているか（日付が変わると日盤が変わる）。 */
function isCurrent(result: Result, now: Date): boolean {
  return (
    result.date === todayInJapan(now) &&
    Date.parse(result.start) <= now.getTime() &&
    now.getTime() < Date.parse(result.end)
  );
}

/**
 * @param initial サーバーで計算した「東京基準・一般向け」の今の刻。
 *
 * 以前は開いた全員に、この 1 枚のためだけに暦エンジン（lunar-javascript と
 * astronomy-engine で gzip 約 120 KB）を読ませていた。東京基準・生年月日なしの
 * 答えはサーバーで出せるので、それが有効な間はエンジンを読まない。生年月日の
 * 登録がある・現在地に切り替えた・刻か日付が変わったときだけ読む。
 */
export function CurrentDirections({ initial }: { initial?: Result } = {}) {
  const [result, setResult] = useState<Result | null>(initial ?? null);
  // 登録の有無を確かめるまでは「登録なし」と言い切らない。
  const [checked, setChecked] = useState(false);
  const [lon, setLon] = useState(TOKYO_LONGITUDE);
  const [note, setNote] = useState("東京基準・日本時間（JST）");
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    let active = true;
    let birth = settingString(readSettingsSync(), "birth_date");
    const update = async () => {
      if (
        initial &&
        !birth &&
        lon === TOKYO_LONGITUDE &&
        isCurrent(initial, new Date())
      ) {
        setResult(initial);
        return;
      }
      const { buildCurrentDirections } = await import("@/lib/todayDirections");
      if (active) setResult(buildCurrentDirections(new Date(), birth, lon));
    };
    void update();
    void loadSettings().then(({ settings }) => {
      birth = settingString(settings, "birth_date");
      if (active) setChecked(true);
      return update();
    });
    const timer = window.setInterval(() => void update(), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [initial, lon]);
  const locate = () => {
    const fallback = () => {
      setLon(TOKYO_LONGITUDE);
      setNote(
        "現在地を取得できないため、東京基準・日本時間（JST）で表示しています。",
      );
      setLocating(false);
    };
    if (!navigator.geolocation) return fallback();
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (
          !Number.isFinite(coords.longitude) ||
          coords.longitude < 122 ||
          coords.longitude > 154 ||
          coords.latitude < 20 ||
          coords.latitude > 46
        )
          return fallback();
        setLon(coords.longitude);
        setNote("現在地基準・日本時間（JST）");
        setLocating(false);
      },
      fallback,
      { timeout: 10_000, maximumAge: 60_000 },
    );
  };
  return (
    <section
      aria-labelledby="current-directions-heading"
      className="wg-card space-y-2 p-4"
    >
      <h2 id="current-directions-heading" className="text-xl font-bold">
        今の時間の吉方位
      </h2>
      <div aria-live="polite">
        {result ? (
          <>
            <p className="text-sm">
              {result.date} {result.branch}の刻 {time(result.start)}〜
              {time(result.end)}（JST）
            </p>
            <p className="text-sm">
              {result.starName
                ? `保存済みプロフィール：${result.starName}`
                : checked
                  ? "一般向け（生年月日の登録なし）"
                  : "一般向け"}
            </p>
            {result.starName ? (
              <p className="text-lg font-bold text-theme-good">
                吉方位：{result.lucky.join("・") || "なし"}
              </p>
            ) : (
              <p className="text-sm">
                吉方位は本命星ごとに違います。時間別の表で、ご自身の本命星の列を見てください。
              </p>
            )}
            <p className="text-sm">
              避けたい方位：{result.unlucky.join("・") || "なし"}
            </p>
            {!result.starName && (
              <p className="text-xs">全員共通の凶方位を表示しています。</p>
            )}
          </>
        ) : (
          <p>現在の時間帯を確認しています…</p>
        )}
      </div>
      <button
        type="button"
        onClick={locate}
        disabled={locating}
        className="min-h-11 rounded-lg bg-accent px-4 py-2 text-on-accent disabled:opacity-60"
      >
        現在地で調べる
      </button>
      <p className="text-xs text-ink-muted" role="status">
        {locating ? "現在地を取得しています…" : note}
      </p>
      <p className="text-xs text-ink-muted">
        時盤の吉でも日盤の凶を優先します。真太陽時による簡易算出です。
      </p>
    </section>
  );
}
