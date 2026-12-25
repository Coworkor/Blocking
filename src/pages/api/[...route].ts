export const prerender = false;

import type { APIRoute } from 'astro';
import { env } from 'cloudflare:workers';
import apiApp from '../../server/api';

export const ALL: APIRoute = ({ request, locals }) => {
  const cfCtx = (locals as { cfContext?: ExecutionContext }).cfContext;
  return apiApp.fetch(request, env as never, cfCtx);
};
