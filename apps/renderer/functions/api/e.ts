import { handleRequest } from '@trip-planner/publish';
import { type Env, edgeEnv } from '../_env.ts';

/** Analytics beacon. Always 204; failures are logged, never shown to the visitor. */
export const onRequestPost = async (ctx: {
  request: Request;
  env: Env;
  waitUntil: (p: Promise<unknown>) => void;
}) => {
  try {
    return (
      (await handleRequest(ctx.request, edgeEnv(ctx.env, ctx.request))) ?? new Response(null, { status: 204 })
    );
  } catch (err) {
    console.error('beacon', err);
    return new Response(null, { status: 204 });
  }
};
