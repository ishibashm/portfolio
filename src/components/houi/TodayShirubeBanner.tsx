/**
 * しるべが手を振る「今日の吉方位と時間」の横断幕。
 * 元は /houi/today 先頭（#1856）。ホームの天気の下へ移した。
 */
export function TodayShirubeBanner({
  sizes,
  priority = false,
  round = false,
}: {
  sizes: string;
  priority?: boolean;
  /**
   * 丸い小さなアイコンとして出す（ホームの見出しの右端）。同じ絵の
   * しるべの顔のあたりを切り出す。大きさは属性とインラインでも決める
   */
  round?: boolean;
}) {
  const picture = (
    <picture>
      <source
        type="image/avif"
        srcSet="/today/banner-480.avif 480w, /today/banner-960.avif 960w"
        sizes={sizes}
      />
      <img
        src="/today/banner-960.webp"
        srcSet="/today/banner-480.webp 480w, /today/banner-960.webp 960w"
        sizes={sizes}
        alt="朝焼けの空の下で手を振るしるべと、方位の絵"
        width={960}
        height={435}
        {...(priority
          ? { fetchPriority: "high" as const }
          : { loading: "lazy" as const })}
        decoding="async"
        {...(round
          ? {
              // 絵の左寄りにいるしるべの顔が丸の中に来るよう、大きめに置いてずらす
              style: {
                width: 220,
                height: 100,
                maxWidth: "none",
                marginLeft: -20,
                marginTop: -4,
              },
            }
          : {})}
        className={round ? "block" : "h-auto w-full rounded-2xl"}
      />
    </picture>
  );
  if (!round) return picture;
  return (
    <span
      className="block overflow-hidden rounded-full border border-theme-gold"
      style={{ width: 48, height: 48 }}
    >
      {picture}
    </span>
  );
}
