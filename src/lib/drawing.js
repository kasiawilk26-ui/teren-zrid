import { guessCrs } from './dxf.js';

/** Kolory i opisy rodzajów warstw. */
export const KIND_STYLE = {
  pas: { color: '#e00000', width: 2, label: 'Pas drogowy (stałe zajęcie)' },
  czasowe: { color: '#ff8c00', width: 2, label: 'Czasowe zajęcie' },
  dzialki: { color: '#6b6b6b', width: 1, label: 'Działki' },
  przed: { color: '#a9a9a9', width: 1, dash: [6, 4], label: 'Działki przed podziałem' },
  inne: { color: '#3d5a80', width: 1, label: 'Inne' },
  nr_pas: { color: '#b00000', label: 'Numery działek pod inwestycję' },
  nr_czasowe: { color: '#c75b00', label: 'Numery – czasowe zajęcie' },
  nr_przed: { color: '#7a7a7a', label: 'Numery przed podziałem' },
  jr: { color: '#0b57d0', label: 'Jednostki rejestrowe (JR)' },
  teryt: { color: '#7b1fa2', label: 'TERYT działek po podziale' },
};

/**
 * Zamienia wynik parsera na zwartą postać (tablice typowane) – szybki zapis do IndexedDB
 * i przekazanie z wątku roboczego.
 */
export function compactDrawing(parsed, name) {
  const layers = parsed.layers.map((l) => {
    let total = 0;
    for (const p of l.lines) total += p.length;
    const flat = new Float64Array(total);
    const ends = new Uint32Array(l.lines.length);
    let o = 0;
    l.lines.forEach((p, i) => {
      flat.set(p, o);
      o += p.length;
      ends[i] = o;
    });
    return {
      name: l.name,
      norm: l.norm,
      kind: l.kind,
      flat,
      ends,
      points: Float64Array.from(l.points),
      texts: l.texts,
    };
  });
  return {
    name,
    extent: parsed.extent,
    guessedCrs: guessCrs(parsed.extent),
    stats: parsed.stats,
    layers,
    loadedAt: new Date().toISOString(),
  };
}

/** Parsowanie w wątku roboczym (przeglądarka). */
export function parseInWorker(file) {
  return new Promise((resolve, reject) => {
    const w = new Worker(new URL('./dxfWorker.js', import.meta.url), { type: 'module' });
    w.onmessage = (ev) => {
      w.terminate();
      if (ev.data.ok) resolve(ev.data.drawing);
      else reject(new Error(ev.data.error));
    };
    w.onerror = (e) => {
      w.terminate();
      reject(new Error(e.message || 'Błąd wątku parsera'));
    };
    file.arrayBuffer().then((buffer) => w.postMessage({ buffer, name: file.name }, [buffer]), reject);
  });
}
