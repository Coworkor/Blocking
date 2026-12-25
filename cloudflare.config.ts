import { bindings, defineConfig } from '@cloudflare/config';

export default defineConfig({
  worker: {
    name: 'blocking-net',
    compatibilityDate: '2026-12-16',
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
        enabled: false,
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
      SITE_URL: bindings.text('https://blocking.net'),
      TURNSTILE_SITE_KEY: bindings.text('0x4AAAAAAGymPHn1iOjZloL0'),
      TELEGRAM_COMMUNITY_URL: bindings.text('https://t.me/blocking_net'),
      X_HANDLE: bindings.text('@blocking_net'),
      TURNSTILE_SECRET_KEY: bindings.secret(),
      ADMIN_ACCESS_TOKEN: bindings.secret(),
      AUTH_SECRET: bindings.secret(),
      // Optional runtime upgrades are typed as optional on AppBindings (src/server/types.ts)
      // rather than bindings.secret() (which puts them into secrets.required and blocks deploy
      // when unset; Workers AI runs live out of the box when omitted). Configure via
      // `cf workers secrets update` whenever enabling:
      // XAI_API_KEY, OPENAI_API_KEY, RESEND_API_KEY, TELEGRAM_BOT_TOKEN,
      // TELEGRAM_CHAT_ID, X_CLIENT_ID, X_CLIENT_SECRET.
    },
  },
});
