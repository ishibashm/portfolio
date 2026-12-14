import Link from "next/link";
import {
  EXAMPLE_ROOM_SQM,
  MIN_AREAS_FOR_RANKING,
  type DirectionRentSummary,
} from "@/lib/prefDirectionRent";

/**
 * 県ページの「方位別にみた家賃の傾向」。数字はすべてその県の公表値から
 * 組み立てる（src/lib/prefDirectionRent.ts）。サーバーで描くだけで JS は足さない。
 */
export function PrefDirectionRent({
  pref,
  year,
  summary,
}: {
  pref: string;
  /** 住宅・土地統計調査の調査年 */
  year: number;
  summary: DirectionRentSummary;
}) {
  const rows = summary.rows.filter((r) => r.count > 0);
  if (rows.length === 0) return null;
  const c = summary.comparison;
  return (
    <section className="mt-10">
      <h2 className="text-xl font-bold font-serif border-b border-theme-border pb-2">
        方位別にみた{pref}の家賃の傾向
      </h2>
      {c ? (
        <div className="mt-3 max-w-[70ch] space-y-3 text-sm leading-relaxed text-ink">
          <p>
            {`${pref}の中心から見て、家賃の公表値がある市区町村が${MIN_AREAS_FOR_RANKING}つ以上ある方位で比べると、1㎡あたり家賃の中央値がいちばん低いのは${c.low.jp}（${c.low.median.toLocaleString()}円/月・${c.low.count}市区町村）、いちばん高いのは${c.high.jp}（${c.high.median.toLocaleString()}円/月・${c.high.count}市区町村）です。`}
          </p>
          <p>
            {`差は1㎡あたり${c.diffPerSqm.toLocaleString()}円で、${EXAMPLE_ROOM_SQM}㎡の部屋に直すと月${c.diffExampleRoom.toLocaleString()}円ほどです。吉方位が${c.low.jp}に出る年は家賃を抑えた候補を探しやすく、${c.high.jp}に出る年は同じ予算なら広さや駅からの距離で折り合う前提で比べる、という読み方ができます。`}
          </p>
        </div>
      ) : (
        <p className="mt-3 max-w-[70ch] text-sm leading-relaxed text-ink">
          {`${pref}は、家賃の公表値がある市区町村が${MIN_AREAS_FOR_RANKING}つ以上そろう方位が少ないため、方位どうしの高い・安いは言い切らず、下の表で方位ごとの値だけを示します。`}
        </p>
      )}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full max-w-[70ch] text-xs">
          <thead>
            <tr className="border-b border-theme-border text-left text-ink-muted">
              <th className="py-2 pr-3 font-bold">方位</th>
              <th className="py-2 pr-3 font-bold">公表値のある市区町村</th>
              <th className="py-2 pr-3 font-bold">1㎡あたり家賃の中央値</th>
              <th className="py-2 font-bold">いちばん安い市区町村</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.dir} className="border-b border-theme-border">
                <td className="py-2 pr-3 font-bold">{r.jp}</td>
                <td className="py-2 pr-3 font-mono">{r.count}</td>
                <td className="py-2 pr-3 font-mono">
                  {r.median === null
                    ? "—"
                    : `${r.median.toLocaleString()}円/月`}
                </td>
                <td className="py-2">
                  {r.cheapest ? (
                    <Link
                      prefetch={false}
                      href={`/houi/area/${r.cheapest.code}`}
                      className="hover:text-accent hover:underline"
                    >
                      {r.cheapest.city}（
                      {r.cheapest.rentPerSqm.toLocaleString()}円/㎡）
                    </Link>
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 max-w-[70ch] text-xs leading-relaxed text-ink-muted">
        {`家賃は${year}年 住宅・土地統計調査の借家の公表値を1㎡あたりに直したもので、中央値は市区町村ごとの値を世帯数で重み付けせずに並べた真ん中です。方位は県の面積重心から見た区分で、いま住んでいる場所から見た方位とは異なることがあります。方位の吉凶は占い上の目安です。`}
      </p>
    </section>
  );
}
