// Szablony opisów działek – przeniesione z generatora „Szablony opisów działek”
// (F:\Domaradz Lutcza\!!!BAZY!!!\szablony_opisow_dzialek.html, na podstawie opisy.xlsx).
// Te same listy i te same zdania; build() składa opis tak samo jak tamten generator.

export const SIDES = ['', 'północnej', 'południowej', 'wschodniej', 'zachodniej', 'północno-wschodniej', 'północno-zachodniej', 'południowo-wschodniej', 'południowo-zachodniej'];

export const ZAK = [
  ['c', 'Całość działki stanowi'],
  ['d', 'Działkę stanowi'],
  ['cz', 'Część działki stanowi'],
];

// id, etykieta, fn(uzupełnienie), podpowiedzi, opis rozbudowany, pełne zdanie
export const USES = [
  ['ogrod', 'część ogrodu przydomowego'],
  ['gosp', 'gospodarstwo domowe'],
  ['skarpa', 'skarpa z zadrzewieniem'],
  ['uprawa', 'uprawa rolna – …', (p) => 'uprawa rolna – ' + (p || '…'), ['żyto', 'owies', 'pszenica', 'pszenżyto', 'kukurydza', 'facelia', 'słonecznik', 'łubin']],
  ['przyg', 'grunt rolny przygotowany pod uprawę'],
  ['scier', 'ściernisko'],
  ['laka', 'łąka'],
  ['nieuz', 'nieużytek rolny'],
  ['nieuzZ', 'zadrzewiony nieużytek rolny'],
  [
    'nieuzL',
    'nieużytek rolny – opis rozbudowany',
    null,
    null,
    'nieużytek rolny porośnięty roślinnością zielną i trawiastą. Na powierzchni działki nie stwierdzono śladów regularnych zabiegów agrotechnicznych, w tym okresowego koszenia',
  ],
  [
    'nieuzS',
    'nieużytek rolny z samosiewami',
    null,
    null,
    'nieużytek rolny porośnięty wysoką roślinnością zielną oraz miejscami samosiewami drzew i krzewów. Nie zaobserwowano śladów regularnego koszenia ani innych zabiegów pielęgnacyjnych',
  ],
  ['zadrz', 'obszar zadrzewiony'],
  ['upul', 'obszar zalesiony objęty UPUL', () => 'obszar zalesiony objęty Uproszczonym Planem Urządzenia Lasu'],
  [
    'lasSP',
    'las Skarbu Państwa (pełne zdanie)',
    null,
    null,
    null,
    'Nieruchomość gruntowa stanowiąca obszar zalesiony wchodzący w skład kompleksu leśnego stanowiącego własność Skarbu Państwa',
  ],
  ['drGr', 'droga gruntowa'],
  ['drKr', 'droga gruntowa utwardzona kruszywem'],
  ['drAsf', 'droga asfaltowa'],
  ['wjazd', 'wjazd na posesję', (p) => (p ? p + ' ' : '') + 'wjazd na posesję', ['asfaltowy', 'betonowy', 'utwardzony']],
  ['row', 'rów'],
  ['plac', 'plac wyłożony …', (p) => 'plac wyłożony ' + (p || '…'), ['kostką brukową', 'asfaltem', 'płytami betonowymi', 'asfaltem i kostką brukową']],
  ['uslug', 'teren obiektu usługowego', (p) => 'teren ' + (p || '…'), ['stacji paliw', 'obiektu usługowo-handlowego', 'zakładu mechaniki pojazdowej', 'Stacji Kontroli Pojazdów']],
  ['zielen', 'zieleń towarzysząca obiektowi usługowemu (pełne zdanie)', null, null, null, 'Działka zagospodarowana jako trawnik, pełniący funkcję zieleni towarzyszącej obiektowi usługowemu'],
  ['pasieka', 'pasieka'],
  [
    'pasGm',
    'pas drogowy drogi gminnej (pełne zdanie)',
    (p) => 'Teren działki w całości znajduje się w obrębie pasa drogowego drogi gminnej i obejmuje elementy infrastruktury drogowej – ' + (p || 'nawierzchnię asfaltową i pobocze'),
    ['nawierzchnię asfaltową i pobocze', 'nawierzchnię asfaltową, pobocze i chodnik z kostki brukowej', 'nawierzchnię asfaltową, nawierzchnię utwardzoną kruszywem i pobocze'],
  ],
  ['jezdnia', 'fragment jezdni z poboczem (pełne zdanie)', null, null, null, 'Teren działki obejmuje fragment jezdni o nawierzchni bitumicznej oraz pobocze porośnięte trawą'],
  [
    'pkp',
    'teren kolejowy PKP PLK (pełne zdanie)',
    null,
    null,
    null,
    'Nieruchomość stanowiąca własność PKP Polskie Linie Kolejowe S.A., położona w pasie kolejowym, obejmująca skarpę nasypu kolejowego przylegającą bezpośrednio do torów kolejowych. Teren wykazuje spadek w kierunku torowiska',
  ],
].map(([id, l, fn, opts, long, full]) => ({ id, l, fn, opts, long, full }));

// Elementy zagospodarowania („zlokalizowano…”, biernik) z podpowiedziami rodzaju
export const ELS = [
  ['zadrz', 'obszar zadrzewiony'],
  ['ogr', 'ogrodzenie', ['z siatki metalowej', 'z siatki metalowej na betonowej podmurówce', 'z paneli metalowych na betonowej podmurówce', 'z elementów betonowych', 'z elementów metalowych', 'ze sztachet drewnianych', 'z siatki leśnej']],
  ['brama', 'bramę i bramkę', ['z elementów metalowych', 'z napędem elektrycznym', 'z instalacją domofonu']],
  ['wjazd', 'wjazd na posesję', ['z kostki brukowej', 'utwardzony kruszywem', 'z płyt betonowych', 'z płyt betonowych typu jumbo', 'o nawierzchni asfaltowej', 'o nawierzchni betonowej']],
  ['chod', 'chodnik', ['z kostki brukowej', 'betonowy', 'z płyt betonowych']],
  ['plac', 'plac', ['utwardzony kruszywem', 'z kostki brukowej', 'o nawierzchni asfaltowej', 'wyłożony płytami typu jumbo']],
  ['wiata', 'wiatę', ['o konstrukcji drewnianej krytą blachą', 'na drewno opałowe', 'garażową krytą blachą']],
  ['skarpa', 'skarpę'],
  ['row', 'rów w obrębie działki'],
  ['staw', 'staw'],
  ['bud', 'budynek gospodarczy'],
  ['war', 'warzywniak'],
  ['tunel', 'tunel foliowy'],
  ['pv', 'panele fotowoltaiczne'],
  ['baner', 'baner reklamowy trwale związany z gruntem'],
  ['lampa', 'lampę ogrodową'],
  ['pozost', 'pozostałości po ogrodzeniu'],
  ['slupy', 'betonowe słupy trwale osadzone w gruncie', ['2', '3', '5', '7']],
].map(([id, l, opts]) => ({ id, l, opts }));

export const ROADS = ['ekspresowej S19', 'krajowej DK 19', 'krajowej DK 84', 'krajowej DK 28', 'ekspresowej S17', 'krajowej DK 17', 'gminnej', 'gminnej asfaltowej', 'powiatowej'];
export const WATERS = ['potoku Brodek', 'potoku Osib', 'rzeki San', 'rowu melioracyjnego', 'rowu'];

export function emptyState() {
  return {
    zak: 'c',
    use: '',
    par: '',
    els: {}, // id → { on: true, opt: '' }
    inne: '',
    rRel: '',
    rSide: '',
    rRoad: 'ekspresowej S19',
    wRel: '',
    wSide: '',
    wName: 'potoku Brodek',
    dg: false,
    dSide: '',
    dArea: '',
    u1: false,
    u1v: 'dr',
    u2: false,
    u3: false,
    u4: false,
    free: '',
  };
}

const list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' oraz ' + a[a.length - 1]);
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const t = (s) => String(s ?? '').trim();

/** Składa opis działki ze stanu formularza (te same reguły co generator w pliku HTML). */
export function buildDescription(st) {
  const u = USES.find((x) => x.id === st.use);
  const p = t(st.par);
  const out = [];
  const els = ELS.filter((e) => st.els?.[e.id]?.on).map((e) => {
    const o = e.opts ? t(st.els[e.id].opt) : '';
    return e.id === 'slupy' ? (o ? o + ' ' : '') + e.l : e.l + (o ? ' ' + o : '');
  });
  if (t(st.inne)) els.push(t(st.inne));
  let s = '';
  if (u) {
    if (u.full) s = u.full;
    else if (u.opts && u.fn && u.id === 'pasGm') s = u.fn(p);
    else {
      const body = u.long || (u.fn ? u.fn(p) : u.l);
      s = (ZAK.find((z) => z[0] === st.zak) || ZAK[0])[1] + ' ' + body;
    }
  } else if (els.length) s = 'Na działce';
  if (els.length) s += (u ? ', zlokalizowano ' : ' zlokalizowano ') + list(els);
  if (s) out.push(s + '.');
  const side = (v, pre) => (t(v) ? pre + ' ' + t(v) + ' ' : '');
  const road = t(st.rRoad);
  if (st.rRel === 'zj') out.push(`Bezpośredni zjazd z drogi ${road}.`);
  if (st.rRel === 'pr') out.push(cap(side(st.rSide, 'od strony') + 'działka przylega do drogi ' + road + '.'));
  if (st.rRel === 'pas') out.push(cap(side(st.rSide, 'od strony') + 'granica nieruchomości przylega do pasa drogowego drogi ' + road + '.'));
  if (st.wRel === 'pr') out.push(cap(side(st.wSide, 'od strony') + 'działka przylega do ' + t(st.wName) + '.'));
  if (st.wRel === 'wo') out.push(cap((t(st.wSide) ? 'wzdłuż granicy ' + t(st.wSide) + ', ' : '') + 'w obrębie działki przebiega koryto ' + t(st.wName) + '.'));
  if (st.dg)
    out.push(
      cap(
        (t(st.dSide) ? 'wzdłuż granicy ' + t(st.dSide) + ' ' : '') +
          'zlokalizowano drogę gruntową w obrębie działki' +
          (t(st.dArea) ? ` (o powierzchni ok. ${t(st.dArea)} m²)` : '') +
          '.',
      ),
    );
  if (st.u2) out.push(cap((t(st.dSide) ? 'wzdłuż granicy ' + t(st.dSide) + ' ' : '') + 'zlokalizowano ogrodzenie stanowiące element zagospodarowania działki sąsiedniej.'));
  if (st.u4) out.push('Przez działkę przebiegają przewody linii elektroenergetycznej wysokiego napięcia.');
  // droga ekspresowa z pola „Droga” (np. S19); w oryginalnym szablonie S17
  const expr = road.startsWith('ekspresowej') ? road : 'ekspresowej S17';
  if (st.u3) out.push(`Jedyny dostęp komunikacyjny do działki stanowi droga techniczna przebiegająca wzdłuż drogi ${expr}. Działka nie graniczy z drogą publiczną.`);
  if (st.u1) out.push(`Stan faktyczny użytkowania gruntu jest rozbieżny ze stanem ujawnionym w ewidencji gruntów i budynków („${t(st.u1v) || '…'}” w EGiB).`);
  if (t(st.free)) out.push(t(st.free));
  return out.join('\n');
}
