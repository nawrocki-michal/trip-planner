import { randomUUID } from 'node:crypto';
import {
  createMcpExpressApp,
  getOAuthProtectedResourceMetadataUrl,
  requireBearerAuth,
} from '@modelcontextprotocol/express';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import type { Express, Request, Response } from 'express';
import { z } from 'zod';
import { createVerifier, protectedResourceMetadata, userFrom } from './auth.ts';
import type { Deps, ToolEnv } from './tools/common.ts';
import { registerExportTools } from './tools/export.ts';
import { registerOnboardingTools } from './tools/onboarding.ts';
import { registerPlaceTools } from './tools/places.ts';
import { registerPlanningTools } from './tools/planning.ts';
import { registerPublishTools } from './tools/publish.ts';
import { registerWidgets } from './widgets.ts';

export const SERVER_INFO = { name: 'trip-planner', title: 'Trip Planner', version: '0.1.0' };

const INSTRUCTIONS = [
  'Trip Planner plans a trip with the user and publishes it as a personal trip app (a link to share).',
  'The server leads the conversation: every tool result ends with "NEXT STEP" (also `next_step`).',
  'Do exactly that step, nothing more – do not add your own questions or skip ahead.',
  'Start: the user writes "Plan with Trip Planner" → call start_trip at once. The interview happens in the Trip Planner form',
  '(the widget saves every round itself); do not ask its questions in chat. Then: "Generate plan" → get_planning_context →',
  'research facts (with sources) → save_itinerary → save_module for each missing module → preview_app → publish_app.',
  'When only the data is needed (no app, e.g. an agent in Slack), start with output: "plan"; the flow then ends in export_plan,',
  "which returns the plan as JSON with assumptions to confirm and next actions that need the user's approval.",
  'Talk to the user in English, briefly. You write the content (in English); never write HTML or code, never show JSON.',
].join(' ');

/** Entry point in the host's prompt menu: one click starts the guided flow. */
function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    'plan_trip',
    {
      title: 'Plan a trip',
      description: 'Trip Planner guides you step by step: from an idea to a trip app with a link to share.',
      argsSchema: z.object({
        description: z
          .string()
          .optional()
          .describe('Where, when and who is going, e.g. "Maldives in July, 2 people"'),
      }),
    },
    ({ description }) => ({
      messages: [
        {
          role: 'user' as const,
          content: {
            type: 'text' as const,
            text: description?.trim()
              ? `Plan with Trip Planner: ${description.trim()}`
              : 'Plan with Trip Planner',
          },
        },
      ],
    }),
  );
}

export function buildServer(deps: Deps, env: ToolEnv): McpServer {
  const server = new McpServer(SERVER_INFO, {
    capabilities: { tools: {}, resources: {}, prompts: {} },
    instructions: INSTRUCTIONS,
  });
  registerPrompts(server);
  registerWidgets(server, deps);
  registerOnboardingTools(server, env);
  registerPlanningTools(server, env);
  registerPublishTools(server, env);
  registerExportTools(server, env);
  registerPlaceTools(server, env);
  return server;
}

export function createApp(deps: Deps): Express {
  const { config } = deps;
  const mcpUrl = new URL(config.MCP_URL);
  const extraHosts = config.ALLOWED_HOSTS.split(',')
    .map((h) => h.trim())
    .filter(Boolean);
  const app = createMcpExpressApp({
    host: config.HOST,
    allowedHosts: [mcpUrl.hostname, 'localhost', '127.0.0.1', ...extraHosts],
  });

  const prm = protectedResourceMetadata(config);
  const prmUrl = getOAuthProtectedResourceMetadataUrl(mcpUrl);
  // RFC 9728: path-aware location for /mcp, plus the root for clients that only try that.
  app.get(new URL(prmUrl).pathname, (_req, res) => {
    res.json(prm);
  });
  app.get('/.well-known/oauth-protected-resource', (_req, res) => {
    res.json(prm);
  });
  app.get('/health', (_req, res) => {
    res.json({ ok: true });
  });

  const handler = createMcpHandler(
    ({ authInfo }) => {
      const user = userFrom(authInfo);
      if (!user) throw new Error('missing user');
      return buildServer(deps, { ...deps, user });
    },
    { onerror: (err) => console.error('[mcp]', err) },
  );
  const node = toNodeHandler(handler);

  app.all(
    mcpUrl.pathname,
    requireBearerAuth({
      verifier: createVerifier(config),
      resourceMetadataUrl: prmUrl,
      expectedResource: mcpUrl,
    }),
    (req: Request, res: Response) => {
      void node(req, res, req.body);
    },
  );
  return app;
}

export const newId = () => randomUUID();
