# Roadmapa

Kolejność faz wynika z dwóch zasad:

1. **Najpierw to, co się roznosi.** Aplikacja podróży jest produktem końcowym i kanałem viralowym, więc renderer i publikacja powstają przed serwerem MCP. Przy okazji weryfikują schemat danych na prawdziwym przykładzie (Kronplatz).
2. **Najpierw pełna pętla, potem bogactwo.** Faza 4 kończy się pierwszym przejściem „od rozmowy do linku” w wersji tekstowej. Widgety i TikTok dokładamy do działającej pętli.

> **Status (aktualizowany po każdym kroku).** Legenda: `[x]` zrobione i przetestowane · `[~]` kod gotowy, wymaga kroku poza repo (konto, wdrożenie, ludzie) · `[ ]` nie zaczęte.
> Ostatnia aktualizacja: 2026-12-18 (109 testów Vitest + 1 z Postgresem, 24 Playwright renderera, 6 e2e widgetów; CI na `main`: `check` ✅, `visual` ✅). Publiczne demo aplikacji podróży: https://trip-planner-web-5xf.pages.dev (serwer MCP nie jest hostowany). Otwarte kwestie i kolejne kroki: `docs/stan-projektu.md`.

Rozmiary: **S** – kilka dni, **M** – ok. tydzień, **L** – 2+ tygodnie (pracując z Claude Code).

---

## Faza 0 – Decyzje i fundamenty (S)

**Cel:** repozytorium gotowe do pracy, kluczowe decyzje podjęte.

- [x] Nazwa produktu – **Trip Planner**, projekt open source bez własnej domeny (każdy stawia go u siebie). Nazwa w jednym miejscu (`packages/i18n`, `brand.name`).
- [x] Monorepo (pnpm workspaces): `packages/schema`, `apps/mcp-server`, `apps/widgets`, `apps/renderer`, `fixtures/`, `docs/` (+ `packages/i18n`, `theme`, `dom`, `onboarding`, `publish`).
- [~] Hosting – decyzja: Fly.io (MCP), Supabase (Postgres + Storage, UE), Cloudflare Pages + Functions (renderer, OG). Renderer i demo wdrożone (18.12: Supabase `trip-planner` eu-central-1, Pages `trip-planner-web`); serwer MCP na Fly – jeszcze nie.
- [~] Dostawca OAuth – decyzja: WorkOS AuthKit (DCR + CIMD, PKCE S256, rotacja). Serwer jest resource serverem (JWT/JWKS); konto WorkOS założone (Staging, `.env` uzupełniony, Resource Indicator dodany); do włączenia w panelu: CIMD i DCR.
- [x] Geokodowanie – Nominatim domyślnie, Google Places (New) za flagą `GEOCODER=google`; cache 30 dni; limit 60 miejsc/podróż.
- [x] CI (GitHub Actions): lint (Biome), typecheck, testy z Postgresem, build ✅; e2e Playwright z porównaniem z PoC ✅ (od 18.12 – PoC dostaje te same pliki czcionek co aplikacja).

**Gotowe, gdy:** `pnpm install && pnpm test` przechodzi na pustym szkielecie, decyzje wpisane do sekcji „Decyzje” w `CLAUDE.md`.

**Status:** ✅ Zrobione. `pnpm install && pnpm test` przechodzi, decyzje w `CLAUDE.md`. Otwarte: zakup domeny, konta (Fly, Supabase, Cloudflare, WorkOS).

---

## Faza 1 – Schemat danych i renderer (L)

**Cel:** aplikacja podróży renderowana z pliku danych, wyglądająca jak PoC.

- [x] `packages/schema`: Zod dla `TripDocument`, `Day`, `Variant`, `Item`, `Place`, `Theme` i modułów: `checklist`, `phrases`, `food`, `info_cards`, `route`, `tickets`, `sources` (`places` w Fazie 6).
- [x] Rejestr modułów (`defineModule`) z `activeWhen`, `requires`, `contentSchema`, komponentem.
- [x] `fixtures/kronplatz-2027.trip.json` przepisany z `docs/poc/kronplatz-2027.html`.
- [x] Renderer: pasek dni z gestem przesunięcia, warianty A/B/C, chipy, profile przewyższeń, zakładki modułów, lista z postępem, kopiowanie zwrotów, odliczanie, tryb ciemny, `prefers-reduced-motion`.
- [x] Bezpieczne renderowanie `RichText` (bez `innerHTML` z danymi).
- [x] Pierwsza scena motywu: `mountains` (z PoC), sparametryzowana.
- [x] Testy: walidacja fixture’ów, testy komponentów (happy-dom), regresja wizualna: 14 stanów (jasny/ciemny) piksel w piksel z PoC.

**Gotowe, gdy:** Kronplatz z JSON-a jest wizualnie i funkcjonalnie nieodróżnialny od PoC; drugi, ręcznie napisany fixture (np. city break w Lizbonie, z modułami innymi niż Kronplatz) renderuje się bez zmian w kodzie.

**Status:** ✅ Zrobione. Kronplatz z JSON-a jest piksel w piksel jak PoC (14 stanów, jasny i ciemny); 4 inne fixture'y renderują się bez zmian w kodzie.

---

## Faza 2 – Publikacja i pętla viralowa (M)

**Cel:** podróż ma stały link, który dobrze wygląda w komunikatorze i działa na telefonie.

- [x] Przechowywanie wersji `trip.json`, adres `/t/{slug}` (slug nieodgadywalny).
- [x] Funkcja brzegowa: meta Open Graph + generowany obrazek OG (motyw, tytuł, daty).
- [x] PWA: manifest per podróż, service worker (offline dla danych i zasobów).
- [x] Stopka „Zrobione w Trip Planner” + CTA po zakończeniu podróży, z parametrem źródła (do pomiaru).
- [x] Prosta analityka bez ciasteczek: otwarcia na podróż, unikalni odbiorcy, kliknięcia CTA.
- [x] Skrypt CLI (wewnętrzny) do publikacji fixture’a (`pnpm publish:fixture`, `pnpm publish:demos`) – do testów przed powstaniem MCP.

**Gotowe, gdy:** link do Kronplatz wysłany w WhatsAppie/Messengerze ma podgląd z obrazkiem, instaluje się na ekranie głównym i otwiera bez internetu.

**Status:** ✅ Zrobione i wdrożone (18.12): 6 podróży demo na https://trip-planner-web-5xf.pages.dev, OG, manifest i beacon działają na produkcji; strony mają ścisłą Content-Security-Policy. Do sprawdzenia ręcznie na telefonie: podgląd w WhatsAppie/Messengerze, instalacja, tryb samolotowy (checklista w `docs/stan-projektu.md`).

---

## Faza 3 – Serwer MCP: auth, brief, onboarding (L)

**Cel:** użytkownik dodaje konektor w Claude i przechodzi onboarding zakończony briefem.

- [x] Serwer MCP (Streamable HTTP, SDK v2, bezstanowy) z OAuth zgodnym z wymaganiami Claude (401 + `resource_metadata`, PRM). Lazy auth: odrzucone w MVP (decyzja w CLAUDE.md).
- [x] Model `Brief` ze statusami pól i etapami (`docs/onboarding.md` §2, §11).
- [x] Silnik pytań: definicje pytań R/T/O/S/M w danych (nie w kodzie), `get_next_questions` z punktacją (§12), wymagania modułów jako źródło pytań.
- [x] Silnik reguł pułapek (§9) + 27 reguł dla Europy (dane YAML, źródła sprawdzone `scripts/check-links.ts`).
- [x] Narzędzia: `start_trip`, `get_next_questions`, `update_brief`, `show_brief` (wersja tekstowa).
- [x] Testy: scenariusze onboardingu jako testy (wejście → oczekiwana sekwencja pytań), w tym Kronplatz z §14.
- [x] Test w Claude przez własny konektor – OAuth przez WorkOS działa; w claude.ai flow „Zaplanuj w Trip Planner” → formularz → „Generuj plan” przechodzi do końca (25.10). Opis: `docs/flow-rozmowy.md`.

**Gotowe, gdy:** scenariusz Kronplatz przechodzi w Claude od „jedziemy na narty w lutym” do briefu `ready` z poprawnymi modułami i pułapkami.

**Status:** 🟡 Kod i testy gotowe (scenariusz Kronplatz jako test, pełna pętla przez prawdziwego klienta MCP). Konektor z OAuth i formularz w claude.ai działają (25.10); dalej: 5 podróży testowych według checklisty jakości.

---

## Faza 4 – Planowanie i publikacja z rozmowy (M) — **pierwsza pełna pętla**

**Cel:** z rozmowy w Claude powstaje opublikowana aplikacja.

- [x] `get_planning_context`: klastry miejsc wokół baz, przybliżone czasy przejazdów, aktywne moduły ze schematami treści.
- [x] `save_itinerary`, `update_day`, `save_module` z walidacją i czytelnymi błędami (model ma je umieć poprawić).
- [x] `preview_app` (link do podglądu + raport jakości), `publish_app`, `list_trips`.
- [x] Instrukcje w opisach narzędzi: kiedy research w sieci, obowiązek źródeł dla faktów, warianty A/B/C.
- [~] 5 podróży testowych różnych typów (fixtures: Kronplatz, Lizbona, Neapol, Makarska, Tatry) + automatyczna kontrola jakości; ocena ręczna w Claude – do zrobienia (`docs/quality-checklist.md`).

**Gotowe, gdy:** osoba spoza projektu przechodzi w Claude od pierwszej wiadomości do opublikowanego linku bez pomocy.

**Status:** 🟡 Pętla „od rozmowy do linku” działa w teście integracyjnym. Brakuje: ocena 5 podróży w Claude i test z osobą spoza projektu.

---

## Faza 5 – Widgety MCP Apps (M)

**Cel:** onboarding i podgląd są klikalne, nie tylko tekstowe.

- [x] `apps/widgets` (Vite + `vite-plugin-singlefile`, `@modelcontextprotocol/ext-apps`).
- [x] Widgety: `questions` (chipy, kalendarz, liczniki, suwak tempa), `brief_card` (kompletność, edycja pól, „Generuj plan”), `plan_preview`, `app_preview`.
- [x] Wspólne tokeny wizualne z rendererem (`packages/theme`, podgląd renderuje prawdziwą aplikację).
- [x] Fallback tekstowy sprawdzony testem dla każdego narzędzia (15/15).

**Gotowe, gdy:** scenariusz Kronplatz da się przejść w Claude głównie klikając.

**Status:** ✅ Zrobione (6 widgetów, e2e w testowym hoście MCP Apps). Do sprawdzenia w Claude: czy host pozwala na worker MapLibre z blob URL (mapa w widgetach).

---

## Faza 6 – Inspiracje z TikToka i mapa (L)

**Cel:** wklejone TikToki zamieniają się w miejsca na mapie w aplikacji.

- [x] `add_inspiration` z oEmbed TikToka + ręczny fallback (wklejony tekst). Od 18.12: oEmbed nie zwraca już opisu, autora ani miniatury – autor z adresu (skrócone linki rozwijane), opis wklejony przez użytkownika dopinany do tego samego filmu (`inspiration_id`).
- [x] `propose_places` + geokodowanie z cache, `confirm_places`, `list_places`.
- [x] Widgety: `places_review` (karta z mapą i ✓/✗), `places_map`.
- [x] Wnioskowanie z inspiracji (onboarding §10): kierunek, typy wyjazdu, priorytet jedzenia.
- [x] Renderer: moduł `places` z mapą (MapLibre + kafelki OSM), pinezki, przycisk „prowadź” (link do aplikacji map), miniatura i link do filmiku przy miejscu i przy punktach planu.
- [x] Gałąź „jeszcze nie wiem dokąd” (onboarding §3) – kierunki z inspiracji w `propose_places`.

**Gotowe, gdy:** 10 prawdziwych TikToków z jednego miasta daje ≥ 70% poprawnie rozpoznanych miejsc po akceptacji użytkownika, a miejsca są w planie i na mapie.

**Status:** 🟡 Kod gotowy (oEmbed, kopia miniatur, geokodowanie z cache, mapa w aplikacji). Kryterium 70% do zmierzenia na 10 prawdziwych TikTokach: `apps/mcp-server/scripts/eval-places.ts`.

---

## Faza 7 – Zamknięta beta (M)

**Cel:** prawdziwi podróżnicy, prawdziwe wyjazdy, mierzalne wyniki.

- [~] Landing z przykładowymi aplikacjami (6 podróży) i przyciskami do demo i repozytorium; zamiast instrukcji konektora sekcja „Run it yourself” (hostowanego konektora jeszcze nie ma). Instrukcja konektora wraca po wdrożeniu serwera MCP.
- [~] Regulamin i polityka prywatności: demo ma własne krótkie strony bez placeholderów (bez kont, statystyki bez ciasteczek); szablony dla pełnej usługi w `docs/legal/` – do weryfikacji prawnej przed hostowanym serwerem.
- [x] Kolejne sceny motywów: `sea`, `city`.
- [ ] 20–30 podróży beta, rozmowy z użytkownikami (ludzie).
- [x] Metryki (`pnpm metrics`, tabela `trip_events`): % onboardingów kończących się publikacją, czas do pierwszej wartości, czas do publikacji, unikalni odbiorcy na podróż, kliknięcia CTA → nowe podróże.

**Gotowe, gdy:** ≥ 50% rozpoczętych onboardingów kończy się publikacją, a średnio każda podróż ma ≥ 2 odbiorców poza autorem.

**Status:** 🟡 Landing (wdrożony), strony prawne demo, sceny `sea`/`city` i metryki gotowe. Hostowany serwer MCP, weryfikacja prawna szablonów i sama beta – poza repo.

---

## Poprawki po niezależnym przeglądzie kodu (2026-10-24)

- [x] Równoległe wywołania narzędzi nie gubią zapisów (blokada per podróż: advisory lock w Postgresie na osobnej puli połączeń / kolejka w pamięci); wersje publikacji przydziela baza. Zweryfikowane drugim przeglądem.
- [x] Historia wersji tylko prywatnie w bazie (`trip_versions`), publiczny jest wyłącznie aktualny `trip.json`.
- [x] Autoryzacja: domyślnie `oauth`, tryb dev tylko lokalnie i z własnym tokenem, sprawdzanie odbiorcy tokenu (audience/resource).
- [x] Publikacja: bezpieczne wstawianie do HTML (`$` w treści), poprawne id miejsc (także bez liter łacińskich), walidacja i normalizacja linków inspiracji.
- [x] Metryki: wszystkie etapy lejka, odbiorcy liczeni bez dublowania dni (najbardziej ruchliwy dzień), sól analityki rotowana HMAC-iem, beacon tylko dla istniejących podróży. Limit zapytań beaconu – reguła rate limiting w Cloudflare przy wdrożeniu.
- [x] Drobne: timeout service workera (4 s, potem kopia offline), miniatury bez przekierowań i z limitem rozmiaru, nawiasy w linkach RichText, blokada zapisów planu przed `ready`, przemapowanie źródeł w skopiowanych punktach listy, podpowiedź przy wielokrotnie pomijanym pytaniu.

## Plan jako dane: `export_plan` i tryb bez aplikacji (2026-12-18)

**Cel:** plan do przekazania innemu agentowi (np. szukanie lotów i pilnowanie budżetu) bez czytania HTML.

- [x] Schemat `TripPlan` + `Money` w `packages/schema` (`plan_version: 1`), JSON Schema w `docs/plan.schema.json` z testem aktualności.
- [x] Opcjonalne `amount`/`currency`/`unit` w `offers` i `tickets` (zgodne wstecz), opis `save_module` i zasady w `get_planning_context`.
- [x] Projekcja brief + dokument → `TripPlan` (`apps/mcp-server/src/plan.ts`) z `assumptions` i deterministycznymi `next_actions` (`requires_approval`).
- [x] Narzędzie `export_plan` (tylko odczyt, właściciel, `outputSchema`, NEXT STEP dla agenta).
- [x] Tryb `start_trip({ output: "plan" })`: od wywiadu do eksportu bez budowania aplikacji.
- [x] Testy: projekcja na 6 fixture'ach, ceny, założenia, akcje, pełna ścieżka MCP w trybie `plan`, cudza podróż.
- [ ] Test z agentem zewnętrznym (agent w Slacku, przez własny serwer MCP) – ludzie.
  - 19.12, drugie i trzecie przejście: agent planował z pamięci i pomijał miejsca oraz eksport. Teraz serwer wymaga miejsc przed planem i eksportu przed odpowiedzią; tryb `plan` kończy się eksportem i prywatnym podglądem naraz; zgody w `next_actions` z danych reguł (`approval`); dopasowanie miejsc po nazwach lokalnych (Nominatim `namedetails`). Trzecie przejście: 8 potwierdzonych miejsc, 3 dni × 3 warianty, eksport bez błędów walidacji.
  - 19.12, pierwsze przejście: od wywiadu do eksportu i podglądu bez błędów walidacji. Poprawione po nim: geokoder (opis w `hint`, miasto w nazwie, puste wyniki w cache), plan JSON także w tekście wyniku, „koniec miesiąca” w datach, CSP w serwerze deweloperskim renderera. Zostało: drugie przejście po poprawkach, publikacja, krok z lotami i budżetem.

**Status:** 🟢 Kod i testy gotowe; czeka na test z zewnętrznym agentem.

---

## ── granica MVP ──

## Później (kolejność do ustalenia po becie)

- **ChatGPT:** zgłoszenie aplikacji do katalogu (wymagane, by użytkownicy Free/Plus/Pro mogli z niej skorzystać); weryfikacja organizacji w OpenAI, projekt z globalną rezydencją danych.
- **Instagram** jako drugie źródło inspiracji.
- **Głęboka ekstrakcja z wideo** (transkrypcja, OCR) – po analizie regulaminów platform.
- **Monetyzacja:** Trip Pass (jednorazowo za podróż: publikacja, offline, motywy premium) i/lub afiliacja (atrakcje, wycieczki, noclegi).
- **Funkcje grupowe:** ankieta dla współtowarzyszy, wspólna lista, głosowanie na warianty.
- Mapy offline, pogoda na żywo w trybie „dziś”, eksporty (.ics, KML, lista w Google Maps, PDF).
- Edycja drobnych rzeczy bezpośrednio w aplikacji.
- Wersje językowe (EN jako pierwsza).

---

## Ryzyka

| Ryzyko                                    | Wpływ  | Co robimy                                                                                    |
| ----------------------------------------- | ------ | -------------------------------------------------------------------------------------------- |
| Tarcie przy dodawaniu konektora           | wysoki | instrukcja 30 s na landingu; lazy auth; zmierzyć odpadanie w becie; rozważyć fallback webowy |
| ChatGPT niedostępny bez katalogu          | średni | MVP tylko Claude; katalog po becie                                                           |
| Regulaminy TikToka/IG                     | średni | start od oEmbed i treści wklejonej przez użytkownika; głęboka ekstrakcja dopiero po analizie |
| Koszty geokodowania                       | średni | cache, OSM jako alternatywa, limity na podróż                                                |
| Nieprzewidywalność modelu hosta           | średni | serwer trzyma scenariusz, walidacja danych, czytelne błędy, testy scenariuszy                |
| Błędne fakty w treści (godziny, przepisy) | wysoki | obowiązkowe źródła, reguły kuratorskie dla pułapek, data aktualności w aplikacji             |

## Otwarte decyzje

- Nazwa i domena.
- Dostawca OAuth, hosting, baza.
- Google Places vs. OSM (jakość vs. koszt).
- Czy podgląd i onboarding bez logowania (lazy auth).
- Model monetyzacji (po becie).
