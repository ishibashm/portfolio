"use client";

import { useState } from "react";
import {
  BASIS_YEAR,
  INCENTIVE_DISCLAIMER,
  PROPERTY_TAX_EXTRA_YEARS,
  acquisitionTaxAdvantage,
  certifiedAdvantage,
} from "@/utils/housingIncentive";
import { PlaceInput } from "@/components/relocation/PlaceInput";
import type { Appraisal } from "@/utils/appraisal";
import { periodLabel } from "@/utils/appraisalStats";

/**
 * 検討中の物件を 1 件入力して、近所の成約の分布に当てる。
 *
 * ## 出す順
 *
 * 結論（高いか安いか）→ 根拠（成約の幅）→ 明細（何件・どこまで緩めたか）。
 * 利回りマップと同じ順にする。
 *
 * ## 断らないといけないこと
 *
 * **どこまで条件を緩めたか**と**成約の時点**は、数字と同じ大きさで出す。
 * 「隣の区画まで含めて築年を問わず 5 件」で出した数字を、何も言わずに
 * 「相場は 4,200 万円」と見せると、根拠のある数字に見えてしまう。
 */

interface Response {
  appraisal: Appraisal | null;
  candidatesNearby: number;
  years: { from: number; to: number };
  period?: {
    fromYear: number;
    fromQuarter: number;
    toYear: number;
    toQuarter: number;
  };
  dataAvailable?: boolean;
  message?: string;
}

/** 円を「4,250 万円」の形へ。桁を読み違えるのがいちばん怖い。 */
function man(yen: number): string {
  return `${Math.round(yen / 10_000).toLocaleString()} 万円`;
}

/** ㎡単価を「52.4 万円/㎡」の形へ。 */
function manPerSqm(yen: number): string {
  return `${(yen / 10_000).toFixed(1)} 万円/㎡`;
}

/**
 * 売出価格の位置づけを言葉にする。
 *
 * **色は付けない。**赤や緑にすると「買ってよい／いけない」と読まれる。
 * ここで言えるのは価格の位置だけで、その物件が良いかどうかではない。
 */
function positionLabel(ratioBelow: number): string {
  if (ratioBelow >= 0.9) return "近所の成約のほとんどより高い";
  if (ratioBelow >= 0.7) return "近所の成約より高いほう";
  if (ratioBelow >= 0.3) return "近所の成約の真ん中あたり";
  if (ratioBelow >= 0.1) return "近所の成約より安いほう";
  return "近所の成約のほとんどより安い";
}

export function AppraisalForm() {
  const [lat, setLat] = useState<number | null>(null);
  const [lon, setLon] = useState<number | null>(null);
  const [areaSqm, setAreaSqm] = useState("");
  const [builtYear, setBuiltYear] = useState("");
  const [askingMan, setAskingMan] = useState("");
  /*
    認定住宅かどうかは**データからは分からない。**国交省の成約価格に認定の
    列は無く、所管行政庁の認定情報も個別物件では公開されない。販売資料に
    書いてあるかどうかで判断するしかないので、利用者に聞く。

    新築か中古かで枠が変わる。既定は中古（このサイトの査定は中古マンションの
    成約と比べているので、そちらに来る人が多いはず）。
  */
  const [certified, setCertified] = useState(false);
  const [isNewBuild, setIsNewBuild] = useState(false);
  const [childRearing, setChildRearing] = useState(false);
  const [result, setResult] = useState<Response | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ready = lat !== null && lon !== null && Number(areaSqm) > 0;

  const submit = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/relocation/appraisal", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          lat,
          lon,
          areaSqm: Number(areaSqm),
          builtYear: builtYear ? Number(builtYear) : null,
          // 入力は万円。API には円で渡す。
          askingPrice: askingMan ? Number(askingMan) * 10_000 : null,
        }),
      });
      const body = await res.json();
      if (!res.ok || !body.success) {
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      setResult(body.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "査定できませんでした。");
      setResult(null);
    } finally {
      setBusy(false);
    }
  };

  const a = result?.appraisal ?? null;

  return (
    <div className="space-y-5">
      <section className="rounded-2xl border border-theme-border bg-theme-surface p-4 space-y-4">
        <PlaceInput
          label="物件の場所"
          lat={lat}
          lon={lon}
          onChange={(nextLat, nextLon) => {
            setLat(nextLat);
            setLon(nextLon);
          }}
          variant="form"
          help="住所か駅名を入れてください。近所の成約を探す起点になります。"
        />

        <div className="grid gap-4 sm:grid-cols-3">
          <label className="block">
            <span className="text-sm font-bold text-ink">専有面積（㎡）</span>
            <input
              type="number"
              inputMode="decimal"
              value={areaSqm}
              onChange={(e) => setAreaSqm(e.target.value)}
              placeholder="70"
              className="mt-1 w-full rounded-xl border border-theme-border px-3 py-2.5 text-sm focus:border-accent focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-sm font-bold text-ink">
              建築年（西暦）
              <span className="ml-1.5 text-[11px] font-normal text-ink-muted">
                任意
              </span>
            </span>
            <input
              type="number"
              inputMode="numeric"
              value={builtYear}
              onChange={(e) => setBuiltYear(e.target.value)}
              placeholder="2005"
              className="mt-1 w-full rounded-xl border border-theme-border px-3 py-2.5 text-sm focus:border-accent focus:outline-none"
            />
          </label>

          <label className="block">
            <span className="text-sm font-bold text-ink">
              売出価格（万円）
              <span className="ml-1.5 text-[11px] font-normal text-ink-muted">
                任意
              </span>
            </span>
            <input
              type="number"
              inputMode="numeric"
              value={askingMan}
              onChange={(e) => setAskingMan(e.target.value)}
              placeholder="4500"
              className="mt-1 w-full rounded-xl border border-theme-border px-3 py-2.5 text-sm focus:border-accent focus:outline-none"
            />
          </label>
        </div>

        <p className="max-w-[70ch] text-xs leading-relaxed text-ink-muted">
          建築年を入れると、近い世代の建物だけで比べます。売出価格を入れると、その価格が近所の成約のどのあたりかを出します。どちらも空のままで相場だけ見られます。
        </p>

        {/*
          税制の条件。**相場の入力とは分けて置く。**混ぜると「認定があると
          相場が安くなる」と読まれるが、そうではない。相場は相場、税は税。
        */}
        <fieldset className="rounded-2xl border border-theme-border bg-theme-subtle p-4">
          <legend className="px-1 text-[11px] font-bold text-ink-muted">
            税制の条件（任意）
          </legend>
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={certified}
                onChange={(e) => setCertified(e.target.checked)}
                className="h-4 w-4 rounded border-theme-border"
              />
              長期優良住宅・低炭素住宅の認定あり
            </label>
            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={isNewBuild}
                onChange={(e) => setIsNewBuild(e.target.checked)}
                className="h-4 w-4 rounded border-theme-border"
              />
              新築
            </label>
            <label className="flex items-center gap-2 text-sm text-ink">
              <input
                type="checkbox"
                checked={childRearing}
                onChange={(e) => setChildRearing(e.target.checked)}
                className="h-4 w-4 rounded border-theme-border"
              />
              子育て世帯・若者夫婦世帯
            </label>
          </div>
          <p className="mt-2 max-w-[70ch] text-xs leading-relaxed text-ink-muted">
            <strong>認定されているかは、こちらでは調べられません。</strong>
            国土交通省の成約価格に認定の欄は無く、所管行政庁の認定情報も個別の物件では公開されていません。販売資料か重要事項説明書をご確認ください。書かれていなければ、まず認定なしと考えて差し支えありません（あれば売る側が必ず書きます）。
          </p>
        </fieldset>

        <button
          type="button"
          onClick={submit}
          disabled={!ready || busy}
          className="rounded-xl bg-accent px-5 py-2.5 text-sm font-bold text-on-accent transition-colors hover:brightness-110 disabled:cursor-not-allowed disabled:bg-theme-subtle disabled:text-ink-muted"
        >
          {busy ? "近所の成約を調べています…" : "近所の成約と比べる"}
        </button>
      </section>

      {error && (
        <p className="rounded-xl border border-theme-border bg-theme-gold-soft p-3 text-sm text-ink">
          {error}
        </p>
      )}

      {result && !a && (
        <section className="rounded-2xl border border-theme-border bg-theme-surface p-4">
          <h2 className="text-sm font-bold text-ink">
            この場所では出せませんでした
          </h2>
          <p className="mt-2 max-w-[70ch] text-sm leading-relaxed text-ink-muted">
            {result.candidatesNearby === 0
              ? "この範囲には中古マンションの成約がありません。郊外や、マンションの少ない地域だとこうなります。"
              : "成約はありましたが、面積や築年が離れすぎていました。条件を変えてお試しください。"}
            <strong>足りないまま出すより、出せないと言うほうがよい</strong>
            と考えています。
          </p>
          {result.dataAvailable !== false && (
            <p className="mt-2 text-xs font-mono text-ink-muted">
              周辺（区画 3×3、約 15km 四方）にあった中古マンションの成約:{" "}
              {result.candidatesNearby} 件／集計期間{" "}
              {result.period
                ? periodLabel(result.period)
                : `${result.years.from}〜${result.years.to} 年`}
            </p>
          )}
        </section>
      )}

      {a && (
        <>
          {a.lowSample && (
            <p className="rounded-xl border border-theme-border bg-theme-gold-soft p-3 text-sm font-bold text-ink">
              比較できる成約は {a.n}{" "}
              件です。件数が少なく、相場の幅が大きくなる可能性があります。
            </p>
          )}
          {/* 結論 */}
          {a.asking && (
            <section className="rounded-2xl border border-theme-border bg-theme-surface p-5">
              <p className="text-xs font-bold text-ink-muted">
                入力した売出価格の位置づけ
              </p>
              <p className="mt-1 font-serif text-xl font-bold text-ink">
                {positionLabel(a.asking.ratioBelow)}
              </p>
              <p className="mt-2 text-sm text-ink">
                近所の成約 <strong className="font-mono">{a.n}</strong> 件のうち{" "}
                <strong className="font-mono">
                  {Math.round(a.asking.ratioBelow * 100)}%
                </strong>{" "}
                が、この価格より安く成立しています。中央値との差は{" "}
                <strong className="font-mono">
                  {a.asking.gapFromMedian >= 0 ? "+" : ""}
                  {(a.asking.gapFromMedian * 100).toFixed(1)}%
                </strong>{" "}
                です。
              </p>
            </section>
          )}

          {/* 根拠 */}
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-theme-border bg-theme-surface p-4">
              <p className="text-xs font-bold text-ink-muted">
                安いほう（p25）
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-ink">
                {man(a.price.low)}
              </p>
              <p className="mt-1 text-xs font-mono text-ink-muted">
                {manPerSqm(a.perSqm.p25)}
              </p>
            </div>
            <div className="rounded-2xl border-2 border-theme-border bg-theme-surface p-4">
              <p className="text-xs font-bold text-ink-muted">中央値</p>
              <p className="mt-1 font-mono text-xl font-bold text-ink">
                {man(a.price.mid)}
              </p>
              <p className="mt-1 text-xs font-mono text-ink-muted">
                {manPerSqm(a.perSqm.median)}
              </p>
            </div>
            <div className="rounded-2xl border border-theme-border bg-theme-surface p-4">
              <p className="text-xs font-bold text-ink-muted">
                高いほう（p75）
              </p>
              <p className="mt-1 font-mono text-xl font-bold text-ink">
                {man(a.price.high)}
              </p>
              <p className="mt-1 text-xs font-mono text-ink-muted">
                {manPerSqm(a.perSqm.p75)}
              </p>
            </div>
          </section>

          {/*
            認定住宅の優遇。**査定の数字とは別の枠に置く。**
            混ぜると「認定があると相場が安くなる」と読まれるが、相場は
            相場、税は税で、別の話。
          */}
          {certified && (
            <section className="rounded-2xl border border-theme-border bg-theme-surface p-4">
              <h2 className="text-sm font-bold text-ink">
                認定住宅の優遇（{BASIS_YEAR} 年入居の場合）
              </h2>
              {(() => {
                const advantage = certifiedAdvantage(
                  childRearing ? "childRearing" : "general",
                  isNewBuild,
                );
                if (advantage === null) {
                  return (
                    <p className="mt-2 text-[12px] text-ink-muted">
                      {BASIS_YEAR}{" "}
                      年入居ぶんの表しか持っていないため、出せません。
                    </p>
                  );
                }
                return (
                  <>
                    <dl className="mt-2 space-y-1.5 text-[13px] leading-relaxed text-ink">
                      <div>
                        <dt className="inline font-bold">住宅ローン控除：</dt>
                        <dd className="inline">
                          省エネ基準だけの住宅と比べて、控除の上限が最大{" "}
                          <strong className="font-mono">
                            {man(advantage)}
                          </strong>{" "}
                          多く使えます
                          {advantage === 0 &&
                            "（中古は枠が同じなので差が出ません）"}
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-bold">不動産取得税：</dt>
                        <dd className="inline">
                          課税標準から 100 万円多く引けるので、約{" "}
                          <strong className="font-mono">
                            {man(acquisitionTaxAdvantage())}
                          </strong>{" "}
                          少なくなります（長期優良住宅のみ）
                        </dd>
                      </div>
                      <div>
                        <dt className="inline font-bold">固定資産税：</dt>
                        <dd className="inline">
                          減額される期間が {PROPERTY_TAX_EXTRA_YEARS} 年延びます
                        </dd>
                      </div>
                    </dl>
                    <ul className="mt-3 space-y-1.5 border-t border-theme-border pt-3">
                      {INCENTIVE_DISCLAIMER.map((line) => (
                        <li
                          key={line}
                          className="max-w-[70ch] text-[11px] leading-relaxed text-ink-muted"
                        >
                          ・{line}
                        </li>
                      ))}
                    </ul>
                  </>
                );
              })()}
            </section>
          )}

          {/*
            明細。**数字と同じ画面に置く。**折りたたむと、緩めた条件で
            出した数字が根拠のある数字に見えてしまう。
          */}
          <section className="rounded-2xl border border-theme-border bg-theme-gold-soft p-4">
            <h2 className="text-sm font-bold text-ink">この数字の出どころ</h2>
            <p className="mt-2 text-[12px] leading-relaxed text-ink">
              出典: 国土交通省 不動産情報ライブラリ（成約価格情報）。期間は{" "}
              {result?.period
                ? periodLabel(result.period)
                : `${a.tradeYears.from}〜${a.tradeYears.to} 年`}
              。集計値から計算しています。
            </p>
            <dl className="mt-2 space-y-1.5 text-[12px] leading-relaxed text-ink">
              <div>
                <dt className="inline font-bold">比べた成約：</dt>
                <dd className="inline">
                  {a.n} 件（{a.tradeYears.from}〜{a.tradeYears.to} 年に成立）
                </dd>
              </div>
              <div>
                <dt className="inline font-bold">絞り込み：</dt>
                <dd className="inline">{a.tierLabel}</dd>
              </div>
            </dl>
            <ul className="mt-3 space-y-1.5">
              <li className="max-w-[70ch] text-[12px] leading-relaxed text-ink">
                ・<strong>時点の補正をしていません。</strong>上の数字は{" "}
                {result?.period
                  ? periodLabel(result.period)
                  : `${a.tradeYears.from}〜${a.tradeYears.to} 年`}
                の水準で、今日の水準ではありません。
              </li>
              <li className="max-w-[70ch] text-[12px] leading-relaxed text-ink">
                ・<strong>階・向き・管理状態は見ていません。</strong>
                同じ建物でも 2 割は動きます。幅で出しているのはそのためです。
              </li>
              <li className="max-w-[70ch] text-[12px] leading-relaxed text-ink">
                ・成約価格は国土交通省の公表値です。売出価格ではないので、
                <strong>実際に成立した額</strong>で比べています。
              </li>
              <li className="max-w-[70ch] text-[12px] leading-relaxed text-ink">
                ・1 件ずつの成約ではなく、区画・築年 5
                年刻み・面積帯ごとに数えた集計から計算しています。㎡単価は約 8%
                刻みで数えているので、分位点は最大で約 ±4%
                丸まります。座標は町丁目の代表点です。
              </li>
            </ul>
          </section>
        </>
      )}
    </div>
  );
}
