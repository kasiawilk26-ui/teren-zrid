// Test obciążeniowy eksportu: dużo zdjęć i notatek z opisami (bez przeglądarki).
// Użycie: node scripts/stress-export.mjs [liczbaZdjec] [liczbaNotatek]
import { buildExportZip, buildMailFiles, buildDxfR12, preparePhotos, prepareNotes } from '../src/lib/exporter.js';
import { buildProjectZip, parseProjectZip } from '../src/lib/project.js';

const NP = Number(process.argv[2] || 9000);
const NN = Number(process.argv[3] || 2000);
const desc = 'Ogrodzenie z siatki na podmurówce, brama wjazdowa, drzewa owocowe – śliwy i jabłonie, ok. 25 m wzdłuż granicy; żywopłot';
const t0 = new Date('2026-11-28T08:00:00Z').getTime();
const photos = Array.from({ length: NP }, (_, i) => ({
  id: 'p' + i,
  date: new Date(t0 + i * 20000).toISOString(),
  parcel: `180202_2_0002_${1000 + Math.floor(i / 5)}/1`,
  e: 7568000 + (i % 300) * 7.3,
  n: 5514000 + Math.floor(i / 300) * 6.1,
  heading: (i * 37) % 360,
  description: desc,
  hasImage: false,
  externalName: 'DSC_' + String(i % 10000).padStart(4, '0'),
  posSource: 'naroznik',
  color: ['', 'czerwony', 'zielony'][i % 3],
}));
const notes = Array.from({ length: NN }, (_, i) => ({
  id: 'n' + i,
  date: new Date(t0 + i * 60000).toISOString(),
  parcel: `180202_2_0002_${1000 + i}/1`,
  e: 7568000 + (i % 200) * 9,
  n: 5514000 + Math.floor(i / 200) * 9,
  kind: 'ogrodzenie',
  description: desc + ' ' + desc,
  posSource: 'mapa',
}));

const time = (label, fn) => {
  const s = performance.now();
  const r = fn();
  console.log(`${label.padEnd(42)} ${(performance.now() - s).toFixed(0).padStart(6)} ms`);
  return r;
};
const mb = (n) => (n / 1048576).toFixed(2) + ' MB';

console.log(`Zdjęcia: ${NP}, notatki: ${NN}`);
time('przygotowanie numeracji (Z00x, N00x)', () => (preparePhotos(photos), prepareNotes(notes)));
const dxf = time('DXF R12', () => buildDxfR12(preparePhotos(photos), prepareNotes(notes)));
console.log('  rozmiar DXF:', mb(dxf.length));
const { zip } = time('ZIP (Excel + DXF + dane.json)', () => buildExportZip({ photos, notes, crs: 'EPSG:2178', drawingName: 'S19.DXF' }));
console.log('  rozmiar ZIP:', mb(zip.length));
const mail = time('pliki do maila (CSV + DXF.txt)', () => buildMailFiles({ photos, notes }));
console.log('  rozmiary:', mail.map((f) => `${f.name.split('_')[0]} ${mb(typeof f.data === 'string' ? Buffer.byteLength(f.data) : f.data.length)}`).join(', '));
const proj = time('plik projektu (zapis)', () => buildProjectZip({ photos, notes, settings: {}, drawingName: 'S19.DXF' }));
console.log('  rozmiar projektu:', mb(proj.length));
time('plik projektu (odczyt)', () => parseProjectZip(proj));
const mem = process.memoryUsage();
console.log('pamięć (heap):', mb(mem.heapUsed));
