import { notFound } from "next/navigation";
import { contentYears } from "@/lib/kigakuContent";
import { OG_HEIGHT, OG_WIDTH, ogImage } from "@/lib/og/card";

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
  if (!/^\d{4}$/.test(yearParam) || !contentYears().includes(year)) notFound();
  return ogImage({
    eyebrow: "本命星別一覧",
    title: `${year}年の吉方位・凶方位`,
  });
}
