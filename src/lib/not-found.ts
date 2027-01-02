const FALLBACK_404_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex, nofollow" />
    <title>404 — Off-Chain Void | BLOCKING</title>
  </head>
  <body style="font-family:system-ui,-apple-system,sans-serif;background:#09090b;color:#fafafa;display:grid;place-items:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
    <main style="max-width:460px;border:1px solid #27272a;padding:36px 28px;background:#111114;">
      <p style="font-weight:900;font-size:16px;letter-spacing:-0.04em;margin:0 0 16px;">BLOCKING<span style="color:#ff4d00;font-size:12px;line-height:1;margin-left:2px;">&#x25AA;</span></p>
      <p style="font-family:monospace;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#ff4d00;margin:0;">ERROR 404 · INVALID STATE PROOF</p>
      <h1 style="font-size:28px;font-weight:800;letter-spacing:-0.03em;margin:12px 0;">Page not found</h1>
      <p style="color:#a1a1aa;font-size:14px;line-height:1.6;margin:0 0 22px;">This dispatch does not exist in our archive.</p>
      <a href="/" style="display:inline-block;color:#09090b;background:#fafafa;padding:10px 18px;text-decoration:none;font-family:monospace;font-size:12px;font-weight:600;">Return Home &rarr;</a>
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
