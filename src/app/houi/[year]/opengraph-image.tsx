import { notFound } from "next/navigation";
import { houiPublishedYears } from "@/lib/houiCanonicalPath";
import { HOUI_OG_CATEGORY, OG_HEIGHT, OG_WIDTH, ogImage } from "@/lib/og/card";

export const alt = "九星気学の本命星別・吉方位と凶方位";
export const size = { width: OG_WIDTH, height: OG_HEIGHT };
export const contentType = "image/png";
export const runtime = "nodejs";

export default async function Image({
  params,
}: {
  params: Promise<{ year: string }>;
}) {
  const { year: yearParam } = await params;
  const year = Number(yearParam);
  if (!/^\d{4}$/.test(yearParam) || !houiPublishedYears().includes(year))
    notFound();
  // C 案の見本（2027年 / 吉方位早見表）に合わせ、年で改行する。補足は出さない。
  return ogImage({
    eyebrow: HOUI_OG_CATEGORY,
    title: `${year}年\n吉方位早見表`,
  });
}
