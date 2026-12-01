/** PostgreSQL percentile_cont と同じ線形補間。 */
export function continuousPercentile(
  values: readonly number[],
  p: number,
): number | null {
  if (!values.length) return null;
  if (p < 0 || p > 1) throw new RangeError("p は 0〜1 で指定してください。");
  const sorted = [...values].sort((a, b) => a - b);
  return continuousPercentileSorted(sorted, p);
}

export function continuousPercentileSorted(
  sorted: readonly number[],
  p: number,
): number {
  const position = (sorted.length - 1) * p;
  const lower = Math.floor(position);
  const fraction = position - lower;
  return (
    sorted[lower] +
    (sorted[Math.min(lower + 1, sorted.length - 1)] - sorted[lower]) * fraction
  );
}
