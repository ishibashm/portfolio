export interface FormulaSymbol {
  readonly symbol: string;
  readonly label: string;
}

export interface Formula {
  readonly id: string;
  readonly title?: string;
  readonly latex: string;
  readonly plainExplanation: string;
  readonly symbols: ReadonlyArray<FormulaSymbol>;
}

export interface ChangelogRow {
  readonly version: string;
  readonly effectiveDate: string;
  readonly category: string;
  readonly summary: string;
  readonly reason: string;
  readonly diffFromPrevious: string;
  readonly permalink: string;
}

export interface IndicatorVersion {
  readonly version: "1.0";
  readonly publishedOn: "2026-11-29";
  readonly changelog: ReadonlyArray<ChangelogRow>;
}

export interface DataSourceRow {
  readonly name: string;
  readonly url: string;
  readonly license: string;
  readonly frequency: string;
  readonly releaseSchedule: string;
  readonly note?: string;
}

export interface ReferenceItem {
  readonly text: string;
  readonly url?: string;
}

export interface ExampleTable {
  readonly caption: string;
  readonly headers: ReadonlyArray<string>;
  readonly rows: ReadonlyArray<ReadonlyArray<string>>;
}

export interface ExampleSection {
  readonly title: string;
  readonly referenceDate?: string;
  readonly isPlaceholder?: boolean;
  readonly placeholderLabel?: string;
  readonly intro: ReadonlyArray<string>;
  readonly formulas?: ReadonlyArray<Formula>;
  readonly table?: ExampleTable;
  readonly notes?: ReadonlyArray<string>;
}

export type IndicatorId = "cp-anx-w" | "cp-anx-m";

export interface IndicatorDoc {
  readonly id: IndicatorId;
  readonly code: "CP-ANX-W" | "CP-ANX-M";
  readonly name: string;
  readonly frequency: "週次" | "月次";
  readonly abstract: ReadonlyArray<string>;
  readonly background: ReadonlyArray<string>;
  readonly dataIntro: ReadonlyArray<string>;
  readonly data: ReadonlyArray<DataSourceRow>;
  readonly method: {
    readonly paragraphs: ReadonlyArray<string>;
    readonly formulas: ReadonlyArray<Formula>;
  };
  readonly examples: ReadonlyArray<ExampleSection>;
  readonly reading: ReadonlyArray<string>;
  readonly limits: ReadonlyArray<string>;
  readonly references: {
    readonly academic: ReadonlyArray<ReferenceItem>;
    readonly dataSources: ReadonlyArray<ReferenceItem>;
  };
  readonly latestVersion: "v1.0";
  readonly versions: ReadonlyArray<IndicatorVersion>;
  readonly temporalCoverage: string;
  readonly variableMeasured: ReadonlyArray<string>;
  readonly measurementTechnique: string;
}

export interface EntranceIndicatorCard {
  readonly code: string;
  readonly name: string;
  readonly frequency: string;
  readonly oneLine: string;
  readonly href: string | null;
  readonly version: string;
}
