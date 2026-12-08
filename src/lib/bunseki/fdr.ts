export const DEFAULT_FDR_Q = 0.05;

export interface BenjaminiHochbergResult {
  /** 目標とする偽発見率（既定 0.05） */
  readonly q: number;
  /** 同時に検定した仮説の数 */
  readonly m: number;
  /** 単調化した BH 調整済み q 値（元の入力順） */
  readonly adjustedQ: readonly number[];
  /** 各仮説が棄却（adjustedQ <= q）されたか（元の入力順） */
  readonly rejected: readonly boolean[];
  /** 棄却された仮説の件数 */
  readonly rejectedCount: number;
  /** BH しきい値 (k* / m) * q（棄却 0 件のときは 0） */
  readonly threshold: number;
}

export interface CorrectionCandidate {
  readonly label: string;
  readonly p: number;
}

export interface CorrectionComparisonItem {
  readonly label: string;
  readonly p: number;
  readonly bonferroni: boolean;
  readonly fdr: boolean;
  readonly adjustedQ: number;
}

export interface EventComparisonsLike {
  readonly rows: readonly {
    readonly event: { readonly label: string };
    readonly available: boolean;
    readonly byTarget: Readonly<
      Record<
        string,
        {
          readonly welchP: number | null;
          readonly permP: number | null;
        } | null
      >
    >;
  }[];
}

const TARGET_LABEL: Readonly<Record<string, string>> = {
  usdjpy: "ドル円",
  us10y: "米国10年債",
  jp10y: "日本10年債",
};

const TARGET_ORDER: readonly string[] = ["usdjpy", "us10y", "jp10y"];

function clampProbability(p: number): number {
  if (!Number.isFinite(p)) return 1;
  return Math.max(0, Math.min(1, p));
}

/**
 * Benjamini–Hochberg 法による FDR（偽発見率）多重比較補正。
 * p 値を昇順に並べ、右から累積最小値を取って単調化した調整済み q 値を返す。
 * 調整済み q 値が q 以下の仮説を棄却とする。
 */
export function benjaminiHochberg(
  pvalues: readonly number[],
  q: number = DEFAULT_FDR_Q,
): BenjaminiHochbergResult {
  const m = pvalues.length;
  if (m === 0) {
    return {
      q,
      m: 0,
      adjustedQ: [],
      rejected: [],
      rejectedCount: 0,
      threshold: 0,
    };
  }

  const indexed = pvalues.map((raw, idx) => ({
    idx,
    p: clampProbability(raw),
  }));
  indexed.sort((a, b) => (a.p !== b.p ? a.p - b.p : a.idx - b.idx));

  const sortedQ = new Array<number>(m);
  let runningMin = 1;
  for (let rank = m; rank >= 1; rank--) {
    const rawQ = (indexed[rank - 1].p * m) / rank;
    if (rawQ < runningMin) {
      runningMin = rawQ;
    }
    sortedQ[rank - 1] = Math.max(0, Math.min(1, runningMin));
  }

  const adjustedQ = new Array<number>(m);
  const rejected = new Array<boolean>(m);
  let kStar = 0;

  for (let i = 0; i < m; i++) {
    const adj = sortedQ[i];
    const isRejected = adj <= q;
    adjustedQ[indexed[i].idx] = adj;
    rejected[indexed[i].idx] = isRejected;
    if (isRejected) {
      kStar = i + 1;
    }
  }

  const threshold = kStar > 0 ? (kStar / m) * q : 0;

  return {
    q,
    m,
    adjustedQ,
    rejected,
    rejectedCount: kStar,
    threshold,
  };
}

function extractCandidates(
  input: EventComparisonsLike | readonly CorrectionCandidate[],
): CorrectionCandidate[] {
  if (Array.isArray(input)) {
    return input
      .filter((c) => Number.isFinite(c.p))
      .map((c) => ({ label: c.label, p: clampProbability(c.p) }));
  }

  const comparisons = input as EventComparisonsLike;
  const out: CorrectionCandidate[] = [];
  for (const row of comparisons.rows) {
    if (!row.available) continue;
    const keys = [
      ...TARGET_ORDER.filter((k) =>
        Object.prototype.hasOwnProperty.call(row.byTarget, k),
      ),
      ...Object.keys(row.byTarget).filter((k) => !TARGET_ORDER.includes(k)),
    ];
    for (const tid of keys) {
      const comp = row.byTarget[tid];
      if (!comp) continue;
      const p = comp.permP ?? comp.welchP;
      if (p === null || !Number.isFinite(p)) continue;
      const targetLabel = TARGET_LABEL[tid] ?? tid;
      out.push({
        label: `${row.event.label} × ${targetLabel}`,
        p: clampProbability(p),
      });
    }
  }
  return out;
}

/**
 * 同じ比較一覧に対して従来の Bonferroni（p < alpha / m）と
 * FDR（Benjamini–Hochberg、adjustedQ <= alpha）の判定を並べて返す。
 */
export function compareCorrections(
  comparisons: EventComparisonsLike | readonly CorrectionCandidate[],
  alpha: number = DEFAULT_FDR_Q,
): CorrectionComparisonItem[] {
  const candidates = extractCandidates(comparisons);
  const m = candidates.length;
  if (m === 0) return [];

  const bh = benjaminiHochberg(
    candidates.map((c) => c.p),
    alpha,
  );
  const bonfCutoff = alpha / m;

  return candidates.map((c, i) => ({
    label: c.label,
    p: c.p,
    bonferroni: c.p < bonfCutoff,
    fdr: bh.rejected[i],
    adjustedQ: bh.adjustedQ[i],
  }));
}
