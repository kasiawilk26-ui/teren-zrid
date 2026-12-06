import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapView } from './map/MapView.js';
import { fromWgs84 } from './lib/crs.js';
import * as store from './lib/store.js';
import { watchGps } from './lib/sensors.js';
import { allParcelIds } from './lib/geo.js';
import { buildParcels, parcelAt, applyAreaNames, PARCELS_VERSION } from './lib/parcels.js';
import { photoColor, DEFAULT_PHOTO_COLOR } from './lib/palette.js';
import { PhotoForm } from './components/PhotoForm.jsx';
import { NoteForm } from './components/NoteForm.jsx';
import { LoadPanel, LayersPanel, SearchPanel, ListPanel, ExportPanel } from './components/Panels.jsx';
import { ProjectPanel } from './components/ProjectPanel.jsx';
import { AreaNamer } from './components/AreaNamer.jsx';
import { recordParcels } from './lib/recordParcels.js';
import { backupToDownloads, backupByMail } from './lib/backup.js';
import { backupStatus } from './lib/backupStatus.js';

const byDate = (a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id));

export default function App() {
  const mapEl = useRef(null);
  const mapRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [drawing, setDrawing] = useState(null);
  const [crs, setCrs] = useState('EPSG:2178');
  const [visibility, setVisibility] = useState({});
  const [colors, setColors] = useState({});
  const [base, setBase] = useState('orto');
  const [ortoState, setOrtoState] = useState('');
  const [rotation, setRotation] = useState(0); // obrót mapy (radiany) – strzałka północy
  const lastNonOrto = useRef('osm');
  const [showRec, setShowRec] = useState({ photos: true, notes: true });
  const [photos, setPhotos] = useState([]);
  const [notes, setNotes] = useState([]);
  const [panel, setPanel] = useState(null); // load | layers | search | list | export
  const [editing, setEditing] = useState(null); // {type, rec}
  const [picking, setPicking] = useState(false);
  const [gpsOn, setGpsOn] = useState(false);
  const [gpsTry, setGpsTry] = useState(0); // ponowne uruchomienie GPS po odmowie lub błędzie
  const [gpsRaw, setGpsRaw] = useState(null);
  const [gpsErr, setGpsErr] = useState('');
  const [toast, setToast] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [needRefresh, setNeedRefresh] = useState(null);
  const followRef = useRef(false);

  const say = useCallback((msg) => {
    setToast(msg);
    clearTimeout(say.t);
    say.t = setTimeout(() => setToast(''), 3500);
  }, []);

  // ---------- kopia zapasowa: licznik zmian, czas ostatniej kopii, przypomnienie ----------
  const [backupState, setBackupState] = useState({ changes: 0, last: null });
  const [persisted, setPersisted] = useState(true);
  const [now, setNow] = useState(Date.now());
  const [snooze, setSnooze] = useState(null); // {until, changes} – „Później”
  useEffect(() => {
    const load = () => store.getBackupState().then(setBackupState);
    load();
    window.addEventListener(store.CHANGE_EVENT, load);
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => {
      window.removeEventListener(store.CHANGE_EVENT, load);
      clearInterval(t);
    };
  }, []);
  const backup = useMemo(() => ({ ...backupStatus(backupState, now), persisted }), [backupState, now, persisted]);
  const snoozed = snooze && now < snooze.until && backupState.changes < snooze.changes + 10;
  const [backingUp, setBackingUp] = useState(false);
  const doBackup = async () => {
    setBackingUp(true);
    try {
      const name = await backupToDownloads({ photos, notes, drawingName: drawing?.name || '' });
      say(`Kopia zapisana w Pobranych: ${name}`);
    } catch (e) {
      say('Błąd kopii: ' + e.message);
    } finally {
      setBackingUp(false);
    }
  };
  const doMailBackup = async () => {
    try {
      const msg = await backupByMail({ photos, notes, drawingName: drawing?.name || '' });
      if (msg) say(msg);
    } catch (e) {
      say('Błąd wysyłania kopii: ' + e.message);
    }
  };

  // ---------- start: mapa + dane z IndexedDB ----------
  useEffect(() => {
    const mv = new MapView(mapEl.current);
    mapRef.current = mv;
    if (import.meta.env.DEV) window.__mapView = mv; // tylko do diagnostyki w trybie deweloperskim
    mv.onOrtoState(setOrtoState);
    mv.onRotation(setRotation);
    (async () => {
      const [d, c, vis, cols, b, ph, nt] = await Promise.all([
        store.loadDrawing(),
        store.getSetting('crs', 'EPSG:2178'),
        store.getSetting('visibility', {}),
        store.getSetting('colors', {}),
        store.getSetting('base', 'orto'),
        store.listRecords('photos'),
        store.listRecords('notes'),
      ]);
      setCrs(c);
      mv.setCrs(c);
      setVisibility(vis);
      setColors(cols);
      mv.setColors(cols); // przed rysunkiem – warstwy od razu w wybranych kolorach
      setBase(b);
      setPhotos(ph);
      setNotes(nt);
      if (d) {
        // Rysunek wczytany przed dodaniem poligonów – zbuduj działki raz i zapamiętaj.
        if (!d.parcels || d.parcelsVersion !== PARCELS_VERSION) {
          const { parcels, stats } = buildParcels(d);
          d.parcels = parcels;
          d.parcelStats = stats;
          d.parcelsVersion = PARCELS_VERSION;
          store.saveDrawing(d);
        }
        setDrawing(d);
        mv.setDrawing(d, vis);
        mv.setParcels(d.parcels, vis.__parcels !== false);
        mv.fitDrawing(d);
      } else {
        setPanel('load');
      }
      setReady(true);
      store.requestPersistence().then(setPersisted);
      store.purgeOld().catch(() => {});
    })();
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    const ro = new ResizeObserver(() => mv.updateSize());
    ro.observe(mapEl.current);
    // Rejestracja service workera (tryb offline) – tylko w wersji zbudowanej.
    if (import.meta.env.PROD) {
      import('virtual:pwa-register').then(({ registerSW }) => {
        const update = registerSW({
          onNeedRefresh: () => setNeedRefresh(() => () => update(true)),
          onOfflineReady: () => say('Aplikacja gotowa do pracy offline.'),
        });
      });
    }
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      ro.disconnect();
    };
  }, [say]);

  useEffect(() => {
    mapRef.current?.setBase(base);
    if (base !== 'orto') {
      lastNonOrto.current = base;
      setOrtoState('');
    }
    if (ready) store.setSetting('base', base);
  }, [base, ready]);

  const toggleOrto = () => setBase((b) => (b === 'orto' ? (lastNonOrto.current === 'osm' ? 'osm' : 'none') : 'orto'));

  // ---------- etykiety Z001 / N001 jak w eksporcie ----------
  const labeled = useMemo(() => {
    // etykieta zdjęcia = numer z aparatu (np. DSC_0778); zdjęcia z tabletu bez numeru – kolejny Z001, Z002…
    const p = [...photos].sort(byDate).map((r, i) => ({ ...r, label: String(r.externalName || '').trim() || 'Z' + String(i + 1).padStart(3, '0') }));
    const n = [...notes].sort(byDate).map((r, i) => ({ ...r, label: 'N' + String(i + 1).padStart(3, '0') }));
    return { photos: p, notes: n };
  }, [photos, notes]);

  useEffect(() => {
    mapRef.current?.setRecords(labeled.photos, labeled.notes, showRec);
  }, [labeled, showRec]);

  const parcelIds = useMemo(() => allParcelIds(drawing), [drawing]);
  // Numery nadane ręcznie obszarom bez numeru (np. druga część czasowego zajęcia)
  const [areaNames, setAreaNames] = useState({});
  useEffect(() => {
    store.getSetting('areaNames', {}).then(setAreaNames);
  }, []);
  const effParcels = useMemo(() => applyAreaNames(drawing?.parcels, areaNames), [drawing, areaNames]);
  const drawingEff = useMemo(() => (drawing ? { ...drawing, parcels: effParcels } : null), [drawing, effParcels]);
  useEffect(() => {
    mapRef.current?.setParcels(effParcels, visibility.__parcels !== false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effParcels]);
  const nameArea = (p, id, occ) => {
    const next = { ...areaNames };
    if (id) next[p.key] = { id, occ };
    else delete next[p.key];
    setAreaNames(next);
    store.setSetting('areaNames', next);
    const named = id ? { ...p, id, nr: id, occ, custom: true } : { ...p, id: null, nr: undefined, occ: null, custom: false };
    setSelParcel(named);
    mapRef.current?.highlightParcel(named);
    say(id ? `Obszar nazwany: ${id}` : 'Usunięto numer obszaru.');
  };
  // ostatni opis każdej działki (jeden opis na działkę, podpowiadany przy kolejnych zdjęciach)
  const parcelDescriptions = useMemo(() => {
    const m = {};
    for (const p of [...photos].sort(byDate)) if (p.parcel && p.description) m[p.parcel] = p.description;
    return m;
  }, [photos]);

  // ---------- GPS ----------
  useEffect(() => {
    if (!gpsOn) return undefined;
    setGpsErr('');
    return watchGps(
      (p) => {
        setGpsErr('');
        setGpsRaw(p);
      },
      (m) => setGpsErr(m),
    );
  }, [gpsOn, gpsTry]);

  const gps = useMemo(() => {
    if (!gpsRaw) return null;
    const [e, n] = fromWgs84(crs, gpsRaw.lon, gpsRaw.lat);
    return { ...gpsRaw, e, n };
  }, [gpsRaw, crs]);

  useEffect(() => {
    mapRef.current?.setGps(gps);
    if (gps && followRef.current) {
      followRef.current = false;
      mapRef.current.zoomTo([gps.e, gps.n], 0.5);
    }
  }, [gps]);

  const toMe = () => {
    if (gpsErr) {
      // po odmowie/błędzie zapytaj o lokalizację jeszcze raz
      followRef.current = true;
      setGpsOn(true);
      setGpsTry((n) => n + 1);
      say('Ponawiam lokalizację…');
      return;
    }
    if (!gpsOn) {
      followRef.current = true;
      setGpsOn(true);
      say('Szukam pozycji GPS…');
    } else if (gps) {
      mapRef.current.zoomTo([gps.e, gps.n], 1);
    } else {
      followRef.current = true;
      say('Czekam na pozycję GPS…');
    }
  };

  // ---------- rysunek ----------
  const onDrawingLoaded = async (d, newCrs) => {
    // zachowaj ustawienia widoczności warstw (po nazwie) z poprzedniego rysunku
    const vis = { ...visibility };
    setDrawing(d);
    setVisibility(vis);
    if (newCrs !== crs) {
      setCrs(newCrs);
      mapRef.current.setCrs(newCrs);
      await store.setSetting('crs', newCrs);
    }
    mapRef.current.setDrawing(d, vis);
    mapRef.current.setParcels(d.parcels || [], vis.__parcels !== false);
    mapRef.current.highlightParcel(null);
    setSelParcel(null);
    mapRef.current.fitDrawing(d);
    mapRef.current.setRecords(labeled.photos, labeled.notes, showRec);
    await store.saveDrawing(d);
    await store.setSetting('visibility', vis);
    setPanel(null);
    say(`Wczytano ${d.name}: ${d.layers.length} warstw, ${(d.parcels || []).length} działek.`);
  };

  // Zapisany zestaw ustawień warstw (widoczność, kolory, podkład) – do przywrócenia jednym przyciskiem.
  const [layerPresetAt, setLayerPresetAt] = useState('');
  useEffect(() => {
    store.getSetting('layerPreset', null).then((p) => p && setLayerPresetAt(p.savedAt));
  }, []);
  const saveLayerPreset = async () => {
    const savedAt = new Date().toISOString();
    await store.setSetting('layerPreset', { visibility, colors, base, savedAt });
    await store.setSetting('visibility', visibility);
    await store.setSetting('colors', colors);
    await store.setSetting('base', base);
    setLayerPresetAt(savedAt);
    say('Zapisano ustawienia warstw.');
  };
  const restoreLayerPreset = async () => {
    const p = await store.getSetting('layerPreset', null);
    if (!p) return;
    const vis = p.visibility || {};
    setVisibility(vis);
    await store.setSetting('visibility', vis);
    for (const l of drawing?.layers || []) mapRef.current.setLayerVisible(l.name, vis[l.name] !== false);
    mapRef.current.setParcelsVisible(vis.__parcels !== false);
    changeColors(p.colors || {});
    if (p.base) setBase(p.base);
    say('Przywrócono zapisane ustawienia warstw.');
  };

  const changeColors = (next) => {
    setColors(next);
    mapRef.current.setColors(next);
    store.setSetting('colors', next);
  };

  const toggleLayer = (name, v) => {
    const next = { ...visibility, [name]: v };
    setVisibility(next);
    if (name === '__parcels') mapRef.current.setParcelsVisible(v);
    else mapRef.current.setLayerVisible(name, v);
    store.setSetting('visibility', next);
  };

  // ---------- działki (poligony) ----------
  const [selParcel, setSelParcel] = useState(null);
  const [naming, setNaming] = useState(false); // edycja numeru obszaru na karcie
  const [areaDraft, setAreaDraft] = useState(null); // numer obszaru wskazany na mapie {key, id, occ}
  const [tappedParcel, setTappedParcel] = useState(null); // {p, t} – do formularza
  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.onParcel = (p, coord) => {
      if (picking) return;
      if (editing) {
        // formularz otwarty: dotknięta działka trafia do pola „Działka”
        if (p) {
          mapRef.current.highlightParcel(p);
          setTappedParcel({ p, coord, t: Date.now() });
        }
        return;
      }
      setSelParcel(p);
      setNaming(false);
      mapRef.current.highlightParcel(p);
    };
  }, [editing, picking]);
  // po zamknięciu formularza zdejmij podświetlenie działki
  useEffect(() => {
    if (!editing) {
      setTappedParcel(null);
      if (!selParcel) mapRef.current?.highlightParcel(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);
  const closeParcel = () => {
    setSelParcel(null);
    mapRef.current.highlightParcel(null);
  };
  // Zdjęcia i notatki przypisane do zaznaczonej działki (po TERYT, numerze lub numerze przed podziałem).
  // Indeks wpisów wg działki – karta działki nie przegląda tysięcy wpisów przy każdym dotknięciu.
  const recordsByParcel = useMemo(() => {
    const idx = (list) => {
      const m = new Map();
      for (const r of list) {
        // zdjęcie z kilkoma działkami jest w karcie każdej z nich
        for (const k of recordParcels(r)) {
          if (!m.has(k)) m.set(k, []);
          m.get(k).push(r);
        }
      }
      return m;
    };
    return { photos: idx(labeled.photos), notes: idx(labeled.notes) };
  }, [labeled]);
  const parcelRecords = useMemo(() => {
    if (!selParcel?.id) return { photos: [], notes: [] };
    const ids = new Set(
      [selParcel.id, selParcel.teryt, selParcel.nr, selParcel.przed]
        .flatMap((v) => String(v || '').split(', '))
        .filter(Boolean),
    );
    const pick = (list) => [...new Set([...ids].flatMap((id) => list.get(id) || []))];
    return { photos: pick(recordsByParcel.photos), notes: pick(recordsByParcel.notes) };
  }, [selParcel, recordsByParcel]);
  // Strzałki kierunków zdjęć zaznaczonej działki (gdy nie jest otwarty formularz).
  useEffect(() => {
    if (editing || !mapRef.current) return;
    mapRef.current.showPhotoArrows(
      selParcel
        ? parcelRecords.photos
            .filter((r) => Number.isFinite(r.e) && Number.isFinite(r.heading))
            .map((r) => ({ e: r.e, n: r.n, heading: r.heading, color: (photoColor(r.color) || DEFAULT_PHOTO_COLOR).hex }))
        : [],
    );
  }, [selParcel, parcelRecords, editing]);
  const openRecord = (type, r) => {
    const rec = (type === 'photo' ? photos : notes).find((x) => x.id === r.id);
    if (!rec) return;
    setPanel(null);
    setEditing({ type, rec });
  };

  const startForParcel = (type, p) => {
    setTappedParcel(null);
    setPanel(null);
    setSelParcel(null);
    setEditing({ type, rec: null, preset: { parcel: p.id } });
  };

  // ---------- wskazywanie punktu na mapie ----------
  // msg: podpowiedź na pasku (np. „Dotknij miejsca, z którego robisz zdjęcie”)
  const [pickMsg, setPickMsg] = useState('');
  const requestPick = useCallback((cb, msg) => {
    setPickMsg(msg || 'Dotknij mapy, aby wskazać punkt');
    setPicking(true);
    mapRef.current.setPickMode((coord, res) => {
      mapRef.current.setPickMode(null);
      setPicking(false);
      cb(coord, res);
    });
  }, []);
  const cancelPick = () => {
    mapRef.current.setPickMode(null);
    setPicking(false);
  };

  useEffect(() => {
    if (!mapRef.current) return;
    mapRef.current.onSelect = (sel) => {
      if (editing || picking) return false; // przy otwartym formularzu dotknięcie idzie do działki
      const rec = (sel.type === 'photo' ? photos : notes).find((r) => r.id === sel.id);
      if (rec) {
        setPanel(null);
        setEditing({ type: sel.type, rec });
      }
    };
  }, [photos, notes, editing, picking]);

  // ---------- zapis rekordów ----------
  // next: dane do kolejnego ujęcia z tego samego miejsca (formularz otwiera się od nowa)
  const afterPhotoSave = (next) => {
    if (next) setEditing({ type: 'photo', rec: null, preset: next, key: Date.now() });
    else {
      setEditing(null);
      mapRef.current.setMark(null);
    }
  };
  const savePhoto = async (rec, blob, next) => {
    const saved = await store.savePhoto(rec, blob);
    setPhotos((ps) => [...ps.filter((p) => p.id !== saved.id), saved]);
    afterPhotoSave(next);
    say(next ? 'Zapisano. Kolejne ujęcie z tego miejsca.' : 'Zapisano zdjęcie.');
  };
  const savePhotos = async (recs, next) => {
    const saved = [];
    for (const r of recs) saved.push(await store.savePhoto(r, null));
    const ids = new Set(saved.map((s) => s.id));
    setPhotos((ps) => [...ps.filter((p) => !ids.has(p.id)), ...saved]);
    afterPhotoSave(next);
    say(`Zapisano numery zdjęć: ${saved.length}.`);
  };
  const removePhoto = async (id) => {
    await store.deletePhoto(id);
    setPhotos((ps) => ps.filter((p) => p.id !== id));
    setEditing(null);
    mapRef.current.setMark(null);
    say('Zdjęcie przeniesione do kosza (Zebrane → Kosz).');
  };
  const saveNote = async (rec) => {
    await store.saveNote(rec);
    setNotes((ns) => [...ns.filter((n) => n.id !== rec.id), rec]);
    setEditing(null);
    mapRef.current.setMark(null);
    say('Zapisano notatkę.');
  };
  const removeNote = async (id) => {
    await store.deleteNote(id);
    setNotes((ns) => ns.filter((n) => n.id !== id));
    setEditing(null);
    mapRef.current.setMark(null);
    say('Notatka przeniesiona do kosza (Zebrane → Kosz).');
  };
  const clearAll = async () => {
    // zabezpieczenie: najpierw kopia w Pobranych, a wpisy trafiają do kosza (do odzyskania przez 30 dni)
    try {
      await backupToDownloads({ photos, notes, drawingName: drawing?.name || '', kind: 'auto' });
    } catch (e) {
      if (!confirm('Nie udało się zapisać kopii (' + e.message + '). Usunąć mimo to? Wpisy będą w koszu.')) return;
    }
    await store.clearCollected();
    setPhotos([]);
    setNotes([]);
    say('Wpisy przeniesione do kosza (Zebrane → Kosz), kopia zapisana w Pobranych.');
  };
  // przywrócenie z kosza / poprzedniej wersji wpisu
  const restoreTrash = async (tid) => {
    const r = await store.restoreFromTrash(tid);
    if (!r) return;
    if (r.type === 'photo') setPhotos((ps) => [...ps.filter((p) => p.id !== r.rec.id), r.rec]);
    else setNotes((ns) => [...ns.filter((n) => n.id !== r.rec.id), r.rec]);
    say('Przywrócono wpis z kosza.');
  };
  const restoreVersion = async (type, old) => {
    if (type === 'photo') {
      const saved = await store.savePhoto(old, null);
      setPhotos((ps) => [...ps.filter((p) => p.id !== saved.id), saved]);
    } else {
      await store.saveNote(old);
      setNotes((ns) => [...ns.filter((n) => n.id !== old.id), old]);
    }
    setEditing(null);
    mapRef.current.setMark(null);
    say('Przywrócono poprzednią wersję wpisu.');
  };

  const openPanel = (p) => {
    if (editing) return;
    setPanel((cur) => (cur === p ? null : p));
  };
  const startNew = (type) => {
    setTappedParcel(null);
    setPanel(null);
    setEditing({ type, rec: null });
  };
  const closeForm = () => {
    setEditing(null);
    mapRef.current.setMark(null);
    mapRef.current.highlightParcel(null);
  };

  const showOnMap = (coord) => {
    mapRef.current.setMark(coord);
    const p = parcelAt(drawingEff?.parcels, coord[0], coord[1]);
    mapRef.current.highlightParcel(p);
    if (p) {
      setSelParcel(p);
      setNaming(false);
      mapRef.current.fitParcel(p);
    } else mapRef.current.zoomTo(coord, 0.3);
  };

  const sidebarOpen = !!(panel || editing) && !picking;
  const formProps = {
    drawing: drawingEff,
    crs,
    gps,
    gpsOn,
    startGps: () => {
      setGpsOn(true);
      if (gpsErr) setGpsTry((n) => n + 1);
    },
    parcelIds,
    requestPick,
    setDraftMark: (c) => mapRef.current?.setMark(c, 'draft'),
    setDirectionArrow: (...a) => mapRef.current?.setDirectionArrow(...a),
    mapCenter: () => mapRef.current?.center(),
    onCancel: closeForm,
    say,
    tappedParcel,
    preset: editing?.preset,
    parcelDescriptions,
  };

  return (
    <div className={`app ${sidebarOpen ? 'with-side' : ''}`}>
      {/* Górny pasek: zawsze widoczny, mieści się w szerokości ekranu (bez przewijania). */}
      <header className="toolbar">
        <div className="brand">Teren ZRID</div>
        <div className="top-info">{drawing ? drawing.name : 'brak rysunku'}</div>
        <span className="grow" />
        <button className={`backup-ind ${backup.level}`} onClick={() => !editing && openPanel('project')} title={backup.text}>
          💾 {backup.short}
          {!persisted && ' ⚠'}
        </button>
        <button className="primary" onClick={() => !editing && startNew('photo')}>📷 Zdjęcie</button>
        <button className="primary green" onClick={() => !editing && startNew('note')}>📝 Notatka</button>
      </header>

      <main className="body">
        {/* Pasek narzędzi po lewej – zawsze widoczny, wszystkie narzędzia jeden pod drugim. */}
        <nav className="rail">
          {[
            ['load', '📂', 'Rysunek'],
            ['layers', '🗂', 'Warstwy'],
            ['search', '🔍', 'Szukaj'],
            ['list', '📋', 'Zebrane'],
            ['export', '📦', 'Eksport'],
            ['project', '💾', 'Projekt'],
          ].map(([key, icon, label]) => (
            <button key={key} className={`rail-btn ${panel === key ? 'on' : ''}`} onClick={() => openPanel(key)}>
              <span className="rail-ico">{icon}</span>
              <span className="rail-lbl">{label}</span>
              {key === 'list' && <span className="badge">{photos.length + notes.length}</span>}
            </button>
          ))}
        </nav>
        <div className="map" ref={mapEl} />

        <div className="map-buttons">
          <button
            className={`round north ${Math.abs(rotation) > 0.001 ? "rotated" : ""}`}
            onClick={() => mapRef.current?.resetNorth()}
            title="Północ do góry (mapę obracasz dwoma palcami)"
          >
            <span className="north-arrow" style={{ transform: `rotate(${rotation}rad)` }}>
              ▲<b>N</b>
            </span>
          </button>
          <button className={`round ${gpsOn ? 'on' : ''}`} onClick={toMe} title="Do mnie">
            ◎
          </button>
          <button className="round" onClick={() => mapRef.current?.fitDrawing(drawing)} title="Cały rysunek">
            ⤢
          </button>
          <button className={`round orto ${base === 'orto' ? 'on' : ''}`} onClick={toggleOrto} title="Ortofotomapa wł./wył.">
            Orto
          </button>
        </div>

        <div className="status">
          {!online && <span className="pill warn">offline – bez podkładu</span>}
          {online && base === 'orto' && ortoState === 'loading' && <span className="pill">Ładuję ortofotomapę…</span>}
          {online && base === 'orto' && ortoState === 'error' && <span className="pill warn">Ortofotomapa niedostępna (Geoportal)</span>}
          {gpsOn && gps && (
            <span className="pill">
              GPS ±{gps.accuracy < 10 ? gps.accuracy.toFixed(1) : Math.round(gps.accuracy)} m · X {gps.n.toFixed(1)} Y {gps.e.toFixed(1)}
            </span>
          )}
          {gpsOn && !gps && !gpsErr && <span className="pill">GPS: szukam…</span>}
          {gpsErr && <span className="pill warn">{gpsErr}</span>}
          {!drawing && ready && <span className="pill warn">Brak rysunku – wczytaj DXF</span>}
        </div>

        {picking && (
          <div className="pick-bar">
            {pickMsg}
            <button onClick={cancelPick}>Anuluj</button>
          </div>
        )}

        {needRefresh && (
          <div className="update-bar">
            Jest nowa wersja aplikacji.
            <button onClick={() => needRefresh()}>Odśwież</button>
          </div>
        )}

        {backup.due && !snoozed && !editing && !picking && (
          <div className="backup-bar">
            <span>💾 Czas na kopię zapasową: {backup.changes} {backup.changes === 1 ? 'zmiana' : 'zmian'} od {backup.lastAt ? 'ostatniej kopii' : 'początku'}.</span>
            <button className="primary" disabled={backingUp} onClick={doBackup}>
              Zrób kopię
            </button>
            {navigator.onLine && <button onClick={doMailBackup}>✉ Mailem</button>}
            <button className="ghost" onClick={() => setSnooze({ until: Date.now() + 15 * 60000, changes: backupState.changes })}>
              Później
            </button>
          </div>
        )}

        {toast && <div className="toast">{toast}</div>}

        {selParcel && !editing && !picking && (
          <div className="parcel-card">
            <div className="parcel-head">
              <div className="parcel-info">
                <b>{selParcel.id || 'Obszar bez numeru'}</b>
                {selParcel.custom && <span className="tag">numer nadany ręcznie</span>}
                {selParcel.unnamed && !selParcel.custom && (
                  <div className="small muted">Nadaj numer, aby przypisać do tego obszaru zdjęcia i notatki.</div>
                )}
                <div className="small">
                  {selParcel.occ === 'pas' ? <span className="tag red">pas drogowy</span> : selParcel.occ === 'czasowe' ? <span className="tag orange">czasowe zajęcie</span> : null}
                  {selParcel.nr && selParcel.nr !== selParcel.id ? ` nr ${selParcel.nr}` : ''}
                  {selParcel.jr ? ` · JR ${selParcel.jr.replace(/^.*_(G\d+)$/, '$1')}` : ''}
                  {selParcel.przed ? ` · przed podziałem: ${selParcel.przed}` : ''}
                  {' · '}
                  <b>{(selParcel.area / 10000).toLocaleString('pl-PL', { minimumFractionDigits: 4, maximumFractionDigits: 4 })} ha</b>
                  {` (${selParcel.area.toLocaleString('pl-PL', { maximumFractionDigits: 0 })} m²)`}
                </div>
                {selParcel.conflict && <div className="small error">Kilka numerów w jednym obszarze: {selParcel.conflict.join(', ')}</div>}
              </div>
              {selParcel.custom && !naming && (
                <button className="ghost" onClick={() => setNaming(true)} title="Zmień numer obszaru">
                  ✎
                </button>
              )}
              <button className="primary" disabled={!selParcel.id} onClick={() => startForParcel('photo', selParcel)}>
                📷 Zdjęcie
              </button>
              <button className="primary green" disabled={!selParcel.id} onClick={() => startForParcel('note', selParcel)}>
                📝 Notatka
              </button>
              <button className="icon" onClick={closeParcel} aria-label="Zamknij">
                ✕
              </button>
            </div>
            {(naming || (selParcel.unnamed && !selParcel.custom)) && (
              <AreaNamer
                key={selParcel.key}
                parcel={selParcel}
                drawing={drawingEff}
                parcelIds={parcelIds}
                requestPick={requestPick}
                say={say}
                draft={areaDraft?.key === selParcel.key ? areaDraft : null}
                onDraft={(id, occ) => setAreaDraft({ key: selParcel.key, id, occ })}
                onSave={(id, occ) => {
                  setAreaDraft(null);
                  nameArea(selParcel, id, occ);
                  setNaming(false);
                }}
                onCancel={() => (selParcel.custom ? setNaming(false) : closeParcel())}
              />
            )}
            {parcelRecords.photos.length + parcelRecords.notes.length > 0 ? (
              <ul className="parcel-recs">
                {parcelRecords.photos.map((r) => (
                  <li key={r.id} onClick={() => openRecord('photo', r)}>
                    <span className="dot" style={{ background: (photoColor(r.color) || DEFAULT_PHOTO_COLOR).hex }} />
                    <b>{r.label}</b>
                    {r.label !== String(r.externalName || '').trim() && <span className="no">{r.externalName || r.fileName || 'zdjęcie z tabletu'}</span>}
                    {r.parcels2?.length > 0 && <span className="muted small">dz. {recordParcels(r).join(' + ')}</span>}
                    <span className="muted">{Number.isFinite(r.heading) ? `${Math.round(r.heading)}°` : ''}</span>
                    <span className="desc">{r.description}</span>
                  </li>
                ))}
                {parcelRecords.notes.map((r) => (
                  <li key={r.id} onClick={() => openRecord('note', r)}>
                    <span className="dot sq" />
                    <b>{r.label}</b>
                    <span className="tag">{r.kind}</span>
                    <span className="desc">{r.description}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="small muted">Brak zdjęć i notatek dla tej działki.</div>
            )}
          </div>
        )}

        <aside className="side" style={{ display: sidebarOpen ? undefined : 'none' }}>
          {editing?.type === 'photo' && (
            <PhotoForm key={editing.rec?.id || 'new-' + (editing.key || 0)} rec={editing.rec} onSave={savePhoto} onSaveMany={savePhotos} onDelete={removePhoto} onRestoreVersion={(old) => restoreVersion('photo', old)} {...formProps} />
          )}
          {editing?.type === 'note' && (
            <NoteForm key={editing.rec?.id || 'new'} rec={editing.rec} onSave={saveNote} onDelete={removeNote} onRestoreVersion={(old) => restoreVersion('note', old)} {...formProps} />
          )}
          {!editing && panel === 'load' && (
            <LoadPanel drawing={drawing} crs={crs} hasRecords={photos.length + notes.length > 0} onLoaded={onDrawingLoaded} onClose={() => setPanel(null)} />
          )}
          {!editing && panel === 'layers' && (
            <LayersPanel
              drawing={drawing}
              visibility={visibility}
              onToggle={toggleLayer}
              base={base}
              setBase={setBase}
              online={online}
              showRec={showRec}
              setShowRec={setShowRec}
              colors={colors}
              setColors={changeColors}
              onSavePreset={saveLayerPreset}
              onRestorePreset={restoreLayerPreset}
              presetAt={layerPresetAt}
              onClose={() => setPanel(null)}
            />
          )}
          {!editing && panel === 'search' && <SearchPanel drawing={drawing} onPick={showOnMap} onClose={() => setPanel(null)} />}
          {!editing && panel === 'list' && (
            <ListPanel
              photos={labeled.photos}
              notes={labeled.notes}
              onShow={(r) => showOnMap([r.e, r.n])}
              onEdit={(type, r) => {
                setPanel(null);
                setEditing({ type, rec: photos.find((p) => p.id === r.id) || notes.find((n) => n.id === r.id) });
              }}
              onRestore={restoreTrash}
              onClose={() => setPanel(null)}
            />
          )}
          {!editing && panel === 'project' && (
            <ProjectPanel photos={photos} notes={notes} drawing={drawing} backup={backup} say={say} onClose={() => setPanel(null)} />
          )}
          {!editing && panel === 'export' && (
            <ExportPanel photos={photos} notes={notes} crs={crs} drawing={drawing} onClear={clearAll} say={say} onClose={() => setPanel(null)} />
          )}
        </aside>
      </main>
    </div>
  );
}
