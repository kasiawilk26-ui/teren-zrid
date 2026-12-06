// Kopia zapasowa zapisków z terenu:
//  - plik projektu ZIP w Pobranych (wszystko, także pliki zdjęć z aparatu tabletu),
//  - kopia mailem jako .txt (Chrome pozwala dołączać do maila tylko niektóre typy plików, ZIP nie):
//    wszystkie wpisy i ustawienia, bez plików zdjęć z tabletu. Oba pliki wczytuje się w zakładce Projekt.
import { buildProjectZip, projectFileName, PROJECT_FORMAT, PROJECT_SETTINGS } from './project.js';
import * as store from './store.js';

async function readSettings() {
  const settings = {};
  for (const k of PROJECT_SETTINGS) {
    const v = await store.getSetting(k, undefined);
    if (v !== undefined) settings[k] = v;
  }
  return settings;
}

/** Plik projektu ZIP (z plikami zdjęć z tabletu). */
export async function makeBackupZip({ photos, notes, drawingName = '' }) {
  const blobs = {};
  for (const p of photos) {
    if (!p.hasImage) continue;
    const b = await store.getPhotoBlob(p.id);
    if (b) blobs[p.id] = new Uint8Array(await b.arrayBuffer());
  }
  const zip = buildProjectZip({ photos, notes, settings: await readSettings(), drawingName, blobs });
  return { blob: new Blob([zip], { type: 'application/zip' }), name: projectFileName() };
}

/** Kopia tekstowa (do maila): projekt.json jako .txt. */
export async function makeBackupText({ photos, notes, drawingName = '', now = new Date() }) {
  const text = JSON.stringify({ format: PROJECT_FORMAT, savedAt: now.toISOString(), drawingName, settings: await readSettings(), photos, notes });
  const name = projectFileName(now).replace(/^projekt_teren_/, 'kopia_teren_').replace(/\.zip$/, '.txt');
  return { file: new File([text], name, { type: 'text/plain' }), name };
}

export function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** Kopia do Pobranych. Zwraca nazwę pliku. */
export async function backupToDownloads({ photos, notes, drawingName, kind = 'plik' }) {
  const { blob, name } = await makeBackupZip({ photos, notes, drawingName });
  downloadBlob(blob, name);
  await store.markBackedUp(kind);
  return name;
}

/**
 * Kopia mailem: okno „Udostępnij” z plikiem kopii (wybierz Gmail). Gdy przeglądarka nie udostępnia plików –
 * plik do Pobranych i poczta z tematem (plik dołącza się spinaczem). Zwraca opis wyniku albo null (anulowano).
 */
export async function backupByMail({ photos, notes, drawingName }) {
  const { file, name } = await makeBackupText({ photos, notes, drawingName });
  const subject = `Teren ZRID – kopia zapasowa ${name.replace(/^kopia_teren_|\.txt$/g, '')}`;
  const text = [
    'Kopia zapasowa zapisków z aplikacji terenowej Teren ZRID.',
    `Zdjęcia: ${photos.length}, notatki: ${notes.length}${drawingName ? `, rysunek: ${drawingName}` : ''}.`,
    'Odtworzenie: aplikacja Teren ZRID → Projekt → Wczytaj projekt z pliku → wskaż ten plik .txt.',
  ].join('\n');
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: subject, text });
      await store.markBackedUp('mail');
      return 'Kopia wysłana do udostępnienia (wybierz pocztę i wyślij).';
    } catch (e) {
      if (e.name === 'AbortError') return null;
    }
  }
  downloadBlob(file, name);
  await store.markBackedUp('plik');
  const to = String((await store.getSetting('mailTo', '')) || '').replace(/\s+/g, '');
  setTimeout(() => {
    window.location.href = `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
  }, 900);
  return `Zapisano ${name} w Pobranych – w poczcie dołącz go spinaczem.`;
}
