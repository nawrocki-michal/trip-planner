# Uruchomienie lokalne i wdrożenie

## Lokalnie

```bash
pnpm install
pnpm test                     # testy (Postgres opcjonalnie: TEST_DATABASE_URL=postgres://localhost:5432/trip_planner_test)
pnpm --filter @trip-planner/renderer dev      # aplikacje podróży: http://localhost:5173/t/kronplatz-2027
pnpm --filter @trip-planner/widgets build     # widgety MCP Apps do apps/widgets/dist
pnpm --filter @trip-planner/mcp-server dev    # serwer MCP: http://localhost:8787/mcp (czyta .env)
```

- Bez `DATABASE_URL` serwer trzyma dane w pamięci, bez Supabase publikuje do `.data/blobs` (dev serwer renderera czyta stamtąd).
- Domyślnie `AUTH_MODE=oauth`. Lokalnie ustaw w `.env` `AUTH_MODE=dev` i własny `DEV_TOKEN` (działa tylko dla lokalnego `MCP_URL`), nagłówek `Authorization: Bearer <DEV_TOKEN>`. Do MCP Inspector / MCPJam: URL `http://localhost:8787/mcp`, ten nagłówek.
- `pnpm publish:fixture fixtures/kronplatz-2027.trip.json` – publikacja bez serwera MCP. `pnpm publish:demos` – przykłady z landingu.

## Test w Claude (własny konektor przez tunel)

Claude wymaga OAuth, więc tryb `dev` nie wystarczy.

1. WorkOS: utwórz projekt, włącz **AuthKit** i **Dynamic Client Registration** (oraz CIMD, jeśli dostępne), dodaj redirect `https://claude.ai/api/mcp/auth_callback`. Skopiuj domenę AuthKit.
2. Tunel: `cloudflared tunnel --url http://localhost:8787` → np. `https://abc.trycloudflare.com`.
3. `.env`: `AUTH_MODE=oauth`, `AUTH_ISSUER=https://<authkit>`, `AUTH_JWKS_URL=https://<authkit>/oauth2/jwks`, `MCP_URL=https://abc.trycloudflare.com/mcp`, `ALLOWED_HOSTS=abc.trycloudflare.com`.
4. Serwer przyjmuje tylko tokeny wydane dla siebie: `aud` musi równać się `MCP_URL` (zasób RFC 8707). Jeśli AuthKit ustawia inny `aud` (np. identyfikator środowiska), podaj go w `AUTH_AUDIENCE`.
5. Claude → Ustawienia → Konektory → Dodaj własny konektor → `https://abc.trycloudflare.com/mcp` → Połącz.
6. Sprawdzenie: niezalogowane `curl -i -X POST $MCP_URL` zwraca **401** z `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource/mcp"`.

## Produkcja

| Element                     | Gdzie                   | Jak                                                                                                                                                                                                                   |
| --------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Serwer MCP                  | Fly.io (`waw`)          | `fly launch --no-deploy` (używa `fly.toml`, `Dockerfile`), `fly secrets set DATABASE_URL=… SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… AUTH_ISSUER=… AUTH_JWKS_URL=…`, `fly deploy`, domena `mcp.trip-planner.example` |
| Baza                        | Supabase (eu-central-1) | migracje uruchamia serwer przy starcie (`apps/mcp-server/migrations`); połączenie przez pooler w trybie session                                                                                                       |
| Pliki podróży               | Supabase Storage        | publiczny bucket `trips` (czytany przez funkcję brzegową; zapis tylko kluczem serwisowym)                                                                                                                             |
| Aplikacje podróży + landing | Cloudflare Pages        | projekt z `apps/renderer` (`wrangler.toml`), build `pnpm --filter @trip-planner/renderer build`, sekrety `SUPABASE_SERVICE_ROLE_KEY`, `ANALYTICS_SECRET`, domena `trip-planner.example`                               |
| Logowanie                   | WorkOS AuthKit          | jak wyżej, redirect Claude + loopback dla Claude Code                                                                                                                                                                 |

WAF/rate limiting na Fly lub Cloudflare: przepuszczaj ruch Anthropic z `160.79.104.0/21`.

Po wdrożeniu: `pnpm publish:demos` z `SUPABASE_URL` i kluczem (przykłady z landingu), test podglądu linku w WhatsAppie i Messengerze, instalacja na ekranie głównym, tryb samolotowy.

## Metryki bety

```bash
DATABASE_URL=… pnpm metrics -- --since 2027-01-01
```
