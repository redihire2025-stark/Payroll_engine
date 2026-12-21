import { describe, expect, it } from 'vitest';
import { MAX_LETTER_BYTES, validateLetterFile } from '../letterService';

describe('validateLetterFile', () => {
  it('accepts a PDF', () => {
    expect(validateLetterFile({ name: 'increment.pdf', type: 'application/pdf', size: 50_000 })).toBeNull();
  });
  it('accepts a PDF whose type is blank but name ends in .pdf', () => {
    expect(validateLetterFile({ name: 'Increment.PDF', type: '', size: 1000 })).toBeNull();
  });
  it('rejects other file types', () => {
    expect(validateLetterFile({ name: 'letter.docx', type: 'application/msword', size: 1000 })).toMatch(/PDF/);
    expect(validateLetterFile({ name: 'photo.png', type: 'image/png', size: 1000 })).toMatch(/PDF/);
  });
  it('rejects an empty file', () => {
    expect(validateLetterFile({ name: 'a.pdf', type: 'application/pdf', size: 0 })).toMatch(/empty/);
  });
  it('rejects a file over 10 MB', () => {
    expect(validateLetterFile({ name: 'a.pdf', type: 'application/pdf', size: MAX_LETTER_BYTES + 1 })).toMatch(/10 MB/);
    expect(validateLetterFile({ name: 'a.pdf', type: 'application/pdf', size: MAX_LETTER_BYTES })).toBeNull();
  });
});
