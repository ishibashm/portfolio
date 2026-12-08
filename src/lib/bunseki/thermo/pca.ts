export const JACOBI_DEFAULT_TOLERANCE = 1e-12;
export const JACOBI_MAX_SWEEPS = 100;

export interface JacobiOptions {
  /** Off-diagonal convergence tolerance (default: 1e-12) */
  readonly tolerance?: number;
  /** Maximum number of Jacobi rotations (default: max(100, 100 * n * n)) */
  readonly maxIterations?: number;
}

export interface JacobiEigenResult {
  /** Eigenvalues sorted in descending order */
  readonly eigenvalues: readonly number[];
  /** Unit eigenvectors corresponding to eigenvalues (eigenvectors[j] is length n) */
  readonly eigenvectors: readonly (readonly number[])[];
  /** Number of Jacobi rotations performed */
  readonly iterations: number;
  /** Whether off-diagonal max fell within tolerance before maxIterations */
  readonly converged: boolean;
}

export interface Pca1Options {
  /**
   * If set (valid column index), orient PC1 sign so loadings[anchorIndex] > 0
   * when |loadings[anchorIndex]| > 1e-12. Otherwise orient so sum(loadings) >= 0.
   */
  readonly anchorIndex?: number;
}

export interface Pca1Result {
  /** PC1 score for each observation row t (score_t = sum_j loading_j * z_tj) */
  readonly scores: readonly number[];
  /** Unit PC1 loadings for each variable j (sum_j loading_j^2 = 1) */
  readonly loadings: readonly number[];
  /** Proportion of total variance explained by PC1 (0..1) */
  readonly explained: number;
  /** Largest eigenvalue of the correlation matrix */
  readonly eigenvalue: number;
  /** Correlation matrix (p x p) */
  readonly correlation: readonly (readonly number[])[];
}

/**
 * 実対称行列の固有値・固有ベクトルを古典的 Jacobi 法で求める。
 * 固有値は降順に並べ、各固有ベクトルは L2 ノルム 1 に正規化する。
 */
export function jacobiEigen(
  matrix: readonly (readonly number[])[],
  opts: JacobiOptions = {},
): JacobiEigenResult {
  const n = matrix.length;
  if (n === 0) {
    return {
      eigenvalues: [],
      eigenvectors: [],
      iterations: 0,
      converged: true,
    };
  }

  for (let i = 0; i < n; i++) {
    if (matrix[i].length !== n) {
      throw new Error("jacobiEigen: matrix must be square");
    }
    for (let j = 0; j < n; j++) {
      if (!Number.isFinite(matrix[i][j])) {
        throw new Error("jacobiEigen: matrix contains non-finite values");
      }
    }
  }

  // Validate approximate symmetry and symmetrize working copy
  const a: number[][] = Array.from({ length: n }, () =>
    new Array<number>(n).fill(0),
  );
  for (let i = 0; i < n; i++) {
    a[i][i] = matrix[i][i];
    for (let j = i + 1; j < n; j++) {
      const diff = Math.abs(matrix[i][j] - matrix[j][i]);
      if (diff > 1e-8) {
        throw new Error("jacobiEigen: matrix must be symmetric");
      }
      const sym = 0.5 * (matrix[i][j] + matrix[j][i]);
      a[i][j] = sym;
      a[j][i] = sym;
    }
  }

  // Eigenvector accumulator V initialized to identity
  const v: number[][] = Array.from({ length: n }, (_, i) => {
    const row = new Array<number>(n).fill(0);
    row[i] = 1;
    return row;
  });

  if (n === 1) {
    return {
      eigenvalues: [a[0][0]],
      eigenvectors: [[1]],
      iterations: 0,
      converged: true,
    };
  }

  const tolerance = opts.tolerance ?? JACOBI_DEFAULT_TOLERANCE;
  const maxIterations =
    opts.maxIterations ?? Math.max(100, JACOBI_MAX_SWEEPS * n * n);

  let iterations = 0;
  let converged = false;

  for (let iter = 0; iter < maxIterations; iter++) {
    let p = 0;
    let q = 1;
    let maxOff = Math.abs(a[0][1]);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const val = Math.abs(a[i][j]);
        if (val > maxOff) {
          maxOff = val;
          p = i;
          q = j;
        }
      }
    }

    if (maxOff <= tolerance) {
      converged = true;
      break;
    }

    const app = a[p][p];
    const aqq = a[q][q];
    const apq = a[p][q];

    const tau = (aqq - app) / (2 * apq);
    const t =
      tau >= 0
        ? 1 / (tau + Math.sqrt(1 + tau * tau))
        : -1 / (-tau + Math.sqrt(1 + tau * tau));
    const c = 1 / Math.sqrt(1 + t * t);
    const s = t * c;

    a[p][p] = app - t * apq;
    a[q][q] = aqq + t * apq;
    a[p][q] = 0;
    a[q][p] = 0;

    for (let k = 0; k < n; k++) {
      if (k === p || k === q) continue;
      const akp = a[k][p];
      const akq = a[k][q];
      const newP = c * akp - s * akq;
      const newQ = s * akp + c * akq;
      a[k][p] = newP;
      a[p][k] = newP;
      a[k][q] = newQ;
      a[q][k] = newQ;
    }

    for (let k = 0; k < n; k++) {
      const vkp = v[k][p];
      const vkq = v[k][q];
      v[k][p] = c * vkp - s * vkq;
      v[k][q] = s * vkp + c * vkq;
    }

    iterations += 1;
  }

  // Check convergence after final rotation if loop completed
  if (!converged) {
    let maxOff = 0;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const val = Math.abs(a[i][j]);
        if (val > maxOff) maxOff = val;
      }
    }
    if (maxOff <= tolerance) {
      converged = true;
    }
  }

  const order = Array.from({ length: n }, (_, i) => i).sort(
    (i, j) => a[j][j] - a[i][i],
  );

  const eigenvalues = order.map((idx) => a[idx][idx]);
  const eigenvectors = order.map((idx) => {
    const col = new Array<number>(n);
    let normSq = 0;
    for (let r = 0; r < n; r++) {
      col[r] = v[r][idx];
      normSq += col[r] * col[r];
    }
    const norm = Math.sqrt(normSq);
    if (norm > 0 && Number.isFinite(norm)) {
      for (let r = 0; r < n; r++) {
        col[r] /= norm;
      }
    }
    return col;
  });

  return { eigenvalues, eigenvectors, iterations, converged };
}

/**
 * 標準化済み行列 Z（T 行 × p 列）から相関行列を作り、第1主成分（PC1）を抽出する。
 * 符号は anchorIndex が指定されていればその負荷量が正になる向きを優先し、
 * それ以外は負荷量の総和が正になる向きに揃える。
 */
export function pca1(
  zMatrix: readonly (readonly number[])[],
  opts: Pca1Options = {},
): Pca1Result | null {
  const tCount = zMatrix.length;
  if (tCount < 2) return null;
  const pCount = zMatrix[0].length;
  if (pCount < 1) return null;

  for (let t = 0; t < tCount; t++) {
    if (zMatrix[t].length !== pCount) return null;
    for (let j = 0; j < pCount; j++) {
      if (!Number.isFinite(zMatrix[t][j])) return null;
    }
  }

  // Compute column means and population standard deviations to build exact correlation matrix
  const means = new Array<number>(pCount).fill(0);
  for (let t = 0; t < tCount; t++) {
    for (let j = 0; j < pCount; j++) {
      means[j] += zMatrix[t][j];
    }
  }
  for (let j = 0; j < pCount; j++) {
    means[j] /= tCount;
  }

  const sds = new Array<number>(pCount).fill(0);
  for (let t = 0; t < tCount; t++) {
    for (let j = 0; j < pCount; j++) {
      const d = zMatrix[t][j] - means[j];
      sds[j] += d * d;
    }
  }
  for (let j = 0; j < pCount; j++) {
    sds[j] = Math.sqrt(sds[j] / tCount);
    if (sds[j] === 0 || !Number.isFinite(sds[j])) {
      return null;
    }
  }

  const stdCols: number[][] = Array.from({ length: tCount }, (_, t) => {
    const row = new Array<number>(pCount);
    for (let j = 0; j < pCount; j++) {
      row[j] = (zMatrix[t][j] - means[j]) / sds[j];
    }
    return row;
  });

  const corr: number[][] = Array.from({ length: pCount }, () =>
    new Array<number>(pCount).fill(0),
  );
  for (let j = 0; j < pCount; j++) {
    corr[j][j] = 1;
    for (let k = j + 1; k < pCount; k++) {
      let sum = 0;
      for (let t = 0; t < tCount; t++) {
        sum += stdCols[t][j] * stdCols[t][k];
      }
      const r = Math.max(-1, Math.min(1, sum / tCount));
      corr[j][k] = r;
      corr[k][j] = r;
    }
  }

  const eigen = jacobiEigen(corr);
  if (
    eigen.eigenvalues.length === 0 ||
    !Number.isFinite(eigen.eigenvalues[0])
  ) {
    return null;
  }

  const eigenvalue = eigen.eigenvalues[0];
  const trace = eigen.eigenvalues.reduce((acc, v) => acc + Math.max(0, v), 0);
  if (trace <= 0 || eigenvalue <= 0) return null;

  const loadings = [...eigen.eigenvectors[0]];

  // Orient PC1 sign:
  // 1) If anchorIndex is provided and its loading is non-negligible, align it positive.
  // 2) Otherwise align sum of loadings positive (tie-break: first non-negligible loading positive).
  let flip = false;
  const anchor = opts.anchorIndex;
  if (
    anchor !== undefined &&
    Number.isInteger(anchor) &&
    anchor >= 0 &&
    anchor < pCount &&
    Math.abs(loadings[anchor]) > 1e-12
  ) {
    flip = loadings[anchor] < 0;
  } else {
    const loadingSum = loadings.reduce((acc, v) => acc + v, 0);
    if (Math.abs(loadingSum) > 1e-12) {
      flip = loadingSum < 0;
    } else {
      const firstNonZero = loadings.find((v) => Math.abs(v) > 1e-12);
      if (firstNonZero !== undefined && firstNonZero < 0) {
        flip = true;
      }
    }
  }

  if (flip) {
    for (let j = 0; j < pCount; j++) {
      loadings[j] = -loadings[j];
    }
  }

  const scores = new Array<number>(tCount);
  for (let t = 0; t < tCount; t++) {
    let s = 0;
    for (let j = 0; j < pCount; j++) {
      s += loadings[j] * zMatrix[t][j];
    }
    scores[t] = s;
  }

  const explained = Math.max(0, Math.min(1, eigenvalue / trace));

  return {
    scores,
    loadings,
    explained,
    eigenvalue,
    correlation: corr,
  };
}
