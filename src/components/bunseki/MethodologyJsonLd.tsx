import { METHODOLOGY_POLICY } from "@/lib/bunseki/methodologyConfig";
import { SITE_URL } from "@/lib/siteUrl";

function JsonLdScript({ data }: { data: unknown }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, "\\u003c"),
      }}
    />
  );
}

export interface BreadcrumbItem {
  readonly name: string;
  readonly path: string;
}

export interface MethodologyJsonLdProps {
  readonly headline: string;
  readonly name: string;
  readonly description: string;
  readonly path: string;
  readonly version: string;
  readonly datePublished: string;
  readonly dateModified: string;
  readonly citations?: ReadonlyArray<string>;
  readonly isBasedOn?: ReadonlyArray<string>;
  readonly breadcrumbs: ReadonlyArray<BreadcrumbItem>;
  readonly dataset?: {
    readonly alternateName: string;
    readonly identifier: string;
    readonly measurementTechnique: string;
    readonly variableMeasured: ReadonlyArray<string>;
    readonly temporalCoverage: string;
    readonly citations: ReadonlyArray<string>;
  };
}

export function MethodologyJsonLd({
  headline,
  name,
  description,
  path,
  version,
  datePublished,
  dateModified,
  citations,
  isBasedOn,
  breadcrumbs,
  dataset,
}: MethodologyJsonLdProps) {
  const orgRef = { "@id": `${SITE_URL}/#organization` };
  const pageUrl = `${SITE_URL}${path}`;
  const licenseUrl =
    METHODOLOGY_POLICY.license ??
    `${SITE_URL}${METHODOLOGY_POLICY.licenseFallbackUrl}`;

  const techArticle = {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline,
    name,
    description,
    version,
    inLanguage: "ja",
    url: pageUrl,
    mainEntityOfPage: { "@type": "WebPage", "@id": pageUrl },
    datePublished,
    dateModified,
    author: orgRef,
    publisher: orgRef,
    isAccessibleForFree: true,
    license: licenseUrl,
    ...(citations && citations.length > 0 ? { citation: citations } : {}),
    ...(isBasedOn && isBasedOn.length > 0 ? { isBasedOn } : {}),
  };

  const breadcrumbList = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: breadcrumbs.map((item, idx) => ({
      "@type": "ListItem",
      position: idx + 1,
      name: item.name,
      item: `${SITE_URL}${item.path}`,
    })),
  };

  const datasetNode = dataset
    ? {
        "@context": "https://schema.org",
        "@type": "Dataset",
        name,
        alternateName: dataset.alternateName,
        identifier: dataset.identifier,
        version,
        description,
        url: pageUrl,
        datePublished,
        dateModified,
        inLanguage: "ja",
        isAccessibleForFree: true,
        creator: orgRef,
        publisher: orgRef,
        license: licenseUrl,
        measurementTechnique: dataset.measurementTechnique,
        variableMeasured: dataset.variableMeasured,
        temporalCoverage: dataset.temporalCoverage,
        citation: dataset.citations,
      }
    : null;

  return (
    <>
      <JsonLdScript data={techArticle} />
      {datasetNode ? <JsonLdScript data={datasetNode} /> : null}
      <JsonLdScript data={breadcrumbList} />
    </>
  );
}
