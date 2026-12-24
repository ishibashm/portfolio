export function monthlyMortgagePayment(
  principalYen: number,
  annualRatePct: number,
  years: number,
): number {
  const months = Math.max(1, Math.round(years * 12));
  const principal = Math.max(0, principalYen);
  const monthlyRate = Math.max(0, annualRatePct) / 100 / 12;
  if (monthlyRate === 0) return principal / months;
  const factor = (1 + monthlyRate) ** months;
  return (principal * monthlyRate * factor) / (factor - 1);
}

export function burdenRatio(monthlyCost: number, annualIncome: number): number {
  if (annualIncome <= 0) return 0;
  return (Math.max(0, monthlyCost) * 12 * 100) / annualIncome;
}

export function priceIncomeRatio(price: number, annualIncome: number): number {
  if (annualIncome <= 0) return 0;
  return Math.max(0, price) / annualIncome;
}

export function futureCost(
  monthlyCost: number,
  annualInflationPct: number,
  years: number,
): number {
  return (
    Math.max(0, monthlyCost) *
    (1 + Math.max(-99, annualInflationPct) / 100) ** Math.max(0, years)
  );
}

export function totalRentCost(
  monthlyRent: number,
  years: number,
  renewalMonths = 1,
): number {
  const safeYears = Math.max(0, years);
  const renewals = Math.floor(safeYears / 2);
  return Math.max(0, monthlyRent) * (safeYears * 12 + renewals * renewalMonths);
}
