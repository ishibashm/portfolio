import Link from "next/link";
import { risshunLabel } from "@/lib/houiYearStarMonths";

/**
 * 年まとめ（/houi/{年}）と本命星別（/houi/{年}/{星}）に置く
 * 「この表の計算ルール・出典・更新日」。
 *
 * 読む人と検索・AI の両方が「何を基準に、いつの値か」を頁の中で確かめられる
 * ようにする（E-E-A-T の補い）。書いてあるのは頁の計算が実際に使っている
 * 決まりだけ（立春・節入り・真北・出発地）。効果の保証は書かない。
 *
 * section ではなく aside にしてある。年まとめの検査が「section ul > li」を
 * 本命星のカード 9 枚として数えるので、section の中に ul を置くと数が狂う。
 */
export function HouiCalcRules({
  year,
  modifiedOn,
}: {
  year: number;
  /** 本文と構造化データを見直した日（YYYY-MM-DD）。ビルド時刻にはしない */
  modifiedOn: string;
}) {
  const [y, m, d] = modifiedOn.split("-").map(Number);
  return (
    <aside
      aria-labelledby="houi-calc-rules-heading"
      data-testid="houi-calc-rules"
      className="mt-10 rounded-2xl border border-theme-border bg-theme-surface p-5"
    >
      <h2
        id="houi-calc-rules-heading"
        className="text-base font-bold font-serif text-ink"
      >
        この表の計算ルールと出典
      </h2>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-ink">
        <li>
          判定は一般的な九星気学の年盤・月盤によります（このサイトの独自モデルではありません）。
        </li>
        <li>
          {year}年の年盤は立春の{risshunLabel(year)}
          （日本時間・計算値）に切り替わります。1月1日から立春の前までは
          {year - 1}年の年盤を使います。
        </li>
        <li>
          月盤は暦の1日ではなく節入り（毎月5〜8日ごろ）で切り替わります。月別の表の「1月」は1月の節入りから2月の節入りの前日までです。
        </li>
        <li>
          方位は今の住まい（出発地）から見た向きで、真北を基準にしています。方位磁針の北（磁北）とは数度ずれます。
        </li>
        <li>
          節気の時刻は太陽黄経から求めた計算値で、公式の暦と数分の差があり得ます。家賃相場と空き家率は総務省統計局「住宅・土地統計調査」（e-Stat）の公表値で、
          <Link
            href="/houi/pref"
            className="underline hover:text-slate-600 dark:hover:text-ink-muted"
          >
            都道府県別の家賃相場と空き家率
          </Link>
          に出典とともに載せています。
        </li>
        <li>方位の吉凶は占い上の目安で、効果を保証するものではありません。</li>
      </ul>
      <p className="mt-3 text-xs text-ink-muted">
        最終更新：
        <time dateTime={modifiedOn}>
          {y}年{m}月{d}日
        </time>
      </p>
    </aside>
  );
}
