import { useRef, useState } from 'react';
import { PanelHead } from './common.jsx';
import { parseProjectZip, mergeRecords, PROJECT_SETTINGS } from '../lib/project.js';
import { backupToDownloads, backupByMail } from '../lib/backup.js';
import * as store from '../lib/store.js';
import { fmtDate } from '../lib/exporter.js';

/** Zapis projektu do pliku i wczytanie projektu z pliku. */
export function ProjectPanel({ photos, notes, drawing, backup, say, onClose }) {
  const [busy, setBusy] = useState('');
  const [loaded, setLoaded] = useState(null); // podgląd wczytanego pliku przed zastosowaniem
  const inp = useRef(null);

  const save = async () => {
    setBusy('Zapisuję kopię…');
    try {
      const name = await backupToDownloads({ photos, notes, drawingName: drawing?.name || '' });
      say(`Zapisano kopię: ${name} (Pobrane).`);
    } catch (e) {
      say('Błąd zapisu kopii: ' + e.message);
    } finally {
      setBusy('');
    }
  };
  const mail = async () => {
    try {
      const msg = await backupByMail({ photos, notes, drawingName: drawing?.name || '' });
      if (msg) say(msg);
    } catch (e) {
      say('Błąd wysyłania kopii: ' + e.message);
    }
  };

  const onFile = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      setLoaded({ ...parseProjectZip(new Uint8Array(await f.arrayBuffer())), fileName: f.name });
    } catch (ex) {
      say(ex.message);
    }
  };

  const apply = async (mode) => {
    if (!loaded) return;
    if (mode === 'replace' && !confirm('Zastąpić wszystkie obecne zdjęcia i notatki na tablecie danymi z pliku? Obecne trafią do kosza, a ich kopia zapisze się w Pobranych.'))
      return;
    setBusy('Wczytuję projekt…');
    try {
      if (mode === 'replace' && photos.length + notes.length) {
        // zabezpieczenie: kopia obecnych danych przed zastąpieniem
        await backupToDownloads({ photos, notes, drawingName: drawing?.name || '', kind: 'auto' });
        await store.clearCollected();
      }
      const basePhotos = mode === 'replace' ? [] : photos;
      const baseNotes = mode === 'replace' ? [] : notes;
      for (const p of mergeRecords([], loaded.photos)) {
        const bytes = loaded.blobs[p.id];
        await store.savePhoto(p, bytes ? new Blob([bytes], { type: p.mime || 'image/jpeg' }) : null);
      }
      for (const n of loaded.notes) await store.saveNote(n);
      for (const [k, v] of Object.entries(loaded.settings || {})) if (PROJECT_SETTINGS.includes(k)) await store.setSetting(k, v);
      const total = mergeRecords(basePhotos, loaded.photos).length + mergeRecords(baseNotes, loaded.notes).length;
      say(`Wczytano projekt (${total} wpisów). Odświeżam…`);
      setTimeout(() => window.location.reload(), 800);
    } catch (e) {
      say('Błąd wczytywania: ' + e.message);
      setBusy('');
    }
  };

  return (
    <div className="panel">
      <PanelHead title="Projekt" onClose={onClose} />
      <p className="info">
        Na tablecie: zdjęcia <b>{photos.length}</b>, notatki <b>{notes.length}</b>
        {drawing ? (
          <>
            <br />
            Rysunek: {drawing.name}
          </>
        ) : null}
      </p>
      <h3>Kopia zapasowa</h3>
      {backup && (
        <p className={`info ${backup.level}`}>
          {backup.text}
          {!backup.persisted && (
            <>
              <br />
              ⚠ Przeglądarka nie potwierdziła trwałej pamięci – rób kopie częściej.
            </>
          )}
        </p>
      )}
      <button className="primary big" disabled={!!busy} onClick={save}>
        💾 Zrób kopię teraz (do Pobranych)
      </button>
      <small className="muted">
        Zapisuje plik <b>projekt_teren_….zip</b> w Pobranych: wszystkie zdjęcia (także pliki z tabletu), notatki, nazwy obszarów,
        ustawienia warstw i kolorów, listę opisów. Plik zostaje na tablecie nawet po odinstalowaniu aplikacji.
        Rysunek DXF wczytujesz osobno (📂 Rysunek).
      </small>
      <button disabled={!!busy} onClick={mail}>
        ✉ Wyślij kopię mailem
      </button>
      <small className="muted">
        Gdy jest zasięg (np. w przerwie i na koniec dnia): plik <b>kopia_teren_….txt</b> idzie do biura – chroni nawet przy zgubieniu
        tabletu. Zawiera wszystkie wpisy i ustawienia, bez plików zdjęć z aparatu tabletu.
      </small>
      <hr />
      <input ref={inp} type="file" hidden onChange={onFile} />
      <button disabled={!!busy} onClick={() => inp.current.click()}>
        📂 Wczytaj projekt z pliku (ZIP lub kopia .txt)
      </button>
      {loaded && (
        <div className="field">
          <p className="info">
            <b>{loaded.fileName}</b>
            <br />
            zapisany {fmtDate(loaded.savedAt)} · zdjęcia {loaded.photos.length} · notatki {loaded.notes.length}
            {loaded.drawingName ? ` · rysunek ${loaded.drawingName}` : ''}
          </p>
          {drawing && loaded.drawingName && loaded.drawingName !== drawing.name && (
            <p className="error small">Uwaga: projekt był robiony na rysunku {loaded.drawingName}, a wczytany jest {drawing.name}.</p>
          )}
          <button className="primary" disabled={!!busy} onClick={() => apply('merge')}>
            Dołącz do obecnych danych
          </button>
          <button className="danger" disabled={!!busy} onClick={() => apply('replace')}>
            Zastąp obecne dane
          </button>
        </div>
      )}
      {busy && <p className="info">⏳ {busy}</p>}
    </div>
  );
}
