# 04 · Serwer MCP (`apps/mcp-server`)

## Budowa

- **SDK:** `@modelcontextprotocol/server` 2.x (spec 2026-07-28) z `createMcpHandler` – bezstanowy, nowy `McpServer` na każde żądanie; obsługuje też klientów 2025-* (Claude dziś negocjuje 2025-06-18). Adaptery `@modelcontextprotocol/express` (aplikacja, `requireBearerAuth`) i `/node` (`toNodeHandler`).
- **Endpointy:** `ALL /mcp` (za OAuth), `GET /.well-known/oauth-protected-resource[/mcp]`, `GET /health`.
- **Fabryka (`app.ts`):** z `authInfo` powstaje użytkownik (`sub`, e-mail), `buildServer()` rejestruje widgety i narzędzia z `ToolEnv` (zależności + użytkownik). `instructions` serwera opisują modelowi cały przepływ.
- **Zależności (`deps.ts`):** repozytorium (Postgres albo pamięć), magazyn plików (Supabase Storage albo `.data/blobs`), geokoder (Nominatim/Google za cache), `fetch`, zegar, generator id.

## Narzędzia

Każde zwraca tekst; większość także `structuredContent`. „W” = widget (MCP Apps). Duże dane tylko dla widgetu (cały dokument podróży z `save_itinerary`, `update_day`, `save_module`, `preview_app`) idą w `_meta.doc` wyniku, nie w `structuredContent` – niektóre hosty podają modelowi `structuredContent`, a dokument ma 15–20 tys. znaków.

### Onboarding (`tools/onboarding.ts`)

| Narzędzie            | Wejście                                                                                              | Wynik                                                                                           | W            |
| -------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------ |
| `start_trip`         | `description`, `known[]` (odpowiedzi wyciągnięte z wypowiedzi), `output?` (`app` domyślnie / `plan`) | `trip_id`, pierwsze pytania z formatami pól, wskazówka „pierwszej wartości”                     | `questions`  |
| `get_next_questions` | `trip_id`                                                                                            | etap, kompletność, ≤4 pytania, instrukcja                                                       | `questions`  |
| `update_brief`       | `trip_id`, `answers[{ field, value?, status?, dont_know? }]`                                         | zapisane / błędy ze ścieżką i przykładem / kolejne pytania; szkic dni po podaniu dokładnych dat | `questions`  |
| `show_brief`         | `trip_id`                                                                                            | pola ze statusami, wiersze do wyświetlenia, kompletność, moduły, zakładki, pułapki              | `brief_card` |

### Inspiracje i miejsca (`tools/places.ts`)

| Narzędzie         | Wejście                                                                                                      | Wynik                                                                                                                                            | W               |
| ----------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------ | --------------- |
| `add_inspiration` | `trip_id`, `url?` (normalizowany do https), `text?`, `inspiration_id?` (dopisuje `text` do zapisanego filmu) | autor z adresu (skrócone linki rozwijane), opis wklejony przez użytkownika, z oEmbed to, co zwróci (dziś tylko odtwarzacz); wnioski z inspiracji | –               |
| `propose_places`  | `trip_id`, `inspiration_id?`, `candidates[{ name, hint? }]`                                                  | miejsca z geokodowaniem i pewnością, nieznalezione, kierunki (gdy cel nieznany)                                                                  | `places_review` |
| `confirm_places`  | `trip_id`, `place_ids[]`, `rejected[]`                                                                       | potwierdzone miejsca (trafiają też do `must_see`)                                                                                                | –               |
| `list_places`     | `trip_id`                                                                                                    | potwierdzone i oczekujące                                                                                                                        | `places_map`    |

Nazwy miejsc wyciąga **model** z opisu; serwer tylko geokoduje (limit `GEOCODE_LIMIT_PER_TRIP`, cache 30 dni). Id miejsca = `kebab(nazwa)` albo `miejsce` (nazwy bez liter łacińskich) z numerem przy powtórce.

### Planowanie (`tools/planning.ts`)

| Narzędzie              | Wejście                                                                        | Wynik                                                                                                                                                                          | W              |
| ---------------------- | ------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------- |
| `get_planning_context` | `trip_id`                                                                      | brief, dni z bazami i dniami dojazdu, klastry miejsc i czasy przejazdów, pułapki, aktywne moduły z instrukcją i schematem JSON, schemat `Day`, zasady pisania; akceptuje brief | –              |
| `save_itinerary`       | `trip_id`, `days[]`, `meta?` (title, subtitle, timezone), `theme?`, `sources?` | zapisane albo błędy (nic nie zapisuje przy błędach w swojej części) + złożony dokument                                                                                         | `plan_preview` |
| `update_day`           | `trip_id`, `date`, `day`, `sources?`                                           | jak wyżej dla jednego dnia                                                                                                                                                     | `plan_preview` |
| `save_module`          | `trip_id`, `module`, `tab?`, `sources?`                                        | zapisany moduł, brakujące moduły                                                                                                                                               | –              |

Zapis planu wymaga etapu `ready` lub `generated`; pierwszy zapis akceptuje brief i ustawia `generated`.

### Publikacja (`tools/publish.ts`)

| Narzędzie     | Wejście   | Wynik                                                                  | W             |
| ------------- | --------- | ---------------------------------------------------------------------- | ------------- |
| `preview_app` | `trip_id` | prywatny link podglądu (`/t/podglad-…`), raport jakości, dokument      | `app_preview` |
| `publish_app` | `trip_id` | stały link, link autora `?a=1`, wersja, propozycja wiadomości do ekipy | –             |
| `list_trips`  | –         | podróże użytkownika z etapem i linkiem                                 | –             |

### Plan jako dane (`tools/export.ts`, `plan.ts`)

| Narzędzie     | Wejście   | Wynik                                                                                                                                                              | W   |
| ------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --- |
| `export_plan` | `trip_id` | krótki tekst (z linkiem do prywatnego podglądu) + cały plan `TripPlan` w `structuredContent` (`outputSchema`) i drugim bloku tekstu (JSON), `next_step` dla agenta | –   |
- `TripPlan` (`packages/schema/src/plan.ts`, `plan_version: 1`) to projekcja briefu i dokumentu bez warstwy prezentacji: bez motywu i zakładek, `RichText` jako zwykły tekst (link jako „etykieta (https://…)”). Kontrakt publiczny: `docs/plan.schema.json`, generowany z Zoda; test pilnuje aktualności (`UPDATE_PLAN_SCHEMA=1 pnpm test` go przepisuje). `plan_version` rośnie tylko przy zmianie niezgodnej wstecz.
- Ceny: `Money { display, amount, currency, unit }`. Liczby pochodzą z opcjonalnych pól `amount`/`currency`/`unit` w `offers` (pozycje i `budget`) i `tickets`; tekstu nigdy nie parsujemy (brak liczby = `amount: null`). Kwota bez waluty nie przechodzi walidacji dokumentu.
- `assumptions`: pola briefu `assumed`/`inferred` (także domyślne z silnika onboardingu); `confirmed` i `unknown` pomijane.
- `next_actions` buduje serwer według stałych reguł: `confirm` (każde założenie, bez zgody), `book` (bilet `to_book`, zgoda, `due_by` = `book_by`), `arrange` (pozycja listy z reguły pułapki; zgoda tylko przy regułach z `approval: true` w danych – zakupy, wnioski, dane zdrowotne dla gospodarza; adapter czy karta diety bez zgody), `check_price` (oferty lotów i noclegów, bez zgody). Zasada: co kosztuje pieniądze albo wymaga danych osobowych → `requires_approval: true`.
- Status: `draft` → `previewed` (był `preview_app`) → `published` (z `url` i `version`). Działa od pierwszego zapisanego dnia; błędy walidacji wracają jak w `preview_app`, z krokiem naprawy.
- Tryb `output: "plan"` (pole `brief.output`): wywiad i zapis dni/modułów bez zmian, ale `get_planning_context` nie proponuje motywu, a modelowi mówimy, żeby pomijał teksty zakładek. Gdy plan jest kompletny (ostatni zapis bez braków i problemów), serwer sam buduje prywatny podgląd aplikacji (`tools/preview.ts`, motyw dobiera serwer) i oddaje `preview_url` w wyniku zapisu i w `TripPlan`; NEXT STEP prowadzi do `export_plan`, a agent odpowiada raz: podsumowanie z eksportu + link do podglądu. Prośba w NEXT STEP nie wystarczała – agent pomijał `preview_app`, gdy użytkownik napisał „nie publikuj”. Publikacja (`publish_app`) tylko na wyraźną prośbę użytkownika.
- Najpierw miejsca: gdy brief ma inspiracje albo `must_see`, a podróż nie ma żadnego miejsca, `get_planning_context` zamiast schematów zwraca krok `propose_places` → `confirm_places` (`places_needed: true`); miejsca, o które użytkownik prosił, agent potwierdza bez dopytywania. Gdy geokoder nic nie znajdzie: `skip_places: true`.

## Składanie podróży (`assemble.ts`)

`assemble(trip, places, inspirations)` buduje kandydat `TripDocument` z briefu i szkicu:

- **meta** – domyślne z briefu (tytuł „Kierunek RRRR”, podtytuł z dat i liczby osób, strefa czasowa kraju), nadpisywane przez `draft.meta`.
- **theme** – `draft.theme` albo propozycja z typu wyjazdu (`suggestTheme`).
- **places** – potwierdzone miejsca, inspiracje tylko z poprawnym linkiem https.
- **modules** – zapisane przez model + lista z pułapkami (`trapChecklist`; punkty z `rule_id` nie dublują się), automatyczny moduł `sources` (gdy są źródła) i `places` (gdy są potwierdzone miejsca i brief włącza mapę).
- **sources** – źródła modelu + źródła reguł (ten sam URL nie pojawia się dwa razy; odwołania są przemapowywane).
- **tabs** – `defaultTabLayout` + nadpisania tekstów + `fitTabs` (≤4).

`checkTrip()` waliduje całość (`TripDocument`). Zapis zmian odrzuca tylko problemy w części, którą narzędzie zapisuje; pozostałe wraca jako „do poprawy przed publikacją”.

## Kontrola jakości (`quality.ts`)

Błędy (blokują publikację): plan bez dni. Ostrzeżenia: brak dni w terminie (poza jednym), dni z jednym wariantem przy stylu A/B/C, aktywny moduł bez treści, brak źródeł, karty z faktami (godziny, ceny, przepisy) bez `source_ids`, ceny w planie bez źródła.

## Współbieżność

Claude często wywołuje narzędzia równolegle (np. kilka `save_module`). Każde narzędzie zapisujące podróż działa w `withTrip(env, tripId, fn)`: blokada podróży (`repo.withTripLock`) + świeży odczyt. W Postgresie to `pg_try_advisory_lock` na osobnej puli połączeń (czekający nie trzymają połączeń z głównej puli), w pamięci – kolejka obietnic. Wersję publikacji przydziela baza (`published_version + 1` pod blokadą).

## Repozytorium (`store/`)

Interfejs `Repo` z dwiema implementacjami: `MemoryRepo` (testy, szybki start) i `PostgresRepo` (migracje przy starcie). Każdy odczyt i zapis podróży jest filtrowany po właścicielu (`user_id`); metody bez użytkownika (miejsca, inspiracje) są wywoływane dopiero po `loadTrip`, który sprawdza właściciela.

## Geokodowanie (`geo/`)

`NominatimGeocoder` (kolejka 1 zapytanie/s, nagłówek z kontaktem), `GooglePlacesGeocoder` (Text Search New, minimalna maska pól), `CachedGeocoder` (tabela `geocode_cache`, 30 dni). `confidence()` porównuje słowa nazwy i odległość od punktu odniesienia. `distance.ts`: haversine, przybliżony czas (pieszo, komunikacją, autem) i deterministyczne klastrowanie wokół baz.

## Widgety po stronie serwera (`widgets.ts`)

Zasoby `ui://trip-planner/{nazwa}.html` z `apps/widgets/dist` (`WIDGETS_DIR`), MIME `text/html;profile=mcp-app`, CSP: obrazki z `APP_ORIGIN`, kafelki mapy z `tiles.openfreemap.org` (widgety miejsc), ramka z `APP_ORIGIN` (podgląd). Narzędzia wskazują widget przez `_meta.ui.resourceUri` (oraz klucz zgodności `ui/resourceUri`).
