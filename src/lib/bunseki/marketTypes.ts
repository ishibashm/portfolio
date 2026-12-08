export type Obs = {
  readonly date: string /* YYYY-MM-DD */;
  readonly value: number;
};

export type SeriesId =
  | "usdjpy"
  | "jp10y"
  | "us10y"
  | "cot-vix"
  | "cot-es"
  | "cot-jpy";

export type FetchResult<T> =
  | { ok: true; data: T }
  | { ok: false; reason: string };

export interface CotRow {
  readonly date: string;
  readonly oi: number;
  readonly long: number;
  readonly short: number;
}

export type CotCode = "1170E1" | "13874A" | "097741";
