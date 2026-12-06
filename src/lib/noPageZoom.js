// Pasek narzędzi i panele mają stały rozmiar: powiększa się tylko mapa, nie cała aplikacja.
// Przeglądarka czasem ignoruje „user-scalable=no” (Chrome z wymuszonym powiększaniem,
// Edge na komputerze: szczypanie touchpada / Ctrl + kółko / Ctrl + plus), więc blokujemy to tutaj.

const onMap = (t) => !!(t instanceof Element && t.closest('.ol-viewport'));

export function blockPageZoom() {
  // Ctrl + kółko i szczypanie touchpada (przychodzi jako wheel z ctrlKey) poza mapą.
  // Na mapie OpenLayers sam obsługuje kółko i nie przepuszcza go do przeglądarki.
  window.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey && !onMap(e.target)) e.preventDefault();
    },
    { passive: false },
  );
  // Ctrl + „+” / „-” / „0” – powiększenie strony z klawiatury.
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && ['+', '=', '-', '_', '0'].includes(e.key)) e.preventDefault();
  });
  // Dwa palce poza mapą (pasek narzędzi, panel) – bez powiększania strony.
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1 && !onMap(e.target)) e.preventDefault();
    },
    { passive: false },
  );
  // Safari (iPad) – gesty powiększania.
  for (const ev of ['gesturestart', 'gesturechange']) document.addEventListener(ev, (e) => e.preventDefault(), { passive: false });
}
