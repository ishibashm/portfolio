"use client";

/**
 * 起点（方位を測る出発点）を選ぶ小さな選択欄。
 *
 * - 選んだら `/?from=…` へ移る。頁はサーバーで描き直すので、方位盤・天気・
 *   家賃・リンクが一緒に変わる
 * - `asForm`（既定）は `GET /` のフォーム。JS が無くても「切替」で送れる。
 *   「今日の天気と方位」の中（スマホの要点の帯）は入力を持たない約束なので
 *   （`nationalWeather.test`）、そこでは `asForm={false}` で選択欄だけにする
 * - 保存はしない（プロフィールの登録地は書き換えない。CLAUDE.md 3 節の
 *   「設定には利用者の値だけを書く」）
 */
import { useRef } from "react";
import type { OriginChoiceGroup } from "@/lib/home/homeOrigin";

export function OriginPicker({
  groups,
  value,
  prefix = "起点：",
  suffix = "",
  className = "",
  id,
  asForm = true,
}: {
  groups: readonly OriginChoiceGroup[];
  value: string;
  /** ピルに出す前置き（例：「起点：」）。読み上げは aria-label で別に持つ */
  prefix?: string;
  suffix?: string;
  className?: string;
  id: string;
  asForm?: boolean;
}) {
  const form = useRef<HTMLFormElement>(null);
  const pill = (
    <label
      htmlFor={id}
      className="inline-flex items-center gap-0.5 rounded-full border border-theme-gold bg-theme-gold-soft px-2.5 py-0.5 text-xs font-semibold text-ink"
    >
      {prefix ? <span aria-hidden="true">{prefix}</span> : null}
      <select
        id={id}
        name="from"
        defaultValue={value}
        aria-label="起点（方位を測る出発点）を選ぶ"
        data-origin-picker
        onChange={(e) => {
          if (asForm) form.current?.requestSubmit();
          // ホーム（/）の中でだけ使う。クエリだけ書き換えて描き直す
          else
            window.location.search = new URLSearchParams({
              from: e.currentTarget.value,
            }).toString();
        }}
        className="max-w-[11rem] cursor-pointer appearance-none [field-sizing:content] dark:[color-scheme:dark] bg-transparent font-semibold text-ink focus:outline-none"
      >
        {groups.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.choices.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      {suffix ? <span aria-hidden="true">{suffix}</span> : null}
      <span aria-hidden="true" className="text-theme-gold">
        ▾
      </span>
    </label>
  );
  if (!asForm)
    return (
      <span className={`inline-flex items-center ${className}`}>{pill}</span>
    );
  return (
    <form
      ref={form}
      method="get"
      action="/"
      className={`inline-flex items-center gap-1 ${className}`}
    >
      {pill}
      <noscript>
        <button
          type="submit"
          className="rounded-full border border-theme-border px-2 py-0.5 text-xs"
        >
          切替
        </button>
      </noscript>
    </form>
  );
}
