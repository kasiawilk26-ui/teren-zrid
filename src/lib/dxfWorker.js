// Wątek roboczy: parsowanie dużego DXF bez blokowania ekranu.
import { parseDxf, decodeDxfBytes } from './dxf.js';
import { compactDrawing } from './drawing.js';
import { buildParcels, PARCELS_VERSION } from './parcels.js';

self.onmessage = (ev) => {
  try {
    const { buffer, name } = ev.data;
    const text = decodeDxfBytes(new Uint8Array(buffer));
    const parsed = parseDxf(text);
    const drawing = compactDrawing(parsed, name);
    // Działki jako poligony (jak w GeoZRID): linie DZIALKI + numer z napisu w środku.
    const { parcels, stats } = buildParcels(drawing);
    drawing.parcels = parcels;
    drawing.parcelStats = stats;
    drawing.parcelsVersion = PARCELS_VERSION;
    const transfer = [];
    for (const l of drawing.layers) transfer.push(l.flat.buffer, l.ends.buffer, l.points.buffer);
    self.postMessage({ ok: true, drawing }, transfer);
  } catch (e) {
    self.postMessage({ ok: false, error: String(e?.message || e) });
  }
};
