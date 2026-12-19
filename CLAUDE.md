# Trip Planner (dawniej nazwa robocza TripApp)

Serwer MCP, który w rozmowie z Claude prowadzi podróżnika przez planowanie wyjazdu – od zapisanych TikToków i założeń podróży – i na końcu publikuje **spersonalizowaną aplikację podróży** (PWA pod stałym linkiem), którą można wysłać współtowarzyszom.

**Użytkownik:** zwykły podróżnik planujący w Claude. Nie developer.
**Platforma MVP:** Claude (własny konektor). ChatGPT dopiero po zgłoszeniu do katalogu – patrz `ROADMAP.md`.
**Kanał wzrostu:** sama aplikacja podróży wysyłana znajomym. Nie ma funkcji grupowych w MVP.

## Gdzie czego szukać

- `ROADMAP.md` – fazy, zakres, kryteria ukończenia. **Bieżąca faza: 7 (zamknięta beta)** – kod faz 0–7 jest w repo, demo renderera online (https://trip-planner-web-5xf.pages.dev); co wymaga kont, wdrożenia albo ludzi, opisuje status przy każdej fazie w `ROADMAP.md` (aktualizuj go po każdym kroku).
- `docs/architecture.md` – komponenty, model danych, narzędzia MCP, ingest inspiracji, renderer, wymagania OAuth.
- `docs/flow-rozmowy.md` – jak serwer prowadzi rozmowę od wywołania do linku (następny krok, brak pętli).
- `docs/onboarding.md` – drzewo pytań, brief i statusy pól, wybór kolejnych pytań, mapowanie pól na moduły.
- `docs/poc/kronplatz-2027.html` – proof of concept aplikacji podróży. **Wzorzec wizualny i funkcjonalny** renderera.
- `docs/tech/` – dokumentacja techniczna tego, co zbudowane (architektura, model danych, onboarding, narzędzia MCP, autoryzacja, publikacja, widgety, baza, testy, bezpieczeństwo, konfiguracja).
- `docs/stan-projektu.md` – otwarte kwestie, opcje testowania i kolejne kroki (czytaj na początku sesji).

## Szef sztabu i zespoły

Główna sesja Claude w tym repo działa jako **Szef sztabu (Chief of Staff)** Michała: przyjmuje zlecenia i kierunki, rozdziela je na zespoły, weryfikuje wyniki i pilnuje dokumentów. Zespoły (subagenty w `.claude/agents/`): **Technologia** (`tech-lead`), **Marketing** (`marketing-lead`), **Produkt i strategia** (`product-strategy-lead`). Na starcie sesji przeczytaj `docs/firma/stan-wiedzy.md`, `docs/firma/zadania.md` i `docs/stan-projektu.md`, sprawdź `git status` i podaj Michałowi krótki stan. Zasady pracy: `docs/firma/README.md`. Nic nie wychodzi na zewnątrz (publikacje, wiadomości, zakupy, wdrożenie produkcyjne, konta) bez zgody Michała.

## Zasady produktu (nie łam ich bez rozmowy)

1. **Personalizacja zmienia strukturę aplikacji.** Moduły (zakładki) wynikają z briefu: celiakia → `food` + `phrases`, auto → `route`. Nie ma jednego szablonu dla wszystkich.
2. **Warianty A/B/C na dzień** to wyróżnik. Plan zostawia decyzję na rano (pogoda, forma, nastrój).
3. **Serwer prowadzi onboarding, nie model.** Kolejne pytania zwraca `get_next_questions`. Opisy narzędzi mówią modelowi, by nie dodawał własnych pytań.
4. **Najpierw wartość, potem pytania.** Po rdzeniu (dokąd, kiedy, kto) użytkownik widzi coś konkretnego.
5. **Model hosta pisze treść, serwer pilnuje danych.** Model nie generuje HTML ani kodu – wypełnia `TripDocument`, który serwer waliduje. Ekstrakcję nazw miejsc z opisów filmików robi model hosta; serwer geokoduje.
6. **Fakty mają źródła.** Godziny, przepisy, ceny w aplikacji muszą mieć wpis w `sources`. Pułapki kierunku (winiety, OC na stoku) pochodzą z kuratorskich reguł.
7. **Aplikacja podróży to wizytówka.** Dopracowanie wizualne (motywy, animowany nagłówek, odliczanie) ma priorytet, bo każdy link ogląda 3–5 osób.

## Stack (potwierdzony w Fazie 0)

- TypeScript 7 wszędzie, monorepo pnpm 12. Pakiety wewnętrzne bez kroku build (eksport `src/*.ts`; Node uruchamia TS przez type stripping, Vite/Vitest bundlują). Tylko składnia „erasable” (bez enumów i parameter properties).
- `packages/schema` – Zod 4, jedyne źródło prawdy: `TripDocument`, moduły, `Brief` (pola i ich schematy), rejestr modułów, błędy walidacji dla modelu (`validate`, `formatProblems`).
- `packages/onboarding` – silnik pytań, reguł pułapek i wnioskowania; dane w `data/*.yaml` (walidowane Zodem przy starcie).
- `packages/i18n` (teksty PL), `packages/theme` (tokeny + wspólny CSS), `packages/dom` (builder DOM bez innerHTML, RichText), `packages/publish` (publikacja, funkcja brzegowa, OG, analityka).
- `apps/mcp-server` – MCP TypeScript SDK **v2** (`@modelcontextprotocol/server`, `/express`, `/node`, bezstanowy `createMcpHandler`) + `@modelcontextprotocol/ext-apps/server`; Express; Postgres (`postgres`), migracje w `migrations/`.
- `apps/widgets` – Vite + `vite-plugin-singlefile`, klient `App` z `@modelcontextprotocol/ext-apps` (`ontoolresult` ustawiany przed `connect()`); podgląd planu renderuje prawdziwą aplikację.
- `apps/renderer` – aplikacja podróży (SPA + PWA, bez frameworka), landing i strony prawne; funkcje Cloudflare Pages w `functions/`.
- Testy: Vitest (unit, integracja z prawdziwym klientem MCP, Postgres gdy `TEST_DATABASE_URL`), Playwright (regresja wizualna vs PoC, PWA/offline, widgety w testowym hoście MCP Apps). Lint/format: Biome.

## Konwencje

- **Kod, identyfikatory, komentarze, commity: po angielsku.** Treści dla użytkownika (UI, pytania onboardingu, teksty narzędzi zwracane do rozmowy): po polsku na start, przez warstwę i18n od pierwszego dnia (bez wpisywania stringów w komponentach).
- **Schema-first.** Każda zmiana danych zaczyna się w `packages/schema`, potem fixture’y, potem kod.
- **Pytania onboardingu i reguły pułapek to dane** (pliki w repo), nie `if`-y w kodzie. ID pytań jak w `docs/onboarding.md` (R1, T-SKI…, O1, S1, M1).
- **Każde narzędzie MCP zwraca tekst**, nawet jeśli ma widget (hosty bez MCP Apps). Opis narzędzia mówi modelowi wprost, kiedy go użyć i czego nie robić.
- **Błędy walidacji czytelne dla modelu:** ścieżka pola + co jest nie tak + przykład poprawnej wartości. Model musi umieć je poprawić sam.
- **Treść z modelu jest niezaufana.** W rendererze i widgetach żadnego `innerHTML` z danymi; `RichText` to ograniczony markdown (pogrubienie, linki `https:`). Escape wszędzie.
- `localStorage` tylko na stan per urządzenie (wybrany dzień, warianty, odhaczona lista), zawsze w `try/catch`, klucze z prefiksem sluga.
- Renderer: telefon jest głównym celem; tryb ciemny, safe-area, `prefers-reduced-motion` obowiązkowo.

## Fixture’y i testy

- `fixtures/kronplatz-2027.trip.json` – **złoty test**. Musi przechodzić walidację i renderować się jak `docs/poc/kronplatz-2027.html`.
- Każdy nowy moduł = co najmniej jeden fixture, który go używa.
- Scenariusze onboardingu jako testy: wejście użytkownika → oczekiwana sekwencja pytań i stan briefu (zacznij od przykładu Kronplatz z `docs/onboarding.md` §14).
- Lokalne testy MCP: MCP Inspector lub MCPJam; test w Claude przez własny konektor z tunelem do lokalnego serwera.

## OAuth – wymagania Claude, które łatwo przeoczyć

- Niezalogowane żądanie → **401** (nie 200) z `WWW-Authenticate: Bearer resource_metadata="…"`.
- `resource` w metadanych = dokładny URL serwera MCP; Claude bierze tylko pierwszy `authorization_servers`.
- DCR lub CIMD; PKCE S256; redirect `https://claude.ai/api/mcp/auth_callback` + loopback na dowolnym porcie (Claude Code).
- `/token` przyjmuje form-urlencoded; rotacja refresh tokenów; `invalid_grant` dla nieważnych; odpowiedzi < 10 s.
- Szczegóły: `docs/architecture.md` → „Uwierzytelnianie”.

## Komendy

- `pnpm install` · `pnpm test` (wszystko; z Postgresem: `TEST_DATABASE_URL=postgres://localhost:5432/trip_planner_test pnpm test`) · `pnpm lint` · `pnpm typecheck` · `pnpm build`
- `pnpm test:visual` – Playwright renderera (PoC, PWA, landing); `pnpm --filter @trip-planner/widgets test:e2e` – widgety
- `pnpm --filter @trip-planner/renderer dev` – aplikacje podróży na `http://localhost:5173/t/<fixture>`
- `pnpm --filter @trip-planner/mcp-server dev` – serwer MCP na `http://localhost:8787/mcp` (czyta `.env`, wzór `.env.example`; `AUTH_MODE=dev` → nagłówek `Authorization: Bearer <DEV_TOKEN>`)
- `pnpm --filter @trip-planner/widgets build` – widgety do `apps/widgets/dist` (serwer je serwuje)
- `pnpm publish:fixture <plik>` · `pnpm publish:demos` · `pnpm metrics` · `node scripts/check-links.ts`
- Tunel i test w Claude, wdrożenie: `docs/deploy.md`.

## Decyzje

Dopisuj tu każdą podjętą decyzję z datą i jednym zdaniem uzasadnienia.

- 2026-10-24 – MVP tylko w Claude; ChatGPT wymaga katalogu aplikacji (plany konsumenckie nie dodają własnych serwerów MCP).
- 2026-10-24 – Bez funkcji grupowych w MVP; viral = udostępnianie linku do aplikacji.
- 2026-10-24 – Model wypełnia dane (`TripDocument`), renderer jest jeden i utrzymywany przez nas.
- 2026-10-24 – Inspiracje: start od oEmbed TikToka + treści wklejonej przez użytkownika; głęboka ekstrakcja z wideo dopiero po analizie regulaminów.
- 2026-10-24 – Nazwa robocza produktu w jednym miejscu (`packages/i18n`, `brand.name`).
- 2026-10-24 – Hosting: MCP na Fly.io (Warszawa), Postgres + Storage w Supabase (UE), renderer na Cloudflare Pages + Functions – najmniej utrzymania przy darmowych/tanich progach i danych w UE.
- 2026-10-24 – OAuth: WorkOS AuthKit (DCR + CIMD, PKCE S256, rotacja refresh tokenów, hostowany login); nasz serwer tylko weryfikuje JWT (JWKS).
- 2026-10-24 – Bez lazy auth w MVP: Claude loguje raz przy dodaniu konektora, a anonimowe podróże komplikowałyby własność danych. Wrócić, jeśli beta pokaże odpadanie na logowaniu.
- 2026-10-24 – Geokodowanie: Nominatim domyślnie (darmowe), Google Places (New) za flagą; cache 30 dni (limit Google dla współrzędnych), 60 miejsc na podróż.
- 2026-10-24 – Mapy: MapLibre + OpenFreeMap (dane OSM, bez klucza; publiczne kafelki OSM zabraniają takiego użycia). MapLibre ładowany leniwie tylko w zakładce mapy.
- 2026-10-24 – MCP SDK v2 (rozbite pakiety, bezstanowy handler, obsługuje też klientów 2025-*), bo `ext-apps` 2.x go wymaga.
- 2026-10-24 – Renderer bez frameworka: mały builder DOM bez `innerHTML` – bezpieczeństwo treści z modelu i ~11 kB gzip JS.
- 2026-10-24 – Palety motywów jako nazwane presety (`rose`, `ocean`, `forest`, `sunset`, `slate`) z testem kontrastu WCAG; model nie podaje kolorów.
- 2026-10-24 – Zakładki składa serwer z rejestru modułów (max 4 + Plan, nadmiar trafia do Info); model może nadpisać teksty zakładki przy `save_module`.
- 2026-10-24 – Obrazek OG i ikony PWA generowane przy publikacji (satori + resvg), nie na brzegu – prostsza funkcja brzegowa, obrazek w cache CDN.
- 2026-10-24 – Analityka bez ciasteczek: hash IP+UA+podróż z dzienną solą; autor oznacza swoje urządzenie linkiem `?a=1`.
- 2026-10-24 – Miniatury z TikToka kopiujemy do storage (`/m/{id}.jpg`), bo linki CDN TikToka wygasają.
- 2026-10-24 – Czcionki self-hosted (@fontsource) zamiast Google Fonts – prywatność (UE) i offline.
- 2026-10-25 – Sam miesiąc zamiast dat: serwer od razu przyjmuje tydzień od pierwszej soboty miesiąca jako założenie (bez rundy „podaj dokładne daty”) – pytanie o daty zapętlało onboarding w teście na Malediwach.
- 2026-10-25 – Serwer prowadzi rozmowę: każdy wynik kończy się `NASTĘPNY KROK` / `next_step`, każde wymagane pytanie (poza kierunkiem i wydarzeniem) ma wartość domyślną, pytanie bez odpowiedzi nie wraca drugi raz, każdy błąd ma krok naprawy. Wejście: „Zaplanuj z Trip Planner: …” albo prompt `zaplanuj_podroz`. Opis: `docs/flow-rozmowy.md`.
- 2026-10-25 – Wywiad tylko w formularzu: start zawsze „Zaplanuj w Trip Planner”, widget zapisuje każdą rundę sam (`update_brief`) i pokazuje kolejną, bez wiadomości w czacie (claude.ai wkłada je do pola wpisywania); model dostaje stan przez `update-model-context` i odzywa się dopiero przy „Generuj plan”. Kierunek z formularza dostaje kraj z geokodera.
- 2026-10-25 – Przyciski, które nie wymagają pisania przez model, działają same w widgecie (`Opublikuj` → `publish_app` i link do skopiowania, wybór miejsc), bo claude.ai nie wysyła `ui/message` sam, tylko wkłada je do pola czatu; wiadomość do czatu tylko przy „Generuj plan” / „Zmień”, z podpowiedzią „wyślij (Enter)”.
- 2026-10-25 – Budżet na osobę (O3, kwota w zł) pytany w rundzie z dojazdem; nowy moduł `offers` (zakładka Propozycje): noclegi, gdy nie ma rezerwacji, loty i płatne atrakcje w budżecie, ceny orientacyjne ze źródłami.
- 2026-12-17 – Jedno okno na cały flow: po „Generuj plan” formularz pokazuje postęp, podgląd i publikację (ukryte narzędzie `trip_progress`), a narzędzia planu nie mają własnych widgetów – w claude.ai każdy widget otwierał nowe okno, a wiadomość z przycisku potrafiła zginąć. Każda zmiana flow = test e2e całej ścieżki (`apps/widgets/test/e2e`) przed oddaniem.
- 2026-12-18 – Publiczny projekt portfolio **Trip Planner** (dawniej Ruszamy): język angielski, licencja MIT, bez własnej domeny – każdy stawia go u siebie (adresy w `.env`, przykłady `*.example`); publikacja jako nowe repozytorium z jednym commitem.
- 2026-12-18 – Publiczne demo tylko renderera (Cloudflare Pages `trip-planner-web` + Supabase eu-central-1, 6 podróży demo), bez hostowanego serwera MCP; landing prowadzi do demo i repozytorium zamiast obiecywać konektor.
- 2026-12-18 – Ścisła CSP bez `'unsafe-inline'`: motyw wstrzykiwany jako konstruowany arkusz (`adoptCss`), jedyny zewnętrzny host to OpenFreeMap; ta sama polityka w funkcji `/t/` i w `_headers`.
- 2026-12-18 – Strony prawne demo bez danych osobowych (kontakt przez GitHub Issues); szablony pełnej usługi w `docs/legal/`.
- 2026-12-18 – TikTok oEmbed nie zwraca już opisu, autora ani miniatury: autor z adresu (skrócone linki rozwijane w obrębie `tiktok.com`), opis wkleja użytkownik i dopina się go do tej samej inspiracji (`inspiration_id`); bez scrapowania strony filmu (regulamin, decyzja z 24.10).
- 2026-12-18 – Plan jako dane: `export_plan` zwraca `TripPlan` (projekcja bez prezentacji, `plan_version` + `docs/plan.schema.json`), ceny jako liczby tylko z jawnych pól (bez parsowania tekstu), a `next_actions` z `requires_approval` buduje serwer, nie model – granica autonomii następnego agenta ma być deterministyczna.
- 2026-12-19 – Tryb `plan` kończy się eksportem i prywatnym podglądem aplikacji naraz (oba z tego samego dokumentu), a serwer wymaga miejsc z inspiracji przed planem i eksportu przed odpowiedzią – agent znający kierunek planował z pamięci i omijał oba kroki.
