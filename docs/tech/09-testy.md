# 09 · Testy

Stan: **92 testy Vitest** (16 plików) i **27 testów Playwright** (23 renderera, 4 widgetów); lint, typecheck i build bez błędów.

## Uruchamianie

```bash
pnpm test                                    # Vitest, wszystkie pakiety
TEST_DATABASE_URL=postgres://localhost:5432/trip_planner_test pnpm test   # + Postgres (repozytorium, blokady, metryki)
pnpm test:visual                             # Playwright renderera (PoC, PWA, offline, landing)
pnpm --filter @trip-planner/widgets test:e2e      # build widgetów + Playwright w hoście MCP Apps
pnpm lint && pnpm typecheck && pnpm build
node scripts/check-links.ts                  # źródła w fixture'ach i regułach (sieć, poza CI)
```

CI (`.github/workflows/ci.yml`): job `check` (Postgres 17 jako usługa, lint, typecheck, testy, build) i job `visual` (Chromium, oba zestawy Playwright, artefakty z różnicami przy błędzie).

## Co sprawdzają

| Plik                                         | Zakres                                                                                                                                                                                  |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/schema/test/trip.test.ts`          | każdy fixture się waliduje; pokrycie wszystkich typów modułów i scen; błędy ze ścieżką i przykładem; odwołania krzyżowe                                                                 |
| `packages/schema/test/richtext.test.ts`      | parser RichText, odrzucanie linków innych niż https i HTML, nawiasy w URL                                                                                                               |
| `packages/i18n/test`                         | interpolacja, daty po polsku, liczba mnoga                                                                                                                                              |
| `packages/theme/test`                        | tokeny PoC, komplet tokenów w paletach, kontrast WCAG akcentu                                                                                                                           |
| `packages/onboarding/test/data.test.ts`      | dane YAML: komplet pytań z dokumentu, każde pole ma pytanie, źródła https                                                                                                               |
| `packages/onboarding/test/scenarios.test.ts` | **scenariusz Kronplatz z §14** (sekwencja rund → `ready`, moduły, pułapki), Lizbona, Chorwacja z dziećmi, Londyn; mechanika briefu                                                      |
| `packages/publish/test/publish.test.ts`      | slugi, wersje, brak publicznej historii, brzeg (OG, escaping, `$` w treści, manifest, 404, media), beacon (hash, boty, nieznane podróże, rotacja dzienna)                               |
| `packages/publish/test/og.test.ts`           | PNG 1200×630 < 300 kB dla trzech scen, ikony                                                                                                                                            |
| `apps/renderer/test/app.test.ts`             | plan, warianty, przewyższenia, dziś, zakładki, lista z zapisem, moduły Lizbony, bezpieczeństwo treści, brak `innerHTML` w źródłach                                                      |
| `apps/renderer/test/visual/poc.spec.ts`      | **zgodność z PoC piksel w piksel** (7 stanów × jasny/ciemny), render każdego fixture'a bez błędów konsoli                                                                               |
| `apps/renderer/test/visual/pwa.spec.ts`      | meta OG i obrazek 1200×630, manifest i ikony, **offline po pierwszej wizycie**, beacon z flagą autora, landing (kopiowanie adresu, przykłady, strony prawne)                            |
| `apps/mcp-server/test/auth.test.ts`          | 401 + `resource_metadata`, metadane PRM, lista narzędzi z opisami i widgetami, izolacja podróży                                                                                         |
| `apps/mcp-server/test/oauth.test.ts`         | konfiguracja (domyślnie OAuth, dev tylko lokalnie), JWT przez JWKS: dobry `aud` → 200, obcy lub brak → 401                                                                              |
| `apps/mcp-server/test/flow.test.ts`          | **pełna pętla przez prawdziwego klienta MCP**: onboarding → TikTok → miejsca → kontekst → plan → moduły → podgląd → publikacja v1/v2; każde z 15 narzędzi zwraca tekst; zdarzenia lejka |
| `apps/mcp-server/test/concurrency.test.ts`   | równoległe `update_brief` nie gubią zapisów                                                                                                                                             |
| `apps/mcp-server/test/places.test.ts`        | id miejsc bez liter łacińskich, normalizacja linków                                                                                                                                     |
| `apps/mcp-server/test/repo.test.ts`          | repozytorium w pamięci i w Postgresie: własność, szkic, miejsca, cache, blokada (10 równoległych zapisów), metryki                                                                      |
| `apps/widgets/test/form.test.ts`             | logika formularza pytań                                                                                                                                                                 |
| `apps/widgets/test/e2e/widgets.spec.ts`      | widgety z wynikami prawdziwego serwera w hoście MCP Apps                                                                                                                                |

## Fixture'y

`fixtures/kronplatz-2027.trip.json` (złoty test, PoC), `lizbona-2027` (city break, bilety, zwroty, jeden wariant, stałe punkty), `neapol-2027` (jedzenie, miejsca z TikToka, mapa), `makarska-2027` (morze, dzieci, trasa autem, profil w górę), `tatry-2027` (trekking, paleta forest, chipy szlaków). Każdy nowy moduł = co najmniej jeden fixture, który go używa.

## Czego testy nie pokrywają

Prawdziwy Claude (logowanie WorkOS, zachowanie modelu, renderowanie widgetów w hoście Claude), podgląd linku w WhatsAppie/Messengerze, instalacja PWA na telefonie, jakość rozpoznawania miejsc na prawdziwych TikTokach (skrypt `apps/mcp-server/scripts/eval-places.ts`), Cloudflare Functions i Supabase Storage na żywo (logika jest wspólna i przetestowana lokalnie), Dockerfile.
