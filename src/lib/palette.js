// Kolory znaczników zdjęć. aci = numer koloru AutoCAD (DXF kod 62), żeby kolor przeszedł do EwMapy.
export const PHOTO_COLORS = [
  { key: 'niebieski', hex: '#1565c0', aci: 5 },
  { key: 'czerwony', hex: '#d32f2f', aci: 1 },
  { key: 'zielony', hex: '#2e7d32', aci: 3 },
  { key: 'żółty', hex: '#f9a825', aci: 2 },
  { key: 'pomarańczowy', hex: '#ef6c00', aci: 30 },
  { key: 'fioletowy', hex: '#7b1fa2', aci: 6 },
  { key: 'turkusowy', hex: '#00838f', aci: 4 },
  { key: 'czarny', hex: '#212121', aci: 7 },
];

export const DEFAULT_PHOTO_COLOR = PHOTO_COLORS[0];

export function photoColor(key) {
  return PHOTO_COLORS.find((c) => c.key === key) || null;
}
