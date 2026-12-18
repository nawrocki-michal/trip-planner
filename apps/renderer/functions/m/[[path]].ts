import { handleRequest } from '@trip-planner/publish';
import { type Env, edgeEnv } from '../_env.ts';

/** /m/{id}.jpg: inspiration thumbnails copied to storage. */
export const onRequestGet = async (ctx: { request: Request; env: Env; next: () => Promise<Response> }) =>
  (await handleRequest(ctx.request, edgeEnv(ctx.env, ctx.request))) ?? ctx.next();
