import { PastYearNoticeText } from "@/components/houi/PastYearNoticeText";
import { yearBoardEnd } from "@/lib/houiYearStarMonths";
import { currentYearInJapan } from "@/lib/kigakuContent";

/**
 * 「この年の盤はいつまで有効か」の案内。その年のうちは何も出さず、年が明けると出る。
 * 立春の時刻は年盤の切り替えと同じ計算（solarTermsForYear）から引く。
 */
export function PastYearNotice({
  year,
  about = "",
  basePath = "/houi",
  subPath = "",
}: {
  year: number;
  about?: string;
  basePath?: "/houi" | "/calendar";
  subPath?: string;
}) {
  const end = yearBoardEnd(year);
  if (!end) return null;
  return (
    <PastYearNoticeText
      year={year}
      endsAt={end.at}
      endsLabel={end.label}
      renderedAt={end.renderedAt}
      renderedYear={currentYearInJapan()}
      about={about}
      basePath={basePath}
      subPath={subPath}
    />
  );
}
