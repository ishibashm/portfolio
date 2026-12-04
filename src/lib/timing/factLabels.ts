/**
 * 事実カレンダーと歴史観点（/rekishi・/koyomi-jijitsu・「いつ」画面の別パネル）
 * だけで使う区分ラベルと配色。
 *
 * 設計書 docs/antigravity/2026-12-04-timing-fact-calendars-and-decision-history.md 3.1。
 * - 緑と赤は既存の吉凶表示だけのもの。ここには緑相（色相80〜165°）と
 *   赤相（色相340〜20°）を置かない（__tests__/timingFactPolicy.test.ts が見張る）。
 * - 「占い上の参考」だけ破線にして、事実の枠と見分けられるようにする。
 */
export type FactLabelKey =
  | "astro"
  | "measured"
  | "official"
  | "fortune"
  | "history"
  | "modern";

export const FACT_LABEL_TEXT: Record<FactLabelKey, string> = {
  astro: "計算で求めた天文の事実",
  measured: "測った値",
  official: "公表予定・公式日程",
  fortune: "占い上の参考",
  history: "歴史上の参考",
  modern: "現代の考え方",
};

/** 枠（カードや区画）に付けるクラス。明るい配色と暗い配色の両方を持つ。 */
export const FACT_FRAME_CLASS: Record<FactLabelKey, string> = {
  astro:
    "border border-solid border-[#B8CBE0] bg-[#EFF4FA] text-[#1E3A5F] dark:border-[#3A5478] dark:bg-[#17233A] dark:text-[#CFE0F5]",
  measured:
    "border border-solid border-[#C2CBD6] bg-[#F1F3F6] text-[#243447] dark:border-[#475466] dark:bg-[#1C2430] dark:text-[#D5DDE8]",
  official:
    "border border-solid border-[#CFD4DA] bg-[#F5F6F7] text-[#3A3F45] dark:border-[#4A5058] dark:bg-[#22262B] dark:text-[#D9DDE2]",
  fortune:
    "border border-dashed border-[#CFC6DC] bg-[#F6F4F9] text-[#4A3F5C] dark:border-[#5E5274] dark:bg-[#241F2E] dark:text-[#DDD3EC]",
  history:
    "border border-solid border-[#D9D2C5] bg-[#F8F6F2] text-[#4F463B] dark:border-[#6B604F] dark:bg-[#2A251E] dark:text-[#E6DCCD]",
  modern:
    "border border-solid border-[#D9D2C5] bg-[#F8F6F2] text-[#4F463B] dark:border-[#6B604F] dark:bg-[#2A251E] dark:text-[#E6DCCD]",
};

/** 小さな札（バッジ）に付けるクラス。 */
export const FACT_BADGE_CLASS: Record<FactLabelKey, string> = {
  astro:
    "border border-solid border-[#B8CBE0] bg-[#EFF4FA] text-[#1E3A5F] dark:border-[#3A5478] dark:bg-[#17233A] dark:text-[#CFE0F5]",
  measured:
    "border border-solid border-[#C2CBD6] bg-[#F1F3F6] text-[#243447] dark:border-[#475466] dark:bg-[#1C2430] dark:text-[#D5DDE8]",
  official:
    "border border-solid border-[#CFD4DA] bg-[#F5F6F7] text-[#3A3F45] dark:border-[#4A5058] dark:bg-[#22262B] dark:text-[#D9DDE2]",
  fortune:
    "border border-dashed border-[#CFC6DC] bg-[#F6F4F9] text-[#4A3F5C] dark:border-[#5E5274] dark:bg-[#241F2E] dark:text-[#DDD3EC]",
  history:
    "border border-solid border-[#D9D2C5] bg-[#F8F6F2] text-[#4F463B] dark:border-[#6B604F] dark:bg-[#2A251E] dark:text-[#E6DCCD]",
  modern:
    "border border-solid border-[#D9D2C5] bg-[#F8F6F2] text-[#4F463B] dark:border-[#6B604F] dark:bg-[#2A251E] dark:text-[#E6DCCD]",
};
