import { describe, expect, it } from 'vitest';
import { resolveAmounts, type ComponentRule } from '../resolve';

const rule = (id: string, valueType: ComponentRule['valueType'], value: number, of: string | null = null): ComponentRule => ({
  salaryComponentId: id, type: 'earning', isStatutory: false, valueType, value, percentageOfComponentId: of,
});
const structure = [rule('basic', 'ctc_percentage', 40), rule('hra', 'percentage', 40, 'basic'), rule('special', 'balance', 0)];

describe('resolveAmounts', () => {
  it('follows the CTC', () => {
    expect(resolveAmounts(structure, 600000).amounts).toEqual([20000, 8000, 22000]);
    expect(resolveAmounts(structure, 1200000).amounts).toEqual([40000, 16000, 44000]);
  });
  it('leaves fixed structures unchanged whatever the CTC is', () => {
    const fixed = [rule('basic', 'amount', 30000), rule('hra', 'percentage', 40, 'basic')];
    expect(resolveAmounts(fixed, 1).amounts).toEqual([30000, 12000]);
  });
  it('reports when the other components exceed the CTC', () => {
    expect(resolveAmounts([rule('a', 'amount', 60000), rule('b', 'balance', 0)], 600000)).toEqual({ amounts: [60000, 0], shortfall: 10000 });
  });
});
