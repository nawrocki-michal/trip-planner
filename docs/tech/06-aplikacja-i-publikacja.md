# 06 · Aplikacja podróży i publikacja

## Renderer (`apps/renderer`)

SPA bez frameworka (TypeScript + Vite), ~11 kB gzip JS (MapLibre ładowany leniwie tylko w zakładce mapy). Wzorzec: `docs/poc/kronplatz-2027.html` – Kronplatz z JSON-a jest z nim zgodny piksel w piksel (test Playwright, 14 stanów).

- `trip.html` – powłoka z miejscami `<!--trip-head-->` i `<!--trip-data-->`, wypełnianymi na brzegu.
- `src/main.ts` – slug z `/t/{slug}`, dane z `#trip-data` (wstawione przez brzeg) albo `/t/{slug}/trip.json`, start aplikacji, tracker, service worker (tylko produkcja).
- `src/app.ts` – nagłówek ze sceną i odliczaniem (po podróży: CTA „Zaplanuj kolejną podróż”), pasek dni (gest przesunięcia, „dziś”), warianty A/B/C, profil przewyższeń, karty dnia, zakładki modułów, stopka „Zrobione w Trip Planner”.
- Domyślny dzień: dziś (w strefie podróży), a przed podróżą pierwszy dzień niebędący dojazdem.
- `src/modules/` – komponent dla każdego typu modułu; `places.ts` – mapa (MapLibre + OpenFreeMap, worker z `?url`), lista miejsc z miniaturą, „Prowadź” (Google Maps) i „Zobacz, skąd to masz”.
- `src/scenes/` – animowane sceny na canvasie: `mountains` (z PoC: grań, kopuła, gondola, śnieg), `sea` (słońce lub księżyc, fale, żaglówka), `city` (panorama, okna, tramwaj); zatrzymane przy `prefers-reduced-motion` i ukrytej karcie.
- `src/store.ts` – stan per urządzenie w `localStorage` (`{slug}:day`, `:vars`, `:view`, `:check:{moduł}`, `:author`), zawsze w `try/catch`.
- Dostępność: tryb ciemny (system lub `data-theme`), safe-area, focus-visible, role ARIA (tablist, group).

## Publikacja (`packages/publish/src/publish.ts`)

`publishTrip({ doc, store, slug?, version?, now, renderImages? })`:
1. walidacja `TripDocument`, `meta.updated_at = now`;
2. slug: istniejący albo nowy (`kebab(tytuł)-` + 10 znaków z alfabetu 32 znaków ≈ 10¹⁵ możliwości, `slug.ts`);
3. wersja: podana przez serwer (z bazy) albo poprzednia + 1;
4. zapis: obrazki (`og.png` 1200×630, `icon-192/512.png`) → `trip.json` → `meta.json` na końcu (brzeg traktuje meta jako „opublikowane”).

Historia wersji jest tylko w bazie (`trip_versions`); w publicznym magazynie leży wyłącznie aktualna wersja.

Klucze magazynu: `trips/{slug}/trip.json`, `meta.json`, `og.png`, `icon-192.png`, `icon-512.png`, `media/{uuid}.{jpg|png|webp}` (miniatury inspiracji). Implementacje: `MemoryBlobStore`, `FsBlobStore` (`.data/blobs`), `SupabaseBlobStore` (zapis kluczem serwisowym, odczyt publiczny), `HttpBlobReader` (brzeg).

## Obrazki OG i ikony (`og.ts`)

satori (układ) + resvg (PNG), czcionki Barlow z `@fontsource` (latin + latin-ext). Tło: gradient nieba i sylwetka sceny z tokenów motywu, tytuł, podtytuł, znak „Trip Planner”. Rozmiar < 300 kB (wymóg komunikatorów). Ikona: inicjał na kolorze akcentu.

## Funkcja brzegowa (`edge.ts` → Cloudflare Pages Functions)

`handleRequest(request, env)` – niezależna od środowiska (Web `Request`/`Response`), używana w Cloudflare (`functions/`), w dev serwerze Vite i w `server/preview.ts`.

| Trasa                                | Odpowiedź                                                                                                                                  | Cache                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------- |
| `GET /t/{slug}`                      | powłoka z meta OG (tytuł, opis, obraz `?v=N`, manifest, ikona, canonical, `noindex`) i wstawionym `trip.json`; 404 z komunikatem, gdy brak | 60 s + SWR             |
| `GET /t/{slug}/trip.json`            | dokument                                                                                                                                   | 60 s                   |
| `GET /t/{slug}/manifest.webmanifest` | manifest PWA per podróż (`scope` = podróż, `start_url ?src=pwa`, ikony, kolor akcentu)                                                     | 60 s                   |
| `GET /t/{slug}/og.png`, `icon-*.png` | obrazki                                                                                                                                    | `?v=` → rok, immutable |
| `GET /m/{uuid}.jpg`                  | miniatura inspiracji                                                                                                                       | rok                    |
| `POST /api/e`                        | beacon analityki → 204                                                                                                                     | –                      |

HTML jest składany z escapingiem (`escapeHtml` dla atrybutów, `scriptJson` dla danych: `<`, `>`, `&`, U+2028/2029) i funkcjami-zamiennikami w `replace` (tekst z `$` nie jest interpretowany).

## PWA i offline (`public/sw.js`)

- Instalacja per podróż (manifest z zakresem `/t/{slug}`), „Dodaj do ekranu głównego”.
- Service worker: zasoby `/assets/*` – najpierw cache; `/t/*` (strona, dane, manifest, obrazki) – najpierw sieć z limitem 4 s, potem zapisana kopia.
- Po rejestracji strona wysyła do workera listę wczytanych już zasobów, więc działa offline od pierwszej wizyty (test e2e w trybie offline).

## Analityka bez ciasteczek (`analytics.ts`)

Zdarzenia: `open`, `cta_click`, `install`, `landing`. Odwiedzający = `sha256(HMAC(sekret, dzień) | IP | User-Agent | podróż)` skrócone do 24 znaków; sól zmienia się codziennie i nie jest zapisywana, IP nie jest zapisywane. Boty i podglądy linków (WhatsApp, Slack, crawlery) są pomijane, podobnie zdarzenia dla nieopublikowanych podróży. Autor oznacza swoje urządzenie linkiem `?a=1` (flaga w `localStorage`), więc jego otwarcia nie liczą się jako odbiorcy. Zapis: Supabase REST (`SupabaseEventSink`) albo `.data/events.jsonl` lokalnie.

## Landing i strony treści

`index.html` (jak to działa, przykłady `/t/*-przyklad`, instrukcja dodania konektora z przyciskiem „Kopiuj adres”), `regulamin.html`, `prywatnosc.html` (projekty do weryfikacji prawnej). Wizyty z CTA aplikacji (`?src=trip_footer|trip_countdown&t={slug}`) wysyłają zdarzenie `landing`. Przykłady publikuje `pnpm publish:demos`.

## Uruchomienie lokalne

- `pnpm --filter @trip-planner/renderer dev` – Vite + middleware: `/t/{fixture}` z `fixtures/`, `/t/{slug}` opublikowanych do `.data/blobs` przez ten sam `handleRequest`.
- `pnpm --filter @trip-planner/renderer build && pnpm --filter @trip-planner/renderer serve` – build produkcyjny + lokalny brzeg (`server/preview.ts`, czyste adresy jak w Cloudflare).
