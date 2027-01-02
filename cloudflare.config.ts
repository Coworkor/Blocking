import { bindings, defineConfig } from '@cloudflare/config';

export default defineConfig({
  worker: {
    name: 'blocking-net',
    compatibilityDate: '2026-12-17',
    compatibilityFlags: ['nodejs_compat'],
    domains: ['blocking.net', 'www.blocking.net'],
    assets: {
      htmlHandling: 'auto-trailing-slash',
      notFoundHandling: '404-page',
      runWorkerFirst: [
        '/',
        '/signals',
        '/signals/*',
        '/briefs',
        '/briefs/*',
        '/api/*',
        '/admin',
        '/admin/*',
        '/sitemap.xml',
      ],
    },
    observability: {
      enabled: true,
      headSamplingRate: 1,
      redactQueryString: true,
      logs: {
        enabled: true,
        invocationLogs: false,
        headSamplingRate: 1,
      },
      traces: {
        enabled: true,
        headSamplingRate: 0.05,
      },
    },
    env: {
      DB: bindings.d1({
        name: 'blocking-db',
        id: 'fa55f3fc-7541-4b55-8ac2-181141886f28',
      }),
      MEDIA: bindings.r2({
        name: 'blocking-media',
      }),
      SESSION: bindings.kv({
        id: '35fcf9b674df4c9ba0b6f9aff4f7a887',
      }),
      AI: bindings.ai(),
      AGENT_RATE_LIMITER: bindings.rateLimit({
        namespace: '1001',
        simple: {
          limit: 15,
          period: 60,
        },
      }),
      SITE_URL: bindings.text('https://blocking.net'),
      TURNSTILE_SITE_KEY: bindings.text('0x4AAAAAAGymPHn1iOjZloL0'),
      TELEGRAM_COMMUNITY_URL: bindings.text('https://t.me/blocking_net'),
      X_HANDLE: bindings.text('@blocking_net'),
      AI_TIER1_MODELS: bindings.text('openai:gpt-6.1-terra,openai:gpt-6-luna'),
      AI_TIER2_MODELS: bindings.text(
        'workers-ai:@cf/openai/gpt-oss-120b,workers-ai:@cf/meta/llama-3.3-70b-instruct-fp8-fast'
      ),
      AI_TIER1_DAILY_LIMIT: bindings.text('1500'),
      TURNSTILE_SECRET_KEY: bindings.secret(),
      ADMIN_ACCESS_TOKEN: bindings.secret(),
      AUTH_SECRET: bindings.secret(),
      // Optional runtime upgrades are typed as optional on AppBindings (src/server/types.ts)
      // rather than bindings.secret() (which puts them into secrets.required and blocks deploy
      // when unset; Workers AI runs live out of the box when omitted). Configure via
      // `cf workers secrets update` whenever enabling:
      // OPENAI_API_KEY, RESEND_API_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID.
    },
  },
});
