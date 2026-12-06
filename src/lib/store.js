// Przechowywanie na tablecie (IndexedDB). Nic nie jest wysyłane poza urządzenie.
// Zabezpieczenia zapisków: usunięte wpisy trafiają do kosza (30 dni), każda poprawka wpisu
// zostawia poprzednią wersję w historii, a każda zmiana jest liczona do przypomnienia o kopii zapasowej.
import { openDB } from 'idb';

const DB_NAME = 'teren-zrid';
export const KEEP_DAYS = 30;
let dbp = null;

function db() {
  if (!dbp) {
    dbp = openDB(DB_NAME, 2, {
      upgrade(d, oldVersion) {
        if (oldVersion < 1) {
          d.createObjectStore('kv');
          d.createObjectStore('photos', { keyPath: 'id' });
          d.createObjectStore('notes', { keyPath: 'id' });
          d.createObjectStore('blobs');
        }
        if (oldVersion < 2) {
          d.createObjectStore('trash', { keyPath: 'tid' });
          const h = d.createObjectStore('history', { keyPath: 'hid', autoIncrement: true });
          h.createIndex('rec', 'recId');
        }
      },
      // inna karta z nowszą wersją aplikacji – zwalniamy bazę, żeby mogła się zaktualizować
      blocking() {
        dbp?.then((d) => d.close());
        dbp = null;
      },
    });
  }
  return dbp;
}

export const newId = () =>
  (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2));

// ---------- licznik zmian od ostatniej kopii ----------
export const CHANGE_EVENT = 'teren-change';
async function markChanged(n = 1) {
  const d = await db();
  const c = (await d.get('kv', 'set:changesSinceBackup')) || 0;
  await d.put('kv', c + n, 'set:changesSinceBackup');
  globalThis.dispatchEvent?.(new Event(CHANGE_EVENT));
}
export async function getBackupState() {
  const d = await db();
  return {
    changes: (await d.get('kv', 'set:changesSinceBackup')) || 0,
    last: (await d.get('kv', 'set:lastBackup')) || null, // {at, kind}
  };
}
/** Po zrobieniu kopii: zapamiętaj czas i wyzeruj licznik zmian. kind: 'plik' | 'mail' | 'auto' */
export async function markBackedUp(kind) {
  const d = await db();
  await d.put('kv', { at: new Date().toISOString(), kind }, 'set:lastBackup');
  await d.put('kv', 0, 'set:changesSinceBackup');
  globalThis.dispatchEvent?.(new Event(CHANGE_EVENT));
}

export async function saveDrawing(drawing) {
  await (await db()).put('kv', drawing, 'drawing');
}
export async function loadDrawing() {
  return (await db()).get('kv', 'drawing');
}

export async function getSetting(key, def) {
  const v = await (await db()).get('kv', 'set:' + key);
  return v === undefined ? def : v;
}
export async function setSetting(key, value) {
  await (await db()).put('kv', value, 'set:' + key);
}

export async function listRecords(store) {
  return (await db()).getAll(store);
}

/** Czy wpis faktycznie się zmienił (bez pola „updated”). */
export function recordDiffers(a, b) {
  const strip = (r) => JSON.stringify({ ...r, updated: undefined });
  return strip(a) !== strip(b);
}

/** Zapis zdjęcia: rekord + (opcjonalnie) plik zdjęcia jako Blob. Poprzednia wersja trafia do historii. */
export async function savePhoto(rec, blob) {
  const d = await db();
  const tx = d.transaction(['photos', 'blobs', 'history'], 'readwrite');
  if (blob) {
    tx.objectStore('blobs').put(blob, rec.id);
    rec = { ...rec, hasImage: true, mime: blob.type || rec.mime || 'image/jpeg' };
  } else if (rec.hasImage === false) {
    tx.objectStore('blobs').delete(rec.id);
  }
  const prev = await tx.objectStore('photos').get(rec.id);
  if (prev && recordDiffers(prev, rec)) tx.objectStore('history').add({ recId: rec.id, type: 'photo', rec: prev, at: new Date().toISOString() });
  tx.objectStore('photos').put(rec);
  await tx.done;
  await markChanged();
  return rec;
}

export async function getPhotoBlob(id) {
  return (await db()).get('blobs', id);
}

/** Usunięcie zdjęcia = przeniesienie do kosza (razem z plikiem zdjęcia). */
export async function deletePhoto(id) {
  const d = await db();
  const tx = d.transaction(['photos', 'blobs', 'trash'], 'readwrite');
  const rec = await tx.objectStore('photos').get(id);
  const blob = await tx.objectStore('blobs').get(id);
  if (rec) tx.objectStore('trash').put({ tid: `photo:${id}:${Date.now()}`, type: 'photo', rec, blob: blob || null, deletedAt: new Date().toISOString() });
  tx.objectStore('photos').delete(id);
  tx.objectStore('blobs').delete(id);
  await tx.done;
  await markChanged();
}

export async function saveNote(rec) {
  const d = await db();
  const tx = d.transaction(['notes', 'history'], 'readwrite');
  const prev = await tx.objectStore('notes').get(rec.id);
  if (prev && recordDiffers(prev, rec)) tx.objectStore('history').add({ recId: rec.id, type: 'note', rec: prev, at: new Date().toISOString() });
  tx.objectStore('notes').put(rec);
  await tx.done;
  await markChanged();
  return rec;
}

/** Usunięcie notatki = przeniesienie do kosza. */
export async function deleteNote(id) {
  const d = await db();
  const tx = d.transaction(['notes', 'trash'], 'readwrite');
  const rec = await tx.objectStore('notes').get(id);
  if (rec) tx.objectStore('trash').put({ tid: `note:${id}:${Date.now()}`, type: 'note', rec, blob: null, deletedAt: new Date().toISOString() });
  tx.objectStore('notes').delete(id);
  await tx.done;
  await markChanged();
}

/** „Usuń wszystko” – wszystkie zdjęcia i notatki trafiają do kosza (do odzyskania przez 30 dni). */
export async function clearCollected() {
  const d = await db();
  const tx = d.transaction(['photos', 'notes', 'blobs', 'trash'], 'readwrite');
  const now = Date.now();
  const at = new Date(now).toISOString();
  const photos = await tx.objectStore('photos').getAll();
  const notes = await tx.objectStore('notes').getAll();
  for (const rec of photos) {
    const blob = await tx.objectStore('blobs').get(rec.id);
    tx.objectStore('trash').put({ tid: `photo:${rec.id}:${now}`, type: 'photo', rec, blob: blob || null, deletedAt: at });
  }
  for (const rec of notes) tx.objectStore('trash').put({ tid: `note:${rec.id}:${now}`, type: 'note', rec, blob: null, deletedAt: at });
  tx.objectStore('photos').clear();
  tx.objectStore('notes').clear();
  tx.objectStore('blobs').clear();
  await tx.done;
  await markChanged(photos.length + notes.length);
}

// ---------- kosz ----------
export async function listTrash() {
  const all = await (await db()).getAll('trash');
  return all.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
}

/** Przywraca wpis z kosza. Zwraca {type, rec}. Wpis o tym samym id, jeśli istnieje, zostaje zastąpiony (z historią). */
export async function restoreFromTrash(tid) {
  const d = await db();
  const item = await d.get('trash', tid);
  if (!item) return null;
  const rec = item.type === 'photo' ? await savePhoto(item.rec, item.blob || null) : await saveNote(item.rec);
  await d.delete('trash', tid);
  return { type: item.type, rec };
}

// ---------- historia zmian wpisu ----------
export async function listHistory(recId) {
  const all = await (await db()).getAllFromIndex('history', 'rec', recId);
  return all.sort((a, b) => b.at.localeCompare(a.at));
}

/** Usuwa z kosza i historii wpisy starsze niż KEEP_DAYS dni (wywoływane przy starcie). */
export async function purgeOld(days = KEEP_DAYS) {
  const d = await db();
  const limit = new Date(Date.now() - days * 86400000).toISOString();
  const tx = d.transaction(['trash', 'history'], 'readwrite');
  let c = await tx.objectStore('trash').openCursor();
  while (c) {
    if (c.value.deletedAt < limit) await c.delete();
    c = await c.continue();
  }
  c = await tx.objectStore('history').openCursor();
  while (c) {
    if (c.value.at < limit) await c.delete();
    c = await c.continue();
  }
  await tx.done;
}

/** Prośba o trwałe przechowywanie – Chrome wtedy nie usunie danych przy braku miejsca. */
export async function requestPersistence() {
  try {
    if (navigator.storage?.persisted && (await navigator.storage.persisted())) return true;
    return (await navigator.storage?.persist?.()) || false;
  } catch {
    return false;
  }
}

export async function storageEstimate() {
  try {
    return await navigator.storage.estimate();
  } catch {
    return null;
  }
}
