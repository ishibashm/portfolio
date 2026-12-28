"use client";

import Link from "next/link";
import { useJapanYear } from "@/components/JapanToday";

export interface AreaYearBoard {
  year: number;
  /** 本命星ごとの吉方位（「北・南東」の形。無い年は空文字） */
  rows: { star: number; name: string; good: string }[];
}

/**
 * /houi/area/[code] の「◯年、自分にとっての吉方位はどれか」。
 *
 * 頁は静的で、次のデプロイまで描き直さない。サーバーで計算した今年と来年の表を
 * 受け取り、暦年（1 月 1 日 0 時、日本時間）でどちらを出すかだけをここで決める。
 * 立春で替わる年盤や節入りで替わる月盤の「いま有効な盤」ではない。
 */
export function AreaYearDirections({ boards }: { boards: AreaYearBoard[] }) {
  const today = useJapanYear(boards[0].year);
  const { year, rows } =
    boards.find((b) => b.year === today) ?? boards[boards.length - 1];
  return (
    <>
      <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
        {year}年、自分にとっての吉方位はどれか
      </h2>
      <p className="mt-4 text-sm leading-relaxed text-ink-muted">
        方位の吉凶は本命星ごとに違います。{year}
        年の年盤では次のとおりです。上の表と突き合わせてください。
      </p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-theme-subtle">
              <th className="border border-theme-border p-2 text-left font-bold">
                本命星
              </th>
              <th className="border border-theme-border p-2 text-left font-bold">
                {year}年の吉方位
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((g) => (
              <tr key={g.star}>
                <td className="border border-theme-border p-2">
                  <Link
                    prefetch={false}
                    href={`/houi/${year}/${g.star}`}
                    className="font-semibold hover:text-accent"
                  >
                    {g.name}
                  </Link>
                </td>
                <td className="border border-theme-border p-2">
                  {g.good || "この年は吉方位なし"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
