const FALLBACK_404_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex, nofollow" />
    <title>404 — Off-Chain Void | BLOCKING</title>
  </head>
  <body style="font-family:system-ui,sans-serif;background:#09090b;color:#f4f3ef;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
    <main>
      <p style="font-family:monospace;font-size:12px;letter-spacing:0.12em;text-transform:uppercase;color:#ff4d00;">ERROR 404</p>
      <h1 style="font-size:28px;margin:12px 0;">Page not found</h1>
      <p style="color:#a1a1aa;margin:0 0 20px;">This dispatch does not exist in our archive.</p>
      <a href="/" style="color:#09090b;background:#f4f3ef;padding:10px 18px;text-decoration:none;font-family:monospace;font-size:12px;">Return Home &rarr;</a>
    </main>
  </body>
</html>`;

/**
 * Serve the prerendered /404 static asset with HTTP 404 without calling Astro.rewrite('/404'),
 * which throws in SSR when src/pages/404.astro is prerendered.
 */
export async function renderNotFoundResponse(
  requestUrl: string,
  assets?: Fetcher
): Promise<Response> {
  const headers = new Headers({
    'content-type': 'text/html; charset=utf-8',
    'x-robots-tag': 'noindex, nofollow',
    'cache-control': 'private, no-store',
  });

  if (assets) {
    const res = await assets.fetch(new URL('/404', requestUrl)).catch(() => null);
    if (res?.ok) {
      return new Response(res.body, { status: 404, headers });
    }
  }

  return new Response(FALLBACK_404_HTML, { status: 404, headers });
}
