"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
/* kigakuContent からではなく葉の directionGeo から引く。kigakuContent は
   ephemerisEngine（→ lunar-javascript）を値として引くので、ラベルの
   ためだけに /houi のバンドルへ暦が乗る。 */
import { BirthYearPicker } from "@/components/inputs/QuickChoices";
import {
  loadSettings,
  readSettingsSync,
  settingString,
} from "@/lib/userSettings";
import { DIRECTION_LABELS } from "@/utils/directionGeo";
import {
  FENG_SHUI_SERVER_SNAPSHOT,
  fengShuiSnapshot,
  parseSnapshot,
  subscribeFengShui,
  writeFengShuiSettings,
} from "@/lib/fengShuiSettings";
import {
  readFengShui,
  type Sex,
  type FengShuiReading,
} from "@/utils/fengShuiEngine";
import { FengShuiRoom } from "@/components/houi/FengShuiRoom";
import { FloorPlanFengShui } from "@/components/houi/FloorPlanFengShui";

/**
 * 風水（八宅）の早見。**九星気学とは別の段に置く。**
 *
 * 同じ頁に置くのは、問いが同じだから——「自分は何で、どの方位が良いか」。
 * 九星気学は生まれ年から本命星、八宅は生まれ年と性別から本命卦を引く。
 * 引き方がそろっているので並べて読める。
 *
 * **足し算はしない。**点にして合計すると、どちらの流派の答えでもない
 * 数字ができる。両方をそのまま出して、利用者が見て決める。
 *
 * 性別は端末にだけ残す（`fengShuiSettings`）。クラウドには送らない。
 * 生まれ年は残さない。**ここは早見表で、他の画面の設定を変える場所では
 * ない。**保存済みの生年月日から年を表示する。ただし 1月1日〜2月5日
 * 生まれは立春の前後で年がずれうるので埋めず、自分で選んでもらう。
 */

const SEX_LABELS: Record<Sex, string> = {
  male: "男性",
  female: "女性",
};

/** 生まれ年として受け付ける範囲。表の外に出ると本命卦が出せない。 */
const MIN_YEAR = 1900;
const MAX_YEAR = 2050;

export function FengShuiLookup() {
  /*
    localStorage は React の外にある。useEffect の中で setState して
    読み込むと react-hooks/set-state-in-effect に掛かるうえ、サーバ側の
    描画と食い違う。第 3 引数にサーバ側の値を渡せる useSyncExternalStore
    を使う（admin/metrics の計測除外の切り替えと同じ形）。
  */
  const stored = parseSnapshot(
    useSyncExternalStore(
      subscribeFengShui,
      fengShuiSnapshot,
      () => FENG_SHUI_SERVER_SNAPSHOT,
    ),
  );
  const sex = stored.sex;
  const [year, setYear] = useState("");
  const [numeric, setNumeric] = useState(false);
  const edited = useRef(false);
  useEffect(() => {
    let active = true;
    const apply = (settings: ReturnType<typeof readSettingsSync>) => {
      if (!active || edited.current) return;
      const birth = settingString(settings, "birth_date") ?? "";
      // 1月1日〜2月5日生まれは立春の前後で年がずれうるので、埋めずに選んでもらう。
      const known = /^\d{4}-\d{2}-\d{2}/.test(birth);
      const nearRisshun = known && birth.slice(5, 10) <= "02-05";
      setYear(known && !nearRisshun ? birth.slice(0, 4) : "");
    };
    const local = readSettingsSync();
    void Promise.resolve().then(() => apply(local));
    void loadSettings().then(({ settings }) => apply(settings));
    return () => {
      active = false;
    };
  }, []);
  const chooseYear = (value: string) => {
    edited.current = true;
    setYear(value);
  };

  const chooseSex = (next: Sex) => writeFengShuiSettings({ sex: next });

  const parsed = Number(year);
  const validYear =
    /^\d{4}$/.test(year) && parsed >= MIN_YEAR && parsed <= MAX_YEAR;
  /* 間取りの立体はこれを見て組み直すので、入力が変わらない限り同じ物を渡す */
  const reading: FengShuiReading | null = useMemo(
    () => (validYear && sex ? readFengShui(parsed, sex) : null),
    [validYear, parsed, sex],
  );

  return (
    <div className="wg-card p-5">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          {numeric ? (
            <label className="block">
              生まれ年（西暦）
              <input
                type="text"
                inputMode="numeric"
                value={year}
                onChange={(e) =>
                  chooseYear(e.target.value.replace(/[^\d]/g, ""))
                }
                className="mt-1.5 w-28 rounded-lg border border-theme-border px-3 py-2 text-sm"
              />
            </label>
          ) : (
            <BirthYearPicker value={year} onChange={chooseYear} />
          )}
          <button
            type="button"
            className="mt-2 text-xs text-rose-600 dark:text-theme-bad underline hover:text-rose-700 dark:hover:text-theme-bad"
            onClick={() => setNumeric(!numeric)}
          >
            {numeric ? "ボタンで選ぶ" : "数字で入れる"}
          </button>
        </div>

        <div>
          <span className="block text-xs font-bold text-ink">性別</span>
          <div className="mt-1.5 flex gap-2">
            {(Object.keys(SEX_LABELS) as Sex[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => chooseSex(s)}
                aria-pressed={sex === s}
                className={`rounded-full px-4 py-2 text-xs font-bold transition-colors ${
                  sex === s
                    ? "bg-rose-600 text-white"
                    : "border border-theme-border bg-theme-surface text-ink hover:bg-theme-subtle"
                }`}
              >
                {SEX_LABELS[s]}
              </button>
            ))}
          </div>
        </div>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-slate-600 dark:text-ink-muted">
        八宅は<b>生まれ年と性別</b>
        で本命卦が決まります。性別を使うのはこの流派の作りによるもので、
        <b>入力はこの端末にだけ残り、送信しません</b>。年は九星気学と同じく
        <b>立春の瞬間で切り替わります</b>
        （2月3日〜4日ごろ。時刻は年ごとに違います）。1月1日から立春前までに生まれた方は
        <b>前年</b>
        を入れてください。立春の日に生まれた方は、生まれた時刻で分かれます。
      </p>

      {!reading && (
        <p className="mt-4 text-xs text-slate-500 dark:text-ink-muted">
          生まれ年と性別を入れると、八宅の 8 方位が出ます。
        </p>
      )}

      {reading && (
        <div className="mt-5">
          <p className="text-sm">
            あなたの本命卦は{" "}
            <b className="font-serif text-base">{reading.guaName}命</b>
            <span className="ml-2 text-ink">（{reading.group}）</span>
          </p>

          {/* 吉凶は色だけで出さない。「吉」「凶」の字と遊星の名前を必ず添える。
              色覚や印刷で色が落ちても読めるようにするため。 */}
          <ul className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {reading.directions.map((d) => (
              <li
                key={d.direction}
                className={`rounded-xl border p-3 ${
                  d.auspicious
                    ? "border-emerald-300 bg-emerald-50 dark:bg-theme-good-soft"
                    : "border-rose-300 bg-theme-gold-soft"
                }`}
              >
                <div className="flex items-baseline gap-2">
                  <span className="font-serif text-base font-bold">
                    {DIRECTION_LABELS[d.direction]}
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[11px] font-bold ${
                      d.auspicious
                        ? "bg-emerald-700 text-white"
                        : "bg-rose-700 text-white"
                    }`}
                  >
                    {d.auspicious ? "吉" : "凶"}
                  </span>
                  <span className="text-xs font-bold text-ink">
                    {d.youxing}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-ink">
                  {d.meaning}
                </p>
              </li>
            ))}
          </ul>
          <FengShuiRoom reading={reading} />
          <FloorPlanFengShui reading={reading} />
        </div>
      )}

      <p className="mt-5 border-t border-theme-border pt-4 text-xs leading-relaxed text-slate-600 dark:text-ink-muted">
        <b>九星気学の判定とは足し合わせません。</b>
        流派が違うものを足すと、どちらの答えでもない数字になります。両方が吉の方位もあれば、片方だけの方位もあります。どちらを重く見るかは決めていません。
      </p>
    </div>
  );
}
