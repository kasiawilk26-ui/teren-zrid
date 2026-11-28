# Teren ZRID – aplikacja terenowa (PWA)

Osobna aplikacja na tablet (Galaxy Tab S7 FE, Chrome) do zbierania zdjęć i notatek z terenu
do dokumentacji ZRID. Nie jest połączona z GeoZRID. Jedynym źródłem danych jest rysunek DXF.
Działa offline, a wszystko zostaje na tablecie (IndexedDB). Dane osobowe właścicieli nie są tu potrzebne.

## Co umie

- **Rysunek DXF** (LINE, ARC, TEXT, a także LWPOLYLINE, POLYLINE i MTEXT) z pamięci tabletu. Układ wybierasz raz dla pliku
  (domyślnie PL-2000/7, EPSG:2178, lub PL-1992, EPSG:2180). Aplikacja podpowiada układ na podstawie współrzędnych.
  Kolory: pas drogowy na czerwono, czasowe zajęcie na pomarańczowo, działki na szaro, działki przed podziałem na jasnoszaro (linią przerywaną).
  Numery działek, JR i TERYT są napisami w skali rysunku. Warstwy można włączać i wyłączać.
  Podkład: domyślnie **ortofotomapa z Geoportalu (GUGiK, WMS ORTO standardowej rozdzielczości, wprost w EPSG:2178)**.
  Przycisk **Orto** na mapie włącza ją i wyłącza; w panelu Warstwy można też wybrać OSM albo brak podkładu.
  Na ortofoto linie działek są jasnożółte. Podkład działa tylko z siecią; bez sieci mapa pokazuje sam DXF.
- **GPS**: kropka z kołem dokładności, przycisk ◎ („do mnie”). **Szukaj** po numerze działki, JR (np. `G1009`) i TERYT.
- **Zdjęcie**: z aparatu tabletu albo sam numer zdjęcia z osobnego aparatu. Do tego punkt (z GPS albo wskazany na mapie)
  i kierunek (z kompasu tabletu albo wpisany ręcznie). Działka jest podpowiadana z najbliższych numerów
  (pierwszeństwo ma TERYT) i można ją zmienić. Na koniec opis i data.
- **Zdjęcia z osobnego aparatu (Wi-Fi/BT)**. Aplikacja producenta aparatu (Camera Connect, SnapBridge itp.) przesyła zdjęcia do galerii tabletu.
  Aplikacja terenowa nie łączy się z aparatem bezpośrednio. Przebieg pracy:
  1. Na początku sesji wybierz **📥 Z aparatu**, potem **🕒 Pokaż zegar** i zrób aparatem zdjęcie ekranu tabletu.
  2. Przy każdym ujęciu wybierz 📷 Zdjęcie, potem **Osobny aparat**. W ten sposób zapisujesz **stanowisko**: punkt, kierunek, działkę, opis i godzinę.
     Numer zdjęcia jest opcjonalny.
  3. Po przesłaniu zdjęć wybierz **📥 Z aparatu**, potem *Wybierz zdjęcia z galerii* (można wybrać wiele).
     Program czyta godzinę z EXIF (DateTimeOriginal) i przypisuje każde zdjęcie do najbliższego w czasie stanowiska.
     Domyślny limit to 10 minut.
  4. Zdjęcie zegara oznacz przyciskiem 🕒 i potwierdź godzinę widoczną na zdjęciu. Program wtedy sam poprawi przesunięcie zegara aparatu.
     Przesunięcie możesz też wpisać ręcznie, np. `-1:05`.
  5. Gdy zdjęcie nie ma godziny w EXIF, program przypisuje je po numerze wpisanym przy stanowisku (np. `42` pasuje do `DSC_0042.JPG`)
     albo po dacie w nazwie pliku (`IMG_20261128_101530.jpg`). Każde przypisanie możesz zmienić na liście.
  6. Gdy stanowisko ma kilka zdjęć, każde dostaje osobny wiersz z tymi samymi danymi. W Excelu kolumna *Plik z aparatu* podaje oryginalną nazwę.
- **Notatka / oględziny**: rodzaj (ogrodzenie, drzewa, budynek, uprawy, inne), opis, data.
  Przypinasz ją do punktu albo tylko do działki. W drugim przypadku trafia w miejsce numeru działki.
- **Eksport**: plik `teren_RRRR-MM-DD_GGMM.zip` z zawartością:
  - `teren.xlsx`: arkusze *Zdjęcia*, *Notatki* i *Info*. Kolumny: Lp., Działka, X (północ), Y (wschód), kierunek, opis, data,
    plik zdjęcia, źródło i dokładność GPS.
  - `teren.dxf`: R12 (AC1009), warstwy `TEREN_ZDJECIA` (punkt, strzałka kierunku, opis) i `TEREN_NOTATKI`.
    Polskie znaki są transliterowane, kodowanie latin1. Kod 10 to wschód, kod 20 to północ, jak w rysunku wejściowym.
  - `zdjecia/Z001_<działka>.jpg`: nazwy takie same jak w Excelu.
  - `dane.json`: kopia zapasowa wszystkich wpisów.

## Instalacja na tablecie (Galaxy Tab S7 FE)

GPS, kompas i instalacja aplikacji działają tylko pod adresem **https** (albo `localhost`).
Najpierw trzeba więc opublikować aplikację (patrz niżej, „Publikacja”).

1. Na tablecie otwórz **Chrome** i wejdź na adres aplikacji (np. `https://<konto>.github.io/teren-zrid/`).
2. Menu **⋮**, potem **Dodaj do ekranu głównego**, potem **Zainstaluj**. Na pulpicie pojawi się ikona „Teren”.
3. Uruchom aplikację z ikony. Przy pierwszym użyciu:
   - pozwól na **lokalizację** (przycisk ◎). W ustawieniach Androida włącz *Lokalizacja → Dokładna*.
   - pozwól na **aparat**, gdy pojawi się pytanie przy pierwszym zdjęciu.
4. **📂 Rysunek**, potem *Wybierz plik DXF z tabletu*. Wskaż `WarstwyOstateczne.DXF` (np. z Pobranych),
   sprawdź układ (2178) i naciśnij *Pokaż na mapie*. Rysunek zostaje w pamięci, więc nie trzeba go wczytywać ponownie.
5. Raz uruchom aplikację **z siecią**. Od tej pory działa bez internetu (bez podkładu mapy).
6. Kompas: przed wyjazdem skalibruj go (ruch „ósemką” tabletem). Kierunek to azymut osi tylnego aparatu.

Po pracy wybierz **📦 Eksport**, potem *Przygotuj paczkę ZIP*, potem *Zapisz do Pobranych*.
Plik przenieś do biura kablem USB, przez pocztę albo dysk. Dane zostają na tablecie, dopóki nie usuniesz ich przyciskiem na dole panelu eksportu.

> Uwaga: nie czyść danych Chrome dla tej strony. Usunęłoby to zebrane zdjęcia i notatki.
> Aplikacja prosi przeglądarkę o „trwałe przechowywanie”, ale eksport ZIP to jedyna pewna kopia.

## Praca na komputerze (dla dewelopera)

Node jest w `..\planowanie  zawiadomień\.tools\node`. Skrypt sam go znajduje:

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\dev.ps1
```

Serwer startuje pod http://localhost:5180. Z przełącznikiem `-Preview` budowana jest wersja z service workerem (port 5181).

Testy: `npm test` (parser DXF, eksport ZIP/XLSX/DXF, kompas, układy). Test na prawdziwym rysunku S-19
korzysta z kopii w `test-dane/WarstwyOstateczne.DXF`. Ten folder jest poza repozytorium i test go pomija, jeśli pliku nie ma.

Budowanie wersji do publikacji: `npm run build` (wynik w `dist/`, ścieżki względne, działa w podkatalogu).

## Publikacja (https)

Do instalacji PWA i GPS na tablecie potrzebny jest adres https. Opcje:

| Opcja | Plusy | Minusy |
|---|---|---|
| **GitHub Pages** (repo publiczne) | darmowe, proste, aktualizacja przez `git push` | kod aplikacji jest publiczny (bez danych, dane zostają na tablecie) |
| **Cloudflare Pages / Netlify** (wgranie folderu `dist/`) | darmowe, można dodać ochronę hasłem (Cloudflare Access) | trzeba założyć konto |
| **Serwer w sieci lokalnej** + certyfikat | nic nie wychodzi do internetu | trzeba mieć certyfikat zaufany przez tablet, a to jest kłopotliwe |

Aplikacja nie wysyła żadnych danych. Kod na serwerze to tylko „pusty program”. Rysunek, zdjęcia i notatki są tylko na tablecie.
