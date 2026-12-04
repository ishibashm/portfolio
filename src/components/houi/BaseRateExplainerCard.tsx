import Link from "next/link";
import { shareOf, type BaseRateBreakdown } from "@/utils/baseRateBreakdown";

interface Props {
  breakdown: BaseRateBreakdown;
}

export function BaseRateExplainerCard({ breakdown }: Props) {
  const xShare = shareOf(breakdown.x, breakdown.cells);
  const uniPct = shareOf(breakdown.universalOnly, breakdown.x);
  const perPct = shareOf(breakdown.personalOnly, breakdown.x);
  const bothPct = shareOf(breakdown.both, breakdown.x);

  return (
    <section className="wg-card space-y-4 p-6">
      <h2 className="text-xl font-bold">凶が多く見える仕組み</h2>
      <p>
        走査した{breakdown.days}日×8方位＝{breakdown.cells}
        通りのうち、避ける方位（X）は{breakdown.x}通り（{xShare}%）。このうち
        {uniPct}
        %は、生年月日に関係なく誰にとっても同じ盤の配置（五黄殺・暗剣殺・破・土用殺）だけで決まっています。
      </p>

      <div className="space-y-2">
        <div
          role="img"
          aria-label={`避ける方位（X）の内訳：誰にでも同じ盤の凶だけ ${uniPct}%、生年月日との組み合わせだけ ${perPct}%、両方が重なる ${bothPct}%`}
          className="flex h-4 w-full overflow-hidden rounded bg-theme-subtle"
        >
          {uniPct > 0 && (
            <div className="bg-accent" style={{ width: `${uniPct}%` }} />
          )}
          {perPct > 0 && (
            <div className="bg-theme-gold" style={{ width: `${perPct}%` }} />
          )}
          {bothPct > 0 && (
            <div
              style={{
                width: `${bothPct}%`,
                backgroundColor: "var(--chart-neutral)",
              }}
            />
          )}
        </div>
        <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <li className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 rounded-sm bg-accent"
            />
            誰にでも同じ盤の凶だけ：{breakdown.universalOnly}通り（{uniPct}%）
          </li>
          <li className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 rounded-sm bg-theme-gold"
            />
            生年月日との組み合わせだけ：{breakdown.personalOnly}通り（{perPct}
            %）
          </li>
          <li className="flex items-center gap-2">
            <span
              aria-hidden="true"
              className="inline-block h-3 w-3 rounded-sm"
              style={{ backgroundColor: "var(--chart-neutral)" }}
            />
            両方が重なる：{breakdown.both}通り（{bothPct}%）
          </li>
        </ul>
        {breakdown.neither > 0 && (
          <p className="text-sm">
            理由を分類できない凶：{breakdown.neither}通り
          </p>
        )}
      </div>

      <p>
        {breakdown.yearUniversalDirections.length > 0 && (
          <>
            年盤の段階で、誰にとっても{breakdown.yearUniversalDirections.length}
            方位（{breakdown.yearUniversalDirections.join("・")}
            ）が塞がっています。
          </>
        )}
        {breakdown.yearPersonalDirections.length > 0 && (
          <>
            生年月日との組み合わせで、さらに
            {breakdown.yearPersonalDirections.length}方位（
            {breakdown.yearPersonalDirections.join("・")}
            ）が年盤で塞がっています。
          </>
        )}
        残りの方位の中で、月盤・日盤の巡りを待つ構造です。
      </p>

      <p>
        8方位すべてがXになる日が{breakdown.allDirectionsXDays}
        日あります。その日は『動かない・時期をずらす』という選択肢がそのまま出ています。
      </p>

      <p className="text-sm">
        表に凶が多く並ぶと驚きますよね。でも、数が多いことは危険が多いという意味ではありません。同じ年盤の凶が毎日ぶん数え直されているため、もともと選べる候補が少ない仕組みです。
      </p>

      <ul className="space-y-1 text-sm underline underline-offset-2">
        <li>
          <Link href="/blog/why-bad-directions-feel-frightening">
            凶の理由を『誰にでも同じ』と『自分だけ』に分けて数えた記事
          </Link>
        </li>
        <li>
          <Link href="/blog/what-this-tool-can-and-cannot-decide">
            この道具で決められること・決められないこと
          </Link>
        </li>
        <li>
          <Link href="/blog/is-there-statistical-evidence-for-houi">
            方位の吉凶に統計的な根拠はあるのか
          </Link>
        </li>
      </ul>

      <p className="text-xs opacity-80">
        九星気学の伝統的な計算による占い上の目安です。出来事を予測・保証するものではありません。
      </p>
    </section>
  );
}
