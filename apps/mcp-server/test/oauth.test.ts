import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { loadConfig } from '../src/config.ts';
import { startServer } from './helpers.ts';

describe('configuration guards', () => {
  test('oauth is the default', () => {
    expect(() => loadConfig({})).toThrow(/AUTH_ISSUER/);
  });
  test('dev auth only locally, with an explicit token', () => {
    expect(() => loadConfig({ AUTH_MODE: 'dev' })).toThrow(/DEV_TOKEN/);
    expect(() =>
      loadConfig({ AUTH_MODE: 'dev', DEV_TOKEN: 'x'.repeat(20), MCP_URL: 'https://mcp.example.com/mcp' }),
    ).toThrow(/only on a local MCP_URL/);
    expect(() => loadConfig({ AUTH_MODE: 'dev', DEV_TOKEN: 'x'.repeat(20), NODE_ENV: 'production' })).toThrow(
      /not allowed in production/,
    );
    expect(loadConfig({ AUTH_MODE: 'dev', DEV_TOKEN: 'x'.repeat(20) }).AUTH_MODE).toBe('dev');
  });
});

describe('OAuth tokens (JWT via JWKS)', () => {
  let jwks: Server;
  let srv: Awaited<ReturnType<typeof startServer>>;
  let sign: (claims: Record<string, unknown>) => Promise<string>;
  const issuer = 'https://auth.trip-planner.test';

  beforeAll(async () => {
    const { publicKey, privateKey } = await generateKeyPair('RS256');
    const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' };
    jwks = createServer((_req, res) => {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ keys: [jwk] }));
    });
    await new Promise<void>((r) => jwks.listen(0, '127.0.0.1', () => r()));
    const jwksUrl = `http://127.0.0.1:${(jwks.address() as AddressInfo).port}/jwks`;
    srv = await startServer({ env: { AUTH_MODE: 'oauth', AUTH_ISSUER: issuer, AUTH_JWKS_URL: jwksUrl } });
    sign = (claims) =>
      new SignJWT(claims)
        .setProtectedHeader({ alg: 'RS256', kid: 'k1' })
        .setIssuer(issuer)
        .setSubject('user_123')
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(privateKey);
  });
  afterAll(async () => {
    await srv.close();
    jwks.close();
  });

  const listTools = (token: string) =>
    fetch(`${srv.url}/mcp`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        'mcp-protocol-version': '2025-06-18',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });

  test('a token for this server is accepted', async () => {
    const res = await listTools(await sign({ aud: `${srv.url}/mcp` }));
    expect(res.status).toBe(200);
  });

  test('a token for another audience is rejected (confused deputy)', async () => {
    const res = await listTools(await sign({ aud: 'https://other-app.example.com' }));
    expect(res.status).toBe(401);
  });

  test('a token without audience is rejected', async () => {
    expect((await listTools(await sign({}))).status).toBe(401);
  });
});
