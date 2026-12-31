/** Component codes mapped to the labels printed on the payslip. */
const COMPONENT_LABELS: Record<string, string> = {
  BASIC: 'Basic',
  HRA: 'House Rent Allowance',
  SPECIAL_ALLOWANCE: 'Special Allowance',
  SPECIAL: 'Special Allowance',
  CONVEYANCE: 'Conveyance Allowance',
  PERFORMANCE_BONUS: 'Performance Bonus',
  epf: 'EPF Contribution',
  esi: 'ESI',
  professional_tax: 'Professional Tax',
  tds: 'Income Tax',
  INSURANCE: 'Insurance Premium',
};

export function componentLabel(code: string): string {
  if (COMPONENT_LABELS[code]) return COMPONENT_LABELS[code];
  return code
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}
