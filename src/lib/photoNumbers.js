// Numery zdjęć z osobnego aparatu wpisywane ręcznie: następny numer (+1) i zakresy od–do.

/** Następny numer: DSC_0123 → DSC_0124, 0042 → 0043, DSC_9999 → DSC_0001 (aparaty liczą do 9999). */
export function nextPhotoNumber(name) {
  const m = /^(.*?)(\d+)(\D*)$/.exec(String(name || '').trim());
  if (!m) return '';
  const [, pre, digits, post] = m;
  let n = Number(digits) + 1;
  if (digits.length === 4 && n > 9999) n = 1;
  return pre + String(n).padStart(digits.length, '0') + post;
}

/**
 * Rozwija wpis na listę numerów. Obsługuje:
 *  „DSC_0123”, „DSC_0123-0131”, „DSC_0123-31”, „DSC_0123 – DSC_0131”, „123-131”,
 *  oraz kilka pozycji oddzielonych przecinkiem, średnikiem lub nową linią.
 * @returns {{list: string[], error: string}}
 */
export function expandPhotoNumbers(text, { max = 500 } = {}) {
  const tokens = String(text || '')
    .split(/[,;\n]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const list = [];
  for (const t of tokens) {
    const r = /^(.*?)(\d+)\s*[-–—]\s*(\D*?)(\d+)$/.exec(t);
    if (!r) {
      list.push(t);
      continue;
    }
    const [, pre, a, pre2, bRaw] = r;
    if (pre2 && pre2.trim() !== pre.trim()) return { list: [], error: `„${t}”: różne przedrostki na początku i końcu zakresu.` };
    // „DSC_0123-31” → koniec 0131 (skrócony zapis końca)
    const b = bRaw.length < a.length ? a.slice(0, a.length - bRaw.length) + bRaw : bRaw;
    const from = Number(a);
    const to = Number(b);
    if (to < from) return { list: [], error: `„${t}”: koniec zakresu jest mniejszy niż początek.` };
    if (to - from + 1 + list.length > max) return { list: [], error: `Za dużo numerów naraz (najwięcej ${max}).` };
    for (let n = from; n <= to; n++) list.push(pre + String(n).padStart(a.length, '0'));
  }
  if (list.length > max) return { list: [], error: `Za dużo numerów naraz (najwięcej ${max}).` };
  return { list, error: '' };
}
