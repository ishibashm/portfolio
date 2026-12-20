/**
 * 引越し見積もりの PR 枠の受け皿（P0-4 で中身を入れる）。
 *
 * 置き場所は「方位と時期を確かめた後、実際に引越しを頼む段階」の 1 か所だけ
 * （本命星別ページの「引越しに向く月と方位」の直後）。冒頭の答えや月別表の
 * 前後には置かない。
 *
 * **いまは何も描かない。**提携先のタグ（A8.net）がまだ届いていないので、
 * 広告リンクは 1 つも入れていない。P0-4 で `MOVING_QUOTE_PR_OFFERS` に
 * 中身を入れると、ここに「PR」表記と rel="sponsored" 付きで出る。
 * 地域の切り替え（1都3県／それ以外）は P0-4 で <button> を使って足す
 * （URL のパラメータは増やさない）。
 */
export interface MovingQuotePrOffer {
  /** 表示名（例：引越し見積もりの比較） */
  label: string;
  /** 提携先から受け取ったリンク。手で組み立てない */
  href: string;
  /** 対象地域の説明（例：全国） */
  area: string;
}

/** P0-4 でタグが届くまで空のまま。 */
export const MOVING_QUOTE_PR_OFFERS: readonly MovingQuotePrOffer[] = [];

export function MovingQuotePrSlot({
  offers = MOVING_QUOTE_PR_OFFERS,
}: {
  offers?: readonly MovingQuotePrOffer[];
}) {
  if (offers.length === 0) return null;
  return (
    <aside
      aria-label="広告"
      data-testid="moving-quote-pr-slot"
      className="mt-8 rounded-2xl border border-theme-border bg-theme-surface p-5"
    >
      <p className="text-xs font-bold text-ink-muted">PR（広告）</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {offers.map((offer) => (
          <a
            key={offer.href}
            href={offer.href}
            rel="sponsored noopener"
            target="_blank"
            className="inline-flex flex-col rounded-xl border border-theme-border px-4 py-2 text-sm font-bold text-accent hover:border-accent"
          >
            {offer.label}
            <span className="text-xs font-normal text-ink-muted">
              {offer.area}
            </span>
          </a>
        ))}
      </div>
    </aside>
  );
}
