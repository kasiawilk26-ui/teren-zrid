// Tworzy przykładowe pliki „z aparatu” z EXIF do ręcznego testu panelu „Z aparatu”.
// Użycie: node scripts/make-test-photos.mjs 2026-11-28 17:18:00   (godzina stanowiska)
import { mkdirSync, writeFileSync } from 'node:fs';
import { jpegWithExif } from '../test/helpers/jpegExif.js';

const [day = '2026-11-28', time = '17:18:00'] = process.argv.slice(2);
const base = new Date(`${day}T${time}`);
const exif = (sec) => {
  const d = new Date(base.getTime() + sec * 1000);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}:${p(d.getMonth() + 1)}:${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
};
const dir = new URL('../test-dane/aparat/', import.meta.url);
mkdirSync(dir, { recursive: true });
// Aparat spieszy się o 90 s.
writeFileSync(new URL('DSC_0100.JPG', dir), jpegWithExif(exif(-600 + 90))); // zdjęcie zegara: tablet pokazywał godzinę stanowiska − 10 min
writeFileSync(new URL('DSC_0101.JPG', dir), jpegWithExif(exif(30 + 90))); // 30 s po stanowisku
writeFileSync(new URL('DSC_0102.JPG', dir), jpegWithExif(exif(75 + 90)));
writeFileSync(new URL('DSC_0200.JPG', dir), jpegWithExif(exif(7200))); // za daleko
console.log('Zapisano 4 pliki w test-dane/aparat/');
