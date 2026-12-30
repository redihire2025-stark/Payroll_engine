// Turns a structure's rules into monthly amounts for one employee's CTC. Pure.

export type ValueType = 'amount' | 'percentage' | 'ctc_percentage' | 'balance';

export interface ComponentRule {
  salaryComponentId: string;
  type: 'earning' | 'deduction' | 'employer_contribution';
  isStatutory: boolean;
  valueType: ValueType;
  value: number;
  percentageOfComponentId: string | null;
}

/**
 * 'balance' is whatever is left of CTC / 12 after the other earnings. Employer
 * PF and ESI are not subtracted: if the CTC includes them, use percentages
 * that leave room instead. shortfall > 0 means the others exceed the CTC.
 */
export function resolveAmounts(rules: ComponentRule[], annualCtc: number): { amounts: number[]; shortfall: number } {
  const monthly = Math.round(annualCtc / 12);
  const byId = new Map<string, number>();
  const amounts = rules.map((r) => {
    const v = r.valueType === 'amount' ? r.value : r.valueType === 'ctc_percentage' ? Math.round((monthly * r.value) / 100) : 0;
    if (r.valueType === 'amount' || r.valueType === 'ctc_percentage') byId.set(r.salaryComponentId, v);
    return v;
  });
  rules.forEach((r, i) => {
    if (r.valueType !== 'percentage') return;
    amounts[i] = Math.round((byId.get(r.percentageOfComponentId ?? '') ?? 0) * (r.value / 100));
    byId.set(r.salaryComponentId, amounts[i]);
  });
  const balanceAt = rules.findIndex((r) => r.valueType === 'balance');
  if (balanceAt < 0) return { amounts, shortfall: 0 };
  const others = rules.reduce((s, r, i) => (i !== balanceAt && r.type === 'earning' && !r.isStatutory ? s + amounts[i] : s), 0);
  amounts[balanceAt] = Math.max(0, monthly - others);
  return { amounts, shortfall: Math.max(0, others - monthly) };
}
