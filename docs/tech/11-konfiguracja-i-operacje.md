# 11 · Konfiguracja i operacje

## Zmienne środowiskowe serwera MCP (`apps/mcp-server/src/config.ts`, wzór `.env.example`)

Serwer czyta `.env` z katalogu głównego (`node --env-file-if-exists`). Błędna konfiguracja zatrzymuje start z listą problemów.

| Zmienna                                                       | Domyślnie                                  | Opis                                                                                |
| ------------------------------------------------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------- |
| `NODE_ENV`                                                    | `development`                              | `production` blokuje tryb dev                                                       |
| `PORT`, `HOST`                                                | `8787`, `127.0.0.1`                        | nasłuch (w kontenerze `HOST=0.0.0.0`)                                               |
| `MCP_URL`                                                     | `http://localhost:8787/mcp`                | publiczny adres endpointu – dokładnie ten, który wpisuje się w Claude (zasób OAuth) |
| `APP_ORIGIN`                                                  | `http://localhost:5173`                    | gdzie działają aplikacje podróży (linki, miniatury, CSP widgetów)                   |
| `ALLOWED_HOSTS`                                               | –                                          | dodatkowe nagłówki Host (np. domena tunelu), po przecinku                           |
| `DATABASE_URL`                                                | –                                          | Postgres; brak = dane w pamięci                                                     |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `STORAGE_BUCKET` | –, –, `trips`                              | magazyn opublikowanych podróży; brak = `BLOB_DIR`                                   |
| `BLOB_DIR`                                                    | `.data/blobs`                              | lokalny magazyn (czyta go też dev serwer renderera)                                 |
| `AUTH_MODE`                                                   | `oauth`                                    | `oauth` albo `dev`                                                                  |
| `AUTH_ISSUER`, `AUTH_JWKS_URL`                                | –                                          | wymagane przy `oauth` (domena AuthKit, `/oauth2/jwks`)                              |
| `AUTH_AUDIENCE`                                               | `MCP_URL`                                  | oczekiwany `aud` tokenów                                                            |
| `DEV_TOKEN`, `ALLOW_DEV_AUTH`                                 | –, `0`                                     | tryb dev: token min. 16 znaków; zgoda na nielokalny adres                           |
| `GEOCODER`, `GOOGLE_PLACES_API_KEY`                           | `nominatim`, –                             | dostawca geokodowania                                                               |
| `GEOCODE_LIMIT_PER_TRIP`                                      | `60`                                       | limit miejsc na podróż                                                              |
| `NOMINATIM_URL`, `CONTACT_EMAIL`                              | publiczny Nominatim, `contact@example.com` | identyfikacja wymagana przez OSM                                                    |
| `WIDGETS_DIR`                                                 | `apps/widgets/dist`                        | zbudowane widgety                                                                   |

Cloudflare Pages (`apps/renderer/wrangler.toml`): `SUPABASE_URL`, `STORAGE_BUCKET`; sekrety `SUPABASE_SERVICE_ROLE_KEY`, `ANALYTICS_SECRET` (≥ 16 znaków; bez niego funkcja nie startuje). Renderer: `VITE_SITE_URL` (adres landingu w CTA, domyślnie `https://trip-planner.example`).

## Skrypty

| Komenda                                                                       | Co robi                                                            |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `pnpm --filter @trip-planner/mcp-server dev` / `start`                        | serwer MCP (z `.env`)                                              |
| `pnpm --filter @trip-planner/renderer dev` / `build` / `serve`                | renderer: dev, build, lokalny „produkcyjny” brzeg                  |
| `pnpm --filter @trip-planner/widgets build`                                   | widgety do `dist/`                                                 |
| `pnpm publish:fixture <plik> [--slug x] [--no-images]`                        | publikacja dokumentu bez serwera MCP (Supabase albo `.data/blobs`) |
| `pnpm publish:demos`                                                          | przykłady z landingu (`/t/{nazwa}-przyklad`)                       |
| `pnpm metrics -- --since RRRR-MM-DD`                                          | metryki bety (wymaga `DATABASE_URL`)                               |
| `node scripts/check-links.ts`                                                 | dostępność źródeł                                                  |
| `node apps/mcp-server/scripts/eval-places.ts <plik.json> [--geocoder google]` | ocena rozpoznawania miejsc z TikToków (cel ≥ 70%)                  |

## Wdrożenie

Szczegóły i kolejność: [`docs/deploy.md`](../deploy.md). Skrót:

- **Serwer MCP** – Fly.io (`fly.toml`, region `waw`, `Dockerfile` z wbudowanymi widgetami, health check `/health`, min. 1 maszyna). Sekrety przez `fly secrets set`.
- **Baza i magazyn** – Supabase (UE): migracje przy starcie serwera, publiczny bucket `trips`.
- **Aplikacje i landing** – Cloudflare Pages z `apps/renderer` (`functions/` = brzeg).
- **Logowanie** – WorkOS AuthKit ([05-autoryzacja.md](05-autoryzacja.md)).

Dockerfile nie był jeszcze budowany (brak Dockera na maszynie deweloperskiej) – sprawdzić przy pierwszym wdrożeniu.

## Test w Claude przez tunel

`cloudflared tunnel --url http://localhost:8787` (serwer MCP) i `--url http://localhost:5173` (aplikacje). Dev serwer renderera przyjmuje domeny `*.trycloudflare.com`. Adresy szybkich tuneli zmieniają się przy każdym restarcie – trzeba wtedy poprawić `.env`, Resource Indicator w WorkOS i konektor w Claude. Na stały adres: nazwany tunel Cloudflare z własną domeną.

## Monitorowanie

Logi serwera (`[mcp]`, `[geocode]`, `[db]`), `GET /health`, metryki bety z bazy, statystyki zdarzeń `events`. Błędy beaconów na brzegu są logowane i nie przerywają odpowiedzi.
