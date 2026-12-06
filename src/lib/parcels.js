// Działki jako poligony z linii DXF – ta sama metoda co w GeoZRID (server/src/domain/gis/lines.ts):
// 1) węzłowanie: odcinki dzielone w przecięciach i stykach „T”,
// 2) poligonizacja: zamknięte obszary z grafu planarnego (enklawy jako otwory),
// 3) numer działki z napisu leżącego WEWNĄTRZ obszaru (zasada: w środku działki zawsze jest numer).
// Linie zamykające: warstwa DZIALKI (wszystkie linie), a gdy jej brak – przed podziałem + pas + czasowe.
import Flatbush from 'flatbush';

/** Dzieli odcinki w punktach przecięć i styków „T”. segs: Array<[ax, ay, bx, by]> */
export function nodeSegments(segs, tol = 0.01) {
  if (!segs.length) return [];
  const idx = new Flatbush(segs.length);
  for (const [ax, ay, bx, by] of segs) idx.add(Math.min(ax, bx) - tol, Math.min(ay, by) - tol, Math.max(ax, bx) + tol, Math.max(ay, by) + tol);
  idx.finish();
  const out = [];
  for (let i = 0; i < segs.length; i++) {
    const [ax, ay, bx, by] = segs[i];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const len = Math.sqrt(len2);
    const cuts = [];
    for (const j of idx.search(Math.min(ax, bx) - tol, Math.min(ay, by) - tol, Math.max(ax, bx) + tol, Math.max(ay, by) + tol)) {
      if (j === i) continue;
      const [cx, cy, ex2, ey2] = segs[j];
      // końce odcinka j leżące na odcinku i (styk „T”)
      for (const [px, py] of [
        [cx, cy],
        [ex2, ey2],
      ]) {
        const t = ((px - ax) * dx + (py - ay) * dy) / len2;
        if (t * len <= tol || (1 - t) * len <= tol) continue;
        if (Math.hypot(px - (ax + t * dx), py - (ay + t * dy)) <= tol) cuts.push([t, px, py]);
      }
      // przecięcie wnętrz odcinków
      const ex = ex2 - cx;
      const ey = ey2 - cy;
      const den = dx * ey - dy * ex;
      if (Math.abs(den) < 1e-12) continue;
      const t = ((cx - ax) * ey - (cy - ay) * ex) / den;
      const u = ((cx - ax) * dy - (cy - ay) * dx) / den;
      const elen = Math.sqrt(ex * ex + ey * ey);
      if (t * len > tol && (1 - t) * len > tol && u * elen > tol && (1 - u) * elen > tol) {
        cuts.push([t, Math.round((ax + t * dx) * 1000) / 1000, Math.round((ay + t * dy) * 1000) / 1000]);
      }
    }
    cuts.sort((p, q) => p[0] - q[0]);
    let px = ax;
    let py = ay;
    for (const [, x, y] of cuts) {
      if (Math.hypot(x - px, y - py) > 1e-6) out.push([px, py, x, y]);
      px = x;
      py = y;
    }
    if (Math.hypot(bx - px, by - py) > 1e-6) out.push([px, py, bx, by]);
  }
  return out;
}

const ringArea = (r) => {
  let s = 0;
  for (let i = 0; i + 1 < r.length; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1];
  return s / 2;
};

export function pointInRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Obszary zamknięte z podzielonych odcinków. Zwraca [{ rings: [shell, ...holes], area }]. */
export function polygonizeSegments(segs, snap = 0.001) {
  const n = segs.length * 2;
  const rx = new Float64Array(n);
  const ry = new Float64Array(n);
  segs.forEach(([ax, ay, bx, by], s) => {
    rx[2 * s] = ax;
    ry[2 * s] = ay;
    rx[2 * s + 1] = bx;
    ry[2 * s + 1] = by;
  });
  const parent = new Int32Array(n).map((_, i) => i);
  const find = (i) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  if (n) {
    const pidx = new Flatbush(n);
    for (let i = 0; i < n; i++) pidx.add(rx[i], ry[i], rx[i], ry[i]);
    pidx.finish();
    for (let i = 0; i < n; i++) {
      for (const j of pidx.search(rx[i] - snap, ry[i] - snap, rx[i] + snap, ry[i] + snap)) {
        if (j <= i || Math.hypot(rx[j] - rx[i], ry[j] - ry[i]) > snap) continue;
        const a = find(i);
        const b = find(j);
        if (a !== b) parent[b] = a;
      }
    }
  }
  const nodeOf = new Map();
  const pts = [];
  const id = (i) => {
    const r = find(i);
    let k = nodeOf.get(r);
    if (k === undefined) {
      k = pts.length;
      nodeOf.set(r, k);
      pts.push([rx[r], ry[r]]);
    }
    return k;
  };
  const N = segs.length * 2 + 1;
  const edgeSet = new Set();
  const adj = [];
  for (let s = 0; s < segs.length; s++) {
    const u = id(2 * s);
    const v = id(2 * s + 1);
    if (u === v) continue;
    const k = u < v ? u * N + v : v * N + u;
    if (edgeSet.has(k)) continue;
    edgeSet.add(k);
    (adj[u] ||= []).push(v);
    (adj[v] ||= []).push(u);
  }
  // usunięcie wiszących odcinków
  const deg = pts.map((_, i) => adj[i]?.length ?? 0);
  let dangling = 0;
  const stack = [];
  deg.forEach((d, i) => d === 1 && stack.push(i));
  while (stack.length) {
    const u = stack.pop();
    if (deg[u] !== 1) continue;
    const v = adj[u][0];
    adj[u] = [];
    adj[v] = adj[v].filter((w) => w !== u);
    deg[u] = 0;
    deg[v]--;
    dangling++;
    if (deg[v] === 1) stack.push(v);
  }
  // sąsiedzi wg kąta
  for (let u = 0; u < pts.length; u++) {
    const nb = adj[u];
    if (!nb || nb.length < 2) continue;
    const ang = new Map(nb.map((v) => [v, Math.atan2(pts[v][1] - pts[u][1], pts[v][0] - pts[u][0])]));
    nb.sort((a, b) => ang.get(a) - ang.get(b));
  }
  const P = pts.length + 1;
  const visited = new Set();
  const shells = [];
  const outer = [];
  for (let u = 0; u < pts.length; u++)
    for (const v of adj[u] || []) {
      if (visited.has(u * P + v)) continue;
      const ring = [];
      let a = u;
      let b = v;
      let guard = 0;
      while (!visited.has(a * P + b) && guard++ < 1e6) {
        visited.add(a * P + b);
        ring.push(pts[a]);
        const nb = adj[b];
        const k = nb.indexOf(a);
        const next = nb[(k - 1 + nb.length) % nb.length];
        a = b;
        b = next;
      }
      ring.push(ring[0]);
      const area = ringArea(ring);
      if (area > 1e-6) shells.push({ ring, area, holes: [] });
      else if (area < -1e-6) outer.push({ ring, area });
    }
  // kontury zewnętrzne składowych → otwory w najmniejszej zawierającej ścianie (enklawy)
  for (const o of outer) {
    const p = o.ring[0];
    let host = null;
    for (const s of shells) {
      if (s.area <= -o.area + 1e-6) continue;
      if (host && s.area >= host.area) continue;
      if (s.ring.includes(p)) continue;
      if (pointInRing(p[0] + 1e-9, p[1] + 1e-9, s.ring)) host = s;
    }
    if (host) host.holes.push([...o.ring].reverse());
  }
  return { polygons: shells.map((s) => ({ rings: [s.ring, ...s.holes], area: s.area - s.holes.reduce((t, h) => t + Math.abs(ringArea(h)), 0) })), dangling };
}

export function pointInPolygon(x, y, rings) {
  if (!pointInRing(x, y, rings[0])) return false;
  for (let i = 1; i < rings.length; i++) if (pointInRing(x, y, rings[i])) return false;
  return true;
}

/** Rodzaj zajęcia z nazwy warstwy napisów: *_PAS → pas, *CZASOWE* → czasowe, przed podziałem → przed. */
function labelRole(layer) {
  const n = layer.norm;
  if (layer.kind === 'teryt') return { field: 'teryt', occ: /CZASOWE/.test(n) ? 'czasowe' : 'pas' };
  if (layer.kind === 'jr') return { field: 'jr', occ: /CZASOWE/.test(n) ? 'czasowe' : 'pas' };
  if (layer.kind === 'nr_pas') return { field: 'nr', occ: 'pas' };
  if (layer.kind === 'nr_czasowe') return { field: 'nr', occ: 'czasowe' };
  if (layer.kind === 'nr_przed') return { field: 'przed', occ: null };
  return null;
}

/** Odcinki linii zamykających działki z rysunku (warstwy z flat/ends albo lines). */
function closingSegments(drawing) {
  const byKind = (k) => drawing.layers.filter((l) => l.kind === k);
  let layers = byKind('dzialki');
  if (!layers.length) layers = [...byKind('przed'), ...byKind('pas'), ...byKind('czasowe')];
  const segs = [];
  for (const l of layers) {
    if (l.flat) {
      let start = 0;
      for (const end of l.ends) {
        for (let k = start; k + 3 < end; k += 2) {
          if (l.flat[k] !== l.flat[k + 2] || l.flat[k + 1] !== l.flat[k + 3]) segs.push([l.flat[k], l.flat[k + 1], l.flat[k + 2], l.flat[k + 3]]);
        }
        start = end;
      }
    } else {
      for (const p of l.lines || []) for (let k = 0; k + 3 < p.length; k += 2) if (p[k] !== p[k + 2] || p[k + 1] !== p[k + 3]) segs.push([p[k], p[k + 1], p[k + 2], p[k + 3]]);
    }
  }
  return { segs, source: layers.map((l) => l.norm) };
}

/**
 * Buduje działki (poligony z numerami) z rysunku.
 * @returns {{parcels: Array, stats: object}}
 *   parcel: { id, teryt, nr, jr, przed, occ: 'pas'|'czasowe'|null, area, bbox:[x0,y0,x1,y1], rings: number[][][], conflict?: string[] }
 */
export function buildParcels(drawing, { tol = 0.01, minArea = 0.5 } = {}) {
  const t0 = Date.now();
  const { segs, source } = closingSegments(drawing);
  const noded = nodeSegments(segs, tol);
  const { polygons, dangling } = polygonizeSegments(noded, Math.max(0.001, tol / 2));
  const faces = polygons
    .filter((p) => p.area >= minArea)
    .map((p) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [x, y] of p.rings[0]) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
      return { ...p, bbox: [x0, y0, x1, y1], labels: [] };
    });
  const idx = faces.length ? new Flatbush(faces.length) : null;
  if (idx) {
    for (const f of faces) idx.add(...f.bbox);
    idx.finish();
  }
  let orphan = 0;
  for (const layer of drawing.layers) {
    const role = labelRole(layer);
    if (!role) continue;
    for (const t of layer.texts) {
      const hit = idx ? idx.search(t.x, t.y, t.x, t.y).filter((k) => pointInPolygon(t.x, t.y, faces[k].rings)) : [];
      hit.sort((a, b) => faces[a].area - faces[b].area);
      if (hit.length) faces[hit[0]].labels.push({ ...role, text: t.text });
      else orphan++;
    }
  }
  const parcels = [];
  let unlabeled = 0;
  let conflicts = 0;
  for (const f of faces) {
    if (!f.labels.length) {
      // obszar bez numeru (np. druga część czasowego zajęcia w działce) – zostaje, można mu nadać numer ręcznie
      unlabeled++;
      parcels.push({
        id: null,
        key: areaKey(f.bbox, f.area),
        unnamed: true,
        occ: null,
        area: Math.round(f.area * 100) / 100,
        bbox: f.bbox,
        rings: f.rings.map((r) => r.map(([x, y]) => [x, y])),
      });
      continue;
    }
    const pick = (field) => [...new Set(f.labels.filter((l) => l.field === field).map((l) => l.text))];
    const teryt = pick('teryt');
    const nr = pick('nr');
    const jr = pick('jr');
    const przed = pick('przed');
    const occs = new Set(f.labels.map((l) => l.occ).filter(Boolean));
    const occ = occs.has('pas') ? 'pas' : occs.has('czasowe') ? 'czasowe' : null;
    const conflict = teryt.length > 1 ? teryt : nr.length > 1 ? nr : null;
    if (conflict) conflicts++;
    parcels.push({
      id: teryt[0] || nr[0] || przed[0],
      teryt: teryt.join(', '),
      nr: nr.join(', '),
      jr: jr.join(', '),
      przed: przed.join(', '),
      occ,
      area: Math.round(f.area * 100) / 100,
      bbox: f.bbox,
      rings: f.rings.map((r) => r.map(([x, y]) => [x, y])),
      ...(conflict ? { conflict } : {}),
    });
  }
  return {
    parcels,
    stats: {
      zrodlo: source,
      odcinki: segs.length,
      poWezlowaniu: noded.length,
      obszary: faces.length,
      dzialki: parcels.length,
      bezNumeru: unlabeled,
      numeryPozaObszarami: orphan,
      wieleNumerow: conflicts,
      wiszaceOdcinki: dangling,
      ms: Date.now() - t0,
    },
  };
}

/** Działka zawierająca punkt (najmniejsza, gdy zagnieżdżone). */
export function parcelAt(parcels, x, y) {
  let best = null;
  for (const p of parcels || []) {
    const b = p.bbox;
    if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
    if (!pointInPolygon(x, y, p.rings)) continue;
    if (!best || p.area < best.area) best = p;
  }
  return best;
}

/**
 * Najbliższy narożnik (wierzchołek granicy działki) w promieniu maxDist [m].
 * Wierzchołki leżące na prostej (kąt ~180°) są pomijane – to nie narożniki, tylko punkty na boku.
 * @returns {{x:number, y:number, dist:number}|null}
 */
export function nearestCorner(parcels, x, y, maxDist = 10) {
  let best = null;
  for (const p of parcels || []) {
    const b = p.bbox;
    if (x < b[0] - maxDist || x > b[2] + maxDist || y < b[1] - maxDist || y > b[3] + maxDist) continue;
    for (const ring of p.rings) {
      const n = ring.length - 1; // ostatni = pierwszy
      for (let i = 0; i < n; i++) {
        const [vx, vy] = ring[i];
        const d = Math.hypot(vx - x, vy - y);
        if (d > maxDist || (best && d >= best.dist)) continue;
        const [ax, ay] = ring[(i - 1 + n) % n];
        const [cx, cy] = ring[(i + 1) % n];
        const cross = (vx - ax) * (cy - vy) - (vy - ay) * (cx - vx);
        const l1 = Math.hypot(vx - ax, vy - ay);
        const l2 = Math.hypot(cx - vx, cy - vy);
        if (l1 > 0 && l2 > 0 && Math.abs(cross / (l1 * l2)) < 0.05) continue; // prawie prosta linia
        best = { x: vx, y: vy, dist: d };
      }
    }
  }
  return best;
}

/**
 * Działka widoczna w kierunku zdjęcia: pierwsza działka napotkana na półprostej z punktu
 * w kierunku azymutu (0° = północ). Przydatne, gdy stoi się na narożniku kilku działek.
 */
export function parcelInDirection(parcels, x, y, headingDeg, { steps = [1.5, 3, 5, 8, 12, 18, 25] } = {}) {
  if (!Number.isFinite(headingDeg)) return null;
  const a = (headingDeg * Math.PI) / 180;
  const dx = Math.sin(a);
  const dy = Math.cos(a);
  for (const d of steps) {
    const p = parcelAt(parcels, x + dx * d, y + dy * d);
    if (p) return p;
  }
  return null;
}

/** Działka o danym identyfikatorze (TERYT, numer albo numer przed podziałem). */
export function parcelById(parcels, id) {
  if (!id) return null;
  return (parcels || []).find((p) => p.id === id || p.teryt === id || p.nr === id) || null;
}

/** Stały klucz obszaru (do zapamiętania nadanego numeru) – z zasięgu i powierzchni. */
export function areaKey(bbox, area) {
  return `${bbox[0].toFixed(1)}_${bbox[1].toFixed(1)}_${bbox[2].toFixed(1)}_${bbox[3].toFixed(1)}_${Math.round(area)}`;
}

export const PARCELS_VERSION = 2;

/**
 * Nadaje numery obszarom bez numeru wg zapisanych nazw: names = { [key]: { id, occ } }.
 * Obszar z nadanym numerem zachowuje się jak zwykła działka (custom = true).
 */
export function applyAreaNames(parcels, names = {}) {
  return (parcels || []).map((p) => {
    if (!p.unnamed) return p;
    const n = names[p.key];
    return n?.id ? { ...p, id: n.id, nr: n.id, occ: n.occ || null, custom: true } : p;
  });
}

/**
 * Numer dla kolejnego obszaru tej samej działki: „2435/1” → „2435/1 (2)”, a gdy (2) jest już zajęte – „(3)” itd.
 * Wskazanie obszaru „2435/1 (2)” też daje następny wolny numer tej działki.
 */
export function nextAreaName(id, parcels) {
  const base = String(id || '').trim().replace(/\s*\(\d+\)$/, '');
  if (!base) return '';
  const used = new Set((parcels || []).map((p) => String(p.id || '').trim()));
  let k = 2;
  while (used.has(`${base} (${k})`)) k++;
  return `${base} (${k})`;
}
