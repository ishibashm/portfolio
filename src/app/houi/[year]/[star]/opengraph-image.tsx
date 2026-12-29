import { notFound } from "next/navigation";
import { houiPublishedYears } from "@/lib/houiCanonicalPath";
import { STAR_NAMES, STARS } from "@/lib/kigakuContent";
import { HOUI_OG_CATEGORY, OG_HEIGHT, OG_WIDTH, ogImage } from "@/lib/og/card";

export const alt = "本命星の吉方位・凶方位";
export const size = { width: OG_WIDTH, height: OG_HEIGHT };
export const contentType = "image/png";
export const runtime = "nodejs";

export default async function Image({
  params,
}: {
  params: Promise<{ year: string; star: string }>;
}) {
  const { year: yearParam, star: starParam } = await params;
  const year = parseInt(yearParam, 10);
  const star = parseInt(starParam, 10);
  if (!houiPublishedYears().includes(year) || !STARS.includes(star)) notFound();
  const name = STAR_NAMES[star];
  if (!name) notFound();
  // C 案の見本（2027年 / 三碧木星の吉方位・凶方位）に合わせ、年で改行する。
  return ogImage({
    eyebrow: HOUI_OG_CATEGORY,
    title: `${year}年\n${name}の吉方位・凶方位`,
  });
}
