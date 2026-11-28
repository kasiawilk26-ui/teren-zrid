// Przechowywanie na tablecie (IndexedDB). Nic nie jest wysyłane poza urządzenie.
import { openDB } from 'idb';

const DB_NAME = 'teren-zrid';
let dbp = null;

function db() {
  if (!dbp) {
    dbp = openDB(DB_NAME, 1, {
      upgrade(d) {
        d.createObjectStore('kv');
        d.createObjectStore('photos', { keyPath: 'id' });
        d.createObjectStore('notes', { keyPath: 'id' });
        d.createObjectStore('blobs');
      },
    });
  }
  return dbp;
}

export const newId = () =>
  (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2));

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

/** Zapis zdjęcia: rekord + (opcjonalnie) plik zdjęcia jako Blob. */
export async function savePhoto(rec, blob) {
  const d = await db();
  const tx = d.transaction(['photos', 'blobs'], 'readwrite');
  if (blob) {
    tx.objectStore('blobs').put(blob, rec.id);
    rec = { ...rec, hasImage: true, mime: blob.type || rec.mime || 'image/jpeg' };
  } else if (rec.hasImage === false) {
    tx.objectStore('blobs').delete(rec.id);
  }
  tx.objectStore('photos').put(rec);
  await tx.done;
  return rec;
}

export async function getPhotoBlob(id) {
  return (await db()).get('blobs', id);
}

export async function deletePhoto(id) {
  const d = await db();
  const tx = d.transaction(['photos', 'blobs'], 'readwrite');
  tx.objectStore('photos').delete(id);
  tx.objectStore('blobs').delete(id);
  await tx.done;
}

export async function saveNote(rec) {
  await (await db()).put('notes', rec);
  return rec;
}
export async function deleteNote(id) {
  await (await db()).delete('notes', id);
}

export async function clearCollected() {
  const d = await db();
  const tx = d.transaction(['photos', 'notes', 'blobs'], 'readwrite');
  await Promise.all([tx.objectStore('photos').clear(), tx.objectStore('notes').clear(), tx.objectStore('blobs').clear(), tx.done]);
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
