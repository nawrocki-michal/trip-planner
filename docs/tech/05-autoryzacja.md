# 05 · Autoryzacja

## Model

Serwer MCP jest **serwerem zasobów** OAuth 2.1. Logowanie, rejestrację klientów (DCR/CIMD), PKCE i rotację refresh tokenów robi serwer autoryzacji – w MVP **WorkOS AuthKit**. Nasz serwer:

1. Na żądanie bez tokena albo ze złym tokenem odpowiada **401** z `WWW-Authenticate: Bearer error="invalid_token", resource_metadata="<MCP>/.well-known/oauth-protected-resource/mcp"` (robi to `requireBearerAuth` z SDK).
2. Publikuje Protected Resource Metadata (RFC 9728) pod `/.well-known/oauth-protected-resource/mcp` i `/.well-known/oauth-protected-resource`:

   ```json
   { "resource": "<MCP_URL>", "authorization_servers": ["<AUTH_ISSUER>"], "bearer_methods_supported": ["header"] }
   ```

   Claude bierze pierwszy (jedyny) serwer autoryzacji.
3. Weryfikuje access token JWT (`auth.ts`) przez JWKS (`jose`, cache kluczy 10 min): podpis, `iss = AUTH_ISSUER`, `aud = AUTH_AUDIENCE ?? MCP_URL`, wymagane `sub` i `exp`. Ustawia `resource` i przekazuje `expectedResource` do SDK. Token wydany dla innej aplikacji z tego samego środowiska WorkOS jest odrzucany.
4. Użytkownik = `sub` z tokena (e-mail, jeśli jest w tokenie). Wszystkie dane są przypisane do `sub`.

## Tryb dev

`AUTH_MODE=dev`: jeden statyczny token (`DEV_TOKEN`, min. 16 znaków, porównanie w stałym czasie), użytkownik `dev-user`. Konfiguracja odmawia startu, gdy: `NODE_ENV=production`, brak `DEV_TOKEN`, albo `MCP_URL` nie jest lokalny (`localhost`, `127.0.0.1`, `[::1]`, `*.localhost`) – chyba że `ALLOW_DEV_AUTH=1`. Domyślny tryb to `oauth`.

## Wymagania Claude (sprawdzone w kodzie lub teście)

| Wymaganie                                                                         | Gdzie                                              |
| --------------------------------------------------------------------------------- | -------------------------------------------------- |
| Streamable HTTP                                                                   | `createMcpHandler`, `/mcp`                         |
| 401 + `resource_metadata`                                                         | `requireBearerAuth`; test `auth.test.ts`           |
| `resource` = dokładny URL serwera                                                 | `protectedResourceMetadata()`; test                |
| Weryfikacja odbiorcy tokena                                                       | `auth.ts`; test `oauth.test.ts` (obcy `aud` → 401) |
| DCR / CIMD, PKCE S256, `/token` form-urlencoded, rotacja refresh, `invalid_grant` | WorkOS AuthKit (konfiguracja w panelu)             |
| Redirect `https://claude.ai/api/mcp/auth_callback` + loopback (Claude Code)       | klienci rejestrują się sami przez DCR/CIMD         |
| Ruch Anthropic z `160.79.104.0/21`                                                | przepuścić w WAF przy wdrożeniu                    |

## Konfiguracja WorkOS

Środowisko Staging, domena AuthKit `https://<twoja-domena>.authkit.app`.

1. Projekt, środowisko Staging; **Authentication → AuthKit** włączony (e-mail, opcjonalnie Google).
2. **Connect → Configuration**: CIMD i Dynamic Client Registration włączone (tylko w panelu). Sprawdzenie: `/.well-known/oauth-authorization-server` domeny AuthKit zawiera `registration_endpoint` i `client_id_metadata_document_supported`.
3. **Resource Indicator** = `MCP_URL` (np. adres tunelu); w panelu można go ustawić jako domyślny. Przez CLI (`npx workos@latest auth login`, potem):
   - lista: `npx workos@latest api /user_management/authkit_oauth_resources`
   - dodanie: `npx workos@latest api /user_management/authkit_oauth_resources -X POST -y -d '{"uri":"<MCP_URL>"}'`
   - usunięcie starego: `... /user_management/authkit_oauth_resources/<id> -X DELETE`
4. `.env`: `AUTH_MODE=oauth`, `AUTH_ISSUER=https://<domena>.authkit.app`, `AUTH_JWKS_URL=https://<domena>.authkit.app/oauth2/jwks`. Domenę pokazuje przekierowanie `https://api.workos.com/user_management/authorize?client_id=<client_id>&provider=authkit&response_type=code&redirect_uri=x` (`client_id`: `npx workos@latest whoami`).
5. Gdy AuthKit ustawia inny `aud` (np. identyfikator środowiska bez Resource Indicators) – podać go w `AUTH_AUDIENCE`.

`npx workos@latest integrate` (instalator AuthKit dla aplikacji webowych, np. Next.js) **nie** jest potrzebny – serwer MCP tylko weryfikuje JWT.

## Lazy auth

Odrzucone w MVP (decyzja w `CLAUDE.md`): logowanie następuje raz, przy dodaniu konektora. Wrócić, jeśli beta pokaże odpadanie na tym kroku.
