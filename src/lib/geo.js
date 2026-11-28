import { PARCEL_TEXT_KINDS } from './dxf.js';

/**
 * Najbliższe numery działek do punktu [e, n] (wschód, północ).
 * Zwraca różne treści posortowane wg odległości.
 */
export function nearestParcels(drawing, e, n, { limit = 5, maxDist = 150 } = {}) {
  if (!drawing) return [];
  const best = new Map();
  for (const l of drawing.layers) {
    if (!PARCEL_TEXT_KINDS.includes(l.kind)) continue;
    for (const t of l.texts) {
      const d = Math.hypot(t.x - e, t.y - n);
      if (d > maxDist) continue;
      const prev = best.get(t.text);
      if (!prev || d < prev.dist) best.set(t.text, { text: t.text, kind: l.kind, dist: d, x: t.x, y: t.y });
    }
  }
  const order = { teryt: 0, nr_pas: 1, nr_czasowe: 1, nr_przed: 2 };
  return [...best.values()]
    .sort((a, b) => a.dist - b.dist || order[a.kind] - order[b.kind])
    .slice(0, limit);
}

/** Proponowana działka: najbliższy TERYT (pełny identyfikator), a jeśli go brak – najbliższy numer. */
export function suggestParcel(drawing, e, n) {
  const near = nearestParcels(drawing, e, n, { limit: 10 });
  if (!near.length) return null;
  const closest = near[0];
  const teryt = near.find((p) => p.kind === 'teryt' && p.dist <= closest.dist + 15);
  return teryt || closest;
}

const fold = (s) =>
  String(s)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ł/g, 'l');

/**
 * Wyszukiwanie po numerze działki, JR lub TERYT.
 * Trafienia dokładne i „kończące się na” mają pierwszeństwo przed „zawiera”.
 */
export function searchTexts(drawing, query, limit = 50) {
  const q = fold(query.trim());
  if (!drawing || q.length < 1) return [];
  const res = [];
  const seen = new Set();
  for (const l of drawing.layers) {
    if (l.kind === 'inne' && !l.texts.length) continue;
    for (const t of l.texts) {
      const v = fold(t.text);
      let score = -1;
      if (v === q) score = 0;
      else if (v.endsWith('_' + q) || v.endsWith(q)) score = 1;
      else if (v.startsWith(q)) score = 2;
      else if (v.includes(q)) score = 3;
      if (score < 0) continue;
      const key = l.kind + '|' + t.text + '|' + Math.round(t.x) + '|' + Math.round(t.y);
      if (seen.has(key)) continue;
      seen.add(key);
      res.push({ text: t.text, kind: l.kind, layer: l.name, x: t.x, y: t.y, score });
    }
  }
  res.sort((a, b) => a.score - b.score || a.text.length - b.text.length || a.text.localeCompare(b.text));
  return res.slice(0, limit);
}

/** Wszystkie identyfikatory działek (do listy podpowiedzi w polu „Działka”). */
export function allParcelIds(drawing) {
  if (!drawing) return [];
  const s = new Set();
  for (const l of drawing.layers) if (PARCEL_TEXT_KINDS.includes(l.kind)) for (const t of l.texts) s.add(t.text);
  return [...s].sort((a, b) => a.localeCompare(b, 'pl', { numeric: true }));
}

/** Położenie napisu z numerem działki (dla notatek przypiętych tylko do działki). */
export function parcelLocation(drawing, id) {
  if (!drawing || !id) return null;
  for (const kind of PARCEL_TEXT_KINDS) {
    for (const l of drawing.layers) {
      if (l.kind !== kind) continue;
      const t = l.texts.find((tt) => tt.text === id);
      if (t) return [t.x, t.y];
    }
  }
  return null;
}

/**
 * Kierunek (azymut od północy, w stopniach) osi aparatu z tyłu urządzenia,
 * na podstawie DeviceOrientationEvent (alpha, beta, gamma – w układzie absolutnym).
 * Gdy tablet leży płasko, aparat patrzy w dół – wtedy kierunek górnej krawędzi ekranu.
 */
export function cameraHeading(alpha, beta, gamma, screenAngle = 0) {
  if (alpha == null || beta == null || gamma == null) return null;
  const r = Math.PI / 180;
  const ca = Math.cos(alpha * r), sa = Math.sin(alpha * r);
  const cb = Math.cos(beta * r), sb = Math.sin(beta * r);
  const cg = Math.cos(gamma * r), sg = Math.sin(gamma * r);
  // R = Rz(alpha) · Rx(beta) · Ry(gamma)  (W3C Device Orientation)
  const R = [
    [ca * cg - sa * sb * sg, -sa * cb, ca * sg + sa * sb * cg],
    [sa * cg + ca * sb * sg, ca * cb, sa * sg - ca * sb * cg],
    [-cb * sg, sb, cb * cg],
  ];
  const apply = (v) => [
    R[0][0] * v[0] + R[0][1] * v[1] + R[0][2] * v[2],
    R[1][0] * v[0] + R[1][1] * v[1] + R[1][2] * v[2],
    R[2][0] * v[0] + R[2][1] * v[1] + R[2][2] * v[2],
  ];
  let w = apply([0, 0, -1]); // tył urządzenia
  if (Math.hypot(w[0], w[1]) < 0.35) {
    const a = ((screenAngle % 360) + 360) % 360;
    const up = a === 90 ? [-1, 0, 0] : a === 180 ? [0, -1, 0] : a === 270 ? [1, 0, 0] : [0, 1, 0];
    w = apply(up);
  }
  const h = (Math.atan2(w[0], w[1]) * 180) / Math.PI;
  return (h + 360) % 360;
}

export function fmtCoord(v) {
  return Number.isFinite(v) ? v.toFixed(2) : '';
}
