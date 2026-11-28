import { describe, it, expect } from 'vitest';
import { appendPhrase } from '../src/components/QuickPhrases.jsx';

describe('szybkie opisy', () => {
  it('pierwsza fraza z wielkiej litery, kolejne po przecinku', () => {
    expect(appendPhrase('', 'ogrodzenie z siatki')).toBe('Ogrodzenie z siatki');
    expect(appendPhrase('Ogrodzenie z siatki', 'brama wjazdowa')).toBe('Ogrodzenie z siatki, brama wjazdowa');
    expect(appendPhrase('Łąka.', 'rów')).toBe('Łąka. rów');
    expect(appendPhrase('  ', 'łąka')).toBe('Łąka');
  });
});
