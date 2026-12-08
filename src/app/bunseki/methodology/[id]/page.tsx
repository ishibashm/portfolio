import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { IndicatorArticle } from "@/components/bunseki/IndicatorArticle";
import { METHODOLOGY_BASE } from "@/lib/bunseki/methodologyConfig";
import { getIndicator, INDICATOR_IDS } from "@/lib/bunseki/methodologyContent";
import { INDEXED_ROBOTS } from "@/lib/siteStructure";
import { pageOpenGraph } from "@/lib/siteUrl";

export function generateStaticParams() {
  return INDICATOR_IDS.map((id) => ({ id }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const doc = getIndicator(id.toLowerCase());
  if (!doc) return {};

  const title = `${doc.name}（${doc.code}）定義と計算方法`;
  const description = doc.abstract[0];
  const path = `${METHODOLOGY_BASE}/${doc.id}`;
  const publishedOn = doc.versions[0].publishedOn;

  return {
    title,
    description,
    alternates: { canonical: path },
    robots: INDEXED_ROBOTS,
    openGraph: pageOpenGraph(path, title, description, {
      type: "article",
      publishedTime: publishedOn,
      modifiedTime: publishedOn,
    }),
  };
}

export default async function IndicatorLatestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const lower = id.toLowerCase();
  if (id !== lower && getIndicator(lower)) {
    permanentRedirect(`${METHODOLOGY_BASE}/${lower}`);
  }

  const doc = getIndicator(id);
  if (!doc) {
    notFound();
  }

  return (
    <IndicatorArticle
      doc={doc}
      version={doc.latestVersion}
      isVersionedUrl={false}
    />
  );
}
