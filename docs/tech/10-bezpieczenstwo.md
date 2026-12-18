# 10 · Bezpieczeństwo

Przegląd kodu z 2026-10-24 (17 zgłoszeń) jest zamknięty; poprawki zweryfikowano drugim przeglądem.

| Zagrożenie                                | Zabezpieczenie                                                                                                                              | Gdzie                                              |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| XSS z treści modelu (plan, opisy TikToka) | DOM tylko przez `h()`/`s()` z `textContent`; RichText → AST, linki tylko `https:`; test skanuje źródła na `innerHTML`                       | `packages/dom`, `richtext-parse.ts`, `app.test.ts` |
| Wstrzyknięcie do HTML strony podróży      | `escapeHtml` w meta, `scriptJson` dla danych, funkcje-zamienniki w `replace`                                                                | `packages/publish/src/head.ts`                     |
| Dostęp do cudzych podróży                 | każde zapytanie po `user_id`; narzędzia najpierw `loadTrip`                                                                                 | `store/*`, `tools/common.ts`                       |
| Odgadnięcie linku podróży                 | sufiks slugu ~10¹⁵ możliwości, `noindex`, historia wersji prywatnie                                                                         | `slug.ts`, `edge.ts`, `trip_versions`              |
| Statyczny token w produkcji               | domyślnie OAuth; tryb dev odrzucany poza lokalnym `MCP_URL` i w produkcji; token nie trafia do logów                                        | `config.ts`, `main.ts`                             |
| Token innej aplikacji (confused deputy)   | weryfikacja `aud` = zasób serwera, `expectedResource`                                                                                       | `auth.ts`, `app.ts`                                |
| SSRF przy inspiracjach                    | stały endpoint oEmbed TikToka; miniatury tylko z CDN TikToka, bez przekierowań, limit 2 MB, timeouty; linki normalizowane do https z domeną | `ingest/tiktok.ts`                                 |
| Path traversal                            | trasy brzegowe i klucze magazynu ograniczone regexami (slug, UUID); serwer podglądu sprawdza katalog z separatorem                          | `edge.ts`, `preview.ts`                            |
| SQL injection                             | wyłącznie tagowane zapytania `postgres`; `unsafe` tylko dla plików migracji                                                                 | `store/postgres.ts`                                |
| Utracone zapisy (wyścigi)                 | blokada per podróż, wersje z bazy                                                                                                           | `withTrip`, `withTripLock`                         |
| Prywatność odbiorców                      | brak ciasteczek i identyfikatorów; hash z dzienną solą HMAC; IP niezapisywane; boty pomijane                                                | `analytics.ts`                                     |
| Dane Google Places                        | cache tylko 30 dni (warunki Google), minimalna maska pól                                                                                    | `geocoder.ts`                                      |
| Zasoby zewnętrzne                         | czcionki self-hosted (bez Google Fonts), kafelki OpenFreeMap tylko w mapie                                                                  | `fonts.ts`                                         |

## Do zrobienia przy wdrożeniu

- Limit zapytań dla `POST /api/e` (reguła rate limiting w Cloudflare) i ogólny WAF z wyjątkiem dla `160.79.104.0/21` (Anthropic).
- Sekrety tylko w Fly/Cloudflare (`SUPABASE_SERVICE_ROLE_KEY`, `ANALYTICS_SECRET` ≥ 16 znaków, klucze WorkOS); `.env` jest w `.gitignore`.
- Usuwanie konta i podróży na życzenie (RODO) – w MVP ręcznie w bazie i magazynie; narzędzie do usuwania to kandydat na kolejną fazę.
- Weryfikacja prawna dokumentów (`regulamin.html`, `prywatnosc.html`).
