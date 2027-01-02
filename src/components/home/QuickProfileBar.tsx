"use client";

/**
 * ホームの見出しのすぐ下に置く入力欄。生年月日・現在地・生まれたところの 3 つ。
 *
 * このサイトの答えは、この 3 つが決まった時点でほぼ決まる。利用者の指示で、
 * 頁を開いて最初に目に入るところへ出す。
 *
 * 2026-12 に上へ札が増えて、スマホでは約 6,700px 下（8 画面先）まで
 * 下がっていた（2027-01-03 に実測）。見出しの直後へ戻し、今日の要点を
 * 押し下げないよう、**最初に見せるのは生年月日とボタンだけ**にする。残りの
 * 2 つと説明・プロフィールの切り替えは、ボタン 1 つで同じ場所に開く。
 * 高さは未入力でも入力済みでも同じにする（後から値が入っても下が動かない）。
 *
 * 詳しい設定（天中殺の上書き・判定に使う要素・体調の基準値・API キー）は
 * ここには出さない。ここは「これだけ入れれば動く」を担い、残りは
 * プロフィールのタブに置いたままにする。
 *
 * **保存先は既存の 1 か所（lib/userSettings）。**別に持たない。
 * 保存したら `metaphysical-config-updated` を投げ、同じ頁の
 * ほかの部品が読み直す。この行事名は
 * MetaphysicalConfigBar が既に使っているものをそのまま使う。
 *
 * 本命星や天中殺の表示はここでは出さない。出すには ephemerisEngine を
 * 読むことになり、タブを分割して減らした初期の読み込みが戻ってしまう
 * （#327〜#334）。アカウントに保存した人の吉方位は、次に開いたときから
 * サーバーが「今日の吉方位」に出す（/home-origin/registered）。
 */

import React, { useEffect, useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { PROFILE_FIELDS } from "@/lib/profileFields";
import { normalizeBirthDateTimeLocal } from "@/utils/japanDate";
import { PlaceInput } from "@/components/relocation/PlaceInput";
import {
  loadSettings,
  readSettingsSync,
  saveSettings,
  settingString,
  type Settings,
} from "@/lib/userSettings";
import { writePlaceLabel } from "@/lib/placePoint";
import { loadProfilePresets } from "@/lib/profilePresetSync";
import {
  DEFAULT_PROFILE_NAME,
  findActiveProfile,
  upsertActiveProfile,
} from "@/lib/activeProfile";
import { ProfilePicker } from "@/components/profile/ProfilePicker";

function toNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function QuickProfileBar() {
  const [birthDate, setBirthDate] = useState("");
  const [baseLat, setBaseLat] = useState<number | null>(null);
  const [baseLon, setBaseLon] = useState<number | null>(null);
  const [birthLat, setBirthLat] = useState<number | null>(null);
  const [birthLon, setBirthLon] = useState<number | null>(null);
  /*
    地名（地名で選べたときだけ入る）。**座標と一緒に持たないと置き去りに
    なる。**保存済みの値で始め、欄を触ったときだけ入れ替える。undefined の
    まま保存すると欄ごと消えるので、触っていない人の地名を消さないために
    ここを初期値から埋めておく（`lib/placePoint` の冒頭に経緯）。
  */
  const [baseLabel, setBaseLabel] = useState<string | undefined>(undefined);
  const [birthLabel, setBirthLabel] = useState<string | undefined>(undefined);
  const [isSaving, setIsSaving] = useState(false);
  /** 住まい・生まれたところ・説明を開いているか。 */
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const helpId = useId();
  const [saved, setSaved] = useState<"none" | "local" | "cloud">("none");

  /*
    保存済みプロフィール。家族ぶんや、引越し前後の設定を切り替えるために
    使う。**保存先は既存の 1 か所（lib/profilePresetSync）。**プロフィールの
    タブが使っているものと同じで、別に持たない。
  */
  /* 控えの呼び出し・名前を付けて保存は ProfilePicker と /profile・/account に
     一本化した（lib/activeProfile）。ここは入力欄だけを持つ。 */

  /*
    ## アカウントの値も読む（2026-09-28 の指摘）

    「プロフィール選んでるのに生年月日が入っていないとでる」。以前は
    端末の値（readLocalSettings）だけを読み、「クラウドとの突き合わせは
    下のダッシュボードがやる」と書いていたが、ダッシュボードは
    /relocation/dashboard へ移っていて、ホームでは誰も突き合わせて
    いなかった。生年月日をアカウントに登録してあっても、その端末に
    写しが無ければ欄は空で、赤い「まだ入っていません」が出ていた。
    同じ枠の ProfilePicker は loadSettings で読むので「Kyoto を使用中」と
    出しながら、という食い違い（/calendar の #1548 と同じ形）。

    先に端末（readSettingsSync。旧い写しの引き上げを含む）で埋め、
    後からアカウントの値を重ねる。**欄を触った後は重ねない**（打っている
    途中の値を、遅れて届いた値で上書きしない）。ProfilePicker で
    切り替えたとき（metaphysical-config-updated）も読み直す。
  */
  const touched = React.useRef(false);
  useEffect(() => {
    let alive = true;
    const apply = (s: Settings) => {
      const birth = settingString(s, "birth_date");
      if (birth) setBirthDate(birth);
      if (toNumber(s.base_lat) !== null) setBaseLat(toNumber(s.base_lat));
      if (toNumber(s.base_lon) !== null) setBaseLon(toNumber(s.base_lon));
      if (toNumber(s.birth_lat) !== null) setBirthLat(toNumber(s.birth_lat));
      if (toNumber(s.birth_lon) !== null) setBirthLon(toNumber(s.birth_lon));
      const baseName = settingString(s, "base_label");
      if (baseName !== undefined) setBaseLabel(baseName);
      const birthName = settingString(s, "birth_label");
      if (birthName !== undefined) setBirthLabel(birthName);
    };
    const load = () => {
      if (touched.current) return;
      apply(readSettingsSync());
      void loadSettings()
        .then(({ settings }) => {
          if (alive && !touched.current) apply(settings);
        })
        .catch(() => {});
    };
    load();
    window.addEventListener("metaphysical-config-updated", load);
    return () => {
      alive = false;
      window.removeEventListener("metaphysical-config-updated", load);
    };
  }, []);

  /** いま画面に入っている 3 つを設定として書く。 */
  const persist = async () => {
    const patch: Settings = {};
    if (birthDate) patch.birth_date = birthDate;
    if (baseLat !== null) patch.base_lat = baseLat;
    if (baseLon !== null) patch.base_lon = baseLon;
    if (birthLat !== null) patch.birth_lat = birthLat;
    if (birthLon !== null) patch.birth_lon = birthLon;

    /* 地名は端末だけ。座標を書くときに必ず一緒に入れ替える（名前が
       無ければ欄ごと消える）。 */
    if (baseLat !== null && baseLon !== null)
      writePlaceLabel("base", baseLabel);
    if (birthLat !== null && birthLon !== null)
      writePlaceLabel("birth_place", birthLabel);

    const result = await saveSettings(patch);
    setSaved(result.synced ? "cloud" : "local");
    /* 使用中のプロフィールにも同じ値を入れる（/profile と同じ経路）。
       ここで直した値が一覧の「使用中」と食い違わないように */
    if (birthDate && baseLat !== null && baseLon !== null) {
      const { presets } = await loadProfilePresets(fetch, localStorage);
      const active = findActiveProfile(presets, patch);
      const hasBirthPlace = birthLat !== null && birthLon !== null;
      await upsertActiveProfile(
        {
          id: active?.id,
          name: active?.name ?? DEFAULT_PROFILE_NAME,
          values: {
            birthDate,
            ...(hasBirthPlace ? { birthLat, birthLon } : {}),
            ...(hasBirthPlace && birthLabel ? { birthLabel } : {}),
            baseLat,
            baseLon,
            ...(baseLabel ? { baseLabel } : {}),
          },
        },
        fetch,
        localStorage,
      );
    }
    // 同じ頁のほかの部品に読み直させる。
    window.dispatchEvent(new CustomEvent("metaphysical-config-updated"));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await persist();
    } finally {
      setIsSaving(false);
    }
  };

  const needsBirthDate = !birthDate;

  return (
    <section
      aria-labelledby="quick-profile-heading"
      data-quick-profile
      data-shirube-wander-away="mobile"
      className="w-full max-w-[1700px] rounded-3xl border border-theme-border bg-theme-surface px-3 py-2.5 shadow-sm sm:px-4 md:px-5"
    >
      {/* スマホは「見出しと欄の名前／欄とボタン／開くボタン」の 3 行、PC は 1 行。 */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <div className="flex w-full flex-wrap items-baseline gap-x-3 md:w-auto">
          <h2
            id="quick-profile-heading"
            className="text-lg font-bold text-ink font-serif"
          >
            まずここを入れる
          </h2>
          <label
            htmlFor="quick-birth-date"
            className="text-sm font-bold text-ink"
          >
            {PROFILE_FIELDS.birthDate.label}
          </label>
        </div>
        <div className="flex w-full min-w-0 items-center gap-2 md:w-auto">
          <div className="min-w-0 flex-1 md:w-60 md:flex-none">
            {/*
              保存されている値は**日付だけのことがある。**
              /profile の欄は
              `type="date"` なので "1990-01-02" が入る。`datetime-local` に
              その文字列を渡すと、ブラウザは形の合わない値を**空欄として
              描く**ので、登録済みなのに未入力に見えていた（逆向きの
              食い違いが /profile 側にもあった）。

              欄に出すときだけ正午を補う（`normalizeBirthDateTimeLocal`。
              物件検索の同行者欄と同じ扱い）。**持っている値は書き換えない**
              ので、触らずに保存しても日付だけのまま残る。ここで勝手に
              正午へ寄せると時柱が変わる（判定が動く）。
            */}
            <input
              id="quick-birth-date"
              type="datetime-local"
              value={normalizeBirthDateTimeLocal(birthDate)}
              onChange={(e) => {
                touched.current = true;
                setBirthDate(e.target.value);
              }}
              aria-describedby={helpId}
              className="min-h-11 w-full min-w-0 bg-theme-surface border border-theme-border rounded-xl px-2.5 py-2 text-sm text-ink dark:text-ink outline-none focus:border-accent transition-colors"
            />
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="min-h-11 shrink-0 rounded-full bg-accent px-4 text-sm font-bold text-on-accent shadow-sm transition-all hover:brightness-110 active:scale-95 disabled:opacity-40"
          >
            {isSaving ? "保存中..." : "この設定で見る"}
          </button>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
          className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-accent hover:underline"
        >
          住まい・生まれたところも入れる
          <ChevronDown
            aria-hidden="true"
            className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
        <p
          role="status"
          className={saved === "none" ? "sr-only" : "text-sm text-theme-link"}
        >
          {saved === "none"
            ? ""
            : saved === "cloud"
              ? "保存しました（他の端末でも使えます）"
              : "この端末に保存しました"}
        </p>
      </div>

      <div
        id={panelId}
        hidden={!open}
        className="mt-2 space-y-4 border-t border-theme-border pt-3"
      >
        <div className="space-y-1 text-sm leading-relaxed text-ink-muted">
          <p>
            方位も日取りも、生年月日・いま住んでいるところ・生まれたところの 3
            つから決まります。入れておくと、街探し・地図・カレンダーが同じ設定で動きます。アカウントに保存した場合は、次に開いたときから下の「今日の吉方位」にもあなたの吉方位が出ます。
            {/* 落ち着いて入れたい人の行き先。/profile は同じ値を書くので、
                どちらから入れても結果は同じ（利用者の依頼、2026-09-04） */}
            <Link
              href="/profile"
              prefetch={false}
              className="ml-1 font-semibold text-accent underline"
            >
              引越し先の候補も含めてまとめて登録する
            </Link>
          </p>
          <p id={helpId}>{PROFILE_FIELDS.birthDate.help}</p>
          {needsBirthDate && (
            <p className="text-accent">
              生年月日がまだ入っていません。入れるまで、下の「今日の吉方位」には全員に共通の見方だけが出ます。
            </p>
          )}
        </div>

        {/* 使用中のプロフィールの切り替え。作る・直す・消すは /profile と
            /account（利用者の指摘、2026-09-12。独自の保存 UI をやめた） */}
        <ProfilePicker
          className="border-b border-theme-border pb-3"
          onApplied={(p) => {
            setBirthDate(p.birthDate);
            setBaseLat(p.baseLat);
            setBaseLon(p.baseLon);
            setBirthLat(p.birthLat ?? null);
            setBirthLon(p.birthLon ?? null);
          }}
        />

        {/* 生年月日は上の行にあるので、ここは 2 つ横並び。 */}
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
          <PlaceInput
            variant="form"
            label={PROFILE_FIELDS.base.label}
            lat={baseLat}
            lon={baseLon}
            onChange={(lat, lon, name) => {
              touched.current = true;
              setBaseLat(lat);
              setBaseLon(lon);
              /* 名前が無ければ undefined。前の地名を持ち越さない */
              setBaseLabel(name);
            }}
            help={PROFILE_FIELDS.base.help}
            /* 地名で言えない家（番地が分からない・棟が違う）は地図で指す。
               /profile と同じ共有の地図（利用者の依頼、2026-09-23） */
            allowMapPick
            onUseCurrentLocation={() => {
              if (!navigator.geolocation) return;
              navigator.geolocation.getCurrentPosition((pos) => {
                touched.current = true;
                setBaseLat(pos.coords.latitude);
                setBaseLon(pos.coords.longitude);
                /* 現在地には名前が無い */
                setBaseLabel(undefined);
              });
            }}
          />

          <PlaceInput
            variant="form"
            label={PROFILE_FIELDS.birthPlace.label}
            lat={birthLat}
            lon={birthLon}
            onChange={(lat, lon, name) => {
              touched.current = true;
              setBirthLat(lat);
              setBirthLon(lon);
              setBirthLabel(name);
            }}
            optional
            help={PROFILE_FIELDS.birthPlace.help}
            allowMapPick
          />
        </div>
        <p className="text-sm text-ink-muted">
          出生地が未入力のあいだは、天体ライン（太陽・金星・木星）の加点を付けずに判定します。入れたら、上の「この設定で見る」で保存してください。
        </p>
      </div>
    </section>
  );
}
