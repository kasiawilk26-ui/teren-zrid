import { describe, it, expect } from 'vitest';
import { nextPhotoNumber, expandPhotoNumbers } from '../src/lib/photoNumbers.js';

describe('następny numer zdjęcia', () => {
  it('+1 z zachowaniem zer i przedrostka', () => {
    expect(nextPhotoNumber('DSC_0123')).toBe('DSC_0124');
    expect(nextPhotoNumber('0042')).toBe('0043');
    expect(nextPhotoNumber('IMG_0099')).toBe('IMG_0100');
    expect(nextPhotoNumber('P1010009')).toBe('P1010010');
    expect(nextPhotoNumber('DSC_9999')).toBe('DSC_0001');
    expect(nextPhotoNumber('_MG_0007.CR3'.replace(/\.CR3$/, ''))).toBe('_MG_0008');
    expect(nextPhotoNumber('bez numeru')).toBe('');
  });
});

describe('zakresy numerów', () => {
  it('pojedynczy i lista', () => {
    expect(expandPhotoNumbers('DSC_0123')).toEqual({ list: ['DSC_0123'], error: '' });
    expect(expandPhotoNumbers('DSC_0123, DSC_0130; 0200').list).toEqual(['DSC_0123', 'DSC_0130', '0200']);
    expect(expandPhotoNumbers('  ').list).toEqual([]);
  });
  it('od–do w różnych zapisach', () => {
    expect(expandPhotoNumbers('DSC_0123-0126').list).toEqual(['DSC_0123', 'DSC_0124', 'DSC_0125', 'DSC_0126']);
    expect(expandPhotoNumbers('DSC_0123 – DSC_0125').list).toEqual(['DSC_0123', 'DSC_0124', 'DSC_0125']);
    expect(expandPhotoNumbers('DSC_0129-31').list).toEqual(['DSC_0129', 'DSC_0130', 'DSC_0131']);
    expect(expandPhotoNumbers('98-101').list).toEqual(['98', '99', '100', '101']);
    expect(expandPhotoNumbers('IMG-0005').list).toEqual(['IMG-0005']);
  });
  it('błędy', () => {
    expect(expandPhotoNumbers('DSC_0130-0120').error).toMatch(/mniejszy/);
    expect(expandPhotoNumbers('DSC_0001-IMG_0005').error).toMatch(/przedrostki/);
    expect(expandPhotoNumbers('1-1000').error).toMatch(/Za dużo/);
  });
});
