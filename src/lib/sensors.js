import { cameraHeading } from './geo.js';

/** Śledzenie GPS. cb({lon, lat, accuracy, time}) lub onError(komunikat). Zwraca funkcję zatrzymującą. */
export function watchGps(cb, onError) {
  if (!('geolocation' in navigator)) {
    onError?.('Brak GPS w tej przeglądarce.');
    return () => {};
  }
  const id = navigator.geolocation.watchPosition(
    (p) => cb({ lon: p.coords.longitude, lat: p.coords.latitude, accuracy: p.coords.accuracy, time: p.timestamp }),
    (e) => {
      const msg =
        e.code === 1
          ? 'Brak zgody na lokalizację – zezwól w ustawieniach (patrz README) i naciśnij ◎.'
          : e.code === 2
            ? 'Nie można ustalić pozycji – sprawdź, czy lokalizacja jest włączona.'
            : 'GPS: przekroczony czas oczekiwania.';
      onError?.(msg);
    },
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}

/**
 * Kompas urządzenia. cb(azymut w stopniach) – kierunek osi tylnego aparatu.
 * Android/Chrome: zdarzenie deviceorientationabsolute (względem północy magnetycznej).
 */
export function watchCompass(cb) {
  let got = false;
  const angle = () => (screen.orientation && typeof screen.orientation.angle === 'number' ? screen.orientation.angle : window.orientation || 0);
  const handler = (e) => {
    if (typeof e.webkitCompassHeading === 'number') {
      got = true;
      cb(e.webkitCompassHeading);
      return;
    }
    if (e.type === 'deviceorientation' && !e.absolute) return;
    const h = cameraHeading(e.alpha, e.beta, e.gamma, angle());
    if (h !== null) {
      got = true;
      cb(h);
    }
  };
  const evt = 'ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation';
  window.addEventListener(evt, handler);
  return {
    stop: () => window.removeEventListener(evt, handler),
    available: () => got,
  };
}
