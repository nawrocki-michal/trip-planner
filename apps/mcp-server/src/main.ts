import { createApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createDeps } from './deps.ts';

const config = loadConfig();
const deps = await createDeps(config);
const app = createApp(deps);

const server = app.listen(config.PORT, config.HOST, () => {
  console.log(
    `Trip Planner MCP server on http://${config.HOST}:${config.PORT}/mcp (public: ${config.MCP_URL}, auth: ${config.AUTH_MODE})`,
  );
  if (config.AUTH_MODE === 'dev') console.log('Dev auth: send Authorization: Bearer <DEV_TOKEN from .env>');
});

for (const sig of ['SIGINT', 'SIGTERM'] as const)
  process.on(sig, () => {
    server.close();
    void deps.close().finally(() => process.exit(0));
  });
