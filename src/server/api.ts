import { Hono } from 'hono';
import { logJson, type AppEnv } from './middleware';
import { adminRoutes } from './routes/admin';
import { agentRoutes } from './routes/agent';
import { authRoutes } from './routes/auth';
import { mcpRoutes } from './routes/mcp';
import { publicRoutes } from './routes/public';

export function createApiApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>().basePath('/api');

  app.onError((err, c) => {
    logJson('error', 'api_unhandled_error', {
      path: c.req.path,
      method: c.req.method,
      message: err instanceof Error ? err.message : String(err),
    });
    return c.json(
      { ok: false, code: 'INTERNAL_ERROR', error: 'Internal server error' },
      500
    );
  });

  app.route('/', publicRoutes);
  app.route('/', authRoutes);
  app.route('/', agentRoutes);
  app.route('/', adminRoutes);
  app.route('/', mcpRoutes);

  return app;
}

const apiApp = createApiApp();
export default apiApp;
