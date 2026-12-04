import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { IndicatorArticle } from "@/components/bunseki/IndicatorArticle";
import {
  METHODOLOGY_BASE,
  METHODOLOGY_POLICY,
} from "@/lib/bunseki/methodologyConfig";
import {
  getIndicator,
  INDICATOR_IDS,
  isKnownVersion,
} from "@/lib/bunseki/methodologyContent";
import { INDEXED_ROBOTS, NOINDEX_ROBOTS } from "@/lib/siteStructure";
import { pageOpenGraph } from "@/lib/siteUrl";

export function generateStaticParams() {
  const params: Array<{ id: string; version: string }> = [];
  for (const id of INDICATOR_IDS) {
    const doc = getIndicator(id);
    if (!doc) continue;
    for (const v of doc.versions) {
      params.push({ id, version: `v${v.version}` });
    }
  }
  return params;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string; version: string }>;
}): Promise<Metadata> {
  const { id, version } = await params;
  if (!isKnownVersion(id, version)) return {};
  const doc = getIndicator(id);
  if (!doc) return {};

  const isCurrent = version === doc.latestVersion;
  const latestPath = `${METHODOLOGY_BASE}/${doc.id}`;
  const versionedPath = `${METHODOLOGY_BASE}/${doc.id}/${version}`;
  const canonical = isCurrent ? latestPath : versionedPath;
  const robots = isCurrent
    ? NOINDEX_ROBOTS
    : METHODOLOGY_POLICY.supersededVersionRobots === "noindex"
      ? NOINDEX_ROBOTS
      : INDEXED_ROBOTS;

  const title = `${doc.name}（${doc.code}）定義と計算方法（${version}）`;
  const description = doc.abstract[0];
  const publishedOn =
    doc.versions.find((v) => `v${v.version}` === version)?.publishedOn ??
    doc.versions[0].publishedOn;

  return {
    title,
    description,
    alternates: { canonical },
    robots,
    openGraph: pageOpenGraph(versionedPath, title, description, {
      type: "article",
      publishedTime: publishedOn,
      modifiedTime: publishedOn,
    }),
  };
}

export default async function IndicatorVersionedPage({
  params,
}: {
  params: Promise<{ id: string; version: string }>;
}) {
  const { id, version } = await params;
  if (!isKnownVersion(id, version)) {
    notFound();
  }
  const doc = getIndicator(id);
  if (!doc) {
    notFound();
  }

  return <IndicatorArticle doc={doc} version={version} isVersionedUrl={true} />;
}
