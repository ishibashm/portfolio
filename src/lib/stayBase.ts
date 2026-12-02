/**
 * 移動先が次の移動の起点（太極）になるかの規則。
 *
 * 「引越し先に 75 日以上住むと、そこが新しい拠点になる」。75 日に満たない
 * 移動は、次の移動も元の起点から測る。**目的が長期移住（MIGRATION）の
 * ときだけ。**旅行（TRAVEL）は何日いても起点を動かさない。
 *
 * 以前はシミュレータの頁に `purpose === "MIGRATION" && stayDuration >= 75`
 * と直に書いてあり、記事（does-a-lucky-move-cancel-an-unlucky-move・
 * guideContent）の「75 日」と突き合わせる口が無かった。ここに置いて
 * 記事の主張を検査で固定する（blogLuckyMoveCancelClaims）。
 *
 * 日数（45・60・75・90 日）には流派による説がある。このサイトは 75 日。
 */
export const BASE_STAY_DAYS = 75;

export function baseMovesAfter(purpose: string, stayDays: number): boolean {
  return purpose === "MIGRATION" && stayDays >= BASE_STAY_DAYS;
}

/**
 * 目的が「短期旅行」のまま、滞在が {@link BASE_STAY_DAYS} 日以上になっている
 * ステップへの注意書き。
 *
 * 計算（{@link baseMovesAfter}）は旅行を何日いても起点に数えないので、
 * 「拠点が定住してしまう」とは言わない。言うのは「この計算では拠点を
 * 動かしていない」ことと、長く暮らすなら長期移住で入れ直すこと。
 * 日数に流派の差があること（45・60・75・90 日）も添える。
 *
 * 条件は baseMovesAfter と対になっていて、旅行で日数が基準以上のときだけ
 * 文を返す。長期移住や基準未満では null。
 */
export function longTravelStayNotice(
  purpose: string,
  stayDays: number,
): { title: string; body: string } | null {
  if (purpose !== "TRAVEL" || stayDays < BASE_STAY_DAYS) return null;
  return {
    title: "【旅行として扱っています】",
    body: `目的が「短期旅行」で、滞在が${stayDays}日（${BASE_STAY_DAYS}日以上）になっています。旅行として扱っているので、この計算では拠点を動かしていません。次の移動も元の拠点から測ります。${BASE_STAY_DAYS}日以上暮らす予定なら、目的を「長期移住」にして入れ直してください。なお、拠点が移る日数は流派により45・60・75・90日と説が分かれ、この画面は${BASE_STAY_DAYS}日で計算します。`,
  };
}

/**
 * 目的が「長期移住」なのに、滞在が {@link BASE_STAY_DAYS} 日に満たない
 * ステップへの注意書き。
 *
 * 計算（{@link baseMovesAfter}）は、この条件では拠点を動かさない。
 * 文は「この地に移転しません」と、起点にするにはあと何日要るかを言う。
 * 表示側は日数を <strong> で囲む（Markdown の ** はここでは効かない）。
 *
 * 条件は baseMovesAfter と対で、長期移住かつ基準未満のときだけ返す。
 */
export function shortMigrationStayNotice(
  purpose: string,
  stayDays: number,
): { title: string; stayDays: number; remainingDays: number } | null {
  if (purpose !== "MIGRATION" || stayDays >= BASE_STAY_DAYS) return null;
  return {
    title: "【拠点未確定アラート】",
    stayDays,
    remainingDays: BASE_STAY_DAYS - stayDays,
  };
}
