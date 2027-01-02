"use client";

/**
 * スマホ（768px 未満）の「ミニ方位盤＋タップで切り替わる詳細カード」。
 *
 * - マスは「方位（＋避／吉の小さな札）」「短い自治体名」「短い家賃」の
 *   3 行だけ。省略（…）も途中の改行もしない（字数で字の大きさを下げる）
 * - マスを押す（キーボードでも）と、直下の詳細カードが切り替わる。
 *   押されているマスは aria-pressed
 * - 詳細カードは「伝統の見方」と「実測データ」を線で分ける。合算しない
 * - データはサーバーで組んだものを受け取るだけ（取得も計算もしない）
 */
import { HOME_H3 } from "@/components/home/headings";
import { useState } from "react";
import Link from "next/link";
import type { CompassCell } from "@/lib/home/directionGeo";
import type { CompassDirection } from "@/utils/directionGeo";

export interface MobileCompassCenter {
  readonly name: string;
  readonly star: string;
  readonly weather: string | null;
  readonly emoji: string;
  readonly temp: string | null;
  /** 起点の都市が地図に無く、いちばん近い都市の天気を出しているとき、その都市名 */
  readonly nearestCity: string | null;
}

/** 字数で字の大きさを決める（狭いマスで省略・改行しないため）。 */
export function nameSizeClass(name: string): string {
  if (name.length <= 3) return "text-[15px]";
  if (name.length <= 5) return "text-sm";
  // ここだけは 14px に上げない。幅 360px のマス（字が入るのは約 86px）に
  // 1 行で収まらなくなる
  if (name.length === 6) return "text-[12px]";
  return "text-[10px]";
}

function Badge({ cell }: { cell: CompassCell }) {
  if (cell.avoid)
    return (
      <span className="rounded-full bg-theme-bad px-1 text-[12px] font-bold leading-4 text-white">
        避
      </span>
    );
  if (cell.lucky)
    return (
      <span className="rounded-full bg-theme-good px-1 text-[12px] font-bold leading-4 text-white">
        吉
      </span>
    );
  return null;
}

export function MobileCompass({
  cells,
  center,
  initial,
}: {
  cells: readonly CompassCell[];
  center: MobileCompassCenter;
  initial: CompassDirection;
}) {
  const [selected, setSelected] = useState<CompassDirection>(initial);
  const cell = cells.find((c) => c.direction === selected) ?? cells[0];
  const top = cells.slice(0, 3);
  const middle = cells.slice(3, 5);
  const bottom = cells.slice(5);

  const button = (c: CompassCell) => {
    const pressed = c.direction === selected;
    return (
      <button
        key={c.direction}
        type="button"
        data-mini-cell={c.direction}
        aria-pressed={pressed}
        aria-label={`${c.label}${c.avoid ? `（避けたい方位：${c.avoid}）` : c.lucky ? "（吉方位）" : ""}${c.place ? `・${c.place.full}` : ""}${c.rentFull ? `・家賃の目安${c.rentFull}` : ""}`}
        onClick={() => setSelected(c.direction)}
        style={{ writingMode: "horizontal-tb" }}
        className={`flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border px-1 py-1.5 text-center leading-tight focus-visible:outline-2 focus-visible:outline-accent ${
          pressed
            ? "border-theme-gold bg-theme-gold-soft ring-1 ring-theme-gold"
            : c.avoid
              ? "border-theme-bad bg-theme-bad-soft/40"
              : "border-theme-border bg-background"
        }`}
      >
        <span
          data-mini-line
          className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-ink-muted"
        >
          {c.label}
          <Badge cell={c} />
        </span>
        <span
          data-mini-line
          className={`whitespace-nowrap font-bold text-ink ${nameSizeClass(c.place?.short ?? "—")}`}
        >
          {c.place?.short ?? "—"}
        </span>
        <span
          data-mini-line
          className="whitespace-nowrap text-xs tabular-nums text-ink"
        >
          {c.rentShort ?? "—"}
        </span>
      </button>
    );
  };

  return (
    <div className="min-w-0 space-y-2">
      <div
        className="grid gap-1.5"
        style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}
        role="group"
        aria-label="方位を選ぶ（北が上）"
      >
        {top.map(button)}
        {middle[0] && button(middle[0])}
        <div
          data-mini-cell="CENTER"
          style={{ writingMode: "horizontal-tb" }}
          className="flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-theme-gold bg-theme-gold-soft px-1 py-1.5 text-center leading-tight"
        >
          <span
            data-mini-line
            className={`whitespace-nowrap font-semibold text-accent ${nameSizeClass(center.name)}`}
          >
            {center.name}
          </span>
          <span
            data-mini-line
            className="whitespace-nowrap text-sm font-bold text-ink"
          >
            {center.weather ?? "—"}
            <span aria-hidden="true">{center.emoji}</span>
          </span>
          <span
            data-mini-line
            className="whitespace-nowrap text-xs tabular-nums text-ink"
          >
            {center.temp ?? "—"}
          </span>
        </div>
        {middle[1] && button(middle[1])}
        {bottom.map(button)}
      </div>

      <section
        aria-live="polite"
        aria-labelledby="mobile-compass-detail"
        className="rounded-xl border border-theme-border border-t-2 border-t-theme-gold bg-background px-3 py-2"
      >
        <h3 id="mobile-compass-detail" className={HOME_H3}>
          選択中の方位：
          <span className="text-accent">{cell.label}</span>
        </h3>
        <p className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-ink">
          <span className="rounded border border-theme-gold bg-theme-gold-soft px-1.5 py-0.5 font-semibold">
            伝統の見方
          </span>
          <span>{cell.star}</span>
          <span aria-hidden="true">・</span>
          {cell.avoid ? (
            <span className="font-semibold text-theme-bad">
              避けたい方位（{cell.avoid}）
            </span>
          ) : cell.lucky ? (
            <span className="font-semibold text-theme-good">
              あなたの吉方位
            </span>
          ) : (
            <span className="whitespace-nowrap">
              全員に共通で避けたい方位ではない
            </span>
          )}
        </p>
        <div className="mt-1.5 border-t border-theme-gold/60 pt-1.5">
          <p className="text-xs text-ink-muted">実測データ</p>
          {cell.place ? (
            <dl className="mt-0.5 grid grid-cols-2 gap-x-3 gap-y-0.5 text-xs text-ink">
              <div className="col-span-2 sm:col-span-1">
                <dt className="sr-only">最寄りの市区町村</dt>
                <dd>
                  {cell.place.full}（距離 {cell.place.km}km）
                </dd>
              </div>
              <div className="whitespace-nowrap">
                <dt className="inline">家賃目安 </dt>
                <dd className="inline font-semibold">{cell.rentFull ?? "—"}</dd>
              </div>
              <div className="whitespace-nowrap">
                <dt className="inline">空き家率 </dt>
                <dd className="inline">{cell.vacancy ?? "—"}</dd>
              </div>
              <div className="col-span-2">
                <dt className="inline">その方面の天気 </dt>
                <dd className="inline">
                  {cell.weather
                    ? `${cell.weather.city} ${cell.weather.text.replace(/\s+/g, "")}${cell.weather.pop !== undefined ? ` ☂${cell.weather.pop}%` : ""}`
                    : "地図の都市なし"}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-0.5 text-xs text-ink">
              150km圏の統計に市区町村がありません
            </p>
          )}
        </div>
        <Link
          href={cell.href}
          prefetch={false}
          data-primary-cta
          className="mt-2 flex w-full items-center justify-center rounded-full border border-theme-gold bg-theme-gold-soft px-3 py-1.5 text-sm font-bold text-accent hover:brightness-105"
        >
          {cell.label}で街を探す →
        </Link>
        {center.nearestCity ? (
          <p className="mt-1 text-xs text-ink-muted">
            中央の天気は、起点にいちばん近い地図の都市（{center.nearestCity}
            ）のものです。
          </p>
        ) : null}
      </section>
    </div>
  );
}
