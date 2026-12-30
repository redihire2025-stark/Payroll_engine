import { describe, expect, it } from 'vitest';
import { professionalTaxFor } from '../rules/statutory';
import { calculateProfessionalTax } from '../rules/professionalTax';

describe('Telangana professional tax', () => {
  const tax = (grossWage: number, month = 12) => calculateProfessionalTax({ grossWage, month }, professionalTaxFor('Telangana')!).employeeAmount;
  it('follows the salary slabs', () => {
    expect([15000, 15001, 20000, 20001].map((g) => tax(g))).toEqual([0, 150, 150, 200]);
  });
  it('has no higher February amount', () => expect(tax(50000, 2)).toBe(200));
});
