import { describe, expect, it } from 'vitest';
import { LWF_DEFAULT, lwfApplies } from '../rules/lwf';

const on = { ...LWF_DEFAULT, enabled: true, exempt: ['boss'] };
const person = { id: 'a', employmentType: 'full_time', joinedOn: '2025-04-01' };

describe('lwfApplies', () => {
  it('is off by default', () => expect(lwfApplies(LWF_DEFAULT, person, '2026-12-31')).toBe(false));
  it('applies in December only', () => {
    expect(lwfApplies(on, person, '2026-12-31')).toBe(true);
    expect(lwfApplies(on, person, '2026-11-30')).toBe(false);
  });
  it('leaves out exempt, part-time, intern and very new employees', () => {
    expect(lwfApplies(on, { ...person, id: 'boss' }, '2026-12-31')).toBe(false);
    expect(lwfApplies(on, { ...person, employmentType: 'part_time' }, '2026-12-31')).toBe(false);
    expect(lwfApplies(on, { ...person, employmentType: 'intern' }, '2026-12-31')).toBe(false);
    expect(lwfApplies(on, { ...person, joinedOn: '2026-12-10' }, '2026-12-31')).toBe(false);
  });
});
