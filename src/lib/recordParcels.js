// Zdjęcie może pokazywać kilka działek (np. dwie małe działki na jednym ujęciu):
// `parcel` – działka główna, `parcels2` – pozostałe działki widoczne na tym samym zdjęciu.

/** Wszystkie działki wpisu: główna + dodatkowe, bez pustych i powtórzeń. */
export function recordParcels(r) {
  const out = [];
  for (const v of [r?.parcel, ...(Array.isArray(r?.parcels2) ? r.parcels2 : [])]) {
    const s = String(v || '').trim();
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

/** Dodatkowe działki do zapisu: bez pustych, bez działki głównej i bez powtórzeń. */
export function cleanExtraParcels(main, extra) {
  const m = String(main || '').trim();
  const out = [];
  for (const v of extra || []) {
    const s = String(v || '').trim();
    if (s && s !== m && !out.includes(s)) out.push(s);
  }
  return out;
}
