import { timingSafeEqual } from 'node:crypto';
import type { OAuthTokenVerifier } from '@modelcontextprotocol/express';
import { type AuthInfo, OAuthError, OAuthErrorCode } from '@modelcontextprotocol/server';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Config } from './config.ts';

/**
 * We are only an OAuth *resource server*. Login, DCR/CIMD, PKCE and refresh-token rotation
 * are done by the authorization server (WorkOS AuthKit, see docs/decisions.md); we verify
 * its JWT access tokens against its JWKS.
 */
export function createVerifier(config: Config): OAuthTokenVerifier {
  if (config.AUTH_MODE === 'dev') return devVerifier(config.DEV_TOKEN!, config.MCP_URL);
  const jwks = createRemoteJWKSet(new URL(config.AUTH_JWKS_URL!), { cacheMaxAge: 10 * 60_000 });
  return {
    async verifyAccessToken(token: string): Promise<AuthInfo> {
      try {
        // The token must be issued for this server (audience = our resource), not just by our issuer.
        const { payload } = await jwtVerify(token, jwks, {
          issuer: config.AUTH_ISSUER!,
          audience: config.AUTH_AUDIENCE ?? config.MCP_URL,
        });
        if (!payload.sub || !payload.exp) throw new Error('token without sub/exp');
        return {
          token,
          clientId: String(payload.client_id ?? payload.azp ?? 'unknown'),
          scopes: typeof payload.scope === 'string' ? payload.scope.split(' ') : [],
          expiresAt: payload.exp,
          resource: new URL(config.MCP_URL),
          extra: { sub: payload.sub, email: typeof payload.email === 'string' ? payload.email : undefined },
        };
      } catch (err) {
        throw new OAuthError(OAuthErrorCode.InvalidToken, `Invalid access token: ${(err as Error).message}`);
      }
    },
  };
}

function devVerifier(devToken: string, mcpUrl: string): OAuthTokenVerifier {
  const expected = Buffer.from(devToken);
  return {
    async verifyAccessToken(token: string): Promise<AuthInfo> {
      const got = Buffer.from(token);
      if (got.length !== expected.length || !timingSafeEqual(got, expected))
        throw new OAuthError(OAuthErrorCode.InvalidToken, 'Invalid access token');
      return {
        token,
        clientId: 'dev',
        scopes: [],
        expiresAt: Math.floor(Date.now() / 1000) + 3600,
        resource: new URL(mcpUrl),
        extra: { sub: 'dev-user', email: 'dev@localhost' },
      };
    },
  };
}

export interface User {
  id: string;
  email?: string;
}

export function userFrom(auth: AuthInfo | undefined): User | null {
  const sub = auth?.extra?.sub;
  if (typeof sub !== 'string') return null;
  const email = auth?.extra?.email;
  return { id: sub, ...(typeof email === 'string' ? { email } : {}) };
}

/** RFC 9728 Protected Resource Metadata. Claude uses only the first authorization server. */
export function protectedResourceMetadata(config: Config) {
  return {
    resource: config.MCP_URL,
    authorization_servers: [
      config.AUTH_MODE === 'oauth' ? config.AUTH_ISSUER! : new URL(config.MCP_URL).origin,
    ],
    bearer_methods_supported: ['header'],
    resource_name: 'Trip Planner',
    resource_documentation: `${config.APP_ORIGIN.replace(/\/$/, '')}/`,
  };
}
