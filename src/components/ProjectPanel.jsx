import { useRef, useState } from 'react';
import { PanelHead } from './common.jsx';
import { buildProjectZip, parseProjectZip, mergeRecords, projectFileName, PROJECT_SETTINGS } from '../lib/project.js';
import * as store from '../lib/store.js';
import { fmtDate } from '../lib/exporter.js';

/** Zapis projektu do pliku i wczytanie projektu z pliku. */
export function ProjectPanel({ photos, notes, drawing, say, onClose }) {
  const [busy, setBusy] = useState('');
  const [loaded, setLoaded] = useState(null); // podgląd wczytanego pliku przed zastosowaniem
  const inp = useRef(null);

  const save = async () => {
    setBusy('Zapisuję projekt…');
    try {
      const settings = {};
      for (const k of PROJECT_SETTINGS) {
        const v = await store.getSetting(k, undefined);
        if (v !== undefined) settings[k] = v;
      }
      const blobs = {};
      for (const p of photos) {
        if (!p.hasImage) continue;
        const b = await store.getPhotoBlob(p.id);
        if (b) blobs[p.id] = new Uint8Array(await b.arrayBuffer());
      }
      const zip = buildProjectZip({ photos, notes, settings, drawingName: drawing?.name || '', blobs });
      const name = projectFileName();
      const url = URL.createObjectURL(new Blob([zip], { type: 'application/zip' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      await store.setSetting('lastProjectSave', new Date().toISOString());
      say(`Zapisano projekt: ${name} (Pobrane).`);
    } catch (e) {
      say('Błąd zapisu projektu: ' + e.message);
    } finally {
      setBusy('');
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
    if (mode === 'replace' && !confirm('Zastąpić wszystkie obecne zdjęcia i notatki na tablecie danymi z pliku? Obecnych nie da się przywrócić.'))
      return;
    setBusy('Wczytuję projekt…');
    try {
      if (mode === 'replace') await store.clearCollected();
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
      <button className="primary big" disabled={!!busy} onClick={save}>
        💾 Zapisz projekt
      </button>
      <small className="muted">
        Zapisuje plik <b>projekt_teren_….zip</b> w Pobranych: wszystkie zdjęcia (także pliki z tabletu), notatki, nazwy obszarów,
        ustawienia warstw i kolorów, listę opisów. Kopia na wypadek wyczyszczenia danych albo do przeniesienia na komputer.
        Rysunek DXF wczytujesz osobno (📂 Rysunek).
      </small>
      <hr />
      <input ref={inp} type="file" hidden onChange={onFile} />
      <button disabled={!!busy} onClick={() => inp.current.click()}>
        📂 Wczytaj projekt z pliku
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
