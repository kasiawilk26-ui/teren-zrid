// Mapa OpenLayers w układzie rysunku (PL-2000/7 lub PL-1992). Podkład OSM jest
// reprojekcjonowany „w locie”; rysunek DXF zostaje w swoich współrzędnych.
import 'ol/ol.css';
import Map from 'ol/Map.js';
import View from 'ol/View.js';
import Feature from 'ol/Feature.js';
import TileLayer from 'ol/layer/Tile.js';
import ImageLayer from 'ol/layer/Image.js';
import VectorLayer from 'ol/layer/Vector.js';
import VectorImageLayer from 'ol/layer/VectorImage.js';
import VectorSource from 'ol/source/Vector.js';
import OSM from 'ol/source/OSM.js';
import ImageWMS from 'ol/source/ImageWMS.js';
import { MultiLineString, MultiPoint, Point, Polygon, LineString, Circle as CircleGeom } from 'ol/geom.js';
import { parcelAt } from '../lib/parcels.js';
import { photoColor, DEFAULT_PHOTO_COLOR } from '../lib/palette.js';
import { Style, Stroke, Fill, Text, Circle as CircleStyle, RegularShape } from 'ol/style.js';
import { register } from 'ol/proj/proj4.js';
import { get as getProjection } from 'ol/proj.js';
import { defaults as defaultControls, ScaleLine } from 'ol/control.js';
import { proj4, CRS_EXTENTS } from '../lib/crs.js';
import { KIND_STYLE } from '../lib/drawing.js';

register(proj4);
for (const [code, ext] of Object.entries(CRS_EXTENTS)) getProjection(code)?.setExtent(ext);

// Kolory linii na ortofotomapie (pas i czasowe zostają czerwony/pomarańczowy).
export const ORTO_COLORS = { dzialki: '#fff59d', przed: 'rgba(255,255,255,0.75)', inne: '#80deea' };
export const DEFAULT_FILL = { pas: '#e00000', czasowe: '#ff8c00', inne: '#787878' };

function hexToRgba(hex, a) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || '');
  if (!m) return hex;
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})`;
}

// Największa wielkość napisów z DXF (numery działek) na ekranie, w pikselach.
const MAX_TEXT_PX = 20;
const H_ALIGN =['left', 'center', 'right'];
const V_ALIGN = ['alphabetic', 'bottom', 'middle', 'top'];

export class MapView {
  constructor(target) {
    if (import.meta.env?.DEV) globalThis.__mapView = this; // tylko do testów na komputerze (npm run dev)
    this.crs = 'EPSG:2178';
    this.drawingLayers = new globalThis.Map(); // nazwa warstwy DXF → [warstwa linii, warstwa napisów]
    this.onPick = null;
    this.onSelect = null;
    this.onMoveEnd = null;

    this.osm = new TileLayer({ source: new OSM(), visible: false, zIndex: 0, className: 'ol-layer base-osm' });
    this.orto = new ImageLayer({
      visible: false,
      zIndex: 0,
      source: new ImageWMS({
        url: 'https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/StandardResolution',
        // Usługa GUGiK obsługuje EPSG:2176–2180 bezpośrednio – bez reprojekcji.
        // WMS 1.1.1, żeby uniknąć zamiany osi (EPSG:2178 w WMS 1.3.0 ma kolejność północ, wschód).
        params: { LAYERS: 'Raster', VERSION: '1.1.1', FORMAT: 'image/jpeg', STYLES: '' },
        ratio: 1.2,
        attributions: 'Ortofotomapa © <a href="https://www.geoportal.gov.pl" target="_blank" rel="noopener">GUGiK</a>',
      }),
    });

    this.recordSource = new VectorSource();
    this.recordLayer = new VectorLayer({ source: this.recordSource, zIndex: 50, style: (f, res) => this.recordStyle(f, res) });
    this.gpsSource = new VectorSource();
    this.gpsLayer = new VectorLayer({ source: this.gpsSource, zIndex: 60 });
    this.markSource = new VectorSource();
    this.markLayer = new VectorLayer({ source: this.markSource, zIndex: 55 });
    // strzałka kierunku zdjęcia podczas wskazywania (podgląd w formularzu)
    this.arrowSource = new VectorSource();
    this.arrowLayer = new VectorLayer({ source: this.arrowSource, zIndex: 56 });

    // Działki jako poligony: wypełnienie wg rodzaju zajęcia + podświetlenie wybranej.
    this.parcels = [];
    this.parcelSource = new VectorSource();
    this.parcelLayer = new VectorImageLayer({ source: this.parcelSource, zIndex: 5, style: (f) => this.parcelStyle(f), imageRatio: 1.5 });
    this.selSource = new VectorSource();
    this.selLayer = new VectorLayer({
      source: this.selSource,
      zIndex: 45,
      style: new Style({
        stroke: new Stroke({ color: '#d81b60', width: 4 }),
        fill: new Fill({ color: 'rgba(216,27,96,0.18)' }),
      }),
    });
    this.onParcel = null;

    this.map = new Map({
      target,
      layers: [this.osm, this.orto, this.parcelLayer, this.selLayer, this.recordLayer, this.markLayer, this.arrowLayer, this.gpsLayer],
      controls: defaultControls({ zoom: false, rotate: false, attributionOptions: { collapsible: true } }).extend([
        new ScaleLine({ units: 'metric' }),
      ]),
      view: this.makeView(),
      moveTolerance: 6,
    });

    this.map.on('singleclick', (ev) => {
      if (this.onPick) {
        const cb = this.onPick;
        cb(ev.coordinate, this.map.getView().getResolution());
        return;
      }
      const f = this.map.forEachFeatureAtPixel(ev.pixel, (ft) => ft, {
        layerFilter: (l) => l === this.recordLayer,
        hitTolerance: 10,
      });
      // znacznik zdjęcia/notatki – chyba że aplikacja go nie obsłużyła (np. otwarty formularz)
      if (f && this.onSelect && this.onSelect(f.get('rec')) !== false) return;
      // dotknięcie działki → zaznaczenie
      if (this.onParcel) {
        const [x, y] = ev.coordinate;
        this.onParcel(parcelAt(this.parcels, x, y), ev.coordinate);
      }
    });
    this.map.on('moveend', () => this.onMoveEnd?.(this.map.getView().getCenter(), this.map.getView().getResolution()));
  }

  makeView(center, resolution) {
    const ext = CRS_EXTENTS[this.crs];
    return new View({
      projection: this.crs,
      center: center || [(ext[0] + ext[2]) / 2, (ext[1] + ext[3]) / 2],
      resolution: resolution || 200,
      maxResolution: 2000,
      minResolution: 0.01,
      constrainResolution: false,
    });
  }

  setParcels(parcels, visible = true) {
    this.parcels = parcels || [];
    this.parcelSource.clear();
    this.parcelSource.addFeatures(
      this.parcels.map((p) => {
        const f = new Feature(new Polygon(p.rings));
        f.set('occ', p.occ);
        f.set('unnamed', !!p.unnamed && !p.custom);
        return f;
      }),
    );
    this.parcelLayer.setVisible(visible);
  }

  setParcelsVisible(v) {
    this.parcelLayer.setVisible(v);
  }

  parcelStyle(f) {
    if (f.get('unnamed')) return null; // obszar bez numeru – bez wypełnienia (podświetla się po dotknięciu)
    const occ = f.get('occ') || 'inne';
    return ((this._pstyles ||= {})[occ] ||= new Style({ fill: new Fill({ color: this.fillColor(occ) }) }));
  }

  /** Kolor wypełnienia działek: kolor (własny lub domyślny) + przezroczystość. */
  fillColor(occ) {
    const c = this.colors?.['fill_' + occ] || DEFAULT_FILL[occ];
    const op = (this.colors?.fillOpacity ?? 16) / 100;
    return hexToRgba(c, occ === 'inne' ? op * 0.4 : op);
  }

  /**
   * Kolory wybrane przez użytkowniczkę: { <rodzaj warstwy>: '#rrggbb', fill_pas, fill_czasowe, fill_inne, fillOpacity (0–100) }.
   * Brak wpisu = kolor domyślny.
   */
  setColors(colors) {
    this.colors = colors || {};
    this._pstyles = {};
    this.parcelLayer.changed();
    this.restyleLines();
    for (const [, texts] of this.drawingLayers.values()) texts.changed();
  }

  textColor(kind) {
    return this.colors?.[kind] || (KIND_STYLE[kind] || KIND_STYLE.inne).color;
  }

  /** Podświetla działkę (lub czyści, gdy null). */
  highlightParcel(p) {
    this.selSource.clear();
    if (p) this.selSource.addFeature(new Feature(new Polygon(p.rings)));
  }

  fitParcel(p) {
    if (p) this.map.getView().fit(p.bbox, { padding: [80, 80, 80, 80], minResolution: 0.15, duration: 400 });
  }

  setCrs(crs) {
    if (crs === this.crs) return;
    this.crs = crs;
    this.map.setView(this.makeView());
  }

  setBase(base) {
    this.base = base;
    this.osm.setVisible(base === 'osm');
    this.orto.setVisible(base === 'orto');
    this.map.getTargetElement()?.classList.toggle('no-base', base === 'none');
    this.restyleLines();
  }

  /** Na ortofotomapie szare linie działek giną – wtedy jaśniejsze kolory. */
  lineStyleFor(kind) {
    const st = KIND_STYLE[kind] || KIND_STYLE.inne;
    const onOrto = this.base === 'orto';
    // własny kolor ma pierwszeństwo; domyślnie na ortofoto jaśniejsze linie
    const color = this.colors?.[kind] || (onOrto ? ORTO_COLORS[kind] || st.color : st.color);
    const width = (st.width || 1) + (onOrto && (kind === 'dzialki' || kind === 'przed' || kind === 'inne') ? 0.5 : 0);
    return new Style({
      stroke: new Stroke({ color, width, lineDash: st.dash }),
      image: new CircleStyle({ radius: 2, fill: new Fill({ color }) }),
    });
  }

  restyleLines() {
    for (const [lines] of this.drawingLayers.values()) lines.setStyle(this.lineStyleFor(lines.get('kind')));
  }

  /** cb('loading' | 'ok' | 'error') – stan wczytywania ortofotomapy. */
  onOrtoState(cb) {
    const src = this.orto.getSource();
    // Liczy się tylko ostatnio zamówiony obraz – starsze OpenLayers porzuca bez zdarzenia „end”.
    let timer = 0;
    src.on('imageloadstart', () => {
      cb('loading');
      clearTimeout(timer);
      timer = setTimeout(() => cb('ok'), 30000);
    });
    src.on('imageloadend', () => {
      clearTimeout(timer);
      cb('ok');
    });
    src.on('imageloaderror', () => {
      clearTimeout(timer);
      cb('error');
    });
  }

  // ---------- rysunek DXF ----------

  setDrawing(drawing, visibility = {}) {
    for (const [lines, texts] of this.drawingLayers.values()) {
      this.map.removeLayer(lines);
      this.map.removeLayer(texts);
    }
    this.drawingLayers.clear();
    if (!drawing) return;
    const zOrder = { przed: 10, dzialki: 11, inne: 12, czasowe: 13, pas: 14 };
    for (const l of drawing.layers) {
      const vis = visibility[l.name] !== false;

      const lineSrc = new VectorSource();
      if (l.ends.length) {
        const geom = new MultiLineString(Array.from(l.flat), 'XY', Array.from(l.ends));
        lineSrc.addFeature(new Feature(geom));
      }
      if (l.points.length) lineSrc.addFeature(new Feature(new MultiPoint(Array.from(l.points), 'XY')));
      const lineLayer = new VectorImageLayer({
        properties: { kind: l.kind },
        source: lineSrc,
        style: this.lineStyleFor(l.kind),
        zIndex: zOrder[l.kind] ?? 12,
        visible: vis,
        imageRatio: 1.5,
      });

      const textSrc = new VectorSource({
        features: l.texts.map((t) => {
          const f = new Feature(new Point([t.x, t.y]));
          f.set('t', t);
          return f;
        }),
      });
      const kind = l.kind;
      const textLayer = new VectorLayer({
        source: textSrc,
        zIndex: 30 + (l.kind === 'jr' ? 1 : 0),
        visible: vis,
        style: (f, res) => this.textStyle(f.get('t'), res, this.textColor(kind)),
        renderBuffer: 200,
        updateWhileInteracting: false,
      });
      this.map.addLayer(lineLayer);
      this.map.addLayer(textLayer);
      this.drawingLayers.set(l.name, [lineLayer, textLayer]);
    }
  }

  textStyle(t, res, color) {
    // Wysokość tekstu w DXF = wysokość wielkiej litery w metrach.
    const px = (t.h / res) * 1.35;
    if (px < 6) return null;
    // przy dużym powiększeniu numery nie rosną dalej – nie zasłaniają działek
    const size = Math.min(px, MAX_TEXT_PX);
    return new Style({
      text: new Text({
        text: t.text,
        font: `${size.toFixed(1)}px Roboto, Arial, sans-serif`,
        fill: new Fill({ color }),
        stroke: new Stroke({ color: 'rgba(255,255,255,0.85)', width: Math.max(2, size / 7) }),
        rotation: (-(t.rot || 0) * Math.PI) / 180,
        textAlign: H_ALIGN[t.hAlign] || 'left',
        textBaseline: V_ALIGN[t.vAlign] || 'alphabetic',
        overflow: true,
        rotateWithView: true, // napisy DXF obracają się razem z rysunkiem
      }),
    });
  }

  setLayerVisible(name, visible) {
    const pair = this.drawingLayers.get(name);
    if (pair) pair.forEach((l) => l.setVisible(visible));
  }

  fitDrawing(drawing) {
    if (drawing?.extent) this.map.getView().fit(drawing.extent, { padding: [40, 40, 40, 40], maxZoom: 22 });
  }

  // ---------- zdjęcia i notatki ----------

  setRecords(photos, notes, show = { photos: true, notes: true }) {
    this.recordSource.clear();
    const feats = [];
    if (show.photos)
      for (const p of photos) {
        if (!Number.isFinite(p.e)) continue;
        const f = new Feature(new Point([p.e, p.n]));
        f.set('rec', { type: 'photo', id: p.id });
        f.set('r', p);
        feats.push(f);
      }
    if (show.notes)
      for (const n of notes) {
        if (!Number.isFinite(n.e)) continue;
        const f = new Feature(new Point([n.e, n.n]));
        f.set('rec', { type: 'note', id: n.id });
        f.set('r', n);
        feats.push(f);
      }
    this.recordSource.addFeatures(feats);
  }

  /**
   * Styl znacznika zdjęcia/notatki. Style są wielokrotnego użytku (pamięć podręczna wg koloru i kierunku),
   * a przy oddaleniu (> 2,5 m/px) rysowana jest tylko mała kropka – tysiące wpisów nie spowalniają mapy.
   */
  recordStyle(f, res) {
    const r = f.get('r');
    const isPhoto = f.get('rec').type === 'photo';
    const color = isPhoto ? photoColor(r.color)?.hex || DEFAULT_PHOTO_COLOR.hex : '#2e7d32';
    const c = (this._rstyles ||= new globalThis.Map());
    const get = (key, make) => {
      let s = c.get(key);
      if (!s) c.set(key, (s = make()));
      return s;
    };
    if (res > 2.5) {
      return get(`far|${isPhoto}|${color}`, () =>
        isPhoto
          ? new Style({ image: new CircleStyle({ radius: 4, fill: new Fill({ color }), stroke: new Stroke({ color: '#fff', width: 1 }) }) })
          : new Style({ image: new RegularShape({ points: 4, radius: 5, angle: Math.PI / 4, fill: new Fill({ color }), stroke: new Stroke({ color: '#fff', width: 1 }) }) }),
      );
    }
    const styles = [];
    if (isPhoto && Number.isFinite(r.heading)) {
      const h = Math.round(r.heading);
      styles.push(
        get(`arrow|${color}|${h}`, () => {
          const a = (h * Math.PI) / 180;
          return new Style({
            image: new RegularShape({
              points: 3,
              radius: 9,
              rotation: a,
              rotateWithView: true, // kierunek geograficzny także przy obróconej mapie
              // przesunięcie obraca się razem z kształtem → [0, 15] = 15 px w kierunku zdjęcia
              displacement: [0, 15],
              fill: new Fill({ color }),
              stroke: new Stroke({ color: '#fff', width: 1.5 }),
            }),
          });
        }),
      );
    }
    styles.push(
      get(`dot|${isPhoto}|${color}`, () =>
        new Style({
          image: isPhoto
            ? new CircleStyle({ radius: 8, fill: new Fill({ color }), stroke: new Stroke({ color: '#fff', width: 2 }) })
            : new RegularShape({ points: 4, radius: 10, angle: Math.PI / 4, fill: new Fill({ color }), stroke: new Stroke({ color: '#fff', width: 2 }) }),
        }),
      ),
    );
    // etykieta Z00x / N00x tylko przy dużym przybliżeniu (wtedy na ekranie jest mało znaczników)
    if (res < 1.5 && r.label) {
      styles.push(
        new Style({
          text: new Text({
            text: r.label,
            offsetY: -18,
            font: 'bold 13px Roboto, Arial, sans-serif',
            fill: new Fill({ color }),
            stroke: new Stroke({ color: '#fff', width: 3 }),
          }),
        }),
      );
    }
    return styles;
  }

  // ---------- GPS i znaczniki ----------

  setGps(pos) {
    this.gpsSource.clear();
    if (!pos) return;
    const acc = new Feature(new CircleGeom([pos.e, pos.n], Math.max(pos.accuracy || 0, 0.5)));
    acc.setStyle(new Style({ fill: new Fill({ color: 'rgba(33,150,243,0.15)' }), stroke: new Stroke({ color: 'rgba(33,150,243,0.6)', width: 1 }) }));
    const dot = new Feature(new Point([pos.e, pos.n]));
    dot.setStyle(
      new Style({ image: new CircleStyle({ radius: 8, fill: new Fill({ color: '#2196f3' }), stroke: new Stroke({ color: '#fff', width: 3 }) }) }),
    );
    this.gpsSource.addFeatures([acc, dot]);
  }

  /**
   * Podgląd kierunku zdjęcia: strzałka z punktu [e, n] w kierunku azymutu (°).
   * Długość w metrach (np. do wskazanego punktu na działce); null = usuń.
   */
  setDirectionArrow(from, headingDeg, length = 15, color = '#d81b60') {
    this.arrowSource.clear();
    const f = this.arrowFeature(from, headingDeg, length, color);
    if (f) this.arrowSource.addFeature(f);
  }

  arrowFeature(from, headingDeg, length = 15, color = '#d81b60') {
    if (!from || !Number.isFinite(headingDeg)) return null;
    const a = (headingDeg * Math.PI) / 180;
    const len = Math.max(3, length);
    const to = [from[0] + Math.sin(a) * len, from[1] + Math.cos(a) * len];
    const f = new Feature(new LineString([from, to]));
    f.setStyle([
      new Style({ stroke: new Stroke({ color: '#fff', width: 7 }) }),
      new Style({ stroke: new Stroke({ color, width: 4, lineDash: [10, 6] }) }),
      new Style({
        geometry: new Point(to),
        image: new RegularShape({
          points: 3,
          radius: 13,
          rotation: a,
          rotateWithView: true,
          fill: new Fill({ color }),
          stroke: new Stroke({ color: '#fff', width: 2 }),
        }),
        text: new Text({
          text: `${Math.round(headingDeg)}°`,
          offsetY: -24,
          font: 'bold 14px Roboto, Arial, sans-serif',
          fill: new Fill({ color }),
          stroke: new Stroke({ color: '#fff', width: 4 }),
        }),
      }),
    ]);
    return f;
  }

  /** Strzałki kierunków kilku zdjęć naraz (zaznaczona działka). list: [{e, n, heading, color}] */
  showPhotoArrows(list) {
    this.arrowSource.clear();
    for (const r of list || []) {
      const f = this.arrowFeature([r.e, r.n], r.heading, 12, r.color);
      if (f) this.arrowSource.addFeature(f);
    }
  }

  /** Znacznik wyniku wyszukiwania albo punktu w formularzu. */
  setMark(coord, kind = 'search') {
    this.markSource.clear();
    if (!coord) return;
    const f = new Feature(new Point(coord));
    f.setStyle(
      kind === 'draft'
        ? new Style({
            image: new RegularShape({ points: 4, radius: 14, radius2: 0, angle: 0, stroke: new Stroke({ color: '#d81b60', width: 3 }) }),
          })
        : new Style({ image: new CircleStyle({ radius: 18, stroke: new Stroke({ color: '#d81b60', width: 4 }) }) }),
    );
    this.markSource.addFeature(f);
  }

  zoomTo(coord, resolution = 0.25) {
    const v = this.map.getView();
    v.animate({ center: coord, resolution: Math.min(v.getResolution(), resolution), duration: 400 });
  }

  /** Obrót mapy (radiany) – do strzałki północy; cb wołane przy każdej zmianie. */
  onRotation(cb) {
    this._rotCb = cb;
    const bind = () => {
      const v = this.map.getView();
      v.on('change:rotation', () => cb(v.getRotation()));
      cb(v.getRotation());
    };
    bind();
    this.map.on('change:view', bind);
  }

  /** Ustawienie mapy północą do góry. */
  resetNorth() {
    this.map.getView().animate({ rotation: 0, duration: 300 });
  }

  centerOn(coord) {
    this.map.getView().animate({ center: coord, duration: 300 });
  }

  center() {
    return this.map.getView().getCenter();
  }

  updateSize() {
    this.map.updateSize();
  }

  setPickMode(cb) {
    this.onPick = cb;
    this.map.getTargetElement()?.classList.toggle('picking', !!cb);
  }
}
