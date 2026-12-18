import { handleRequest } from '@trip-planner/publish';
import { type Env, edgeEnv } from '../_env.ts';

/** /t/{slug}[/file]: trip shell with Open Graph tags, manifest, data and images. */
export const onRequestGet = async (ctx: { request: Request; env: Env; next: () => Promise<Response> }) =>
  (await handleRequest(ctx.request, edgeEnv(ctx.env, ctx.request))) ?? ctx.next();
