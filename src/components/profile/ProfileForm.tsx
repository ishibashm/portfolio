"use client";
import { todayInJapan } from "@/utils/japanDate";

import React from "react";
import Link from "next/link";
import { CheckCircle2, Loader2 } from "lucide-react";
import { PlaceInput } from "@/components/relocation/PlaceInput";
import {
  loadSettings,
  saveSettings,
  settingNumber,
  settingString,
  type SaveResult,
} from "@/lib/userSettings";
import { readDestination, writeDestination } from "@/lib/destinationSetting";
import {
  DEFAULT_PROFILE_NAME,
  activeProfileSettings,
  findActiveProfile,
  upsertActiveProfile,
} from "@/lib/activeProfile";
import { PLACE_LABEL_KEYS, profileCompletion } from "@/lib/profileCompletion";
import {
  applyPresetEdits,
  loadProfilePresets,
  saveProfilePresets,
  type ProfilePreset,
} from "@/lib/profilePresetSync";
import { ProfileProgress } from "@/components/profile/ProfileProgress";
import { coreRouteLabel } from "@/lib/siteStructure";

/**
 * 生年月日・出生地・出発地・目的地をまとめて入れる頁の中身。
 *
 * ## なぜ作ったか（利用者の指摘、2026-09-04）
 *
 * 「出生地や目的地を簡単に設定できるようにしたい。よくある個人情報登録
 * ページ、申し込みとかで入力する入力フォームみたいにしたい」。
 *
 * これまでの入口はホームの `PersonalProfileConfig`（等幅フォントの
 * 計器盤ふう）だけで、**申し込みフォームの見た目ではなかった**。
 * 項目も画面の中に散っていて、どこまで入れれば道具が動くのか分から
 * ない。ここは順に埋めるだけの 1 枚にする。
 *
 * 既存の入口は**消していない**。同じ値を書くので、どちらから入れても
 * 同じ結果になる。
 *
 * ## 保存先
 *
 * - 生年月日・出生地・出発地 … `userSettings`。ログイン中はクラウドにも
 *   同期する（既存の `SYNCED_FIELDS`。**項目は増やしていない**）
 * - 目的地 … `destinationSetting`。**端末にだけ置く**（同期しない）
 *
 * ## 入力欄は作り直さない
 *
 * 場所の入力は `PlaceInput` が地名・郵便番号・緯度経度の 3 通りを
 * すでに持っている。ここで似たものを新しく書かない。
 */

/** 生年月日として受け付ける範囲。外れると本命星が引けない。 */
const MIN_BIRTH = "1900-01-01";

type Status = "idle" | "loading" | "saving" | "saved" | "error";

/**
 * 保存したあとの文言。**「保存できなかった理由」ごとに変える。**
 *
 * 以前はここが 2 択で、クラウドへ届かなかったときは理由を問わず
 * 「この端末に保存しました。ログインすると、ほかの端末でも同じ設定が
 * 使えます。」と出していた。**ログインしている人にログインを勧める**
 * ことになるうえ、2026-09-12 の「保存できない」という報告で、画面からも
 * ログからも原因を絞れなかった（サーバに 5xx は 1 件も無かった）。
 *
 * 端末に保存できたことは変わらないので、そこは必ず先に言う。
 */
export function saveMessage(result: SaveResult): string {
  if (result.settings.personal_cloud_opt_in === false)
    return "この端末（ブラウザ）に保存しました。サーバーの既存値は残ります。";
  if (result.synced) {
    return "保存しました。ログイン中なので、ほかの端末でも同じ設定になります。";
  }
  const local = "この端末には保存しました。";
  switch (result.reason) {
    case "unauthenticated":
      return `${local}ログインの状態が切れているため、クラウドには保存できていません。ログインし直すと、ほかの端末でも同じ設定が使えます。`;
    case "rejected":
      return `${local}クラウドへの保存は断られました（コード ${result.status ?? "不明"}）。時間をおいても直らないときは、このコードを添えてお知らせください。`;
    case "offline":
      return `${local}通信が届かず、クラウドには保存できていません。電波の状態を確かめて、もう一度お試しください。`;
    case "nothing-to-sync":
      return `${local}クラウドへ送る項目がありませんでした（この画面で保存できるのは生年月日・出生地・出発地です）。`;
    default:
      return `${local}ログインすると、ほかの端末でも同じ設定が使えます。`;
  }
}

export function ProfileForm() {
  const [status, setStatus] = React.useState<Status>("loading");
  const [message, setMessage] = React.useState<string>("");
  const [personalCloudOptIn, setPersonalCloudOptIn] = React.useState(false);
  const [synced, setSynced] = React.useState(false);
  /**
   * 知らせを出した時刻（端末の時計）。
   *
   * **2 回目の保存が「効いたのか分からない」ことへの答え**（利用者の
   * 指摘、2026-09-22）。文言は 2 回目も同じで、帯は `setMessage("")` で
   * 一度消えて出直すだけなので、**同じ場所に同じ文が戻る。**変化として
   * 読めるものを添える。
   */
  const [savedAt, setSavedAt] = React.useState<string>("");
  /** 知らせを出したら、そこまで送る。長い入力欄の下にあると画面外になる。 */
  const noticeRef = React.useRef<HTMLParagraphElement | null>(null);

  const [birthDate, setBirthDate] = React.useState("");
  const [birthLat, setBirthLat] = React.useState<number | null>(null);
  const [birthLon, setBirthLon] = React.useState<number | null>(null);
  const [baseLat, setBaseLat] = React.useState<number | null>(null);
  const [baseLon, setBaseLon] = React.useState<number | null>(null);
  /*
    出生地・現在地の**表示用の地名**。座標だけだと、次に開いたときに
    自分が何を入れたのか読めない（目的地と同じ理由）。

    **端末にだけ置く。**`SYNCED_FIELDS` に入れていないので saveSettings
    の同期には乗らない。クラウドへ送る個人情報は増やさない。
  */
  const [birthLabel, setBirthLabel] = React.useState("");
  const [baseLabel, setBaseLabel] = React.useState("");
  const [destLat, setDestLat] = React.useState<number | null>(null);
  const [destLon, setDestLon] = React.useState<number | null>(null);
  /*
    目的地の地名。**表示用だけ**（判定は座標で決まる）。
    destinationSetting は最初から地名の置き場を持っていたのに、
    ここが渡していなかったので誰も書いていなかった。座標だけだと、
    /account や次に開いたときに自分が何を入れたのか読めない。
  */
  const [destLabel, setDestLabel] = React.useState("");
  /* ログイン直後にここへ回された人。/login が ?welcome=1 を付ける */
  const [welcome, setWelcome] = React.useState(false);
  /*
    保存済みプロフィールの中身を直しているとき（?preset=<id>）。
    null なら自分の設定を直している。**入力欄は同じものを使う。**
    同じ 3 項目なので、控え用にもう 1 組の欄を作ると必ず食い違う。
  */
  const [editingPreset, setEditingPreset] =
    React.useState<ProfilePreset | null>(null);
  /* ?preset= で来たのに、その控えが見つからなかった */
  const [presetMissing, setPresetMissing] = React.useState(false);
  /*
    プロフィールの名前と、一覧の中での id。**保存すると一覧に入り、
    使用中になる**（lib/activeProfile）。以前は /profile で登録しても
    一覧には出ず、名前も付けられなかった（利用者の指摘、2026-09-12）。
    activeId が null なら、まだ一覧に無い（保存で新しく作る）。
  */
  const [profileName, setProfileName] = React.useState(DEFAULT_PROFILE_NAME);
  const [activeId, setActiveId] = React.useState<string | null>(null);
  /* ?new=1。空の欄から新しいプロフィールを作る（家族ぶんなど） */
  const [isNew, setIsNew] = React.useState(false);

  /* 開いたときに 1 度だけ読む。ログイン中はクラウドの値も取り込む */
  React.useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const { settings, synced: didSync } = await loadSettings();
        if (!alive) return;
        setPersonalCloudOptIn(settings.personal_cloud_opt_in === true);

        /* 待ってから読む。効果の本体で setState すると
           set-state-in-effect に当たる（CLAUDE.md 4 節） */
        const params = new URLSearchParams(window.location.search);
        const presetId = params.get("preset");
        const { presets } = await loadProfilePresets(
          fetch,
          window.localStorage,
        );
        if (!alive) return;

        if (params.get("new") === "1") {
          /* 新しいプロフィール。欄は空、名前も空（保存で付ける） */
          setIsNew(true);
          setProfileName("");
        } else if (presetId) {
          /* 控えを直しに来た。欄には控えの値を入れる（自分の設定では
             ない）。保存も控えへ戻す */
          const target = presets.find((p) => p.id === presetId);
          if (target) {
            setEditingPreset(target);
            setBirthDate(target.birthDate);
            /* 出生地は任意の項目。控えに入っていなければ「未入力」の
               まま欄へ入れる（下の設定から読む枝と同じ形）。埋めると、
               次の保存でその座標がサイト全体の出生地になる。 */
            setBirthLat(target.birthLat ?? null);
            setBirthLon(target.birthLon ?? null);
            setBaseLat(target.baseLat);
            setBaseLon(target.baseLon);
            setBaseLabel(target.baseLabel ?? "");
            setBirthLabel(target.birthLabel ?? "");
          } else {
            setPresetMissing(true);
          }
        } else {
          const registered = activeProfileSettings(presets, settings);
          setBirthDate(settingString(registered, "birth_date") ?? "");
          setBirthLat(settingNumber(registered, "birth_lat") ?? null);
          setBirthLon(settingNumber(registered, "birth_lon") ?? null);
          setBaseLat(settingNumber(registered, "base_lat") ?? null);
          setBaseLon(settingNumber(registered, "base_lon") ?? null);
          setBirthLabel(settingString(registered, "birth_label") ?? "");
          setBaseLabel(settingString(registered, "base_label") ?? "");
          const active = findActiveProfile(presets, settings);
          if (active) {
            setProfileName(active.name);
            setActiveId(active.id);
          }
        }

        const dest = readDestination();
        setDestLat(dest.lat);
        setDestLon(dest.lon);
        setDestLabel(dest.label);
        setSynced(didSync);
        setWelcome(params.get("welcome") === "1");
        setStatus("idle");
      } catch {
        if (alive) setStatus("idle");
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  // 生年月日の上限。UTC で切ると日本の 0〜9 時は前日になり、今日生まれを
  // 入れられない
  const today = todayInJapan();

  /**
   * 知らせを出す。**文言が同じでも、押すたびに出し直す。**
   *
   * 時刻を添えるのは、2 回目以降に「いま保存された」と分かるようにする
   * ため。端末の時計でよい（"use client" の部品なので、日本時間へ倒す
   * 必要は無い。`__tests__/serverPagesDateTimeZone.test.ts` の註）。
   */
  function notify(next: Status, text: string) {
    setStatus(next);
    setMessage(text);
    setSavedAt(next === "saved" ? new Date().toLocaleTimeString("ja-JP") : "");
    /* 出した先が画面の外だと、押しても何も起きていないように見える。
       jsdom には scrollIntoView が無いので、あるときだけ呼ぶ。 */
    requestAnimationFrame(() => {
      noticeRef.current?.scrollIntoView?.({
        block: "center",
        behavior: "smooth",
      });
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("saving");
    setMessage("");

    /*
      控えを直しているときは、**自分の設定を書き換えない。**別人の
      生年月日で開いていることがあるので、保存したとたんに自分の
      判定が入れ替わるのは事故になる。目的地も控えの持ち物ではない。
    */
    if (editingPreset) {
      try {
        await saveSettings({ personal_cloud_opt_in: personalCloudOptIn });
        const result = await saveProfilePresets(
          [
            applyPresetEdits(editingPreset, {
              birthDate,
              birthLat,
              birthLon,
              baseLat,
              baseLon,
            }),
          ],
          fetch,
          window.localStorage,
        );
        setSynced(result.cloudSynced);
        notify(
          "saved",
          result.cloudSynced
            ? `「${editingPreset.name}」を保存しました。ほかの端末でも同じ内容になります。`
            : `「${editingPreset.name}」をこの端末に保存しました。ログインすると、ほかの端末でも同じ内容が使えます。`,
        );
      } catch {
        notify(
          "error",
          "保存できませんでした。通信の状態を確かめて、もう一度お試しください。",
        );
      }
      return;
    }

    /* 目的地は端末だけ。先に書いておく（保存が失敗しても残る） */
    writeDestination({
      lat: destLat ?? undefined,
      lon: destLon ?? undefined,
      label: destLabel,
    });

    try {
      const result = await saveSettings({
        personal_cloud_opt_in: personalCloudOptIn,
        birth_date: birthDate || undefined,
        birth_lat: birthLat ?? undefined,
        birth_lon: birthLon ?? undefined,
        base_lat: baseLat ?? undefined,
        base_lon: baseLon ?? undefined,
        /* 地名は端末だけ。saveSettings は同期する項目だけを送るので、
           ここに載せてもクラウドへは出ていかない */
        [PLACE_LABEL_KEYS.birth_place]: birthLabel || undefined,
        [PLACE_LABEL_KEYS.base]: baseLabel || undefined,
      });
      /* 一覧にも入れて使用中にする。設定は上で書いたので、ここでは
         書かない（二重に POST しない）。出発地が無いときは一覧に
         入れられない（控えの型が出発地を必須にしている）ので、設定
         だけを書いて終える */
      let name = profileName.trim() || DEFAULT_PROFILE_NAME;
      if (baseLat !== null && baseLon !== null && birthDate) {
        const hasBirthPlace = birthLat !== null && birthLon !== null;
        const upserted = await upsertActiveProfile(
          {
            id: activeId ?? undefined,
            name,
            values: {
              birthDate,
              ...(hasBirthPlace ? { birthLat, birthLon } : {}),
              baseLat,
              baseLon,
              ...(baseLabel ? { baseLabel } : {}),
              ...(hasBirthPlace && birthLabel ? { birthLabel } : {}),
            },
          },
          fetch,
          window.localStorage,
        );
        name = upserted.profile.name;
        setActiveId(upserted.profile.id);
        setProfileName(name);
        setIsNew(false);
      }
      setSynced(result.synced);
      notify(
        "saved",
        `プロフィール「${name}」を保存し、使用中にしました。${saveMessage(result)}`,
      );
    } catch {
      notify(
        "error",
        "保存できませんでした。通信の状態を確かめて、もう一度お試しください。",
      );
    }
  }

  /* 進み具合は入力中の値から出す。保存を待たない（埋めた手応えが
     その場で返らないと、確かめるために保存を押すことになる）。
     線引きは lib/profileCompletion 1 か所。ここで書き直さない */
  const completion = profileCompletion({
    birth_date: birthDate || undefined,
    birth_lat: birthLat ?? undefined,
    birth_lon: birthLon ?? undefined,
    base_lat: baseLat ?? undefined,
    base_lon: baseLon ?? undefined,
    base_label: baseLabel || undefined,
    birth_label: birthLabel || undefined,
  });
  const canUseTools = completion.ready;

  if (status === "loading") {
    return (
      <p className="flex items-center gap-2 text-xs text-ink-muted">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        保存されている内容を読んでいます。
      </p>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-8">
      {/* ログイン直後の人にだけ、ここへ回した理由を出す。何も言わずに
          入力欄を見せると「なぜ飛ばされたのか」が分からない */}
      {/* 控えを直しに来た人へ。**どれを直しているかを必ず出す。**
          欄は自分の設定と同じ見た目なので、書いてないと自分の設定を
          直しているつもりになる */}
      {editingPreset && (
        <div className="rounded-2xl border border-theme-border bg-theme-gold-soft p-5 text-xs leading-relaxed text-theme-gold">
          <p>
            <b className="text-sm">
              プロフィール「{editingPreset.name}」を直しています。
            </b>
          </p>
          <p className="mt-1">
            {
              "ここでの保存はこの控えだけに入ります。いま使っているご自身の設定は変わりません。名前の変更と削除は "
            }
            <Link href="/account" className="font-semibold underline">
              アカウントと登録内容
            </Link>
            {" から行えます。"}
          </p>
        </div>
      )}

      {presetMissing && (
        <div className="rounded-2xl border border-theme-border bg-theme-gold-soft p-5 text-xs leading-relaxed text-theme-gold">
          <p>
            <b className="text-sm">そのプロフィールが見つかりません。</b>
          </p>
          <p className="mt-1">
            {"消されたか、別のアカウントのものかもしれません。"}
            <Link href="/account" className="font-semibold underline">
              アカウントと登録内容
            </Link>
            {
              " で一覧を確かめてください。この画面はご自身の設定として開いています。"
            }
          </p>
        </div>
      )}

      {welcome && (
        <p className="rounded-2xl border border-theme-border bg-theme-accent-soft p-5 text-xs leading-relaxed text-ink">
          <b className="text-sm">ログインできました。</b>
          <br />
          {
            "あとは生年月日といま住んでいる場所を入れると、方位の判定が動きます。サーバーにも保存する場合は、下のチェックを選んでください。"
          }
        </p>
      )}

      <ProfileProgress completion={completion} />

      {/* 0. プロフィールの名前 ---------------------------------------
          保存すると、この名前で一覧（/account）に入り、使用中になる。
          控えを直しているときは名前は /account で直す（ここでは出さない） */}
      {!editingPreset && (
        <fieldset className="rounded-2xl border border-theme-border bg-theme-surface p-5">
          <legend className="px-2 text-sm font-bold text-ink">
            プロフィールの名前
          </legend>
          {isNew && (
            <p className="mt-1 max-w-[70ch] text-xs leading-relaxed text-accent">
              {
                "新しいプロフィールを作ります。保存すると、このプロフィールが使用中になります（前のプロフィールは一覧に残り、いつでも切り替えられます）。"
              }
            </p>
          )}
          <label className="mt-3 flex max-w-xl flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink">名前</span>
            <input
              type="text"
              value={profileName}
              onChange={(e) => setProfileName(e.target.value)}
              placeholder={DEFAULT_PROFILE_NAME}
              maxLength={100}
              className="rounded-xl border border-theme-border px-3 py-2.5 text-sm text-ink focus:border-indigo-400 focus:outline-none"
            />
            <span className="text-[10px] leading-relaxed text-ink-muted">
              {
                "家族ぶんを足したときに見分けるための名前です。空なら「自分」になります。判定には使いません。"
              }
            </span>
          </label>
        </fieldset>
      )}

      {/* 1. 生まれたとき ------------------------------------------- */}
      <fieldset className="rounded-2xl border border-theme-border bg-theme-surface p-5">
        <legend className="px-2 text-sm font-bold text-ink">
          1. 生まれたとき
        </legend>
        <p className="mt-1 max-w-[70ch] text-xs leading-relaxed text-ink-muted">
          {
            "本命星と天中殺がここから決まります。生年月日だけでも道具は動きます。"
          }
        </p>

        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-ink">
              生年月日
              <span className="ml-2 text-[10px] font-normal text-theme-gold">
                必須
              </span>
            </span>
            {/*
              保存されている値は**時刻まで持つことがある。**ホームの
              入力欄と物件検索の同行者欄は datetime-local なので、
              "1990-01-02T05:30" のような文字列が入る。

              `type="date"` にその文字列を渡すと、ブラウザは形が合わない
              値を**空欄として描く。**登録済みなのに未入力に見えるうえ、
              required なので保存も通らなくなる（すぐ上の「登録の進み
              具合」は同じ値を「1990-01-02T05:30」と出しているので、
              同じ画面の中で食い違っていた）。

              日付だけを渡し、**時刻は保存されている値のまま持ち回る。**
              ここで時刻を落とすと時柱が変わる（判定が動く）。
            */}
            <input
              type="date"
              required
              min={MIN_BIRTH}
              max={today}
              value={birthDate.slice(0, 10)}
              onChange={(e) =>
                setBirthDate(
                  e.target.value
                    ? `${e.target.value}${birthDate.slice(10)}`
                    : "",
                )
              }
              className="rounded-xl border border-theme-border px-3 py-2.5 text-sm text-ink focus:border-indigo-400 focus:outline-none"
            />
            <span className="text-[10px] leading-relaxed text-ink-muted">
              {
                "立春より前に生まれた方は、九星気学では前年の生まれとして数えます。ここには戸籍どおりの日付を入れてください。読み替えは計算側で行います。"
              }
            </span>
          </label>

          <PlaceInput
            label="出生地"
            variant="form"
            allowMapPick
            optional
            lat={birthLat}
            lon={birthLon}
            onChange={(lat, lon, name) => {
              setBirthLat(lat);
              setBirthLon(lon);
              /* 地名で選べたときだけ覚える。座標を手で直したら捨てる */
              setBirthLabel(name ?? "");
            }}
            help="太陽時の計算に使います。分からなければ空のままで構いません。"
          />
        </div>
      </fieldset>

      {/* 2. いま住んでいるところ ----------------------------------- */}
      <fieldset className="rounded-2xl border border-theme-border bg-theme-surface p-5">
        <legend className="px-2 text-sm font-bold text-ink">
          2. いま住んでいるところ
        </legend>
        <p className="mt-1 max-w-[70ch] text-xs leading-relaxed text-ink-muted">
          {
            "方位はここを起点に測ります。引越しの方位を見るなら、ここが入っていないと何も出ません。"
          }
        </p>
        <div className="mt-4 max-w-xl">
          <PlaceInput
            label="出発地"
            variant="form"
            allowMapPick
            lat={baseLat}
            lon={baseLon}
            onChange={(lat, lon, name) => {
              setBaseLat(lat);
              setBaseLon(lon);
              setBaseLabel(name ?? "");
            }}
            help="いま住んでいる場所です。ここから見た方位で吉凶が決まります。"
          />
        </div>
      </fieldset>

      {/* 3. 引越し先の候補 -----------------------------------------
          控えを直しているときは出さない。目的地は控えの持ち物ではなく
          （この端末だけの値）、ここに出すと控えに入ると誤解される */}
      {!editingPreset && (
        <fieldset className="rounded-2xl border border-theme-border bg-theme-surface p-5">
          <legend className="px-2 text-sm font-bold text-ink">
            3. 引越し先の候補
            <span className="ml-2 text-[10px] font-normal text-ink-muted">
              任意
            </span>
          </legend>
          <p className="mt-1 max-w-[70ch] text-xs leading-relaxed text-ink-muted">
            {
              "決まっていれば入れておくと、試算や時期の分析で入れ直さずに済みます。"
            }
            <b>この項目はこの端末にだけ残り、送信されません。</b>
          </p>
          <div className="mt-4 max-w-xl">
            <PlaceInput
              label="目的地"
              variant="form"
              allowMapPick
              optional
              lat={destLat}
              lon={destLon}
              onChange={(lat, lon, name) => {
                setDestLat(lat);
                setDestLon(lon);
                /* 地名で選べたときだけ覚える。座標を手で直したときは
                   捨てる（前の地名が別の場所に付いたまま残らないよう） */
                setDestLabel(name ?? "");
              }}
              help="引越し先の候補です。決まっていなければ空のままで構いません。"
            />
          </div>
        </fieldset>
      )}

      {/*
        知らせは**ボタンのすぐ上**に置く。以前はボタンよりさらに下にあり、
        入力欄の長い画面では押したあと画面の外だった。出したら
        `scrollIntoView` でそこまで送る（`notify`）。
      */}
      {message && (
        <p
          ref={noticeRef}
          role="status"
          aria-live="polite"
          className={`flex items-start gap-2 rounded-xl border-2 p-4 text-sm leading-relaxed font-medium ${
            status === "error"
              ? "border-theme-border bg-theme-gold-soft text-theme-gold"
              : "border-theme-border bg-theme-accent-soft text-ink"
          }`}
        >
          {status === "saved" && (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          )}
          <span>
            {message}
            {status === "saved" && savedAt && (
              <span className="ml-1 font-normal text-emerald-700 dark:text-theme-good">
                （{savedAt}）
              </span>
            )}
          </span>
        </p>
      )}

      <div className="space-y-2 text-xs text-ink-muted">
        <label className="flex items-start gap-2">
          <input
            type="checkbox"
            checked={personalCloudOptIn}
            onChange={(event) => setPersonalCloudOptIn(event.target.checked)}
          />
          生年月日・場所・同行者をサーバーにも保存する（別の端末でも使う）
        </label>
        <p>
          オフのときはこの端末（ブラウザ）の中だけで計算・保存します。サーバーの既存値は削除されません。
        </p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <button
          type="submit"
          disabled={status === "saving"}
          className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-accent px-8 py-3 text-sm font-bold text-on-accent transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:bg-stone-300"
        >
          {status === "saving" && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          )}
          保存する
        </button>
        <span className="text-[11px] text-ink-muted">
          {editingPreset
            ? synced && personalCloudOptIn
              ? "ログイン中です。この控えはクラウドにも保存されます。"
              : "この控えはこの端末に保存します。"
            : synced && personalCloudOptIn
              ? "ログイン中です。生年月日と場所はクラウドにも保存されます。"
              : "入力はこの端末に保存します。"}
        </span>
      </div>

      {/* 保存できたら、次にどこへ行けばよいかを出す。入れて終わりに
          しない（入力だけして何も起きない画面を作らない） */}
      {status === "saved" && editingPreset && (
        <div className="rounded-2xl border border-theme-border bg-theme-subtle p-5">
          <h2 className="text-sm font-bold text-ink">次にできること</h2>
          <ul className="mt-3 space-y-2 text-xs">
            <li>
              <Link
                href="/account"
                className="font-semibold text-accent underline"
              >
                プロフィールの一覧へ戻る
              </Link>
            </li>
            <li className="text-ink-muted">
              {
                "このプロフィールで判定するには、一覧で「使う」を押してください。"
              }
            </li>
          </ul>
        </div>
      )}

      {status === "saved" && !editingPreset && canUseTools && (
        <div className="rounded-2xl border border-theme-border bg-theme-subtle p-5">
          <h2 className="text-sm font-bold text-ink">次にできること</h2>
          <ul className="mt-3 space-y-2 text-xs">
            <li>
              <Link
                href="/houi"
                className="font-semibold text-accent underline"
              >
                本命星と今年の吉方位を見る
              </Link>
            </li>
            <li>
              <Link
                href="/relocation/simulator"
                className="font-semibold text-accent underline"
              >
                引越し先を試算する
              </Link>
            </li>
            <li>
              <Link
                href="/relocation/arbitrage"
                className="font-semibold text-accent underline"
              >
                {coreRouteLabel("/relocation/arbitrage")}
              </Link>
            </li>
            <li>
              <Link
                href="/calendar"
                className="font-semibold text-accent underline"
              >
                引越しの日取りを選ぶ
              </Link>
            </li>
          </ul>
        </div>
      )}
    </form>
  );
}
