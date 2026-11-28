// Parser DXF (ASCII) – tylko sekcja ENTITIES: LINE, ARC, CIRCLE, LWPOLYLINE,
// POLYLINE/VERTEX, POINT, TEXT, MTEXT. Współrzędne zostają w układzie rysunku
// (kod 10 = X DXF = wschód, kod 20 = Y DXF = północ – tak zapisuje EwMapa).

/** Usuwa doklejane przez eksport końcówki `_L_0` / `_T_0` (czasem wielokrotne). */
export function normalizeLayerName(name) {
  let n = String(name || '0').trim().toUpperCase();
  let prev;
  do {
    prev = n;
    n = n.replace(/_(L|T)_0$/, '');
  } while (n !== prev);
  return n;
}

/**
 * Rodzaj warstwy – decyduje o kolorze i o tym, czy napisy to numery działek.
 * kind: pas | czasowe | dzialki | przed | nr_pas | nr_czasowe | nr_przed | jr | teryt | inne
 */
export function classifyLayer(name) {
  const n = normalizeLayerName(name);
  if (/^DRO_GR_PASA_DROGOWEGO/.test(n)) return 'pas';
  if (/^DRO_OGRANICZENIA_W_KORZYSTANIU/.test(n)) return 'czasowe';
  if (/^DZIALKI_PRZED/.test(n)) return 'przed';
  if (/^DZIALKI/.test(n)) return 'dzialki';
  if (/^NR_DZIALEK_PAS/.test(n)) return 'nr_pas';
  if (/^CZASOWE_ZAJECIE/.test(n)) return 'nr_czasowe';
  if (/^NR_PRZED/.test(n)) return 'nr_przed';
  if (/^NR_JR/.test(n)) return 'jr';
  if (/^TERYT/.test(n)) return 'teryt';
  return 'inne';
}

/** Rodzaje napisów, które są identyfikatorami działek (do podpowiedzi „działka w pobliżu”). */
export const PARCEL_TEXT_KINDS = ['teryt', 'nr_pas', 'nr_czasowe', 'nr_przed'];

/** Dekoduje bajty pliku: UTF-8, a gdy się nie da – Windows-1250 (starsze eksporty). */
export function decodeDxfBytes(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1250').decode(bytes);
  }
}

/** Czyści treść napisu: \U+XXXX, %%d/%%p/%%c, formatowanie MTEXT. */
export function cleanText(s, isMtext = false) {
  let t = String(s ?? '');
  t = t.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
  t = t.replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%[cC]/g, 'Ø').replace(/%%%/g, '%');
  if (isMtext) {
    t = t
      .replace(/\\P/g, ' ')
      .replace(/\\[A-Za-z][^;\\{}]*;/g, '')
      .replace(/[{}]/g, '')
      .replace(/\\~/g, ' ');
  }
  return t.trim();
}

const ARC_SEG_DEG = 5;

function arcToPoints(cx, cy, r, a0, a1) {
  let start = a0;
  let end = a1;
  while (end <= start) end += 360;
  const n = Math.max(2, Math.ceil((end - start) / ARC_SEG_DEG));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = ((start + ((end - start) * i) / n) * Math.PI) / 180;
    pts.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  return pts;
}

/** Wypukłość segmentu LWPOLYLINE → punkty pośrednie łuku. */
function bulgePoints(x1, y1, x2, y2, bulge) {
  const theta = 4 * Math.atan(bulge);
  const d = Math.hypot(x2 - x1, y2 - y1);
  if (d === 0 || Math.abs(theta) < 1e-9) return [];
  const r = d / (2 * Math.sin(theta / 2));
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const h = Math.sqrt(Math.max(0, r * r - (d / 2) * (d / 2)));
  const sgn = (bulge > 0 ? 1 : -1) * (Math.abs(theta) > Math.PI ? -1 : 1);
  const cx = mx - (sgn * h * (y2 - y1)) / d;
  const cy = my + (sgn * h * (x2 - x1)) / d;
  const rr = Math.abs(r);
  let a0 = Math.atan2(y1 - cy, x1 - cx);
  const steps = Math.max(2, Math.ceil(Math.abs((theta * 180) / Math.PI) / ARC_SEG_DEG));
  const out = [];
  for (let i = 1; i < steps; i++) {
    const a = a0 + (theta * i) / steps;
    out.push(cx + rr * Math.cos(a), cy + rr * Math.sin(a));
  }
  return out;
}

/**
 * Główna funkcja parsera.
 * @param {string} text zawartość pliku DXF
 * @returns {{layers: Array<{name:string, norm:string, kind:string, lines:number[][], points:number[], texts:Array}>, extent:number[]|null, stats:object}}
 */
export function parseDxf(text) {
  const layers = new Map();
  const stats = { LINE: 0, ARC: 0, CIRCLE: 0, LWPOLYLINE: 0, POLYLINE: 0, POINT: 0, TEXT: 0, MTEXT: 0, pominiete: 0 };
  const ext = [Infinity, Infinity, -Infinity, -Infinity];

  const layerOf = (name) => {
    const key = String(name || '0');
    let l = layers.get(key);
    if (!l) {
      l = { name: key, norm: normalizeLayerName(key), kind: classifyLayer(key), lines: [], points: [], texts: [] };
      layers.set(key, l);
    }
    return l;
  };
  const grow = (pts) => {
    for (let i = 0; i < pts.length; i += 2) {
      const x = pts[i];
      const y = pts[i + 1];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (x < ext[0]) ext[0] = x;
      if (y < ext[1]) ext[1] = y;
      if (x > ext[2]) ext[2] = x;
      if (y > ext[3]) ext[3] = y;
    }
  };
  const addLine = (layer, pts) => {
    if (pts.length < 4 || pts.some((v) => !Number.isFinite(v))) return;
    layerOf(layer).lines.push(pts);
    grow(pts);
  };

  // Szybkie czytanie par (kod, wartość) bez dzielenia całego pliku na tablicę.
  let pos = 0;
  const len = text.length;
  const nextLine = () => {
    if (pos >= len) return null;
    let e = text.indexOf('\n', pos);
    if (e === -1) e = len;
    let line = text.slice(pos, e);
    pos = e + 1;
    if (line.endsWith('\r')) line = line.slice(0, -1);
    return line;
  };
  const readPair = () => {
    const c = nextLine();
    if (c === null) return null;
    const v = nextLine();
    if (v === null) return null;
    return [parseInt(c, 10), v];
  };

  // Przejdź do sekcji ENTITIES.
  let pair;
  let inEntities = false;
  while ((pair = readPair())) {
    if (pair[0] === 0 && pair[1].trim() === 'SECTION') {
      const p2 = readPair();
      if (p2 && p2[0] === 2 && p2[1].trim() === 'ENTITIES') {
        inEntities = true;
        break;
      }
    }
  }
  if (!inEntities) return { layers: [], extent: null, stats };

  // Zbiera kody jednej encji aż do następnego kodu 0.
  let pending = readPair();
  let polyline = null; // stan POLYLINE ... VERTEX ... SEQEND

  while (pending) {
    if (pending[0] !== 0) {
      pending = readPair();
      continue;
    }
    const type = pending[1].trim();
    if (type === 'ENDSEC' || type === 'EOF') break;
    const codes = [];
    while ((pending = readPair()) && pending[0] !== 0) codes.push(pending);

    const g = (code, def) => {
      for (const [c, v] of codes) if (c === code) return v;
      return def;
    };
    const gn = (code, def = 0) => {
      const v = g(code, null);
      if (v === null) return def;
      const n = parseFloat(v);
      return Number.isFinite(n) ? n : def;
    };
    const layer = g(8, '0').trim();

    if (polyline && type !== 'VERTEX' && type !== 'SEQEND') {
      // Brak SEQEND – zamknij to, co jest.
      addLine(polyline.layer, polyline.pts);
      polyline = null;
    }

    switch (type) {
      case 'LINE': {
        stats.LINE++;
        addLine(layer, [gn(10), gn(20), gn(11), gn(21)]);
        break;
      }
      case 'ARC': {
        stats.ARC++;
        addLine(layer, arcToPoints(gn(10), gn(20), gn(40), gn(50), gn(51)));
        break;
      }
      case 'CIRCLE': {
        stats.CIRCLE++;
        addLine(layer, arcToPoints(gn(10), gn(20), gn(40), 0, 360));
        break;
      }
      case 'LWPOLYLINE': {
        stats.LWPOLYLINE++;
        const closed = (gn(70) & 1) === 1;
        const verts = [];
        let cur = null;
        for (const [c, v] of codes) {
          if (c === 10) {
            cur = { x: parseFloat(v), y: NaN, b: 0 };
            verts.push(cur);
          } else if (c === 20 && cur) cur.y = parseFloat(v);
          else if (c === 42 && cur) cur.b = parseFloat(v) || 0;
        }
        const pts = [];
        const n = verts.length;
        for (let i = 0; i < n; i++) {
          const a = verts[i];
          pts.push(a.x, a.y);
          const b = i + 1 < n ? verts[i + 1] : closed ? verts[0] : null;
          if (b && a.b) pts.push(...bulgePoints(a.x, a.y, b.x, b.y, a.b));
        }
        if (closed && n > 1) pts.push(verts[0].x, verts[0].y);
        addLine(layer, pts);
        break;
      }
      case 'POLYLINE': {
        stats.POLYLINE++;
        polyline = { layer, pts: [], closed: (gn(70) & 1) === 1 };
        break;
      }
      case 'VERTEX': {
        if (polyline) polyline.pts.push(gn(10), gn(20));
        break;
      }
      case 'SEQEND': {
        if (polyline) {
          if (polyline.closed && polyline.pts.length >= 4) polyline.pts.push(polyline.pts[0], polyline.pts[1]);
          addLine(polyline.layer, polyline.pts);
          polyline = null;
        }
        break;
      }
      case 'POINT': {
        stats.POINT++;
        const x = gn(10, NaN);
        const y = gn(20, NaN);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          layerOf(layer).points.push(x, y);
          grow([x, y]);
        }
        break;
      }
      case 'TEXT':
      case 'MTEXT': {
        stats[type]++;
        const isM = type === 'MTEXT';
        let raw = g(1, '');
        if (isM) {
          // MTEXT: dłuższe treści dzielone na kody 3 + końcówka w kodzie 1
          raw = codes.filter(([c]) => c === 3).map(([, v]) => v).join('') + raw;
        }
        const t = cleanText(raw, isM);
        if (!t) break;
        let x = gn(10, NaN);
        let y = gn(20, NaN);
        let h = gn(40, 1);
        let rot = gn(50, 0);
        let hAlign = 0;
        let vAlign = 0;
        if (isM) {
          const ap = gn(71, 1); // 1..9: góra/środek/dół × lewo/środek/prawo
          hAlign = [0, 0, 1, 2, 0, 1, 2, 0, 1, 2][ap] ?? 0;
          vAlign = [3, 3, 3, 3, 2, 2, 2, 1, 1, 1][ap] ?? 3;
          const dx = gn(11, NaN);
          const dy = gn(21, NaN);
          if (Number.isFinite(dx) && Number.isFinite(dy) && !codes.some(([c]) => c === 50)) {
            rot = (Math.atan2(dy, dx) * 180) / Math.PI;
          }
        } else {
          hAlign = gn(72, 0);
          vAlign = gn(73, 0);
          if (hAlign !== 0 || vAlign !== 0) {
            const ax = gn(11, NaN);
            const ay = gn(21, NaN);
            if (Number.isFinite(ax) && Number.isFinite(ay)) {
              x = ax;
              y = ay;
            }
          }
          if (hAlign === 3 || hAlign === 5) hAlign = 1; // aligned/fit – traktuj jak środek
          if (hAlign === 4) {
            hAlign = 1; // middle
            vAlign = 2;
          }
        }
        if (!Number.isFinite(x) || !Number.isFinite(y)) break;
        layerOf(layer).texts.push({ x, y, text: t, h, rot, hAlign, vAlign });
        grow([x, y]);
        break;
      }
      default:
        stats.pominiete++;
    }
  }
  if (polyline) addLine(polyline.layer, polyline.pts);

  const list = [...layers.values()].filter((l) => l.lines.length || l.points.length || l.texts.length);
  list.sort((a, b) => a.norm.localeCompare(b.norm));
  return { layers: list, extent: Number.isFinite(ext[0]) ? ext : null, stats };
}

/** Zgadywanie układu po zakresie współrzędnych (tylko podpowiedź – użytkownik wybiera). */
export function guessCrs(extent) {
  if (!extent) return null;
  const cx = (extent[0] + extent[2]) / 2;
  const cy = (extent[1] + extent[3]) / 2;
  if (cy > 5.4e6 && cy < 6.1e6) {
    const zone = Math.floor(cx / 1e6);
    if (zone >= 5 && zone <= 8) return `EPSG:${2171 + zone}`; // 5→2176 … 8→2179
  }
  if (cx > 1e5 && cx < 9e5 && cy > 1e5 && cy < 8e5) return 'EPSG:2180';
  return null;
}
