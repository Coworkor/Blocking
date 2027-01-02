/// <reference types="astro/client" />
/// <reference types="@astrojs/cloudflare/types.d.ts" />

type AppBindings = import('./server/types').AppBindings;
type Env = AppBindings;
