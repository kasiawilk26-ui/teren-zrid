import proj4 from 'proj4';

// Definicje układów (GRS80, parametry wg EPSG).
export const CRS_DEFS = {
  'EPSG:2176': '+proj=tmerc +lat_0=0 +lon_0=15 +k=0.999923 +x_0=5500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  'EPSG:2177': '+proj=tmerc +lat_0=0 +lon_0=18 +k=0.999923 +x_0=6500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  'EPSG:2178': '+proj=tmerc +lat_0=0 +lon_0=21 +k=0.999923 +x_0=7500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  'EPSG:2179': '+proj=tmerc +lat_0=0 +lon_0=24 +k=0.999923 +x_0=8500000 +y_0=0 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  'EPSG:2180': '+proj=tmerc +lat_0=0 +lon_0=19 +k=0.9993 +x_0=500000 +y_0=-5300000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
};

// Przybliżone zasięgi (wschód/północ) – potrzebne OpenLayers do skali i reprojekcji podkładu.
export const CRS_EXTENTS = {
  'EPSG:2176': [5400000, 5600000, 5650000, 6100000],
  'EPSG:2177': [6400000, 5450000, 6650000, 6100000],
  'EPSG:2178': [7400000, 5400000, 7650000, 6100000],
  'EPSG:2179': [8400000, 5500000, 8550000, 6000000],
  'EPSG:2180': [140000, 120000, 900000, 800000],
};

export const CRS_LABELS = {
  'EPSG:2178': 'PL-2000 strefa 7 (EPSG:2178)',
  'EPSG:2180': 'PL-1992 (EPSG:2180)',
  'EPSG:2176': 'PL-2000 strefa 5 (EPSG:2176)',
  'EPSG:2177': 'PL-2000 strefa 6 (EPSG:2177)',
  'EPSG:2179': 'PL-2000 strefa 8 (EPSG:2179)',
};

for (const [code, def] of Object.entries(CRS_DEFS)) proj4.defs(code, def);

/** WGS84 (lon, lat) → układ rysunku [wschód, północ]. */
export function fromWgs84(crs, lon, lat) {
  return proj4('EPSG:4326', crs, [lon, lat]);
}

/** Układ rysunku [wschód, północ] → WGS84 [lon, lat]. */
export function toWgs84(crs, e, n) {
  return proj4(crs, 'EPSG:4326', [e, n]);
}

export { proj4 };
