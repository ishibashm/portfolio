/** 財務省・法人企業統計の定義による人件費（入力と出力の単位は同じ）。 */
export function corporatePersonnelCost(parts: {
  directorsPay: number;
  directorsBonus: number;
  employeesPay: number;
  employeesBonus: number;
  welfareCost: number;
}): number {
  return (
    parts.directorsPay +
    parts.directorsBonus +
    parts.employeesPay +
    parts.employeesBonus +
    parts.welfareCost
  );
}

/** 財務省の定義による労働分配率（人件費 ÷ 付加価値 × 100）。 */
export function corporateLaborSharePct(
  personnelCost: number,
  valueAdded: number,
): number | null {
  if (!Number.isFinite(personnelCost) || !Number.isFinite(valueAdded)) {
    return null;
  }
  if (valueAdded === 0) return null;
  return (personnelCost / valueAdded) * 100;
}

/**
 * 日銀「貸出先別貸出金」の総貸出から、地方公共団体、個人の住宅・消費等、
 * 海外円借款等を除いて国内民間企業向けを得る。入力と出力の単位は億円。
 */
export function privateBusinessLoans100MYen(input: {
  total: number;
  localGovernment: number;
  personalNonBusiness: number;
  overseasYenLoans: number;
}): number {
  return (
    input.total -
    input.localGovernment -
    input.personalNonBusiness -
    input.overseasYenLoans
  );
}
